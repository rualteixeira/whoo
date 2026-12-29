import type {
  AlterarAreaPedido,
  AlterarCompetenciaPedido,
  AreaCompetencia,
  Catalogo,
  CompetenciaNoGrupo,
  CriarAreaPedido,
  CriarCompetenciaPedido,
  CriarGrupoPedido,
  TipoEscala,
} from '@whoo/contracts';
import { and, asc, eq, inArray, max, sql } from 'drizzle-orm';
import type pg from 'pg';
import { exigir, pode, type Utilizador } from '../../acesso/permissoes.ts';
import { emTransacao, type Transacao } from '../../bd/contexto.ts';
import {
  areaCompetencia,
  competencia,
  competenciaContexto,
  escala,
  escalaValor,
  especialidade,
  funcao,
  grupo,
  tipoCompetencia,
} from '../../bd/esquema.ts';
import { erros } from '../../erros.ts';
import { autorDe, registarAuditoria, type Autor } from '../auditoria/servico.ts';

const contexto = (u: Utilizador) => ({ areaId: u.areaId, entraOid: u.entraOid });

// ================================================================ leitura

/**
 * O catálogo da área atual. Sem `incluirInativos`, só o que entra no questionário:
 * áreas, grupos e competências ativos (RF27).
 */
export async function lerCatalogo(tx: Transacao, incluirInativos = false): Promise<Catalogo> {
  const areas = await tx.bd.select().from(areaCompetencia).orderBy(asc(areaCompetencia.ordem));
  const grupos = await tx.bd.select().from(grupo).orderBy(asc(grupo.ordem));
  const contextos = await tx.bd
    .select({
      grupoId: competenciaContexto.grupoId,
      ordem: competenciaContexto.ordem,
      c: competencia,
      tipoEscala: escala.tipo,
    })
    .from(competenciaContexto)
    .innerJoin(competencia, eq(competencia.id, competenciaContexto.competenciaId))
    .innerJoin(escala, eq(escala.id, competencia.escalaId))
    .orderBy(asc(competenciaContexto.ordem), asc(competencia.nome));

  const areaAtiva = new Map(areas.map((a) => [a.id, a.estado === 'ativa']));
  const grupoAtivo = new Map(
    grupos.map((g) => [g.id, g.estado === 'ativa' && areaAtiva.get(g.areaCompetenciaId)]),
  );
  const areaDoGrupo = new Map(grupos.map((g) => [g.id, g.areaCompetenciaId]));

  // RF26: uma competência em várias áreas conta-se uma vez; aqui diz-se em quantas aparece.
  const areasPorCompetencia = new Map<string, Set<string>>();
  for (const x of contextos) {
    if (!grupoAtivo.get(x.grupoId)) continue;
    const s = areasPorCompetencia.get(x.c.id) ?? new Set<string>();
    s.add(areaDoGrupo.get(x.grupoId)!);
    areasPorCompetencia.set(x.c.id, s);
  }

  const porGrupo = new Map<string, CompetenciaNoGrupo[]>();
  for (const x of contextos) {
    if (!incluirInativos && x.c.estado !== 'ativa') continue;
    const lista = porGrupo.get(x.grupoId) ?? [];
    lista.push({
      id: x.c.id,
      nome: x.c.nome,
      tipo: x.c.tipo,
      escalaId: x.c.escalaId,
      tipoEscala: x.tipoEscala,
      estado: x.c.estado,
      numeroAreas: Math.max(1, areasPorCompetencia.get(x.c.id)?.size ?? 1),
    });
    porGrupo.set(x.grupoId, lista);
  }

  const resultadoAreas: AreaCompetencia[] = areas
    .filter((a) => incluirInativos || a.estado === 'ativa')
    .map((a) => ({
      id: a.id,
      codigo: a.codigo,
      nome: a.nome,
      formulario: a.formulario,
      ordem: a.ordem,
      temFiltro: a.temFiltro,
      estado: a.estado,
      fundidaEm: a.fundidaEm,
      grupos: grupos
        .filter((g) => g.areaCompetenciaId === a.id && (incluirInativos || g.estado === 'ativa'))
        .map((g) => ({
          id: g.id,
          nome: g.nome,
          ordem: g.ordem,
          estado: g.estado,
          competencias: porGrupo.get(g.id) ?? [],
        })),
    }));

  const escalas = await tx.bd.select().from(escala).orderBy(asc(escala.codigo));
  const valores = await tx.bd.select().from(escalaValor).orderBy(asc(escalaValor.ordem));
  const tipos = await tx.bd.select().from(tipoCompetencia).orderBy(asc(tipoCompetencia.ordem));
  const funcoes = await tx.bd.select().from(funcao).orderBy(asc(funcao.ordem));
  const especialidades = await tx.bd.select().from(especialidade).orderBy(asc(especialidade.ordem));
  const ativoOuTudo = <T extends { estado: string }>(l: T[]) =>
    incluirInativos ? l : l.filter((x) => x.estado === 'ativa');

  return {
    areas: resultadoAreas,
    escalas: escalas.map((e) => ({
      id: e.id,
      codigo: e.codigo,
      nome: e.nome,
      tipo: e.tipo,
      valores: valores
        .filter((v) => v.escalaId === e.id)
        .map((v) => ({ valor: v.valor, nome: v.nome, descricao: v.descricao })),
    })),
    tipos: tipos.map((t) => ({ codigo: t.codigo, nome: t.nome })),
    funcoes: ativoOuTudo(funcoes).map((f) => ({
      id: f.id,
      nome: f.nome,
      estado: f.estado,
      podeSerAtual: f.podeSerAtual,
    })),
    especialidades: ativoOuTudo(especialidades).map((e) => ({ id: e.id, nome: e.nome, estado: e.estado })),
  };
}

export async function obterCatalogo(pool: pg.Pool, u: Utilizador, incluirInativos: boolean) {
  if (incluirInativos) exigir(pode.gerirCatalogo(u));
  return emTransacao(pool, contexto(u), (tx) => lerCatalogo(tx, incluirInativos));
}

// ================================================================ serviços para outros módulos

export interface ItemQuestionario {
  competenciaId: string;
  tipoEscala: TipoEscala;
}

export interface EstruturaArea {
  id: string;
  temFiltro: boolean;
  /** Competências ativas da área, sem repetidas (RF26). */
  itens: ItemQuestionario[];
}

/** O que o questionário de uma área pede neste momento. Null se a área não existe ou não está ativa. */
export async function estruturaArea(tx: Transacao, areaCompetenciaId: string): Promise<EstruturaArea | null> {
  const [a] = await tx.bd
    .select()
    .from(areaCompetencia)
    .where(and(eq(areaCompetencia.id, areaCompetenciaId), eq(areaCompetencia.estado, 'ativa')));
  if (!a) return null;
  const linhas = await tx.bd
    .selectDistinct({ competenciaId: competencia.id, tipoEscala: escala.tipo })
    .from(competenciaContexto)
    .innerJoin(grupo, eq(grupo.id, competenciaContexto.grupoId))
    .innerJoin(competencia, eq(competencia.id, competenciaContexto.competenciaId))
    .innerJoin(escala, eq(escala.id, competencia.escalaId))
    .where(
      and(eq(grupo.areaCompetenciaId, a.id), eq(grupo.estado, 'ativa'), eq(competencia.estado, 'ativa')),
    );
  return { id: a.id, temFiltro: a.temFiltro, itens: linhas };
}

/** Todas as áreas ativas com os seus itens, para calcular o progresso. */
export async function estruturaAreasAtivas(tx: Transacao): Promise<EstruturaArea[]> {
  const areas = await tx.bd
    .select({ id: areaCompetencia.id })
    .from(areaCompetencia)
    .where(eq(areaCompetencia.estado, 'ativa'))
    .orderBy(asc(areaCompetencia.ordem));
  const r: EstruturaArea[] = [];
  for (const a of areas) {
    const e = await estruturaArea(tx, a.id);
    if (e) r.push(e);
  }
  return r;
}

export interface InfoCompetencia {
  id: string;
  nome: string;
  /** A competência canónica: ela própria ou aquela em que foi fundida (RF06). */
  canonicaId: string;
  estado: 'ativa' | 'descontinuada' | 'fundida';
  tipoEscala: TipoEscala;
}

/** Informação de todas as competências da área, por ID. */
export async function infoCompetencias(tx: Transacao): Promise<Map<string, InfoCompetencia>> {
  const linhas = await tx.bd
    .select({
      id: competencia.id,
      nome: competencia.nome,
      fundidaEm: competencia.fundidaEm,
      estado: competencia.estado,
      tipoEscala: escala.tipo,
    })
    .from(competencia)
    .innerJoin(escala, eq(escala.id, competencia.escalaId));
  return new Map(
    linhas.map((l) => [
      l.id,
      {
        id: l.id,
        nome: l.nome,
        canonicaId: l.fundidaEm ?? l.id,
        estado: l.estado,
        tipoEscala: l.tipoEscala,
      },
    ]),
  );
}

export interface ListasPerfil {
  funcoes: Map<string, { podeSerAtual: boolean; ativa: boolean }>;
  especialidades: Map<string, { ativa: boolean }>;
}

export async function listasPerfil(tx: Transacao): Promise<ListasPerfil> {
  const f = await tx.bd.select().from(funcao);
  const e = await tx.bd.select().from(especialidade);
  return {
    funcoes: new Map(f.map((x) => [x.id, { podeSerAtual: x.podeSerAtual, ativa: x.estado === 'ativa' }])),
    especialidades: new Map(e.map((x) => [x.id, { ativa: x.estado === 'ativa' }])),
  };
}

// ================================================================ administração (RF06)

async function emAdministracao<T>(
  pool: pg.Pool,
  u: Utilizador,
  fn: (tx: Transacao, autor: Autor) => Promise<T>,
) {
  exigir(pode.gerirCatalogo(u));
  return emTransacao(pool, contexto(u), (tx) => fn(tx, autorDe(u)));
}

const auditar = (
  tx: Transacao,
  areaId: string,
  autor: Autor,
  entidade: string,
  entidadeId: string,
  acao: string,
  antes: Record<string, unknown> | null,
  depois: Record<string, unknown> | null,
) => registarAuditoria(tx, { areaId, entidade, entidadeId, acao, autor, antes, depois });

/** Traduz violações de unicidade do PostgreSQL num 409 com mensagem legível. */
async function semDuplicados<T>(mensagem: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (
      (e as { code?: string }).code === '23505' ||
      (e as { cause?: { code?: string } }).cause?.code === '23505'
    )
      throw erros.conflito(mensagem);
    throw e;
  }
}

async function obterArea(tx: Transacao, id: string) {
  const [a] = await tx.bd.select().from(areaCompetencia).where(eq(areaCompetencia.id, id));
  if (!a) throw erros.naoEncontrado('Área de competência não encontrada.');
  return a;
}

async function obterGrupo(tx: Transacao, id: string) {
  const [g] = await tx.bd.select().from(grupo).where(eq(grupo.id, id));
  if (!g) throw erros.naoEncontrado('Grupo não encontrado.');
  return g;
}

async function obterCompetencia(tx: Transacao, id: string) {
  const [c] = await tx.bd.select().from(competencia).where(eq(competencia.id, id));
  if (!c) throw erros.naoEncontrado('Competência não encontrada.');
  return c;
}

export function criarAreaCompetencia(pool: pg.Pool, u: Utilizador, d: CriarAreaPedido) {
  return emAdministracao(pool, u, async (tx, autor) => {
    const [{ ultima } = { ultima: 0 }] = await tx.bd
      .select({ ultima: max(areaCompetencia.ordem) })
      .from(areaCompetencia);
    const [nova] = await semDuplicados('Já existe uma área com esse código.', () =>
      tx.bd
        .insert(areaCompetencia)
        .values({
          areaId: u.areaId,
          codigo: d.codigo,
          nome: d.nome,
          formulario: d.formulario ?? null,
          ordem: (ultima ?? 0) + 1,
          temFiltro: d.temFiltro,
          estado: 'ativa',
        })
        .returning({ id: areaCompetencia.id }),
    );
    await auditar(tx, u.areaId, autor, 'area_competencia', nova!.id, 'criada', null, { ...d });
    return { id: nova!.id };
  });
}

export function alterarAreaCompetencia(pool: pg.Pool, u: Utilizador, id: string, d: AlterarAreaPedido) {
  return emAdministracao(pool, u, async (tx, autor) => {
    const a = await obterArea(tx, id);
    if (a.estado !== 'ativa') throw erros.conflito('A área está descontinuada.');
    const mudancas = {
      ...(d.nome !== undefined && { nome: d.nome }),
      ...(d.temFiltro !== undefined && { temFiltro: d.temFiltro }),
    };
    await tx.bd.update(areaCompetencia).set(mudancas).where(eq(areaCompetencia.id, id));
    await auditar(
      tx,
      u.areaId,
      autor,
      'area_competencia',
      id,
      'alterada',
      { nome: a.nome, temFiltro: a.temFiltro },
      mudancas,
    );
  });
}

export function descontinuarAreaCompetencia(pool: pg.Pool, u: Utilizador, id: string) {
  return emAdministracao(pool, u, async (tx, autor) => {
    const a = await obterArea(tx, id);
    if (a.estado !== 'ativa') throw erros.conflito('A área já está descontinuada.');
    await tx.bd.update(areaCompetencia).set({ estado: 'descontinuada' }).where(eq(areaCompetencia.id, id));
    await auditar(
      tx,
      u.areaId,
      autor,
      'area_competencia',
      id,
      'descontinuada',
      { estado: 'ativa' },
      { estado: 'descontinuada' },
    );
  });
}

/** Os grupos da área de origem passam para a de destino; a de origem fica descontinuada. */
export function fundirAreaCompetencia(pool: pg.Pool, u: Utilizador, id: string, destinoId: string) {
  return emAdministracao(pool, u, async (tx, autor) => {
    if (id === destinoId) throw erros.pedidoInvalido('Escolhe outra área como destino.');
    const origem = await obterArea(tx, id);
    const destino = await obterArea(tx, destinoId);
    if (origem.estado !== 'ativa' || destino.estado !== 'ativa')
      throw erros.conflito('Só se fundem áreas ativas.');
    const [{ ultima } = { ultima: 0 }] = await tx.bd
      .select({ ultima: max(grupo.ordem) })
      .from(grupo)
      .where(eq(grupo.areaCompetenciaId, destinoId));
    await tx.bd
      .update(grupo)
      .set({ areaCompetenciaId: destinoId, ordem: sql`${grupo.ordem} + ${ultima ?? 0}` })
      .where(eq(grupo.areaCompetenciaId, id));
    await tx.bd
      .update(areaCompetencia)
      .set({ estado: 'descontinuada', fundidaEm: destinoId })
      .where(eq(areaCompetencia.id, id));
    await auditar(
      tx,
      u.areaId,
      autor,
      'area_competencia',
      id,
      'fundida',
      { estado: 'ativa' },
      { fundidaEm: destinoId },
    );
  });
}

export function criarGrupo(pool: pg.Pool, u: Utilizador, d: CriarGrupoPedido) {
  return emAdministracao(pool, u, async (tx, autor) => {
    const a = await obterArea(tx, d.areaCompetenciaId);
    if (a.estado !== 'ativa') throw erros.conflito('A área está descontinuada.');
    const [{ ultima } = { ultima: 0 }] = await tx.bd
      .select({ ultima: max(grupo.ordem) })
      .from(grupo)
      .where(eq(grupo.areaCompetenciaId, a.id));
    const [novo] = await tx.bd
      .insert(grupo)
      .values({
        areaId: u.areaId,
        areaCompetenciaId: a.id,
        nome: d.nome,
        ordem: (ultima ?? 0) + 1,
        estado: 'ativa',
      })
      .returning({ id: grupo.id });
    await auditar(tx, u.areaId, autor, 'grupo', novo!.id, 'criado', null, { ...d });
    return { id: novo!.id };
  });
}

export function alterarGrupo(pool: pg.Pool, u: Utilizador, id: string, nome: string) {
  return emAdministracao(pool, u, async (tx, autor) => {
    const g = await obterGrupo(tx, id);
    await tx.bd.update(grupo).set({ nome }).where(eq(grupo.id, id));
    await auditar(tx, u.areaId, autor, 'grupo', id, 'alterado', { nome: g.nome }, { nome });
  });
}

async function proximaOrdemNoGrupo(tx: Transacao, grupoId: string) {
  const [{ ultima } = { ultima: 0 }] = await tx.bd
    .select({ ultima: max(competenciaContexto.ordem) })
    .from(competenciaContexto)
    .where(eq(competenciaContexto.grupoId, grupoId));
  return (ultima ?? 0) + 1;
}

async function exigirTipo(tx: Transacao, codigo: string) {
  const [t] = await tx.bd.select().from(tipoCompetencia).where(eq(tipoCompetencia.codigo, codigo));
  if (!t) throw erros.pedidoInvalido('Tipo de competência desconhecido.');
}

export function criarCompetencia(pool: pg.Pool, u: Utilizador, d: CriarCompetenciaPedido) {
  return emAdministracao(pool, u, (tx, autor) => inserirCompetencia(tx, u.areaId, autor, d));
}

/** Cria uma competência ativa num grupo, na transação dada (também usada ao aprovar uma proposta). */
export async function inserirCompetencia(
  tx: Transacao,
  areaId: string,
  autor: Autor,
  d: CriarCompetenciaPedido,
) {
  const g = await obterGrupo(tx, d.grupoId);
  if (g.estado !== 'ativa') throw erros.conflito('O grupo está descontinuado.');
  await exigirTipo(tx, d.tipo);
  const [e] = await tx.bd.select().from(escala).where(eq(escala.id, d.escalaId));
  if (!e) throw erros.pedidoInvalido('Escala desconhecida.');
  const [nova] = await semDuplicados(
    'Já existe uma competência ativa com esse nome. Acrescenta-a a este grupo.',
    () =>
      tx.bd
        .insert(competencia)
        .values({ areaId, nome: d.nome, tipo: d.tipo, escalaId: d.escalaId, estado: 'ativa' })
        .returning({ id: competencia.id }),
  );
  await tx.bd.insert(competenciaContexto).values({
    areaId,
    competenciaId: nova!.id,
    grupoId: g.id,
    ordem: await proximaOrdemNoGrupo(tx, g.id),
  });
  await auditar(tx, areaId, autor, 'competencia', nova!.id, 'criada', null, { ...d });
  return { id: nova!.id };
}

export function alterarCompetencia(pool: pg.Pool, u: Utilizador, id: string, d: AlterarCompetenciaPedido) {
  return emAdministracao(pool, u, async (tx, autor) => {
    const c = await obterCompetencia(tx, id);
    if (c.estado === 'fundida') throw erros.conflito('A competência foi fundida noutra.');
    if (d.tipo !== undefined) await exigirTipo(tx, d.tipo);
    const mudancas = {
      ...(d.nome !== undefined && { nome: d.nome }),
      ...(d.tipo !== undefined && { tipo: d.tipo }),
    };
    await semDuplicados('Já existe uma competência ativa com esse nome.', () =>
      tx.bd.update(competencia).set(mudancas).where(eq(competencia.id, id)),
    );
    await auditar(
      tx,
      u.areaId,
      autor,
      'competencia',
      id,
      'alterada',
      { nome: c.nome, tipo: c.tipo },
      mudancas,
    );
  });
}

/** RF26: a mesma competência canónica passa a aparecer também neste grupo. */
export function acrescentarContexto(pool: pg.Pool, u: Utilizador, id: string, grupoId: string) {
  return emAdministracao(pool, u, async (tx, autor) => {
    const c = await obterCompetencia(tx, id);
    if (c.estado !== 'ativa') throw erros.conflito('Só competências ativas entram em grupos.');
    const g = await obterGrupo(tx, grupoId);
    const r = await tx.bd
      .insert(competenciaContexto)
      .values({
        areaId: u.areaId,
        competenciaId: id,
        grupoId: g.id,
        ordem: await proximaOrdemNoGrupo(tx, g.id),
      })
      .onConflictDoNothing()
      .returning({ grupoId: competenciaContexto.grupoId });
    if (!r.length) throw erros.conflito('A competência já está neste grupo.');
    await auditar(tx, u.areaId, autor, 'competencia', id, 'contexto.acrescentado', null, { grupoId });
  });
}

export function retirarContexto(pool: pg.Pool, u: Utilizador, id: string, grupoId: string) {
  return emAdministracao(pool, u, async (tx, autor) => {
    await obterCompetencia(tx, id);
    const contextos = await tx.bd
      .select({ grupoId: competenciaContexto.grupoId })
      .from(competenciaContexto)
      .where(eq(competenciaContexto.competenciaId, id));
    if (!contextos.some((x) => x.grupoId === grupoId))
      throw erros.naoEncontrado('A competência não está neste grupo.');
    if (contextos.length === 1)
      throw erros.conflito(
        'É o último grupo desta competência. Para a tirar do questionário, descontinua-a.',
      );
    await tx.bd
      .delete(competenciaContexto)
      .where(and(eq(competenciaContexto.competenciaId, id), eq(competenciaContexto.grupoId, grupoId)));
    await auditar(tx, u.areaId, autor, 'competencia', id, 'contexto.retirado', { grupoId }, null);
  });
}

/** Sai do questionário; as avaliações e o histórico ficam (RF06). */
export function descontinuarCompetencia(pool: pg.Pool, u: Utilizador, id: string) {
  return emAdministracao(pool, u, async (tx, autor) => {
    const c = await obterCompetencia(tx, id);
    if (c.estado !== 'ativa') throw erros.conflito('A competência não está ativa.');
    await tx.bd.update(competencia).set({ estado: 'descontinuada' }).where(eq(competencia.id, id));
    await auditar(
      tx,
      u.areaId,
      autor,
      'competencia',
      id,
      'descontinuada',
      { estado: 'ativa' },
      { estado: 'descontinuada' },
    );
  });
}

/**
 * Funde a origem no destino (RF06). Nada se apaga: as avaliações continuam ligadas à origem,
 * que passa a apontar para o destino, e a leitura junta as duas histórias. Os grupos da
 * origem passam a mostrar o destino.
 */
export function fundirCompetencia(pool: pg.Pool, u: Utilizador, id: string, destinoId: string) {
  return emAdministracao(pool, u, async (tx, autor) => {
    if (id === destinoId) throw erros.pedidoInvalido('Escolhe outra competência como destino.');
    const origem = await obterCompetencia(tx, id);
    const destino = await obterCompetencia(tx, destinoId);
    if (origem.estado === 'fundida') throw erros.conflito('A competência de origem já foi fundida.');
    if (destino.estado !== 'ativa') throw erros.conflito('O destino tem de ser uma competência ativa.');
    if (origem.escalaId !== destino.escalaId)
      throw erros.conflito('Só se fundem competências com a mesma escala.');

    const contextosOrigem = await tx.bd
      .select()
      .from(competenciaContexto)
      .where(eq(competenciaContexto.competenciaId, id));
    for (const c of contextosOrigem) {
      await tx.bd
        .insert(competenciaContexto)
        .values({ areaId: u.areaId, competenciaId: destinoId, grupoId: c.grupoId, ordem: c.ordem })
        .onConflictDoNothing();
    }
    await tx.bd.delete(competenciaContexto).where(eq(competenciaContexto.competenciaId, id));
    // Quem já tinha sido fundido na origem passa a apontar para o destino: a canónica é
    // sempre um só passo, sem cadeias.
    await tx.bd.update(competencia).set({ fundidaEm: destinoId }).where(eq(competencia.fundidaEm, id));
    await tx.bd
      .update(competencia)
      .set({ estado: 'fundida', fundidaEm: destinoId })
      .where(eq(competencia.id, id));
    await auditar(
      tx,
      u.areaId,
      autor,
      'competencia',
      id,
      'fundida',
      { estado: origem.estado, grupos: contextosOrigem.map((c) => c.grupoId) },
      { fundidaEm: destinoId },
    );
  });
}

// ================================================================ importação (seed e carga inicial)

export interface DefinicaoCatalogo {
  escalas: {
    codigo: string;
    nome: string;
    tipo: TipoEscala;
    valores: { valor: string; nome: string; descricao?: string }[];
  }[];
  tipos: { codigo: string; nome: string }[];
  funcoes: { nome: string; podeSerAtual: boolean }[];
  especialidades: string[];
  areas: {
    codigo: string;
    nome: string;
    formulario: string | null;
    temFiltro: boolean;
    escala: string;
    grupos: { nome: string; competencias: { nome: string; tipo: string }[] }[];
  }[];
}

/**
 * Carrega um catálogo inteiro numa área vazia. As competências com o mesmo nome são a mesma
 * competência canónica, mesmo em áreas diferentes (RF26).
 */
export async function importarCatalogo(tx: Transacao, areaId: string, def: DefinicaoCatalogo, autor: Autor) {
  const escalas = new Map<string, string>();
  for (const e of def.escalas) {
    const [n] = await tx.bd
      .insert(escala)
      .values({ areaId, codigo: e.codigo, nome: e.nome, tipo: e.tipo })
      .returning({ id: escala.id });
    escalas.set(e.codigo, n!.id);
    await tx.bd.insert(escalaValor).values(
      e.valores.map((v, i) => ({
        areaId,
        escalaId: n!.id,
        valor: v.valor,
        ordem: i,
        nome: v.nome,
        descricao: v.descricao ?? null,
      })),
    );
  }
  await tx.bd
    .insert(tipoCompetencia)
    .values(def.tipos.map((t, i) => ({ areaId, codigo: t.codigo, nome: t.nome, ordem: i })));
  if (def.funcoes.length)
    await tx.bd.insert(funcao).values(
      def.funcoes.map((f, i) => ({
        areaId,
        nome: f.nome,
        podeSerAtual: f.podeSerAtual,
        ordem: i,
        estado: 'ativa' as const,
      })),
    );
  if (def.especialidades.length)
    await tx.bd
      .insert(especialidade)
      .values(def.especialidades.map((nome, i) => ({ areaId, nome, ordem: i, estado: 'ativa' as const })));

  const competencias = new Map<string, string>();
  let ordemArea = 0;
  for (const a of def.areas) {
    const escalaId = escalas.get(a.escala);
    if (!escalaId) throw new Error(`Escala desconhecida: ${a.escala}`);
    const [na] = await tx.bd
      .insert(areaCompetencia)
      .values({
        areaId,
        codigo: a.codigo,
        nome: a.nome,
        formulario: a.formulario,
        ordem: ++ordemArea,
        temFiltro: a.temFiltro,
        estado: 'ativa',
      })
      .returning({ id: areaCompetencia.id });
    let ordemGrupo = 0;
    for (const g of a.grupos) {
      const [ng] = await tx.bd
        .insert(grupo)
        .values({ areaId, areaCompetenciaId: na!.id, nome: g.nome, ordem: ++ordemGrupo, estado: 'ativa' })
        .returning({ id: grupo.id });
      let ordemItem = 0;
      for (const c of g.competencias) {
        const chave = c.nome.toLocaleLowerCase('pt-PT');
        let id = competencias.get(chave);
        if (!id) {
          const [nc] = await tx.bd
            .insert(competencia)
            .values({ areaId, nome: c.nome, tipo: c.tipo, escalaId, estado: 'ativa' })
            .returning({ id: competencia.id });
          id = nc!.id;
          competencias.set(chave, id);
        }
        await tx.bd
          .insert(competenciaContexto)
          .values({ areaId, competenciaId: id, grupoId: ng!.id, ordem: ++ordemItem });
      }
    }
  }
  await registarAuditoria(tx, {
    areaId,
    entidade: 'catalogo',
    entidadeId: areaId,
    acao: 'importado',
    autor,
    depois: { areas: def.areas.length, competencias: competencias.size },
  });
}

/** Para os testes e para a pesquisa futura: IDs das competências pelo nome. */
export async function idsPorNome(tx: Transacao, nomes: string[]): Promise<Map<string, string>> {
  const linhas = await tx.bd
    .select({ id: competencia.id, nome: competencia.nome })
    .from(competencia)
    .where(inArray(competencia.nome, nomes));
  return new Map(linhas.map((l) => [l.nome, l.id]));
}
