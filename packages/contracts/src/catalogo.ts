import { z } from 'zod';
import { Uuid } from './comum.ts';

/**
 * O catálogo é dados (regra 7): áreas, grupos, competências e escalas vêm da base de dados.
 * Só os tipos de escala são fixos, porque a avaliação guarda nível 0 a 4 e CEFR em campos
 * diferentes (regra 6).
 */
export const TipoEscala = z.enum(['nivel', 'cefr']);
export type TipoEscala = z.infer<typeof TipoEscala>;

export const NIVEIS = [0, 1, 2, 3, 4] as const;
export const Nivel = z.number().int().min(0).max(4);
export type Nivel = z.infer<typeof Nivel>;

export const NIVEIS_CEFR = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
export const Cefr = z.enum(NIVEIS_CEFR);
export type Cefr = z.infer<typeof Cefr>;

export const EstadoCatalogo = z.enum(['ativa', 'descontinuada']);
export type EstadoCatalogo = z.infer<typeof EstadoCatalogo>;

export const EstadoCompetencia = z.enum(['ativa', 'descontinuada', 'fundida']);
export type EstadoCompetencia = z.infer<typeof EstadoCompetencia>;

export const ValorEscala = z.object({
  valor: z.string(),
  nome: z.string(),
  /** Null enquanto a definição não estiver aprovada (D-17). */
  descricao: z.string().nullable(),
});
export type ValorEscala = z.infer<typeof ValorEscala>;

export const Escala = z.object({
  id: Uuid,
  codigo: z.string(),
  nome: z.string(),
  tipo: TipoEscala,
  valores: z.array(ValorEscala),
});
export type Escala = z.infer<typeof Escala>;

export const TipoCompetencia = z.object({ codigo: z.string(), nome: z.string() });
export type TipoCompetencia = z.infer<typeof TipoCompetencia>;

export const CompetenciaNoGrupo = z.object({
  id: Uuid,
  nome: z.string(),
  tipo: z.string(),
  escalaId: Uuid,
  tipoEscala: TipoEscala,
  estado: EstadoCompetencia,
  /** Quantas áreas incluem esta competência (RF26: conta uma só vez). */
  numeroAreas: z.number().int().positive(),
});
export type CompetenciaNoGrupo = z.infer<typeof CompetenciaNoGrupo>;

export const Grupo = z.object({
  id: Uuid,
  nome: z.string(),
  ordem: z.number().int(),
  estado: EstadoCatalogo,
  competencias: z.array(CompetenciaNoGrupo),
});
export type Grupo = z.infer<typeof Grupo>;

export const AreaCompetencia = z.object({
  id: Uuid,
  codigo: z.string(),
  nome: z.string(),
  formulario: z.string().nullable(),
  ordem: z.number().int(),
  /** Começa com a pergunta "tens experiência nesta área?" (RF02). */
  temFiltro: z.boolean(),
  estado: EstadoCatalogo,
  fundidaEm: Uuid.nullable(),
  grupos: z.array(Grupo),
});
export type AreaCompetencia = z.infer<typeof AreaCompetencia>;

export const OpcaoLista = z.object({ id: Uuid, nome: z.string(), estado: EstadoCatalogo });
export type OpcaoLista = z.infer<typeof OpcaoLista>;

export const Funcao = OpcaoLista.extend({
  /** As funções atuais são uma lista mais curta do que as anteriores (F01). */
  podeSerAtual: z.boolean(),
});
export type Funcao = z.infer<typeof Funcao>;

export const Catalogo = z.object({
  areas: z.array(AreaCompetencia),
  escalas: z.array(Escala),
  tipos: z.array(TipoCompetencia),
  funcoes: z.array(Funcao),
  especialidades: z.array(OpcaoLista),
});
export type Catalogo = z.infer<typeof Catalogo>;

// ------------------------------------------------------------------ administração (RF06)

const Nome = z.string().trim().min(1).max(200);

export const CriarAreaPedido = z.object({
  codigo: z
    .string()
    .trim()
    .regex(/^[0-9A-Za-z]{1,10}$/),
  nome: Nome,
  formulario: z.string().trim().max(20).nullable().optional(),
  temFiltro: z.boolean(),
});
export type CriarAreaPedido = z.infer<typeof CriarAreaPedido>;

export const AlterarAreaPedido = z
  .object({ nome: Nome.optional(), temFiltro: z.boolean().optional() })
  .refine((v) => v.nome !== undefined || v.temFiltro !== undefined, 'Nada para alterar.');
export type AlterarAreaPedido = z.infer<typeof AlterarAreaPedido>;

export const FundirPedido = z.object({ destinoId: Uuid });
export type FundirPedido = z.infer<typeof FundirPedido>;

export const CriarGrupoPedido = z.object({ areaCompetenciaId: Uuid, nome: Nome });
export type CriarGrupoPedido = z.infer<typeof CriarGrupoPedido>;

export const AlterarGrupoPedido = z.object({ nome: Nome });
export type AlterarGrupoPedido = z.infer<typeof AlterarGrupoPedido>;

export const CriarCompetenciaPedido = z.object({
  nome: Nome,
  tipo: z.string().trim().min(1).max(40),
  escalaId: Uuid,
  grupoId: Uuid,
});
export type CriarCompetenciaPedido = z.infer<typeof CriarCompetenciaPedido>;

export const AlterarCompetenciaPedido = z
  .object({ nome: Nome.optional(), tipo: z.string().trim().min(1).max(40).optional() })
  .refine((v) => v.nome !== undefined || v.tipo !== undefined, 'Nada para alterar.');
export type AlterarCompetenciaPedido = z.infer<typeof AlterarCompetenciaPedido>;

export const ContextoPedido = z.object({ grupoId: Uuid });
export type ContextoPedido = z.infer<typeof ContextoPedido>;

export const Criado = z.object({ id: Uuid });
export type Criado = z.infer<typeof Criado>;
