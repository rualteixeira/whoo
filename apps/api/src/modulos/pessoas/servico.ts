import type { ListaPessoasComPapeis, Papel, ResultadoSincronizacao, UtilizadorAtual } from '@whoo/contracts';
import { and, asc, eq } from 'drizzle-orm';
import type pg from 'pg';
import { exigir, pode, type Utilizador } from '../../acesso/permissoes.ts';
import { emTransacao, type Transacao } from '../../bd/contexto.ts';
import { area, configuracaoArea, papelAtribuido, pessoa } from '../../bd/esquema.ts';
import { erros } from '../../erros.ts';
import { autorDe, registarAuditoria, SISTEMA, type Autor } from '../auditoria/servico.ts';
import type { DiretorioPessoas, PessoaDiretorio } from './diretorio.ts';

// ---------------------------------------------------------------- login e utilizador atual

export interface PessoaLogin {
  id: string;
  areaId: string;
  entraOid: string;
  estado: 'ativo' | 'inativo';
}

/** Antes de se conhecer a área: o RLS só deixa ler a linha com o ID Entra do contexto. */
export async function obterPessoaPorEntraOid(tx: Transacao, entraOid: string): Promise<PessoaLogin | null> {
  const [linha] = await tx.bd
    .select({ id: pessoa.id, areaId: pessoa.areaId, entraOid: pessoa.entraOid, estado: pessoa.estado })
    .from(pessoa)
    .where(eq(pessoa.entraOid, entraOid));
  return linha ?? null;
}

export interface UtilizadorCompleto {
  utilizador: Utilizador;
  vista: UtilizadorAtual;
}

/** Carrega o utilizador já com a área definida na transação. Devolve null se estiver inativo. */
export async function carregarUtilizador(
  tx: Transacao,
  pessoaId: string,
): Promise<UtilizadorCompleto | null> {
  const [eu] = await tx.bd
    .select({ p: pessoa, area })
    .from(pessoa)
    .innerJoin(area, eq(area.id, pessoa.areaId))
    .where(eq(pessoa.id, pessoaId));
  if (!eu || eu.p.estado !== 'ativo') return null;

  const papeis = (
    await tx.bd
      .select({ papel: papelAtribuido.papel })
      .from(papelAtribuido)
      .where(eq(papelAtribuido.pessoaId, pessoaId))
  )
    .map((l) => l.papel)
    .sort();
  const [equipa] = await tx.bd
    .select({ id: pessoa.id })
    .from(pessoa)
    .where(and(eq(pessoa.chefiaEntraOid, eu.p.entraOid), eq(pessoa.estado, 'ativo')))
    .limit(1);
  const chefia = eu.p.chefiaEntraOid
    ? ((
        await tx.bd.select({ nome: pessoa.nome }).from(pessoa).where(eq(pessoa.entraOid, eu.p.chefiaEntraOid))
      )[0] ?? null)
    : null;

  const utilizador: Utilizador = {
    pessoaId: eu.p.id,
    areaId: eu.p.areaId,
    entraOid: eu.p.entraOid,
    papeis,
    ehTeamLead: Boolean(equipa),
  };
  return {
    utilizador,
    vista: {
      pessoaId: eu.p.id,
      entraOid: eu.p.entraOid,
      nome: eu.p.nome,
      cargo: eu.p.cargo,
      area: { id: eu.area.id, codigo: eu.area.codigo, nome: eu.area.nome },
      papeis,
      ehTeamLead: utilizador.ehTeamLead,
      chefia: eu.p.chefiaEntraOid ? { entraOid: eu.p.chefiaEntraOid, nome: chefia?.nome ?? null } : null,
    },
  };
}

/** O primeiro admin vem de WHOO_ADMIN_INICIAL_OID (D-09). Fica na auditoria como ação do sistema. */
export async function garantirAdminInicial(tx: Transacao, p: PessoaLogin, adminInicialOid: string | null) {
  if (!adminInicialOid || p.entraOid !== adminInicialOid) return;
  await inserirPapel(tx, p.areaId, p.id, 'gestor_competencias', SISTEMA);
}

// ---------------------------------------------------------------- papéis

async function inserirPapel(tx: Transacao, areaId: string, pessoaId: string, papel: Papel, autor: Autor) {
  const inseridas = await tx.bd
    .insert(papelAtribuido)
    .values({ areaId, pessoaId, papel, atribuidoPor: autor.tipo === 'pessoa' ? autor.pessoaId : null })
    .onConflictDoNothing()
    .returning({ pessoaId: papelAtribuido.pessoaId });
  if (inseridas.length) {
    await registarAuditoria(tx, {
      areaId,
      entidade: 'pessoa',
      entidadeId: pessoaId,
      acao: 'papel.atribuido',
      autor,
      depois: { papel },
    });
  }
  return inseridas.length > 0;
}

export async function listarPessoasComPapeis(pool: pg.Pool, u: Utilizador): Promise<ListaPessoasComPapeis> {
  exigir(pode.gerirPapeis(u));
  return emTransacao(pool, { areaId: u.areaId, entraOid: u.entraOid }, async (tx) => {
    const pessoas = await tx.bd.select().from(pessoa).orderBy(asc(pessoa.nome));
    const papeis = await tx.bd.select().from(papelAtribuido);
    const porPessoa = new Map<string, Papel[]>();
    for (const l of papeis) porPessoa.set(l.pessoaId, [...(porPessoa.get(l.pessoaId) ?? []), l.papel]);
    return {
      pessoas: pessoas.map((p) => ({
        id: p.id,
        entraOid: p.entraOid,
        nome: p.nome,
        cargo: p.cargo,
        estado: p.estado,
        papeis: (porPessoa.get(p.id) ?? []).sort(),
      })),
    };
  });
}

export async function atribuirPapel(
  pool: pg.Pool,
  u: Utilizador,
  pessoaId: string,
  papel: Papel,
): Promise<void> {
  exigir(pode.gerirPapeis(u));
  await emTransacao(pool, { areaId: u.areaId, entraOid: u.entraOid }, async (tx) => {
    const [alvo] = await tx.bd.select({ estado: pessoa.estado }).from(pessoa).where(eq(pessoa.id, pessoaId));
    if (!alvo) throw erros.naoEncontrado('Pessoa não encontrada.');
    if (alvo.estado !== 'ativo') throw erros.conflito('Não se atribuem papéis a pessoas inativas.');
    await inserirPapel(tx, u.areaId, pessoaId, papel, autorDe(u));
  });
}

export async function retirarPapel(
  pool: pg.Pool,
  u: Utilizador,
  pessoaId: string,
  papel: Papel,
): Promise<void> {
  exigir(pode.gerirPapeis(u));
  if (pessoaId === u.pessoaId && papel === 'gestor_competencias') {
    throw erros.conflito('Não podes retirar a ti próprio o papel de admin.');
  }
  await emTransacao(pool, { areaId: u.areaId, entraOid: u.entraOid }, async (tx) => {
    const removidas = await tx.bd
      .delete(papelAtribuido)
      .where(and(eq(papelAtribuido.pessoaId, pessoaId), eq(papelAtribuido.papel, papel)))
      .returning({ pessoaId: papelAtribuido.pessoaId });
    if (removidas.length) {
      await registarAuditoria(tx, {
        areaId: u.areaId,
        entidade: 'pessoa',
        entidadeId: pessoaId,
        acao: 'papel.retirado',
        autor: autorDe(u),
        antes: { papel },
      });
    }
  });
}

/** Para a carga de dados fictícios e, mais tarde, para a carga inicial: atribuído pelo sistema. */
export async function atribuirPapeisPeloSistema(
  pool: pg.Pool,
  areaId: string,
  papeisPorOid: ReadonlyMap<string, readonly Papel[]>,
): Promise<void> {
  await emTransacao(pool, { areaId }, async (tx) => {
    for (const [oid, papeis] of papeisPorOid) {
      const [p] = await tx.bd.select({ id: pessoa.id }).from(pessoa).where(eq(pessoa.entraOid, oid));
      if (!p) continue;
      for (const papel of papeis) await inserirPapel(tx, areaId, p.id, papel, SISTEMA);
    }
  });
}

// ---------------------------------------------------------------- sincronização com o Entra ID

/** Verifica a lista do diretório: IDs únicos e uma só chefia por pessoa, diferente da própria. */
export function validarListaDiretorio(lista: readonly PessoaDiretorio[]): void {
  const vistos = new Set<string>();
  for (const p of lista) {
    if (vistos.has(p.entraOid)) throw new Error('O diretório devolveu a mesma pessoa duas vezes.');
    vistos.add(p.entraOid);
    if (p.chefiaEntraOid === p.entraOid)
      throw new Error('O diretório devolveu uma pessoa como chefia de si própria.');
  }
}

export async function lerResponsavelDaArea(pool: pg.Pool, areaId: string): Promise<string> {
  return emTransacao(pool, { areaId }, async (tx) => {
    const [cfg] = await tx.bd.select().from(configuracaoArea);
    if (!cfg) throw new Error('A área não tem configuração (responsável).');
    return cfg.responsavelEntraOid;
  });
}

const CAMPOS_SINCRONIZADOS = ['nome', 'email', 'cargo', 'chefiaEntraOid', 'estado'] as const;

/**
 * Aplica a lista do diretório à área numa só transação, com auditoria de cada mudança.
 * Quem já não aparece passa a inativo (D-14). A chave é o ID Entra, não o email (regra 13).
 */
export async function aplicarSincronizacao(
  pool: pg.Pool,
  areaId: string,
  lista: readonly PessoaDiretorio[],
  agora = new Date(),
): Promise<ResultadoSincronizacao> {
  validarListaDiretorio(lista);
  return emTransacao(pool, { areaId }, async (tx) => {
    const existentes = new Map((await tx.bd.select().from(pessoa)).map((p) => [p.entraOid, p]));
    let criadas = 0;
    let atualizadas = 0;
    let inativadas = 0;

    for (const d of lista) {
      const novo = {
        nome: d.nome,
        email: d.email,
        cargo: d.cargo,
        chefiaEntraOid: d.chefiaEntraOid,
        estado: d.ativo ? ('ativo' as const) : ('inativo' as const),
      };
      const atual = existentes.get(d.entraOid);
      existentes.delete(d.entraOid);
      if (!atual) {
        const [criada] = await tx.bd
          .insert(pessoa)
          .values({ areaId, entraOid: d.entraOid, ...novo, sincronizadoEm: agora })
          .returning({ id: pessoa.id });
        await registarAuditoria(tx, {
          areaId,
          entidade: 'pessoa',
          entidadeId: criada!.id,
          acao: 'pessoa.criada',
          autor: SISTEMA,
          depois: novo,
        });
        criadas++;
        continue;
      }
      const mudados = CAMPOS_SINCRONIZADOS.filter((c) => atual[c] !== novo[c]);
      await tx.bd
        .update(pessoa)
        .set({ ...novo, sincronizadoEm: agora })
        .where(eq(pessoa.id, atual.id));
      if (mudados.length) {
        await registarAuditoria(tx, {
          areaId,
          entidade: 'pessoa',
          entidadeId: atual.id,
          acao: 'pessoa.atualizada',
          autor: SISTEMA,
          antes: Object.fromEntries(mudados.map((c) => [c, atual[c]])),
          depois: Object.fromEntries(mudados.map((c) => [c, novo[c]])),
        });
        atualizadas++;
      }
    }

    for (const saiu of existentes.values()) {
      if (saiu.estado === 'inativo') continue;
      await tx.bd.update(pessoa).set({ estado: 'inativo' }).where(eq(pessoa.id, saiu.id));
      await registarAuditoria(tx, {
        areaId,
        entidade: 'pessoa',
        entidadeId: saiu.id,
        acao: 'pessoa.inativada',
        autor: SISTEMA,
        antes: { estado: 'ativo' },
        depois: { estado: 'inativo', motivo: 'fora da hierarquia da área' },
      });
      inativadas++;
    }
    return { criadas, atualizadas, inativadas, terminadaEm: agora.toISOString() };
  });
}

export async function sincronizarArea(
  pool: pg.Pool,
  diretorio: DiretorioPessoas,
  areaId: string,
): Promise<ResultadoSincronizacao> {
  // O diretório é lido fora da transação, para não a manter aberta durante as chamadas ao Graph.
  const responsavel = await lerResponsavelDaArea(pool, areaId);
  const lista = await diretorio.listarAbaixoDe(responsavel);
  if (lista.length === 0) {
    // Proteção: um diretório vazio (erro de permissões, responsável errado) não inativa a área toda.
    throw new Error('O diretório não devolveu ninguém para o responsável da área. Sincronização cancelada.');
  }
  return aplicarSincronizacao(pool, areaId, lista);
}

export async function sincronizarAPedido(
  pool: pg.Pool,
  diretorio: DiretorioPessoas,
  u: Utilizador,
): Promise<ResultadoSincronizacao> {
  exigir(pode.sincronizarPessoas(u));
  return sincronizarArea(pool, diretorio, u.areaId);
}

export async function listarAreas(pool: pg.Pool): Promise<{ id: string; codigo: string }[]> {
  return emTransacao(pool, {}, (tx) => tx.bd.select({ id: area.id, codigo: area.codigo }).from(area));
}

/** Limiar de frescura da área atual, em meses (D-04, RF17). */
export async function limiarFrescuraMeses(tx: Transacao): Promise<number> {
  const [cfg] = await tx.bd.select({ meses: configuracaoArea.limiarFrescuraMeses }).from(configuracaoArea);
  return cfg?.meses ?? 3;
}

/**
 * RF03: as pessoas da área atual pelo email, em minúsculas, para ligar as respostas dos
 * formulários ao ID Entra no momento da carga. O email não é chave (regra 13): só serve aqui.
 */
export async function pessoasPorEmail(
  tx: Transacao,
): Promise<Map<string, { id: string; estado: 'ativo' | 'inativo' }>> {
  const linhas = await tx.bd
    .select({ id: pessoa.id, email: pessoa.email, estado: pessoa.estado })
    .from(pessoa);
  const r = new Map<string, { id: string; estado: 'ativo' | 'inativo' }>();
  for (const l of linhas) if (l.email) r.set(l.email.trim().toLowerCase(), { id: l.id, estado: l.estado });
  return r;
}
