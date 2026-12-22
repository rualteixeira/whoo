import { z } from 'zod';
import { Cefr, Nivel } from './catalogo.ts';
import { DataHora, Uuid } from './comum.ts';

/**
 * Um valor da avaliação. N/A ("não consigo avaliar") é um valor próprio e nunca é 0 (regra 3).
 * "Sem resposta" não tem valor: simplesmente não existe avaliação (regra 4).
 */
export const Valor = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('nivel'), nivel: Nivel }),
  z.object({ tipo: z.literal('cefr'), cefr: Cefr }),
  z.object({ tipo: z.literal('na') }),
]);
export type Valor = z.infer<typeof Valor>;

export const TipoAvaliacao = z.enum(['declaracao', 'confirmacao', 'validacao']);
export type TipoAvaliacao = z.infer<typeof TipoAvaliacao>;

export const FonteAvaliacao = z.enum(['autoavaliacao', 'filtro_area', 'carga_inicial', 'validacao']);
export type FonteAvaliacao = z.infer<typeof FonteAvaliacao>;

export const NOMES_FONTES: Record<FonteAvaliacao, string> = {
  autoavaliacao: 'Autoavaliação',
  filtro_area: 'Sem experiência na área',
  carga_inicial: 'Formulários (carga inicial)',
  validacao: 'Validação',
};

/** O valor atual de uma competência e a data em que foi confirmado pela última vez (RF17). */
export const AvaliacaoAtual = z.object({
  competenciaId: Uuid,
  valor: Valor,
  fonte: FonteAvaliacao,
  confirmadaEm: DataHora,
  /** Mais antiga do que o limiar da área (3 meses por omissão). */
  desatualizada: z.boolean(),
});
export type AvaliacaoAtual = z.infer<typeof AvaliacaoAtual>;

export const ProgressoArea = z.object({
  areaCompetenciaId: Uuid,
  totalItens: z.number().int().nonnegative(),
  respondidos: z.number().int().nonnegative(),
  /** Última resposta ao filtro da área; null se nunca respondeu ou se a área não tem filtro. */
  filtro: z.boolean().nullable(),
  temRascunho: z.boolean(),
  /** Quando a pessoa guardou esta área pela última vez. */
  guardadaEm: DataHora.nullable(),
});
export type ProgressoArea = z.infer<typeof ProgressoArea>;

export const MinhasAvaliacoes = z.object({
  limiarFrescuraMeses: z.number().int().positive(),
  areas: z.array(ProgressoArea),
  /** A área do rascunho mais recente, para retomar onde parou (RF28). */
  areaParaRetomar: Uuid.nullable(),
  atuais: z.array(AvaliacaoAtual),
});
export type MinhasAvaliacoes = z.infer<typeof MinhasAvaliacoes>;

export const RespostaItem = z.object({ competenciaId: Uuid, valor: Valor });
export type RespostaItem = z.infer<typeof RespostaItem>;

const respostasSemRepetidos = (r: RespostaItem[]) => new Set(r.map((x) => x.competenciaId)).size === r.length;

export const Rascunho = z.object({
  filtro: z.boolean().nullable(),
  respostas: z.array(RespostaItem).refine(respostasSemRepetidos, 'Competência repetida.'),
});
export type Rascunho = z.infer<typeof Rascunho>;

export const RascunhoGuardado = Rascunho.extend({ atualizadoEm: DataHora });
export type RascunhoGuardado = z.infer<typeof RascunhoGuardado>;

export const RespostasArea = z.object({
  areaCompetenciaId: Uuid,
  filtro: z.boolean().nullable(),
  rascunho: RascunhoGuardado.nullable(),
});
export type RespostasArea = z.infer<typeof RespostasArea>;

/**
 * Guardar uma área. Os itens que não vêm na lista ficam sem resposta (regra 4).
 * Com filtro "Não", a lista tem de vir vazia: o servidor grava 0 nos itens da área (D-05).
 */
export const GuardarAreaPedido = Rascunho;
export type GuardarAreaPedido = z.infer<typeof GuardarAreaPedido>;

export const ResultadoGuardarArea = z.object({
  declaradas: z.number().int().nonnegative(),
  confirmadas: z.number().int().nonnegative(),
});
export type ResultadoGuardarArea = z.infer<typeof ResultadoGuardarArea>;

export const ConfirmarPedido = z.object({ competenciaId: Uuid });
export type ConfirmarPedido = z.infer<typeof ConfirmarPedido>;

export const RegistoHistorico = z.object({
  id: Uuid,
  competenciaId: Uuid,
  tipo: TipoAvaliacao,
  fonte: FonteAvaliacao,
  valor: Valor,
  em: DataHora,
  autorEhProprio: z.boolean(),
});
export type RegistoHistorico = z.infer<typeof RegistoHistorico>;

export const Historico = z.object({ registos: z.array(RegistoHistorico) });
export type Historico = z.infer<typeof Historico>;

export function textoValor(v: Valor): string {
  if (v.tipo === 'na') return 'N/A';
  return v.tipo === 'nivel' ? String(v.nivel) : v.cefr;
}

export function valoresIguais(a: Valor, b: Valor): boolean {
  return textoValor(a) === textoValor(b) && a.tipo === b.tipo;
}
