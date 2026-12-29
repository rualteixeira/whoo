// Espelho em TypeScript das tabelas criadas pelas migrações SQL (a fonte de verdade é o SQL).
import {
  bigint,
  boolean,
  date,
  integer,
  jsonb,
  pgSchema,
  primaryKey,
  smallint,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

export const whoo = pgSchema('whoo');

const instante = (nome: string) => timestamp(nome, { withTimezone: true, mode: 'date' });

export const area = whoo.table('area', {
  id: uuid('id').primaryKey().defaultRandom(),
  codigo: text('codigo').notNull(),
  nome: text('nome').notNull(),
  criadoEm: instante('criado_em').notNull().defaultNow(),
});

export const configuracaoArea = whoo.table('configuracao_area', {
  areaId: uuid('area_id').primaryKey(),
  responsavelEntraOid: uuid('responsavel_entra_oid').notNull(),
  limiarFrescuraMeses: integer('limiar_frescura_meses').notNull(),
  atualizadoEm: instante('atualizado_em').notNull().defaultNow(),
});

export const pessoa = whoo.table('pessoa', {
  id: uuid('id').primaryKey().defaultRandom(),
  areaId: uuid('area_id').notNull(),
  entraOid: uuid('entra_oid').notNull(),
  nome: text('nome').notNull(),
  email: text('email'),
  cargo: text('cargo'),
  chefiaEntraOid: uuid('chefia_entra_oid'),
  estado: text('estado', { enum: ['ativo', 'inativo'] }).notNull(),
  sincronizadoEm: instante('sincronizado_em').notNull(),
  criadoEm: instante('criado_em').notNull().defaultNow(),
});

export const papelAtribuido = whoo.table(
  'papel_atribuido',
  {
    areaId: uuid('area_id').notNull(),
    pessoaId: uuid('pessoa_id').notNull(),
    papel: text('papel', { enum: ['requisitante', 'gestor_recursos', 'gestor_competencias'] }).notNull(),
    atribuidoPor: uuid('atribuido_por'),
    atribuidoEm: instante('atribuido_em').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.pessoaId, t.papel] })],
);

export const sessao = whoo.table('sessao', {
  idHash: text('id_hash').primaryKey(),
  areaId: uuid('area_id').notNull(),
  pessoaId: uuid('pessoa_id').notNull(),
  origem: text('origem', { enum: ['entra', 'simulado'] }).notNull(),
  criadaEm: instante('criada_em').notNull().defaultNow(),
  expiraEm: instante('expira_em').notNull(),
});

export const auditoria = whoo.table('auditoria', {
  id: uuid('id').primaryKey().defaultRandom(),
  areaId: uuid('area_id').notNull(),
  entidade: text('entidade').notNull(),
  entidadeId: text('entidade_id').notNull(),
  acao: text('acao').notNull(),
  autorTipo: text('autor_tipo', { enum: ['pessoa', 'sistema'] }).notNull(),
  autorPessoaId: uuid('autor_pessoa_id'),
  em: instante('em').notNull().defaultNow(),
  antes: jsonb('antes'),
  depois: jsonb('depois'),
});

// ---------------------------------------------------------------- catálogo (0003)

const estadoCatalogo = (nome: string) => text(nome, { enum: ['ativa', 'descontinuada'] });

export const escala = whoo.table('escala', {
  id: uuid('id').primaryKey().defaultRandom(),
  areaId: uuid('area_id').notNull(),
  codigo: text('codigo').notNull(),
  nome: text('nome').notNull(),
  tipo: text('tipo', { enum: ['nivel', 'cefr'] }).notNull(),
});

export const escalaValor = whoo.table(
  'escala_valor',
  {
    areaId: uuid('area_id').notNull(),
    escalaId: uuid('escala_id').notNull(),
    valor: text('valor').notNull(),
    ordem: integer('ordem').notNull(),
    nome: text('nome').notNull(),
    descricao: text('descricao'),
  },
  (t) => [primaryKey({ columns: [t.escalaId, t.valor] })],
);

export const tipoCompetencia = whoo.table(
  'tipo_competencia',
  {
    areaId: uuid('area_id').notNull(),
    codigo: text('codigo').notNull(),
    nome: text('nome').notNull(),
    ordem: integer('ordem').notNull(),
  },
  (t) => [primaryKey({ columns: [t.areaId, t.codigo] })],
);

export const areaCompetencia = whoo.table('area_competencia', {
  id: uuid('id').primaryKey().defaultRandom(),
  areaId: uuid('area_id').notNull(),
  codigo: text('codigo').notNull(),
  nome: text('nome').notNull(),
  formulario: text('formulario'),
  ordem: integer('ordem').notNull(),
  temFiltro: boolean('tem_filtro').notNull(),
  estado: estadoCatalogo('estado').notNull(),
  fundidaEm: uuid('fundida_em'),
  criadoEm: instante('criado_em').notNull().defaultNow(),
});

export const grupo = whoo.table('grupo', {
  id: uuid('id').primaryKey().defaultRandom(),
  areaId: uuid('area_id').notNull(),
  areaCompetenciaId: uuid('area_competencia_id').notNull(),
  nome: text('nome').notNull(),
  ordem: integer('ordem').notNull(),
  estado: estadoCatalogo('estado').notNull(),
});

export const competencia = whoo.table('competencia', {
  id: uuid('id').primaryKey().defaultRandom(),
  areaId: uuid('area_id').notNull(),
  nome: text('nome').notNull(),
  tipo: text('tipo').notNull(),
  escalaId: uuid('escala_id').notNull(),
  estado: text('estado', { enum: ['ativa', 'descontinuada', 'fundida'] }).notNull(),
  fundidaEm: uuid('fundida_em'),
  criadoEm: instante('criado_em').notNull().defaultNow(),
});

export const competenciaContexto = whoo.table(
  'competencia_contexto',
  {
    areaId: uuid('area_id').notNull(),
    competenciaId: uuid('competencia_id').notNull(),
    grupoId: uuid('grupo_id').notNull(),
    ordem: integer('ordem').notNull(),
  },
  (t) => [primaryKey({ columns: [t.grupoId, t.competenciaId] })],
);

export const funcao = whoo.table('funcao', {
  id: uuid('id').primaryKey().defaultRandom(),
  areaId: uuid('area_id').notNull(),
  nome: text('nome').notNull(),
  podeSerAtual: boolean('pode_ser_atual').notNull(),
  ordem: integer('ordem').notNull(),
  estado: estadoCatalogo('estado').notNull(),
});

export const especialidade = whoo.table('especialidade', {
  id: uuid('id').primaryKey().defaultRandom(),
  areaId: uuid('area_id').notNull(),
  nome: text('nome').notNull(),
  ordem: integer('ordem').notNull(),
  estado: estadoCatalogo('estado').notNull(),
});

// ---------------------------------------------------------------- perfil (0004)

export const perfil = whoo.table('perfil', {
  areaId: uuid('area_id').notNull(),
  pessoaId: uuid('pessoa_id').primaryKey(),
  funcaoAtualId: uuid('funcao_atual_id'),
  anosTi: smallint('anos_ti'),
  atualizadoEm: instante('atualizado_em').notNull().defaultNow(),
});

export const perfilEspecialidade = whoo.table(
  'perfil_especialidade',
  {
    areaId: uuid('area_id').notNull(),
    pessoaId: uuid('pessoa_id').notNull(),
    especialidadeId: uuid('especialidade_id').notNull(),
    anos: smallint('anos').notNull(),
  },
  (t) => [primaryKey({ columns: [t.pessoaId, t.especialidadeId] })],
);

export const perfilFuncaoAnterior = whoo.table(
  'perfil_funcao_anterior',
  {
    areaId: uuid('area_id').notNull(),
    pessoaId: uuid('pessoa_id').notNull(),
    funcaoId: uuid('funcao_id').notNull(),
  },
  (t) => [primaryKey({ columns: [t.pessoaId, t.funcaoId] })],
);

// ---------------------------------------------------------------- avaliações (0005)

const autorTipo = (nome: string) => text(nome, { enum: ['pessoa', 'sistema'] });

export const avaliacao = whoo.table('avaliacao', {
  id: uuid('id').primaryKey().defaultRandom(),
  seq: bigint('seq', { mode: 'number' }).generatedAlwaysAsIdentity(),
  areaId: uuid('area_id').notNull(),
  pessoaId: uuid('pessoa_id').notNull(),
  competenciaId: uuid('competencia_id').notNull(),
  tipo: text('tipo', { enum: ['declaracao', 'confirmacao', 'validacao'] }).notNull(),
  fonte: text('fonte', { enum: ['autoavaliacao', 'filtro_area', 'carga_inicial', 'validacao'] }).notNull(),
  nivel: smallint('nivel'),
  cefr: text('cefr', { enum: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] }),
  na: boolean('na').notNull(),
  comentario: text('comentario'),
  autorTipo: autorTipo('autor_tipo').notNull(),
  autorPessoaId: uuid('autor_pessoa_id'),
  em: instante('em').notNull().defaultNow(),
});

export const revisaoArea = whoo.table('revisao_area', {
  id: uuid('id').primaryKey().defaultRandom(),
  seq: bigint('seq', { mode: 'number' }).generatedAlwaysAsIdentity(),
  areaId: uuid('area_id').notNull(),
  pessoaId: uuid('pessoa_id').notNull(),
  areaCompetenciaId: uuid('area_competencia_id').notNull(),
  filtro: boolean('filtro'),
  autorTipo: autorTipo('autor_tipo').notNull(),
  autorPessoaId: uuid('autor_pessoa_id'),
  em: instante('em').notNull().defaultNow(),
});

export const rascunho = whoo.table(
  'rascunho',
  {
    areaId: uuid('area_id').notNull(),
    pessoaId: uuid('pessoa_id').notNull(),
    areaCompetenciaId: uuid('area_competencia_id').notNull(),
    filtro: boolean('filtro'),
    respostas: jsonb('respostas').notNull(),
    atualizadoEm: instante('atualizado_em').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.pessoaId, t.areaCompetenciaId] })],
);

// ---------------------------------------------------------------- disponibilidade (0006)

export const disponibilidade = whoo.table('disponibilidade', {
  areaId: uuid('area_id').notNull(),
  pessoaId: uuid('pessoa_id').primaryKey(),
  estado: text('estado', { enum: ['disponivel', 'em_projeto', 'indisponivel'] }).notNull(),
  data: date('data', { mode: 'string' }),
  nota: text('nota'),
  atualizadaPor: uuid('atualizada_por').notNull(),
  atualizadaEm: instante('atualizada_em').notNull().defaultNow(),
});

// ---------------------------------------------------------------- pedidos (0007)

export const ESTADOS_PEDIDO = ['aberto', 'em_avaliacao', 'satisfeito', 'fechado_sem_satisfacao'] as const;
export const ESTADOS_ATRIBUICAO = ['proposto', 'aceite', 'rejeitado', 'atribuido'] as const;

export const pedido = whoo.table('pedido', {
  id: uuid('id').primaryKey().defaultRandom(),
  areaId: uuid('area_id').notNull(),
  cliente: text('cliente'),
  oportunidade: text('oportunidade'),
  descricao: text('descricao'),
  quantidade: smallint('quantidade').notNull(),
  dataInicio: date('data_inicio', { mode: 'string' }).notNull(),
  duracaoMeses: smallint('duracao_meses').notNull(),
  estado: text('estado', { enum: ESTADOS_PEDIDO }).notNull(),
  motivoFecho: text('motivo_fecho'),
  requisitanteId: uuid('requisitante_id').notNull(),
  criadoEm: instante('criado_em').notNull().defaultNow(),
  fechadoEm: instante('fechado_em'),
});

export const pedidoCompetencia = whoo.table(
  'pedido_competencia',
  {
    areaId: uuid('area_id').notNull(),
    pedidoId: uuid('pedido_id').notNull(),
    condicao: smallint('condicao').notNull(),
    competenciaId: uuid('competencia_id').notNull(),
    nivelMinimo: smallint('nivel_minimo'),
    cefrMinimo: text('cefr_minimo', { enum: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] }),
  },
  (t) => [primaryKey({ columns: [t.pedidoId, t.condicao, t.competenciaId] })],
);

export const atribuicao = whoo.table('atribuicao', {
  id: uuid('id').primaryKey().defaultRandom(),
  areaId: uuid('area_id').notNull(),
  pedidoId: uuid('pedido_id').notNull(),
  pessoaId: uuid('pessoa_id').notNull(),
  estado: text('estado', { enum: ESTADOS_ATRIBUICAO }).notNull(),
  propostaPor: uuid('proposta_por').notNull(),
  propostaEm: instante('proposta_em').notNull().defaultNow(),
  decididaPor: uuid('decidida_por'),
  decididaEm: instante('decidida_em'),
});

export const pedidoEvento = whoo.table('pedido_evento', {
  seq: bigint('seq', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  areaId: uuid('area_id').notNull(),
  pedidoId: uuid('pedido_id').notNull(),
  tipo: text('tipo', { enum: ['criado', 'estado', 'proposta', 'decisao'] }).notNull(),
  de: text('de'),
  para: text('para'),
  pessoaId: uuid('pessoa_id'),
  motivo: text('motivo'),
  autorPessoaId: uuid('autor_pessoa_id').notNull(),
  em: instante('em').notNull().defaultNow(),
});

// ---------------------------------------------------------------- notificações (0008)

export const TIPOS_NOTIFICACAO = [
  'convite_proposta',
  'convite_fim_projeto',
  'lembrete_trimestral',
  'copia_team_lead',
  'certificacao_a_expirar',
] as const;

export const notificacao = whoo.table('notificacao', {
  id: uuid('id').primaryKey().defaultRandom(),
  areaId: uuid('area_id').notNull(),
  tipo: text('tipo', { enum: TIPOS_NOTIFICACAO }).notNull(),
  destinatarioId: uuid('destinatario_id').notNull(),
  sobreId: uuid('sobre_id'),
  referencia: text('referencia').notNull(),
  competenciaIds: uuid('competencia_ids').array().notNull().default([]),
  assunto: text('assunto').notNull(),
  texto: text('texto').notNull(),
  estado: text('estado', { enum: ['pendente', 'enviada', 'falhou'] }).notNull(),
  canal: text('canal', { enum: ['simulado', 'teams', 'email'] }),
  tentativas: smallint('tentativas').notNull().default(0),
  criadaEm: instante('criada_em').notNull().defaultNow(),
  enviadaEm: instante('enviada_em'),
});

// ---------------------------------------------------------------- certificações, propostas, interesses (0009)

export const TIPOS_CERTIFICACAO = ['obtida', 'em_preparacao', 'interesse'] as const;

export const certificacao = whoo.table('certificacao', {
  id: uuid('id').primaryKey().defaultRandom(),
  areaId: uuid('area_id').notNull(),
  pessoaId: uuid('pessoa_id').notNull(),
  tipo: text('tipo', { enum: TIPOS_CERTIFICACAO }).notNull(),
  designacao: text('designacao').notNull(),
  entidade: text('entidade'),
  ano: smallint('ano'),
  validade: date('validade', { mode: 'string' }),
  semValidade: boolean('sem_validade').notNull().default(false),
  identificador: text('identificador'),
  criadaEm: instante('criada_em').notNull().defaultNow(),
  atualizadaEm: instante('atualizada_em').notNull().defaultNow(),
});

export const ESTADOS_PROPOSTA = ['pendente', 'aprovada', 'fundida', 'rejeitada'] as const;
export const CAMPOS_PROPOSTA = ['outras_ferramentas', 'outros_conhecimentos'] as const;

export const propostaCompetencia = whoo.table('proposta_competencia', {
  id: uuid('id').primaryKey().defaultRandom(),
  areaId: uuid('area_id').notNull(),
  pessoaId: uuid('pessoa_id').notNull(),
  areaCompetenciaId: uuid('area_competencia_id'),
  campo: text('campo', { enum: CAMPOS_PROPOSTA }).notNull(),
  texto: text('texto').notNull(),
  textoNormalizado: text('texto_normalizado').notNull(),
  estado: text('estado', { enum: ESTADOS_PROPOSTA }).notNull().default('pendente'),
  competenciaId: uuid('competencia_id'),
  motivo: text('motivo'),
  decididaPor: uuid('decidida_por'),
  decididaEm: instante('decidida_em'),
  criadaEm: instante('criada_em').notNull().defaultNow(),
});

export const interesse = whoo.table(
  'interesse',
  {
    areaId: uuid('area_id').notNull(),
    pessoaId: uuid('pessoa_id').notNull(),
    areaCompetenciaId: uuid('area_competencia_id').notNull(),
    querDesenvolver: boolean('quer_desenvolver').notNull().default(false),
    prioritario: boolean('prioritario').notNull().default(false),
    podePartilhar: boolean('pode_partilhar').notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.pessoaId, t.areaCompetenciaId] })],
);

export const perfilFuncaoFutura = whoo.table(
  'perfil_funcao_futura',
  {
    areaId: uuid('area_id').notNull(),
    pessoaId: uuid('pessoa_id').notNull(),
    funcaoId: uuid('funcao_id').notNull(),
  },
  (t) => [primaryKey({ columns: [t.pessoaId, t.funcaoId] })],
);

export const perfilIdioma = whoo.table(
  'perfil_idioma',
  {
    areaId: uuid('area_id').notNull(),
    pessoaId: uuid('pessoa_id').notNull(),
    competenciaId: uuid('competencia_id').notNull(),
    materna: boolean('materna').notNull().default(false),
    usoProfissional: boolean('uso_profissional').notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.pessoaId, t.competenciaId] })],
);
