import { z } from 'zod';
import { Valor } from './avaliacoes.ts';
import { Cefr, Nivel, NIVEIS_CEFR } from './catalogo.ts';
import { Data, DataHora, Uuid } from './comum.ts';
import { SituacaoCertificacao, TipoCertificacao } from './desenvolvimento.ts';
import { Disponibilidade } from './pessoas.ts';

// ---------------------------------------------------------------- pedido (RF07, RF08)

/** O mínimo de uma competência: um nível de 0 a 4, ou um nível CEFR nos idiomas (regra 6). */
export const Minimo = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('nivel'), nivel: Nivel }),
  z.object({ tipo: z.literal('cefr'), cefr: Cefr }),
]);
export type Minimo = z.infer<typeof Minimo>;

export const Alternativa = z.object({ competenciaId: Uuid, minimo: Minimo });
export type Alternativa = z.infer<typeof Alternativa>;

/** Uma condição cumpre-se com qualquer uma das alternativas (OU). */
export const Condicao = z.object({ alternativas: z.array(Alternativa).min(1).max(10) });
export type Condicao = z.infer<typeof Condicao>;

/**
 * RF07: as condições juntam-se com E; dentro de cada condição, as alternativas com OU.
 * Por exemplo: Playwright ≥ 3 E (Postman ≥ 2 OU REST Assured ≥ 2).
 * N/A e "sem resposta" nunca cumprem um mínimo, nem o mínimo 0 (regras 3 e 4).
 */
export const PesquisaPedido = z.object({
  condicoes: z.array(Condicao).max(20).default([]),
  /** Só quem tem uma destas funções atuais (vazio: todas). */
  funcaoIds: z.array(Uuid).max(50).default([]),
  /** Equipa direta desta chefia (RF32). */
  chefiaPessoaId: Uuid.nullable().default(null),
  anosTiMinimo: z.number().int().min(0).max(60).nullable().default(null),
  especialidade: z
    .object({ especialidadeId: Uuid, anosMinimo: z.number().int().min(0).max(60) })
    .nullable()
    .default(null),
  /** Disponível até esta data (inclusive). Null: não filtra. "Já" é a data de hoje. */
  disponivelAte: Data.nullable().default(null),
  /** Só conta níveis validados por outra pessoa (RF05). */
  soValidados: z.boolean().default(false),
});
/** O que o cliente envia: os campos com valor por omissão são opcionais. */
export type PesquisaPedido = z.input<typeof PesquisaPedido>;
/** O pedido depois de validado, com os valores por omissão preenchidos. */
export type PesquisaNormalizada = z.output<typeof PesquisaPedido>;

// ---------------------------------------------------------------- resultado (RF09)

export const ValidacaoAtual = z.object({
  em: DataHora,
  porNome: z.string().nullable(),
});
export type ValidacaoAtual = z.infer<typeof ValidacaoAtual>;

export const CompetenciaResultado = z.object({
  competenciaId: Uuid,
  nome: z.string(),
  valor: Valor,
  confirmadaEm: DataHora,
  desatualizada: z.boolean(),
  validacao: ValidacaoAtual.nullable(),
});
export type CompetenciaResultado = z.infer<typeof CompetenciaResultado>;

export const PessoaResultado = z.object({
  pessoaId: Uuid,
  nome: z.string(),
  cargo: z.string().nullable(),
  funcaoAtual: z.string().nullable(),
  chefia: z.object({ pessoaId: Uuid.nullable(), nome: z.string() }).nullable(),
  disponibilidade: Disponibilidade.nullable(),
  /** As competências que cumprem a pesquisa; sem condições, as mais fortes da pessoa. */
  competencias: z.array(CompetenciaResultado),
  /**
   * D-04: com condições, a confirmação mais antiga entre as competências encontradas;
   * sem condições, a última revisão do perfil. Null se a pessoa nunca respondeu.
   */
  atualizadoEm: DataHora.nullable(),
  desatualizado: z.boolean(),
  /** Quanto excede os mínimos pedidos; só serve para ordenar (RF09). */
  adequacao: z.number(),
});
export type PessoaResultado = z.infer<typeof PessoaResultado>;

export const ResultadoPesquisa = z.object({
  /** Quantas pessoas cumprem a pesquisa. */
  total: z.number().int().nonnegative(),
  /** Quantas pessoas ativas há no âmbito de quem pesquisa, antes dos filtros. */
  noAmbito: z.number().int().nonnegative(),
  limiarFrescuraMeses: z.number().int().positive(),
  /** Um team lead sem outro papel só pesquisa na sua equipa (D-02). */
  ambito: z.enum(['area', 'equipa']),
  pessoas: z.array(PessoaResultado),
});
export type ResultadoPesquisa = z.infer<typeof ResultadoPesquisa>;

// ---------------------------------------------------------------- ficha (RF10, RF32)

export const AreaFicha = z.object({
  areaCompetenciaId: Uuid,
  nome: z.string(),
  competencias: z.array(CompetenciaResultado),
});
export type AreaFicha = z.infer<typeof AreaFicha>;

export const Ficha = z.object({
  pessoaId: Uuid,
  nome: z.string(),
  cargo: z.string().nullable(),
  chefia: z.object({ pessoaId: Uuid.nullable(), nome: z.string() }).nullable(),
  funcaoAtual: z.string().nullable(),
  anosTi: z.number().int().nullable(),
  especialidades: z.array(z.object({ nome: z.string(), anos: z.number().int() })),
  funcoesAnteriores: z.array(z.string()),
  disponibilidade: Disponibilidade.nullable(),
  podeAlterarDisponibilidade: z.boolean(),
  /** RF05 e D-01: a chefia direta pode validar. */
  podeValidar: z.boolean(),
  limiarFrescuraMeses: z.number().int().positive(),
  /** Agrupadas por área; uma competência em várias áreas aparece em cada uma (RF26). */
  areas: z.array(AreaFicha),
  /** RF29: as certificações obtidas e em preparação (as de interesse ficam só para o próprio). */
  certificacoes: z.array(
    z.object({
      nome: z.string(),
      tipo: TipoCertificacao.optional(),
      entidade: z.string().nullable().optional(),
      ano: z.number().int().nullable().optional(),
      validade: Data.nullable().optional(),
      situacao: SituacaoCertificacao.nullable().optional(),
    }),
  ),
  /** RF30: áreas onde se ofereceu para dar formação ou mentoria. */
  podePartilhar: z.array(z.string()).optional(),
  /** RF30 e D-44: o que quer desenvolver. Só para o próprio, a chefia (cadeia acima) e o admin. */
  querDesenvolver: z.array(z.object({ area: z.string(), prioritario: z.boolean() })).optional(),
});
export type Ficha = z.infer<typeof Ficha>;

export const ValidarPedido = z.object({ competenciaId: Uuid });
export type ValidarPedido = z.infer<typeof ValidarPedido>;

// ---------------------------------------------------------------- funções puras partilhadas

/** Posição de um valor na sua escala; N/A não tem posição (não é 0). */
export function posicao(v: Valor): number | null {
  if (v.tipo === 'na') return null;
  return v.tipo === 'nivel' ? v.nivel : NIVEIS_CEFR.indexOf(v.cefr);
}

const posicaoMinimo = (m: Minimo) => (m.tipo === 'nivel' ? m.nivel : NIVEIS_CEFR.indexOf(m.cefr));

/**
 * Quanto um valor excede o mínimo, ou null se não o cumpre. N/A nunca cumpre, e um valor
 * de outra escala também não.
 */
export function margem(v: Valor, m: Minimo): number | null {
  if (v.tipo !== m.tipo) return null;
  const p = posicao(v);
  if (p === null) return null;
  const d = p - posicaoMinimo(m);
  return d >= 0 ? d : null;
}

export const NOMES_DISPONIBILIDADE: Record<Disponibilidade['estado'], string> = {
  disponivel: 'Disponível',
  em_projeto: 'Em projeto',
  indisponivel: 'Indisponível',
};
