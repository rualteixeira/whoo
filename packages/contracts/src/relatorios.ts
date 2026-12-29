import { z } from 'zod';
import { Data, Uuid } from './comum.ts';
import { TipoEscala } from './catalogo.ts';

const Contagem = z.number().int().nonnegative();

// ---------------------------------------------------------------- mapa de competências (RF20)

/** Um parâmetro de pesquisa vazio ("") conta como não indicado. */
const vazioNulo = (v: unknown) => (v === '' || v === undefined ? null : v);

/**
 * D-46: uma competência é lacuna quando há menos de `minimoPessoas` pessoas com nível
 * `nivelMinimo` ou mais. Os dois valores escolhem-se no ecrã; os por omissão são só um ponto
 * de partida, porque a definição dos níveis ainda é provisória (D-17).
 */
export const FiltroMapa = z.object({
  funcaoId: z.preprocess(vazioNulo, Uuid.nullable()).default(null),
  nivelMinimo: z.coerce.number().int().min(1).max(4).default(3),
  minimoPessoas: z.coerce.number().int().min(1).max(100).default(2),
});
/** O que o cliente envia (o esquema também aceita os mesmos campos como texto, vindos do URL). */
export interface FiltroMapa {
  funcaoId?: string | null;
  nivelMinimo?: number;
  minimoPessoas?: number;
}
export type FiltroMapaNormalizado = z.output<typeof FiltroMapa>;

export const LinhaMapa = z.object({
  competenciaId: Uuid,
  nome: z.string(),
  tipoEscala: TipoEscala,
  /**
   * Quantas pessoas têm cada valor: 0 a 4 (5 posições) ou A1 a C2 (6 posições).
   * N/A e sem resposta ficam à parte e nunca contam como 0 (regras 3 e 4).
   */
  distribuicao: z.array(Contagem),
  na: Contagem,
  semResposta: Contagem,
  /** Pessoas com o nível mínimo ou mais. Null nos idiomas (CEFR), que não entram nas lacunas. */
  comNivelMinimo: Contagem.nullable(),
  lacuna: z.boolean().nullable(),
  /** Em quantas áreas do catálogo aparece (RF26): nos totais conta uma só vez. */
  numeroAreas: z.number().int().positive(),
});
export type LinhaMapa = z.infer<typeof LinhaMapa>;

export const AreaMapa = z.object({
  areaCompetenciaId: Uuid,
  nome: z.string(),
  competencias: z.array(LinhaMapa),
  lacunas: Contagem,
  /** Pessoas com o nível mínimo em pelo menos uma competência da área. */
  pessoasComNivelMinimo: Contagem,
});
export type AreaMapa = z.infer<typeof AreaMapa>;

export const FuncaoMapa = z.object({
  /** Null: pessoas que não indicaram a função atual. */
  funcaoId: Uuid.nullable(),
  nome: z.string(),
  pessoas: Contagem,
  respondentes: Contagem,
  lacunas: Contagem,
});
export type FuncaoMapa = z.infer<typeof FuncaoMapa>;

/** RF20 e D-46: só contagens, nunca nomes. Não serve para avaliação de desempenho. */
export const MapaCompetencias = z.object({
  ambito: z.enum(['area', 'equipa']),
  funcaoId: Uuid.nullable(),
  nivelMinimo: z.number().int().min(1).max(4),
  minimoPessoas: z.number().int().positive(),
  /** Pessoas ativas no âmbito (e na função, se escolhida). */
  pessoas: Contagem,
  /** Das quais responderam a pelo menos uma competência ativa. */
  respondentes: Contagem,
  /** Competências canónicas ativas na escala 0 a 4, cada uma contada uma vez (RF26). */
  competencias: Contagem,
  lacunas: Contagem,
  areas: z.array(AreaMapa),
  porFuncao: z.array(FuncaoMapa),
});
export type MapaCompetencias = z.infer<typeof MapaCompetencias>;

// ---------------------------------------------------------------- indicadores de pedidos (RF21)

/** D-47: os pedidos criados entre as duas datas (inclusive), em Lisboa. */
export const FiltroIndicadores = z
  .object({
    desde: z.preprocess(vazioNulo, Data.nullable()).default(null),
    ate: z.preprocess(vazioNulo, Data.nullable()).default(null),
  })
  .refine((f) => !f.desde || !f.ate || f.desde <= f.ate, {
    message: 'A data inicial tem de ser anterior à final.',
    path: ['ate'],
  });
export interface FiltroIndicadores {
  desde?: string | null;
  ate?: string | null;
}
export type FiltroIndicadoresNormalizado = z.output<typeof FiltroIndicadores>;

export const MesIndicadores = z.object({
  /** AAAA-MM, o mês em que os pedidos foram criados. */
  mes: z.string().regex(/^\d{4}-\d{2}$/),
  criados: Contagem,
  satisfeitos: Contagem,
  fechadosSemSatisfacao: Contagem,
});
export type MesIndicadores = z.infer<typeof MesIndicadores>;

export const IndicadoresPedidos = z.object({
  desde: Data.nullable(),
  ate: Data.nullable(),
  total: Contagem,
  porEstado: z.object({
    aberto: Contagem,
    em_avaliacao: Contagem,
    satisfeito: Contagem,
    fechado_sem_satisfacao: Contagem,
  }),
  /** Satisfeitos a dividir pelos pedidos já fechados (satisfeitos ou não). Null sem pedidos fechados. */
  taxaSatisfacao: z.number().min(0).max(1).nullable(),
  /** Dias entre a criação e a última vaga atribuída, nos pedidos satisfeitos. */
  diasAteSatisfazer: z
    .object({ mediana: z.number(), media: z.number(), minimo: z.number(), maximo: z.number() })
    .nullable(),
  porMes: z.array(MesIndicadores),
  /** As competências pedidas nos pedidos fechados sem satisfação, das mais frequentes para as menos. */
  competenciasEmFalta: z.array(z.object({ competenciaId: Uuid, nome: z.string(), pedidos: Contagem })),
});
export type IndicadoresPedidos = z.infer<typeof IndicadoresPedidos>;

// ---------------------------------------------------------------- exportação (RF22)

export const FormatoExportacao = z.enum(['csv', 'xlsx']);
export type FormatoExportacao = z.infer<typeof FormatoExportacao>;

/** O que se pode exportar. Cada um tem as permissões do ecrã de onde vem. */
export const RelatorioExportavel = z.enum(['pesquisa', 'atraso', 'mapa', 'pedidos']);
export type RelatorioExportavel = z.infer<typeof RelatorioExportavel>;
