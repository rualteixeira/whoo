// Pedidos de recursos, candidatos e atribuições (RF11 a RF16). Regras: regra 10 do AGENTS.md,
// D-07 (transições), D-08 e D-35 (quem decide), D-03 (atribuir não muda a disponibilidade).
import {
  DECISOES_POSSIVEIS,
  estadoFinal,
  PesquisaPedido,
  type CompetenciaPedida,
  type CriarPedidoNormalizado,
  type DetalhePedido,
  type EstadoAtribuicao,
  type EstadoPedido,
  type FiltroPedidos,
  type ListaPedidos,
  type Minimo,
  type ResultadoPesquisa,
  type ResumoPedido,
} from '@whoo/contracts';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { exigir, pode, type Utilizador } from '../../acesso/permissoes.ts';
import { emTransacao, type Transacao } from '../../bd/contexto.ts';
import { atribuicao, pedido, pedidoCompetencia, pedidoEvento } from '../../bd/esquema.ts';
import { erros } from '../../erros.ts';
import { autorDe, registarAuditoria } from '../auditoria/servico.ts';
import { infoCompetencias, type InfoCompetencia } from '../catalogo/servico.ts';
import { agendarConviteProposta } from '../notificacoes/agendar.ts';
import { pesquisar } from '../pesquisa/servico.ts';
import { lerHierarquia, type Hierarquia } from '../pessoas/hierarquia.ts';

const contexto = (u: Utilizador) => ({ areaId: u.areaId, entraOid: u.entraOid });

type LinhaPedido = typeof pedido.$inferSelect;
type LinhaCompetencia = typeof pedidoCompetencia.$inferSelect;
type LinhaAtribuicao = typeof atribuicao.$inferSelect;

const ref = (h: Hierarquia, pessoaId: string) => ({
  pessoaId,
  nome: h.porId(pessoaId)?.nome ?? 'Pessoa desconhecida',
});

const titulo = (p: Pick<LinhaPedido, 'cliente' | 'oportunidade'>) =>
  [p.cliente, p.oportunidade].filter(Boolean).join(' · ');

const minimoDe = (l: LinhaCompetencia): Minimo =>
  l.cefrMinimo ? { tipo: 'cefr', cefr: l.cefrMinimo } : { tipo: 'nivel', nivel: l.nivelMinimo ?? 0 };

function condicoesDe(linhas: LinhaCompetencia[], info: Map<string, InfoCompetencia>) {
  const porCondicao = new Map<number, CompetenciaPedida[]>();
  for (const l of [...linhas].sort((a, b) => a.condicao - b.condicao)) {
    porCondicao.set(l.condicao, [
      ...(porCondicao.get(l.condicao) ?? []),
      { competenciaId: l.competenciaId, nome: info.get(l.competenciaId)?.nome ?? '?', minimo: minimoDe(l) },
    ]);
  }
  return [...porCondicao.values()].map((alternativas) => ({ alternativas }));
}

function resumo(
  p: LinhaPedido,
  competencias: LinhaCompetencia[],
  atribuicoes: LinhaAtribuicao[],
  h: Hierarquia,
  info: Map<string, InfoCompetencia>,
): ResumoPedido {
  return {
    id: p.id,
    cliente: p.cliente,
    oportunidade: p.oportunidade,
    estado: p.estado,
    quantidade: p.quantidade,
    atribuidos: atribuicoes.filter((a) => a.estado === 'atribuido').length,
    emAvaliacao: atribuicoes.filter((a) => a.estado === 'proposto' || a.estado === 'aceite').length,
    dataInicio: p.dataInicio,
    duracaoMeses: p.duracaoMeses,
    requisitante: ref(h, p.requisitanteId),
    criadoEm: p.criadoEm.toISOString(),
    fechadoEm: p.fechadoEm ? p.fechadoEm.toISOString() : null,
    condicoes: condicoesDe(competencias, info),
  };
}

function agrupar<T extends { pedidoId: string }>(linhas: T[]) {
  const r = new Map<string, T[]>();
  for (const l of linhas) r.set(l.pedidoId, [...(r.get(l.pedidoId) ?? []), l]);
  return r;
}

/** Lê o pedido e bloqueia-o até ao fim da transação: as decisões sobre ele ficam em fila. */
async function pedidoParaAlterar(tx: Transacao, id: string): Promise<LinhaPedido> {
  const [p] = await tx.bd.select().from(pedido).where(eq(pedido.id, id)).for('update');
  if (!p) throw erros.naoEncontrado('Pedido não encontrado.');
  return p;
}

function exigirAtivo(p: LinhaPedido) {
  if (estadoFinal(p.estado))
    throw erros.conflito('O pedido já está fechado. Para voltar a tentar, cria um pedido novo.');
}

async function registarEvento(
  tx: Transacao,
  u: Utilizador,
  pedidoId: string,
  e: {
    tipo: 'criado' | 'estado' | 'proposta' | 'decisao';
    de?: string;
    para?: string;
    pessoaId?: string;
    motivo?: string;
  },
) {
  await tx.bd.insert(pedidoEvento).values({
    areaId: u.areaId,
    pedidoId,
    tipo: e.tipo,
    de: e.de ?? null,
    para: e.para ?? null,
    pessoaId: e.pessoaId ?? null,
    motivo: e.motivo ?? null,
    autorPessoaId: u.pessoaId,
  });
}

/** Muda o estado do pedido, com histórico (RF14) e auditoria (regra 11), na mesma transação. */
async function mudarEstado(
  tx: Transacao,
  u: Utilizador,
  p: LinhaPedido,
  para: EstadoPedido,
  motivo?: string,
): Promise<void> {
  const final = estadoFinal(para);
  await tx.bd
    .update(pedido)
    .set({ estado: para, motivoFecho: motivo ?? null, fechadoEm: final ? new Date() : null })
    .where(eq(pedido.id, p.id));
  await registarEvento(tx, u, p.id, { tipo: 'estado', de: p.estado, para, ...(motivo && { motivo }) });
  await registarAuditoria(tx, {
    areaId: u.areaId,
    entidade: 'pedido',
    entidadeId: p.id,
    acao: 'pedido.estado',
    autor: autorDe(u),
    antes: { estado: p.estado },
    depois: { estado: para, ...(motivo && { motivo }) },
  });
}

// ================================================================ criar (RF11)

export function criarPedido(
  pool: pg.Pool,
  u: Utilizador,
  dados: CriarPedidoNormalizado,
): Promise<{ id: string }> {
  exigir(pode.criarPedido(u), 'Só requisitantes e gestores de recursos criam pedidos.');
  return emTransacao(pool, contexto(u), async (tx) => {
    const info = await infoCompetencias(tx);
    // O perfil pretendido guarda-se sempre com a competência canónica (RF06, RF26).
    const linhas = dados.condicoes.flatMap((c, condicao) => {
      const vistas = new Set<string>();
      return c.alternativas.flatMap((a) => {
        const i = info.get(a.competenciaId);
        if (!i) throw erros.pedidoInvalido('Há uma competência desconhecida no perfil pretendido.');
        const canonica = info.get(i.canonicaId)!;
        if (canonica.estado !== 'ativa')
          throw erros.pedidoInvalido(`A competência ${canonica.nome} foi descontinuada.`);
        if ((canonica.tipoEscala === 'cefr') !== (a.minimo.tipo === 'cefr'))
          throw erros.pedidoInvalido('Os idiomas usam A1 a C2; as outras competências, 0 a 4.');
        if (vistas.has(canonica.id)) return [];
        vistas.add(canonica.id);
        return [
          {
            areaId: u.areaId,
            condicao,
            competenciaId: canonica.id,
            nivelMinimo: a.minimo.tipo === 'nivel' ? a.minimo.nivel : null,
            cefrMinimo: a.minimo.tipo === 'cefr' ? a.minimo.cefr : null,
          },
        ];
      });
    });

    const [novo] = await tx.bd
      .insert(pedido)
      .values({
        areaId: u.areaId,
        cliente: dados.cliente,
        oportunidade: dados.oportunidade,
        descricao: dados.descricao,
        quantidade: dados.quantidade,
        dataInicio: dados.dataInicio,
        duracaoMeses: dados.duracaoMeses,
        estado: 'aberto',
        requisitanteId: u.pessoaId,
      })
      .returning({ id: pedido.id });
    const id = novo!.id;
    await tx.bd.insert(pedidoCompetencia).values(linhas.map((l) => ({ ...l, pedidoId: id })));
    await registarEvento(tx, u, id, { tipo: 'criado', para: 'aberto' });
    await registarAuditoria(tx, {
      areaId: u.areaId,
      entidade: 'pedido',
      entidadeId: id,
      acao: 'pedido.criado',
      autor: autorDe(u),
      depois: { quantidade: dados.quantidade, dataInicio: dados.dataInicio, competencias: linhas.length },
    });
    return { id };
  });
}

// ================================================================ lista (RF16)

const dia = (d: Date) => d.toISOString().slice(0, 10);

export function listarPedidos(pool: pg.Pool, u: Utilizador, f: FiltroPedidos): Promise<ListaPedidos> {
  exigir(pode.verPedidos(u), 'Só requisitantes, gestores de recursos e admins veem os pedidos.');
  return emTransacao(pool, contexto(u), async (tx) => {
    const h = await lerHierarquia(tx);
    const info = await infoCompetencias(tx);
    const todos = await tx.bd.select().from(pedido).orderBy(asc(pedido.criadoEm));
    const ids = todos.map((p) => p.id);
    const comp = agrupar(
      ids.length
        ? await tx.bd.select().from(pedidoCompetencia).where(inArray(pedidoCompetencia.pedidoId, ids))
        : [],
    );
    const atrib = agrupar(
      ids.length ? await tx.bd.select().from(atribuicao).where(inArray(atribuicao.pedidoId, ids)) : [],
    );

    // Os filtros, menos o do estado: as contagens por estado usam-nos (o percurso também filtra).
    const filtrados = todos.filter(
      (p) =>
        (!f.requisitanteId || p.requisitanteId === f.requisitanteId) &&
        (!f.de || dia(p.criadoEm) >= f.de) &&
        (!f.ate || dia(p.criadoEm) <= f.ate) &&
        (!f.atribuidoId ||
          (atrib.get(p.id) ?? []).some((a) => a.pessoaId === f.atribuidoId && a.estado === 'atribuido')),
    );
    const porEstado: Record<EstadoPedido, number> = {
      aberto: 0,
      em_avaliacao: 0,
      satisfeito: 0,
      fechado_sem_satisfacao: 0,
    };
    for (const p of filtrados) porEstado[p.estado]++;

    const unicos = (pessoaIds: string[]) =>
      [...new Set(pessoaIds)].map((id) => ref(h, id)).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-PT'));

    return {
      pedidos: filtrados
        .filter((p) => !f.estado || p.estado === f.estado)
        .reverse()
        .map((p) => resumo(p, comp.get(p.id) ?? [], atrib.get(p.id) ?? [], h, info)),
      porEstado,
      requisitantes: unicos(todos.map((p) => p.requisitanteId)),
      atribuidos: unicos(
        [...atrib.values()]
          .flat()
          .filter((a) => a.estado === 'atribuido')
          .map((a) => a.pessoaId),
      ),
      podeCriar: pode.criarPedido(u),
    };
  });
}

// ================================================================ detalhe (RF13, RF14)

export function obterPedido(pool: pg.Pool, u: Utilizador, id: string): Promise<DetalhePedido> {
  exigir(pode.verPedidos(u), 'Só requisitantes, gestores de recursos e admins veem os pedidos.');
  return emTransacao(pool, contexto(u), async (tx) => {
    const [p] = await tx.bd.select().from(pedido).where(eq(pedido.id, id));
    if (!p) throw erros.naoEncontrado('Pedido não encontrado.');
    const h = await lerHierarquia(tx);
    const info = await infoCompetencias(tx);
    const comp = await tx.bd.select().from(pedidoCompetencia).where(eq(pedidoCompetencia.pedidoId, id));
    const atrib = await tx.bd
      .select()
      .from(atribuicao)
      .where(eq(atribuicao.pedidoId, id))
      .orderBy(asc(atribuicao.propostaEm));
    const eventos = await tx.bd
      .select()
      .from(pedidoEvento)
      .where(eq(pedidoEvento.pedidoId, id))
      .orderBy(asc(pedidoEvento.seq));
    const ativo = !estadoFinal(p.estado);
    return {
      ...resumo(p, comp, atrib, h, info),
      descricao: p.descricao,
      motivoFecho: p.motivoFecho,
      atribuicoes: atrib.map((a) => ({
        id: a.id,
        pessoa: ref(h, a.pessoaId),
        estado: a.estado,
        propostaPor: ref(h, a.propostaPor),
        propostaEm: a.propostaEm.toISOString(),
        decididaPor: a.decididaPor ? ref(h, a.decididaPor) : null,
        decididaEm: a.decididaEm ? a.decididaEm.toISOString() : null,
      })),
      historico: eventos.map((e) => ({
        tipo: e.tipo,
        de: e.de,
        para: e.para,
        pessoa: e.pessoaId ? ref(h, e.pessoaId) : null,
        motivo: e.motivo,
        autor: ref(h, e.autorPessoaId),
        em: e.em.toISOString(),
      })),
      pode: {
        propor: ativo && pode.proporParaPedido(u),
        decidir: ativo && pode.decidirAtribuicao(u),
        passarAEmAvaliacao: p.estado === 'aberto' && pode.gerirEstadoPedido(u),
        fechar: ativo && pode.gerirEstadoPedido(u),
      },
    };
  });
}

// ================================================================ candidatos sugeridos (RF12)

/**
 * A mesma pesquisa do RF07, com o perfil pretendido do pedido. Com `soDisponiveis`, só quem
 * está livre na data de início (D-34).
 */
export async function sugerirCandidatos(
  pool: pg.Pool,
  u: Utilizador,
  id: string,
  soDisponiveis: boolean,
): Promise<ResultadoPesquisa> {
  exigir(pode.proporParaPedido(u), 'Só requisitantes e gestores de recursos propõem candidatos.');
  const { condicoes, dataInicio } = await emTransacao(pool, contexto(u), async (tx) => {
    const [p] = await tx.bd.select().from(pedido).where(eq(pedido.id, id));
    if (!p) throw erros.naoEncontrado('Pedido não encontrado.');
    const comp = await tx.bd.select().from(pedidoCompetencia).where(eq(pedidoCompetencia.pedidoId, id));
    return { condicoes: condicoesDe(comp, new Map()), dataInicio: p.dataInicio };
  });
  return pesquisar(
    pool,
    u,
    PesquisaPedido.parse({
      condicoes: condicoes.map((c) => ({
        alternativas: c.alternativas.map((a) => ({ competenciaId: a.competenciaId, minimo: a.minimo })),
      })),
      disponivelAte: soDisponiveis ? dataInicio : null,
    }),
  );
}

// ================================================================ propor e decidir (RF13)

export function propor(pool: pg.Pool, u: Utilizador, id: string, pessoaId: string): Promise<void> {
  exigir(pode.proporParaPedido(u), 'Só requisitantes e gestores de recursos propõem candidatos.');
  return emTransacao(pool, contexto(u), async (tx) => {
    const p = await pedidoParaAlterar(tx, id);
    exigirAtivo(p);
    const h = await lerHierarquia(tx);
    if (!h.alvo(pessoaId)) throw erros.naoEncontrado('Pessoa não encontrada ou inativa.');
    const [ja] = await tx.bd
      .select({ id: atribuicao.id })
      .from(atribuicao)
      .where(and(eq(atribuicao.pedidoId, id), eq(atribuicao.pessoaId, pessoaId)));
    if (ja) throw erros.conflito(`${h.porId(pessoaId)!.nome} já foi proposta para este pedido.`);

    const [nova] = await tx.bd
      .insert(atribuicao)
      .values({ areaId: u.areaId, pedidoId: id, pessoaId, estado: 'proposto', propostaPor: u.pessoaId })
      .returning({ id: atribuicao.id });
    await registarEvento(tx, u, id, { tipo: 'proposta', para: 'proposto', pessoaId });
    await registarAuditoria(tx, {
      areaId: u.areaId,
      entidade: 'atribuicao',
      entidadeId: nova!.id,
      acao: 'atribuicao.proposta',
      autor: autorDe(u),
      depois: { pedidoId: id, pessoaId, estado: 'proposto' },
    });
    // RF18: convite para rever as competências pedidas, na mesma transação.
    const info = await infoCompetencias(tx);
    const comp = await tx.bd.select().from(pedidoCompetencia).where(eq(pedidoCompetencia.pedidoId, id));
    await agendarConviteProposta(tx, {
      areaId: u.areaId,
      atribuicaoId: nova!.id,
      pessoaId,
      tituloPedido: titulo(p),
      competencias: comp.map((c) => ({ id: c.competenciaId, nome: info.get(c.competenciaId)?.nome ?? '?' })),
    });
    // D-07: a primeira proposta passa o pedido a "em avaliação".
    if (p.estado === 'aberto') await mudarEstado(tx, u, p, 'em_avaliacao');
  });
}

export function decidir(
  pool: pg.Pool,
  u: Utilizador,
  id: string,
  atribuicaoId: string,
  para: Exclude<EstadoAtribuicao, 'proposto'>,
): Promise<void> {
  exigir(pode.decidirAtribuicao(u), 'Só o gestor de recursos aceita, rejeita ou atribui.');
  return emTransacao(pool, contexto(u), async (tx) => {
    const p = await pedidoParaAlterar(tx, id);
    exigirAtivo(p);
    const todas = await tx.bd.select().from(atribuicao).where(eq(atribuicao.pedidoId, id));
    const a = todas.find((x) => x.id === atribuicaoId);
    if (!a) throw erros.naoEncontrado('Candidato não encontrado neste pedido.');
    if (!DECISOES_POSSIVEIS[a.estado].includes(para))
      throw erros.conflito('Esta decisão já não é possível para este candidato.');
    const atribuidos = todas.filter((x) => x.estado === 'atribuido').length;
    if (para === 'atribuido' && atribuidos >= p.quantidade)
      throw erros.conflito('Todas as vagas deste pedido já estão atribuídas.');

    await tx.bd
      .update(atribuicao)
      .set({ estado: para, decididaPor: u.pessoaId, decididaEm: new Date() })
      .where(eq(atribuicao.id, a.id));
    await registarEvento(tx, u, id, { tipo: 'decisao', de: a.estado, para, pessoaId: a.pessoaId });
    await registarAuditoria(tx, {
      areaId: u.areaId,
      entidade: 'atribuicao',
      entidadeId: a.id,
      acao: 'atribuicao.decisao',
      autor: autorDe(u),
      antes: { estado: a.estado },
      depois: { estado: para },
    });
    // Regra 10: só fica satisfeito quando todas as vagas estão atribuídas.
    if (para === 'atribuido' && atribuidos + 1 === p.quantidade) await mudarEstado(tx, u, p, 'satisfeito');
  });
}

// ================================================================ estados à mão (RF14, RF15)

export function passarAEmAvaliacao(pool: pg.Pool, u: Utilizador, id: string): Promise<void> {
  exigir(pode.gerirEstadoPedido(u), 'Só o gestor de recursos muda o estado de um pedido.');
  return emTransacao(pool, contexto(u), async (tx) => {
    const p = await pedidoParaAlterar(tx, id);
    if (p.estado !== 'aberto') throw erros.conflito('Só um pedido aberto passa a em avaliação.');
    await mudarEstado(tx, u, p, 'em_avaliacao');
  });
}

export function fecharSemSatisfacao(pool: pg.Pool, u: Utilizador, id: string, motivo: string): Promise<void> {
  exigir(pode.gerirEstadoPedido(u), 'Só o gestor de recursos fecha pedidos.');
  return emTransacao(pool, contexto(u), async (tx) => {
    const p = await pedidoParaAlterar(tx, id);
    exigirAtivo(p);
    await mudarEstado(tx, u, p, 'fechado_sem_satisfacao', motivo);
  });
}

// ================================================================ fim de projeto (RF18)

export interface ProjetoTerminado {
  pedidoId: string;
  titulo: string;
  fim: string;
  pessoaIds: string[];
  competencias: { id: string; nome: string }[];
}

/** Soma meses a uma data AAAA-MM-DD. */
export function somarMeses(data: string, meses: number): string {
  const [a, m, d] = data.split('-').map(Number) as [number, number, number];
  const r = new Date(Date.UTC(a, m - 1 + meses, d));
  // 31 de janeiro + 1 mês dá o último dia de fevereiro, não 3 de março.
  if (r.getUTCDate() !== d) r.setUTCDate(0);
  return r.toISOString().slice(0, 10);
}

/**
 * D-38: o projeto de um pedido satisfeito termina no início mais a duração. Devolve os que
 * terminaram entre `de` e `ate` (inclusive), com as pessoas atribuídas.
 */
export async function projetosTerminados(
  tx: Transacao,
  de: string,
  ate: string,
): Promise<ProjetoTerminado[]> {
  const satisfeitos = await tx.bd.select().from(pedido).where(eq(pedido.estado, 'satisfeito'));
  const terminados = satisfeitos
    .map((p) => ({ p, fim: somarMeses(p.dataInicio, p.duracaoMeses) }))
    .filter((x) => x.fim >= de && x.fim <= ate);
  if (!terminados.length) return [];
  const ids = terminados.map((x) => x.p.id);
  const info = await infoCompetencias(tx);
  const comp = agrupar(
    await tx.bd.select().from(pedidoCompetencia).where(inArray(pedidoCompetencia.pedidoId, ids)),
  );
  const atrib = agrupar(
    await tx.bd
      .select()
      .from(atribuicao)
      .where(and(inArray(atribuicao.pedidoId, ids), eq(atribuicao.estado, 'atribuido'))),
  );
  return terminados.map(({ p, fim }) => ({
    pedidoId: p.id,
    titulo: titulo(p),
    fim,
    pessoaIds: (atrib.get(p.id) ?? []).map((a) => a.pessoaId),
    competencias: (comp.get(p.id) ?? []).map((c) => ({
      id: c.competenciaId,
      nome: info.get(c.competenciaId)?.nome ?? '?',
    })),
  }));
}
