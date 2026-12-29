// Convites de revisão, lembrete trimestral, cópia ao team lead e envio (RF17, RF18, RF32).
// Regras: só as competências com mais de 3 meses sem confirmação (D-04); nunca levam níveis.
import type { ListaNotificacoes, ResultadoLembretes, Revisao } from '@whoo/contracts';
import { and, asc, desc, eq, gte, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { exigir, pode, type Utilizador } from '../../acesso/permissoes.ts';
import { emTransacao } from '../../bd/contexto.ts';
import { notificacao } from '../../bd/esquema.ts';
import { autorDe, registarAuditoria } from '../auditoria/servico.ts';
import { atuaisDePessoas, type Atual } from '../avaliacoes/servico.ts';
import { infoCompetencias, lerCatalogo, type InfoCompetencia } from '../catalogo/servico.ts';
import { projetosTerminados } from '../pedidos/servico.ts';
import { certificacoesAExpirar } from '../pessoas/desenvolvimento.ts';
import { lerHierarquia } from '../pessoas/hierarquia.ts';
import { limiarFrescuraMeses, listarAreas } from '../pessoas/servico.ts';
import { agendar, listaDeNomes } from './agendar.ts';
import type { CanalNotificacoes } from './canal.ts';

const DIA = 24 * 3600 * 1000;
/** D-38: um projeto que terminou há mais tempo do que isto já não gera convite. */
const JANELA_FIM_PROJETO_DIAS = 30;
/** Quantas vezes se tenta enviar antes de desistir. */
const MAX_TENTATIVAS = 5;
/** O ecrã para onde apontam os convites e lembretes. */
export const LIGACAO_REVER = '/#/rever';
/** O ecrã das certificações (RF29). */
export const LIGACAO_CERTIFICACOES = '/#/desenvolvimento';
/** RF29: o alerta sai uma vez, 60 dias antes de a certificação expirar (o ecrã avisa a 90). */
const DIAS_ALERTA_CERTIFICACAO = 60;

const diaIso = (d: Date) => d.toISOString().slice(0, 10);

/** "2027-T1": o trimestre civil de uma data. Um lembrete por pessoa e por trimestre. */
export function trimestre(d: Date): string {
  return `${d.getUTCFullYear()}-T${Math.floor(d.getUTCMonth() / 3) + 1}`;
}

export function limiteFrescura(meses: number, agora: Date): Date {
  const d = new Date(agora);
  d.setUTCMonth(d.getUTCMonth() - meses);
  return d;
}

/** As competências ativas com mais de `limiar` meses sem confirmação (RF17). */
function desatualizadas(atuais: Map<string, Atual>, info: Map<string, InfoCompetencia>, limite: Date) {
  return [...atuais.values()].filter((a) => a.em < limite && info.get(a.canonicaId)?.estado === 'ativa');
}

// ================================================================ gerar (tarefa diária)

/**
 * Cria os convites de fim de projeto e os lembretes trimestrais de uma área, com a cópia ao
 * team lead. Idempotente: correr duas vezes no mesmo dia não duplica nada.
 */
export function gerarLembretes(pool: pg.Pool, areaId: string, agora = new Date()): Promise<number> {
  return emTransacao(pool, { areaId }, async (tx) => {
    let criadas = 0;
    const h = await lerHierarquia(tx);
    const ativas = new Map(h.pessoas.filter((p) => p.ativa).map((p) => [p.id, p]));
    const info = await infoCompetencias(tx);

    // RF18: convite no fim do projeto, às pessoas atribuídas.
    const de = diaIso(new Date(agora.getTime() - JANELA_FIM_PROJETO_DIAS * DIA));
    for (const p of await projetosTerminados(tx, de, diaIso(agora))) {
      for (const pessoaId of p.pessoaIds) {
        if (!ativas.has(pessoaId)) continue;
        const nova = await agendar(tx, {
          areaId,
          tipo: 'convite_fim_projeto',
          destinatarioId: pessoaId,
          referencia: p.pedidoId,
          competenciaIds: p.competencias.map((c) => c.id),
          assunto: 'O projeto terminou: revê as competências usadas',
          texto:
            `O projeto «${p.titulo}» terminou. Em 2 minutos, confirma ou corrige as competências ` +
            `que usaste: ${listaDeNomes(p.competencias.map((c) => c.nome))}.`,
        });
        if (nova) criadas++;
      }
    }

    // RF18 e RF32: lembrete trimestral só com o que tem mais de 3 meses, e cópia à chefia direta.
    const limiar = await limiarFrescuraMeses(tx);
    const limite = limiteFrescura(limiar, agora);
    const t = trimestre(agora);
    const atuais = await atuaisDePessoas(tx, [...ativas.keys()], info);
    for (const [pessoaId, a] of atuais) {
      const velhas = desatualizadas(a, info, limite);
      if (!velhas.length) continue;
      const nomes = velhas.map((v) => info.get(v.canonicaId)?.nome ?? '?');
      const n = velhas.length === 1 ? '1 competência' : `${velhas.length} competências`;
      const novo = await agendar(tx, {
        areaId,
        tipo: 'lembrete_trimestral',
        destinatarioId: pessoaId,
        referencia: t,
        competenciaIds: velhas.map((v) => v.canonicaId),
        assunto: 'Tens competências por confirmar',
        texto:
          `${n} no teu perfil sem confirmação há mais de ${limiar} meses: ${listaDeNomes(nomes)}. ` +
          'Confirmar o que não mudou é um clique.',
      });
      if (!novo) continue;
      criadas++;
      const pessoa = ativas.get(pessoaId)!;
      const chefia = pessoa.chefiaEntraOid ? h.porOid(pessoa.chefiaEntraOid) : undefined;
      if (!chefia?.ativa) continue;
      const copia = await agendar(tx, {
        areaId,
        tipo: 'copia_team_lead',
        destinatarioId: chefia.id,
        sobreId: pessoaId,
        referencia: `${t}:${pessoaId}`,
        assunto: `Cópia: lembrete a ${pessoa.nome}`,
        texto:
          `${pessoa.nome} recebeu o lembrete trimestral: ${n} por confirmar. ` +
          'Serve para manter os perfis em dia e não para avaliação de desempenho.',
      });
      if (copia) criadas++;
    }

    // RF29: alerta de expiração, uma vez por certificação e validade.
    const hoje = diaIso(agora);
    const ate = diaIso(new Date(agora.getTime() + DIAS_ALERTA_CERTIFICACAO * DIA));
    for (const c of await certificacoesAExpirar(tx, hoje, ate)) {
      const nova = await agendar(tx, {
        areaId,
        tipo: 'certificacao_a_expirar',
        destinatarioId: c.pessoaId,
        referencia: `${c.id}:${c.validade}`,
        assunto: 'Uma certificação está a expirar',
        texto:
          `A certificação «${c.designacao}» expira a ${c.validade}. ` +
          'Se já a renovaste, atualiza a validade no teu perfil.',
      });
      if (nova) criadas++;
    }
    return criadas;
  });
}

// ================================================================ enviar

/** Envia as pendentes de uma área pelo canal. Cada envio é registado na sua transação. */
export async function enviarPendentes(
  pool: pg.Pool,
  canal: CanalNotificacoes,
  areaId: string,
  urlWeb: string,
): Promise<number> {
  const { pendentes, oids } = await emTransacao(pool, { areaId }, async (tx) => {
    const h = await lerHierarquia(tx);
    const pendentes = await tx.bd
      .select()
      .from(notificacao)
      .where(eq(notificacao.estado, 'pendente'))
      .orderBy(asc(notificacao.criadaEm))
      .limit(500);
    return { pendentes, oids: new Map(h.pessoas.map((p) => [p.id, p.entraOid])) };
  });
  let enviadas = 0;
  for (const n of pendentes) {
    let usado: Awaited<ReturnType<CanalNotificacoes['enviar']>> = null;
    let falhou = false;
    try {
      usado = await canal.enviar({
        id: n.id,
        tipo: n.tipo,
        destinatarioEntraOid: oids.get(n.destinatarioId) ?? '',
        assunto: n.assunto,
        texto: n.texto,
        ligacao:
          urlWeb.replace(/\/$/, '') +
          (n.tipo === 'certificacao_a_expirar' ? LIGACAO_CERTIFICACOES : LIGACAO_REVER),
      });
    } catch {
      falhou = true;
    }
    if (!usado && !falhou) continue; // canal desligado: fica pendente
    await emTransacao(pool, { areaId }, (tx) =>
      tx.bd
        .update(notificacao)
        .set(
          usado
            ? { estado: 'enviada', canal: usado, enviadaEm: new Date(), tentativas: n.tentativas + 1 }
            : {
                estado: n.tentativas + 1 >= MAX_TENTATIVAS ? 'falhou' : 'pendente',
                tentativas: n.tentativas + 1,
              },
        )
        .where(eq(notificacao.id, n.id)),
    );
    if (usado) enviadas++;
  }
  return enviadas;
}

/** A tarefa diária: gera e envia em todas as áreas. Uma área que falhe não impede as outras. */
export async function lembretesDeTodasAsAreas(
  pool: pg.Pool,
  canal: CanalNotificacoes,
  urlWeb: string,
  log: { info(o: object, m: string): void; error(o: object, m: string): void },
) {
  for (const area of await listarAreas(pool)) {
    try {
      const criadas = await gerarLembretes(pool, area.id);
      const enviadas = await enviarPendentes(pool, canal, area.id, urlWeb);
      log.info({ area: area.codigo, criadas, enviadas }, 'lembretes concluídos');
    } catch (e) {
      log.error({ area: area.codigo, tipo: (e as Error).name }, 'lembretes falharam');
    }
  }
}

export async function enviarDeTodasAsAreas(pool: pg.Pool, canal: CanalNotificacoes, urlWeb: string) {
  for (const area of await listarAreas(pool)) await enviarPendentes(pool, canal, area.id, urlWeb);
}

/** Administração: gerar e enviar já, sem esperar pela tarefa diária. Fica na auditoria. */
export async function correrLembretes(
  pool: pg.Pool,
  canal: CanalNotificacoes,
  urlWeb: string,
  u: Utilizador,
): Promise<ResultadoLembretes> {
  exigir(pode.verNotificacoes(u), 'Só o gestor de competências corre os lembretes à mão.');
  const criadas = await gerarLembretes(pool, u.areaId);
  const enviadas = await enviarPendentes(pool, canal, u.areaId, urlWeb);
  await emTransacao(pool, { areaId: u.areaId, entraOid: u.entraOid }, (tx) =>
    registarAuditoria(tx, {
      areaId: u.areaId,
      entidade: 'notificacao',
      entidadeId: u.areaId,
      acao: 'lembretes.corridos',
      autor: autorDe(u),
      depois: { criadas, enviadas },
    }),
  );
  return { criadas, enviadas };
}

// ================================================================ ler

export function listarNotificacoes(
  pool: pg.Pool,
  canal: CanalNotificacoes,
  u: Utilizador,
): Promise<ListaNotificacoes> {
  exigir(pode.verNotificacoes(u), 'Só o gestor de competências vê o registo das notificações.');
  return emTransacao(pool, { areaId: u.areaId, entraOid: u.entraOid }, async (tx) => {
    const h = await lerHierarquia(tx);
    const ref = (id: string) => ({ pessoaId: id, nome: h.porId(id)?.nome ?? 'Pessoa desconhecida' });
    const linhas = await tx.bd.select().from(notificacao).orderBy(desc(notificacao.criadaEm)).limit(300);
    return {
      modo: canal.modo,
      notificacoes: linhas.map((n) => ({
        id: n.id,
        tipo: n.tipo,
        destinatario: ref(n.destinatarioId),
        sobre: n.sobreId ? ref(n.sobreId) : null,
        assunto: n.assunto,
        texto: n.texto,
        estado: n.estado,
        canal: n.canal,
        criadaEm: n.criadaEm.toISOString(),
        enviadaEm: n.enviadaEm ? n.enviadaEm.toISOString() : null,
      })),
    };
  });
}

/** Os convites dos últimos 6 meses contam; os mais antigos já não pedem nada. */
const JANELA_CONVITES_DIAS = 183;

/**
 * RF17 e RF18: o que a própria pessoa tem para rever: as competências desatualizadas e as
 * pedidas em convites ainda por responder. Um convite fica respondido quando cada competência
 * foi confirmada ou alterada depois dele.
 */
export function minhaRevisao(pool: pg.Pool, u: Utilizador, agora = new Date()): Promise<Revisao> {
  return emTransacao(pool, { areaId: u.areaId, entraOid: u.entraOid }, async (tx) => {
    const limiar = await limiarFrescuraMeses(tx);
    const limite = limiteFrescura(limiar, agora);
    const info = await infoCompetencias(tx);
    const atuais = (await atuaisDePessoas(tx, [u.pessoaId], info)).get(u.pessoaId)!;
    const convites = await tx.bd
      .select()
      .from(notificacao)
      .where(
        and(
          eq(notificacao.destinatarioId, u.pessoaId),
          inArray(notificacao.tipo, ['convite_proposta', 'convite_fim_projeto']),
          gte(notificacao.criadaEm, new Date(agora.getTime() - JANELA_CONVITES_DIAS * DIA)),
        ),
      )
      .orderBy(desc(notificacao.criadaEm));

    const canonica = (id: string) => info.get(id)?.canonicaId ?? id;
    const porRever = (ids: readonly string[], desde: Date) =>
      [...new Set(ids.map(canonica))].filter((c) => {
        if (info.get(c)?.estado !== 'ativa') return false;
        const a = atuais.get(c);
        return !a || a.em < desde;
      });
    const pendentes = convites
      .map((c) => ({ c, ids: porRever(c.competenciaIds, c.criadaEm) }))
      .filter((x) => x.ids.length > 0);
    const pedidas = new Set(pendentes.flatMap((x) => x.ids));

    // A primeira área ativa onde cada competência aparece, para "Alterar".
    const catalogo = await lerCatalogo(tx);
    const areaDe = new Map<string, { id: string; nome: string }>();
    for (const a of catalogo.areas)
      for (const g of a.grupos)
        for (const k of g.competencias) if (!areaDe.has(k.id)) areaDe.set(k.id, { id: a.id, nome: a.nome });

    const ids = new Set([...desatualizadas(atuais, info, limite).map((a) => a.canonicaId), ...pedidas]);
    const competencias = [...ids]
      .filter((id) => areaDe.has(id))
      .map((id) => {
        const a = atuais.get(id);
        return {
          competenciaId: id,
          nome: info.get(id)?.nome ?? '?',
          areaCompetenciaId: areaDe.get(id)!.id,
          area: areaDe.get(id)!.nome,
          valor: a?.valor ?? null,
          confirmadaEm: a ? a.em.toISOString() : null,
          desatualizada: a ? a.em < limite : false,
          pedidaEmConvite: pedidas.has(id),
        };
      })
      .sort(
        (x, y) =>
          Number(y.pedidaEmConvite) - Number(x.pedidaEmConvite) ||
          x.area.localeCompare(y.area, 'pt-PT') ||
          x.nome.localeCompare(y.nome, 'pt-PT'),
      );

    return {
      limiarFrescuraMeses: limiar,
      convites: pendentes.map(({ c, ids }) => ({
        tipo: c.tipo as 'convite_proposta' | 'convite_fim_projeto',
        assunto: c.assunto,
        criadaEm: c.criadaEm.toISOString(),
        porRever: ids.length,
      })),
      competencias,
    };
  });
}
