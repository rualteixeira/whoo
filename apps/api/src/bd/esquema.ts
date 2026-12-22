// Espelho em TypeScript das tabelas criadas pelas migrações SQL (a fonte de verdade é o SQL).
import { integer, jsonb, pgSchema, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';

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
