import { z } from 'zod';
import { Valor } from './avaliacoes.ts';
import { DataHora, Uuid } from './comum.ts';
import { PessoaRef } from './pedidos.ts';

export const TipoNotificacao = z.enum([
  'convite_proposta',
  'convite_fim_projeto',
  'lembrete_trimestral',
  'copia_team_lead',
  'certificacao_a_expirar',
]);
export type TipoNotificacao = z.infer<typeof TipoNotificacao>;

export const NOMES_TIPO_NOTIFICACAO: Record<TipoNotificacao, string> = {
  convite_proposta: 'Convite após proposta',
  convite_fim_projeto: 'Convite no fim do projeto',
  lembrete_trimestral: 'Lembrete trimestral',
  copia_team_lead: 'Cópia ao team lead',
  certificacao_a_expirar: 'Certificação a expirar',
};

// ---------------------------------------------------------------- revisão do próprio (RF17, RF18)

export const ConviteRevisao = z.object({
  tipo: z.enum(['convite_proposta', 'convite_fim_projeto']),
  assunto: z.string(),
  criadaEm: DataHora,
  /** Quantas das competências do convite ainda não foram revistas depois dele. */
  porRever: z.number().int().nonnegative(),
});
export type ConviteRevisao = z.infer<typeof ConviteRevisao>;

export const CompetenciaARever = z.object({
  competenciaId: Uuid,
  nome: z.string(),
  /** A primeira área onde aparece, para "Alterar" abrir o questionário certo. */
  areaCompetenciaId: Uuid,
  area: z.string(),
  /** Null: ainda sem resposta (nunca se inventa um nível, regra 4). */
  valor: Valor.nullable(),
  confirmadaEm: DataHora.nullable(),
  desatualizada: z.boolean(),
  /** Pedida num convite ainda por rever. */
  pedidaEmConvite: z.boolean(),
});
export type CompetenciaARever = z.infer<typeof CompetenciaARever>;

export const Revisao = z.object({
  limiarFrescuraMeses: z.number().int().positive(),
  convites: z.array(ConviteRevisao),
  /** Desatualizadas e pedidas em convites; as em dia não aparecem. */
  competencias: z.array(CompetenciaARever),
});
export type Revisao = z.infer<typeof Revisao>;

// ---------------------------------------------------------------- perfis em atraso (RF19)

export const EstadoPerfil = z.enum(['em_dia', 'em_atraso', 'sem_respostas']);
export type EstadoPerfil = z.infer<typeof EstadoPerfil>;

export const NOMES_ESTADO_PERFIL: Record<EstadoPerfil, string> = {
  em_dia: 'Em dia',
  em_atraso: 'Em atraso',
  sem_respostas: 'Sem respostas',
};

export const LinhaAtraso = z.object({
  pessoa: PessoaRef,
  chefia: z.string().nullable(),
  respondidas: z.number().int().nonnegative(),
  desatualizadas: z.number().int().nonnegative(),
  ultimaRevisao: DataHora.nullable(),
  estado: EstadoPerfil,
});
export type LinhaAtraso = z.infer<typeof LinhaAtraso>;

/** D-13: a chefia vê a sua cadeia e o admin vê a área. Só contagens, nunca níveis. */
export const RelatorioAtraso = z.object({
  ambito: z.enum(['area', 'equipa']),
  limiarFrescuraMeses: z.number().int().positive(),
  pessoas: z.array(LinhaAtraso),
});
export type RelatorioAtraso = z.infer<typeof RelatorioAtraso>;

// ---------------------------------------------------------------- registo do que se envia

export const Notificacao = z.object({
  id: Uuid,
  tipo: TipoNotificacao,
  destinatario: PessoaRef,
  sobre: PessoaRef.nullable(),
  assunto: z.string(),
  texto: z.string(),
  estado: z.enum(['pendente', 'enviada', 'falhou']),
  canal: z.enum(['simulado', 'teams', 'email']).nullable(),
  criadaEm: DataHora,
  enviadaEm: DataHora.nullable(),
});
export type Notificacao = z.infer<typeof Notificacao>;

export const ListaNotificacoes = z.object({
  /** Simulado: só se regista; desligado: ficam pendentes até haver Teams e email. */
  modo: z.enum(['simulado', 'desligado']),
  notificacoes: z.array(Notificacao),
});
export type ListaNotificacoes = z.infer<typeof ListaNotificacoes>;

export const ResultadoLembretes = z.object({
  criadas: z.number().int().nonnegative(),
  enviadas: z.number().int().nonnegative(),
});
export type ResultadoLembretes = z.infer<typeof ResultadoLembretes>;
