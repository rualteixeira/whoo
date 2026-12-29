import {
  valoresIguais,
  type AvaliacaoAtual,
  type FonteAvaliacao,
  type GuardarAreaPedido,
  type Historico,
  type MinhasAvaliacoes,
  type Rascunho,
  type RespostaItem,
  type RespostasArea,
  type ResultadoGuardarArea,
  type SugestoesCv,
  type TipoAvaliacao,
  type TipoEscala,
  type Valor,
} from '@whoo/contracts';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { exigir, pode, type Utilizador } from '../../acesso/permissoes.ts';
import { emTransacao, type Transacao } from '../../bd/contexto.ts';
import { avaliacao, rascunho, revisaoArea } from '../../bd/esquema.ts';
import { erros } from '../../erros.ts';
import { autorDe, registarAuditoria, type Autor } from '../auditoria/servico.ts';
import {
  estruturaArea,
  estruturaAreasAtivas,
  infoCompetencias,
  type EstruturaArea,
  type InfoCompetencia,
} from '../catalogo/servico.ts';
import { competenciasNoTexto } from '../catalogo/propostas.ts';
import { alvoPessoa } from '../pessoas/hierarquia.ts';
import { limiarFrescuraMeses } from '../pessoas/servico.ts';

const contexto = (u: Utilizador) => ({ areaId: u.areaId, entraOid: u.entraOid });

/** As colunas de uma avaliação de que os cálculos precisam (a pesquisa só lê estas). */
export type Linha = Pick<
  typeof avaliacao.$inferSelect,
  'seq' | 'pessoaId' | 'competenciaId' | 'tipo' | 'fonte' | 'nivel' | 'cefr' | 'na' | 'em' | 'autorPessoaId'
>;

/** Para a pesquisa, que lê muitas pessoas de uma vez. */
export const COLUNAS_LINHA = {
  seq: avaliacao.seq,
  pessoaId: avaliacao.pessoaId,
  competenciaId: avaliacao.competenciaId,
  tipo: avaliacao.tipo,
  fonte: avaliacao.fonte,
  nivel: avaliacao.nivel,
  cefr: avaliacao.cefr,
  na: avaliacao.na,
  em: avaliacao.em,
  autorPessoaId: avaliacao.autorPessoaId,
};

/** O valor guardado numa linha. A CHECK da tabela garante que só um dos três está preenchido. */
export function valorDe(l: Pick<Linha, 'nivel' | 'cefr' | 'na'>): Valor {
  if (l.na) return { tipo: 'na' };
  if (l.cefr !== null) return { tipo: 'cefr', cefr: l.cefr };
  if (l.nivel !== null) return { tipo: 'nivel', nivel: l.nivel };
  throw new Error('Avaliação sem valor.');
}

function colunasDe(v: Valor) {
  return {
    nivel: v.tipo === 'nivel' ? v.nivel : null,
    cefr: v.tipo === 'cefr' ? v.cefr : null,
    na: v.tipo === 'na',
  };
}

/** Idiomas só A1 a C2; as outras competências só 0 a 4 ou N/A (RF02, regra 6). */
export function valorCabeNaEscala(v: Valor, escala: TipoEscala): boolean {
  return escala === 'cefr' ? v.tipo === 'cefr' : v.tipo === 'nivel' || v.tipo === 'na';
}

export interface Atual {
  canonicaId: string;
  valor: Valor;
  fonte: FonteAvaliacao;
  em: Date;
}

/**
 * O valor atual de cada competência canónica: a declaração ou confirmação mais recente.
 * As linhas de uma competência fundida contam para a canónica (RF06). A validação de terceiros
 * fica de fora: não muda o que a pessoa declarou (fase 3).
 */
export function calcularAtuais(
  linhas: readonly Linha[],
  info: Map<string, InfoCompetencia>,
): Map<string, Atual> {
  const atuais = new Map<string, Atual>();
  const ordenadas = [...linhas].sort((a, b) => a.seq - b.seq);
  for (const l of ordenadas) {
    if (l.tipo === 'validacao') continue;
    const canonicaId = info.get(l.competenciaId)?.canonicaId ?? l.competenciaId;
    atuais.set(canonicaId, { canonicaId, valor: valorDe(l), fonte: l.fonte, em: l.em });
  }
  return atuais;
}

export interface Validacao {
  em: Date;
  autorPessoaId: string | null;
}

/**
 * RF05: uma competência está validada se a validação mais recente tem o mesmo valor que o
 * atual e é posterior à última declaração. Mudar o nível faz voltar a "declarado";
 * confirmar o mesmo nível não tira a validação.
 */
export function calcularValidacoes(
  linhas: readonly Linha[],
  info: Map<string, InfoCompetencia>,
  atuais: Map<string, Atual>,
): Map<string, Validacao> {
  const ultimaDeclaracao = new Map<string, number>();
  const ultimaValidacao = new Map<string, Linha>();
  for (const l of linhas) {
    const c = info.get(l.competenciaId)?.canonicaId ?? l.competenciaId;
    if (l.tipo === 'declaracao' && l.seq > (ultimaDeclaracao.get(c) ?? -1)) ultimaDeclaracao.set(c, l.seq);
    if (l.tipo === 'validacao' && l.seq > (ultimaValidacao.get(c)?.seq ?? -1)) ultimaValidacao.set(c, l);
  }
  const r = new Map<string, Validacao>();
  for (const [c, v] of ultimaValidacao) {
    const atual = atuais.get(c);
    if (!atual || v.seq < (ultimaDeclaracao.get(c) ?? -1)) continue;
    if (!valoresIguais(atual.valor, valorDe(v))) continue;
    r.set(c, { em: v.em, autorPessoaId: v.autorPessoaId });
  }
  return r;
}

/**
 * Para os outros módulos (lembretes, relatórios): o valor atual de cada competência de várias
 * pessoas, sem as validações.
 */
export async function atuaisDePessoas(
  tx: Transacao,
  pessoaIds: readonly string[],
  info: Map<string, InfoCompetencia>,
): Promise<Map<string, Map<string, Atual>>> {
  const r = new Map<string, Map<string, Atual>>();
  if (!pessoaIds.length) return r;
  const linhas = await tx.bd
    .select(COLUNAS_LINHA)
    .from(avaliacao)
    .where(inArray(avaliacao.pessoaId, [...pessoaIds]))
    .orderBy(asc(avaliacao.seq));
  const porPessoa = new Map<string, Linha[]>();
  for (const l of linhas) porPessoa.set(l.pessoaId, [...(porPessoa.get(l.pessoaId) ?? []), l]);
  for (const id of pessoaIds) r.set(id, calcularAtuais(porPessoa.get(id) ?? [], info));
  return r;
}

async function linhasDaPessoa(tx: Transacao, pessoaId: string) {
  return tx.bd
    .select(COLUNAS_LINHA)
    .from(avaliacao)
    .where(eq(avaliacao.pessoaId, pessoaId))
    .orderBy(asc(avaliacao.seq));
}

function subtrairMeses(d: Date, meses: number) {
  const r = new Date(d);
  r.setMonth(r.getMonth() - meses);
  return r;
}

const contaRespondidos = (e: EstruturaArea, atuais: Map<string, Atual>) =>
  e.itens.filter((i) => atuais.has(i.competenciaId)).length;

// ================================================================ leitura

export function minhasAvaliacoes(pool: pg.Pool, u: Utilizador): Promise<MinhasAvaliacoes> {
  return emTransacao(pool, contexto(u), async (tx) => {
    const limiar = await limiarFrescuraMeses(tx);
    const info = await infoCompetencias(tx);
    const atuais = calcularAtuais(await linhasDaPessoa(tx, u.pessoaId), info);
    const estruturas = await estruturaAreasAtivas(tx);
    const revisoes = await tx.bd
      .select()
      .from(revisaoArea)
      .where(eq(revisaoArea.pessoaId, u.pessoaId))
      .orderBy(desc(revisaoArea.seq));
    const rascunhos = await tx.bd
      .select({ areaCompetenciaId: rascunho.areaCompetenciaId, atualizadoEm: rascunho.atualizadoEm })
      .from(rascunho)
      .where(eq(rascunho.pessoaId, u.pessoaId))
      .orderBy(desc(rascunho.atualizadoEm));
    const ativas = new Set(estruturas.map((e) => e.id));
    const comRascunho = new Set(rascunhos.map((r) => r.areaCompetenciaId));
    const limite = subtrairMeses(new Date(), limiar);

    const resultado: AvaliacaoAtual[] = [];
    for (const a of atuais.values()) {
      if (info.get(a.canonicaId)?.estado === 'fundida') continue;
      resultado.push({
        competenciaId: a.canonicaId,
        valor: a.valor,
        fonte: a.fonte,
        confirmadaEm: a.em.toISOString(),
        desatualizada: a.em < limite,
      });
    }

    return {
      limiarFrescuraMeses: limiar,
      areas: estruturas.map((e) => {
        const ultima = revisoes.find((r) => r.areaCompetenciaId === e.id);
        return {
          areaCompetenciaId: e.id,
          totalItens: e.itens.length,
          respondidos: contaRespondidos(e, atuais),
          filtro: e.temFiltro ? (ultima?.filtro ?? null) : null,
          temRascunho: comRascunho.has(e.id),
          guardadaEm: ultima ? ultima.em.toISOString() : null,
        };
      }),
      areaParaRetomar: rascunhos.find((r) => ativas.has(r.areaCompetenciaId))?.areaCompetenciaId ?? null,
      atuais: resultado,
    };
  });
}

async function exigirArea(tx: Transacao, areaCompetenciaId: string) {
  const e = await estruturaArea(tx, areaCompetenciaId);
  if (!e) throw erros.naoEncontrado('Área de competência não encontrada.');
  return e;
}

export function respostasArea(
  pool: pg.Pool,
  u: Utilizador,
  areaCompetenciaId: string,
): Promise<RespostasArea> {
  return emTransacao(pool, contexto(u), async (tx) => {
    const e = await exigirArea(tx, areaCompetenciaId);
    const [ultima] = await tx.bd
      .select()
      .from(revisaoArea)
      .where(and(eq(revisaoArea.pessoaId, u.pessoaId), eq(revisaoArea.areaCompetenciaId, e.id)))
      .orderBy(desc(revisaoArea.seq))
      .limit(1);
    const [r] = await tx.bd
      .select()
      .from(rascunho)
      .where(and(eq(rascunho.pessoaId, u.pessoaId), eq(rascunho.areaCompetenciaId, e.id)));
    return {
      areaCompetenciaId: e.id,
      filtro: e.temFiltro ? (ultima?.filtro ?? null) : null,
      rascunho: r
        ? {
            filtro: r.filtro,
            respostas: r.respostas as RespostaItem[],
            atualizadoEm: r.atualizadoEm.toISOString(),
          }
        : null,
    };
  });
}

export function historico(pool: pg.Pool, u: Utilizador, competenciaId: string): Promise<Historico> {
  return emTransacao(pool, contexto(u), async (tx) => {
    const info = await infoCompetencias(tx);
    const alvo = info.get(competenciaId);
    if (!alvo) throw erros.naoEncontrado('Competência não encontrada.');
    const linhas = await tx.bd
      .select()
      .from(avaliacao)
      .where(eq(avaliacao.pessoaId, u.pessoaId))
      .orderBy(asc(avaliacao.seq));
    return {
      registos: linhas
        .filter((l) => (info.get(l.competenciaId)?.canonicaId ?? l.competenciaId) === alvo.canonicaId)
        .sort((a, b) => b.seq - a.seq)
        .map((l) => ({
          id: l.id,
          competenciaId: l.competenciaId,
          tipo: l.tipo,
          fonte: l.fonte,
          valor: valorDe(l),
          em: l.em.toISOString(),
          autorEhProprio: l.autorPessoaId === u.pessoaId,
        })),
    };
  });
}

// ================================================================ escrita

/** Verifica as respostas contra o que a área pede agora. */
function validarRespostas(e: EstruturaArea, respostas: RespostaItem[]) {
  const itens = new Map(e.itens.map((i) => [i.competenciaId, i.tipoEscala]));
  for (const r of respostas) {
    const escala = itens.get(r.competenciaId);
    if (!escala) throw erros.pedidoInvalido('Há respostas a competências que não estão nesta área.');
    if (!valorCabeNaEscala(r.valor, escala))
      throw erros.pedidoInvalido(
        escala === 'cefr' ? 'Os idiomas usam a escala A1 a C2.' : 'Usa um nível de 0 a 4 ou N/A.',
      );
  }
}

function validarFiltro(e: EstruturaArea, d: Rascunho, final: boolean) {
  if (!e.temFiltro && d.filtro !== null) throw erros.pedidoInvalido('Esta área não tem pergunta de filtro.');
  if (final && e.temFiltro && d.filtro === null)
    throw erros.pedidoInvalido('Responde primeiro se tens experiência nesta área.');
  if (d.filtro === false && d.respostas.length)
    throw erros.pedidoInvalido('Sem experiência na área, os itens não levam resposta.');
}

export function guardarRascunho(pool: pg.Pool, u: Utilizador, areaCompetenciaId: string, d: Rascunho) {
  return emTransacao(pool, contexto(u), async (tx) => {
    const e = await exigirArea(tx, areaCompetenciaId);
    validarFiltro(e, d, false);
    validarRespostas(e, d.respostas);
    const agora = new Date();
    await tx.bd
      .insert(rascunho)
      .values({
        areaId: u.areaId,
        pessoaId: u.pessoaId,
        areaCompetenciaId: e.id,
        filtro: d.filtro,
        respostas: d.respostas,
        atualizadoEm: agora,
      })
      .onConflictDoUpdate({
        target: [rascunho.pessoaId, rascunho.areaCompetenciaId],
        set: { filtro: d.filtro, respostas: d.respostas, atualizadoEm: agora },
      });
  });
}

export function descartarRascunho(pool: pg.Pool, u: Utilizador, areaCompetenciaId: string) {
  return emTransacao(pool, contexto(u), async (tx) => {
    await tx.bd
      .delete(rascunho)
      .where(and(eq(rascunho.pessoaId, u.pessoaId), eq(rascunho.areaCompetenciaId, areaCompetenciaId)));
  });
}

interface NovaAvaliacao {
  competenciaId: string;
  valor: Valor;
  fonte: FonteAvaliacao;
}

/**
 * Acrescenta avaliações. Se o valor é igual ao atual, é uma confirmação; senão, uma declaração.
 * Nunca altera nem apaga linhas (regra 2).
 */
async function acrescentar(
  tx: Transacao,
  u: Utilizador,
  autor: Autor,
  atuais: Map<string, Atual>,
  novas: NovaAvaliacao[],
) {
  let declaradas = 0;
  let confirmadas = 0;
  const linhas = novas.map((n) => {
    const atual = atuais.get(n.competenciaId);
    const tipo: TipoAvaliacao = atual && valoresIguais(atual.valor, n.valor) ? 'confirmacao' : 'declaracao';
    if (tipo === 'confirmacao') confirmadas++;
    else declaradas++;
    return {
      areaId: u.areaId,
      pessoaId: u.pessoaId,
      competenciaId: n.competenciaId,
      tipo,
      fonte: n.fonte,
      ...colunasDe(n.valor),
      autorTipo: autor.tipo,
      autorPessoaId: autor.tipo === 'pessoa' ? autor.pessoaId : null,
    };
  });
  if (linhas.length) await tx.bd.insert(avaliacao).values(linhas);
  return { declaradas, confirmadas };
}

/**
 * Guarda uma área do questionário (RF02, RF28).
 * - Itens sem resposta não geram avaliação (regra 4).
 * - N/A grava N/A (regra 3).
 * - "Não" no filtro grava 0 nos itens de escala 0 a 4 que a área tem neste momento (regra 5, D-05).
 */
export function guardarArea(
  pool: pg.Pool,
  u: Utilizador,
  areaCompetenciaId: string,
  d: GuardarAreaPedido,
): Promise<ResultadoGuardarArea> {
  return emTransacao(pool, contexto(u), async (tx) => {
    const e = await exigirArea(tx, areaCompetenciaId);
    validarFiltro(e, d, true);
    validarRespostas(e, d.respostas);
    const autor = autorDe(u);
    const atuais = calcularAtuais(await linhasDaPessoa(tx, u.pessoaId), await infoCompetencias(tx));

    const novas: NovaAvaliacao[] =
      d.filtro === false
        ? e.itens
            .filter((i) => i.tipoEscala === 'nivel')
            .map((i) => ({
              competenciaId: i.competenciaId,
              valor: { tipo: 'nivel', nivel: 0 },
              fonte: 'filtro_area',
            }))
        : d.respostas.map((r) => ({
            competenciaId: r.competenciaId,
            valor: r.valor,
            fonte: 'autoavaliacao',
          }));
    const resultado = await acrescentar(tx, u, autor, atuais, novas);

    await tx.bd.insert(revisaoArea).values({
      areaId: u.areaId,
      pessoaId: u.pessoaId,
      areaCompetenciaId: e.id,
      filtro: d.filtro,
      autorTipo: 'pessoa',
      autorPessoaId: u.pessoaId,
    });
    await tx.bd
      .delete(rascunho)
      .where(and(eq(rascunho.pessoaId, u.pessoaId), eq(rascunho.areaCompetenciaId, e.id)));
    await registarAuditoria(tx, {
      areaId: u.areaId,
      entidade: 'avaliacao',
      entidadeId: u.pessoaId,
      acao: 'area.guardada',
      autor,
      depois: { areaCompetenciaId: e.id, filtro: d.filtro, ...resultado },
    });
    return resultado;
  });
}

/** RF17: confirmar sem editar é um clique e cria uma avaliação do tipo confirmação. */
export function confirmar(pool: pg.Pool, u: Utilizador, competenciaId: string) {
  return emTransacao(pool, contexto(u), async (tx) => {
    const info = await infoCompetencias(tx);
    const c = info.get(competenciaId);
    if (!c) throw erros.naoEncontrado('Competência não encontrada.');
    const canonica = info.get(c.canonicaId);
    if (canonica?.estado !== 'ativa') throw erros.conflito('Esta competência já não está no catálogo.');
    const atuais = calcularAtuais(await linhasDaPessoa(tx, u.pessoaId), info);
    const atual = atuais.get(c.canonicaId);
    if (!atual) throw erros.conflito('Ainda não há nível para confirmar nesta competência.');
    const autor = autorDe(u);
    await acrescentar(tx, u, autor, atuais, [
      { competenciaId: c.canonicaId, valor: atual.valor, fonte: 'autoavaliacao' },
    ]);
    await registarAuditoria(tx, {
      areaId: u.areaId,
      entidade: 'avaliacao',
      entidadeId: u.pessoaId,
      acao: 'confirmada',
      autor,
      depois: { competenciaId: c.canonicaId },
    });
  });
}

/**
 * RF05 e D-01: a chefia direta valida o nível atual de uma pessoa da sua equipa. A validação
 * é uma linha nova (tipo e fonte "validação"); o que a pessoa declarou não muda.
 */
export function validar(pool: pg.Pool, u: Utilizador, pessoaId: string, competenciaId: string) {
  return emTransacao(pool, contexto(u), async (tx) => {
    const alvo = await alvoPessoa(tx, pessoaId);
    if (!alvo) throw erros.naoEncontrado('Pessoa não encontrada.');
    exigir(pode.validar(u, alvo), 'Só a chefia direta valida os níveis desta pessoa.');
    const info = await infoCompetencias(tx);
    const c = info.get(competenciaId);
    if (!c) throw erros.naoEncontrado('Competência não encontrada.');
    if (info.get(c.canonicaId)?.estado !== 'ativa')
      throw erros.conflito('Esta competência já não está no catálogo.');
    const linhas = await linhasDaPessoa(tx, pessoaId);
    const atuais = calcularAtuais(linhas, info);
    const atual = atuais.get(c.canonicaId);
    if (!atual) throw erros.conflito('A pessoa ainda não tem nível nesta competência.');
    if (atual.valor.tipo === 'na') throw erros.conflito('N/A não se valida: não há nível para confirmar.');
    if (calcularValidacoes(linhas, info, atuais).has(c.canonicaId))
      throw erros.conflito('Este nível já está validado.');
    await tx.bd.insert(avaliacao).values({
      areaId: u.areaId,
      pessoaId,
      competenciaId: c.canonicaId,
      tipo: 'validacao',
      fonte: 'validacao',
      ...colunasDe(atual.valor),
      autorTipo: 'pessoa',
      autorPessoaId: u.pessoaId,
    });
    await registarAuditoria(tx, {
      areaId: u.areaId,
      entidade: 'avaliacao',
      entidadeId: pessoaId,
      acao: 'validada',
      autor: autorDe(u),
      depois: { competenciaId: c.canonicaId },
    });
  });
}

// ================================================================ sugestões a partir do CV (RF31)

/**
 * As competências do catálogo que aparecem no CV, e se a pessoa já lhes respondeu. Nunca
 * sugere um nível: só o colaborador o indica, no questionário (RF31). O texto não se guarda.
 */
export function sugestoesDoCv(pool: pg.Pool, u: Utilizador, texto: string): Promise<SugestoesCv> {
  return emTransacao(pool, contexto(u), async (tx) => {
    const encontradas = await competenciasNoTexto(tx, texto);
    const info = await infoCompetencias(tx);
    const atuais = (await atuaisDePessoas(tx, [u.pessoaId], info)).get(u.pessoaId)!;
    return {
      sugestoes: encontradas.map((c) => ({ ...c, respondida: atuais.has(c.competenciaId) })),
    };
  });
}
