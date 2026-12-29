import { z } from 'zod';
import { Data, DataHora, Uuid } from './comum.ts';
import { Condicao, Minimo } from './pesquisa.ts';

// ---------------------------------------------------------------- estados (RF14, D-07)

export const EstadoPedido = z.enum(['aberto', 'em_avaliacao', 'satisfeito', 'fechado_sem_satisfacao']);
export type EstadoPedido = z.infer<typeof EstadoPedido>;

export const EstadoAtribuicao = z.enum(['proposto', 'aceite', 'rejeitado', 'atribuido']);
export type EstadoAtribuicao = z.infer<typeof EstadoAtribuicao>;

export const NOMES_ESTADO_PEDIDO: Record<EstadoPedido, string> = {
  aberto: 'Aberto',
  em_avaliacao: 'Em avaliação',
  satisfeito: 'Satisfeito',
  fechado_sem_satisfacao: 'Fechado sem satisfação',
};

export const NOMES_ESTADO_ATRIBUICAO: Record<EstadoAtribuicao, string> = {
  proposto: 'Proposto',
  aceite: 'Aceite',
  rejeitado: 'Rejeitado',
  atribuido: 'Atribuído',
};

/** Os estados finais não reabrem (D-07): para voltar a tentar, cria-se um pedido novo. */
export const estadoFinal = (e: EstadoPedido) => e === 'satisfeito' || e === 'fechado_sem_satisfacao';

/** D-35: o gestor de recursos decide; atribuído e rejeitado são finais. */
export const DECISOES_POSSIVEIS: Record<EstadoAtribuicao, readonly EstadoAtribuicao[]> = {
  proposto: ['aceite', 'rejeitado', 'atribuido'],
  aceite: ['rejeitado', 'atribuido'],
  rejeitado: [],
  atribuido: [],
};

// ---------------------------------------------------------------- criar (RF11)

const textoOpcional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => (s === '' ? null : s))
    .nullable()
    .default(null);

export const CriarPedido = z
  .object({
    cliente: textoOpcional(200),
    oportunidade: textoOpcional(200),
    descricao: textoOpcional(2000),
    /** Perfil pretendido: condições E com alternativas OU, como na pesquisa (RF12). */
    condicoes: z.array(Condicao).min(1, 'Indica pelo menos uma competência com nível.').max(20),
    quantidade: z.number().int().min(1).max(50),
    dataInicio: Data,
    duracaoMeses: z.number().int().min(1).max(60),
  })
  .refine((p) => p.cliente !== null || p.oportunidade !== null, {
    message: 'Indica o cliente ou a oportunidade.',
    path: ['cliente'],
  });
export type CriarPedido = z.input<typeof CriarPedido>;
export type CriarPedidoNormalizado = z.output<typeof CriarPedido>;

// ---------------------------------------------------------------- ações (RF13 a RF15)

export const ProporPedido = z.object({ pessoaId: Uuid });
export type ProporPedido = z.infer<typeof ProporPedido>;

export const DecidirAtribuicao = z.object({
  estado: z.enum(['aceite', 'rejeitado', 'atribuido']),
});
export type DecidirAtribuicao = z.infer<typeof DecidirAtribuicao>;

/** RF15: o motivo é obrigatório. */
export const FecharPedido = z.object({
  motivo: z.string().trim().min(1, 'Indica o motivo.').max(1000),
});
export type FecharPedido = z.infer<typeof FecharPedido>;

// ---------------------------------------------------------------- lista (RF16)

export const FiltroPedidos = z.object({
  estado: EstadoPedido.optional(),
  requisitanteId: Uuid.optional(),
  /** Criados a partir de / até (inclusive). */
  de: Data.optional(),
  ate: Data.optional(),
  /** Pedidos em que esta pessoa ficou atribuída. */
  atribuidoId: Uuid.optional(),
});
export type FiltroPedidos = z.infer<typeof FiltroPedidos>;

const PessoaRef = z.object({ pessoaId: Uuid, nome: z.string() });
export type PessoaRef = z.infer<typeof PessoaRef>;

export const CompetenciaPedida = z.object({
  competenciaId: Uuid,
  nome: z.string(),
  minimo: Minimo,
});
export type CompetenciaPedida = z.infer<typeof CompetenciaPedida>;

export const ResumoPedido = z.object({
  id: Uuid,
  cliente: z.string().nullable(),
  oportunidade: z.string().nullable(),
  estado: EstadoPedido,
  quantidade: z.number().int(),
  atribuidos: z.number().int(),
  /** Propostos e aceites, ainda por decidir. */
  emAvaliacao: z.number().int(),
  dataInicio: Data,
  duracaoMeses: z.number().int(),
  requisitante: PessoaRef,
  criadoEm: DataHora,
  fechadoEm: DataHora.nullable(),
  /** As alternativas de todas as condições, para mostrar em etiquetas. */
  competencias: z.array(CompetenciaPedida),
});
export type ResumoPedido = z.infer<typeof ResumoPedido>;

export const ListaPedidos = z.object({
  pedidos: z.array(ResumoPedido),
  /** Quantos pedidos há em cada estado, com os outros filtros aplicados. */
  porEstado: z.record(EstadoPedido, z.number().int()),
  /** Para os filtros: quem já pediu e quem já foi atribuído. */
  requisitantes: z.array(PessoaRef),
  atribuidos: z.array(PessoaRef),
  podeCriar: z.boolean(),
});
export type ListaPedidos = z.infer<typeof ListaPedidos>;

// ---------------------------------------------------------------- detalhe

export const Atribuicao = z.object({
  id: Uuid,
  pessoa: PessoaRef,
  estado: EstadoAtribuicao,
  propostaPor: PessoaRef,
  propostaEm: DataHora,
  decididaPor: PessoaRef.nullable(),
  decididaEm: DataHora.nullable(),
});
export type Atribuicao = z.infer<typeof Atribuicao>;

export const EventoPedido = z.object({
  tipo: z.enum(['criado', 'estado', 'proposta', 'decisao']),
  de: z.string().nullable(),
  para: z.string().nullable(),
  pessoa: PessoaRef.nullable(),
  motivo: z.string().nullable(),
  autor: PessoaRef,
  em: DataHora,
});
export type EventoPedido = z.infer<typeof EventoPedido>;

export const DetalhePedido = ResumoPedido.extend({
  descricao: z.string().nullable(),
  motivoFecho: z.string().nullable(),
  condicoes: z.array(z.object({ alternativas: z.array(CompetenciaPedida) })),
  atribuicoes: z.array(Atribuicao),
  historico: z.array(EventoPedido),
  pode: z.object({
    propor: z.boolean(),
    decidir: z.boolean(),
    passarAEmAvaliacao: z.boolean(),
    fechar: z.boolean(),
  }),
});
export type DetalhePedido = z.infer<typeof DetalhePedido>;
