-- Fase 6: certificações (RF29), propostas de competências (RF25), interesses (RF30) e idiomas do F05.
-- Corre como whoo_owner. Todas as tabelas têm area_id e RLS forçado (regra 1).
-- As alterações ficam na auditoria (regra 11), escrita pelos serviços na mesma transação.

-- ---------------------------------------------------------------- certificações (RF29, D-11)
-- Registo simples, sem fluxo de aprovação. A situação (válida, a expirar, expirada, por confirmar)
-- calcula-se a partir da validade; não se guarda, para não ficar desatualizada.
CREATE TABLE whoo.certificacao (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  area_id uuid NOT NULL,
  pessoa_id uuid NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('obtida', 'em_preparacao', 'interesse')),
  designacao text NOT NULL CHECK (length(btrim(designacao)) BETWEEN 1 AND 200),
  entidade text CHECK (length(entidade) <= 200),
  -- Ano de obtenção, ou ano previsto se está em preparação.
  ano smallint CHECK (ano BETWEEN 1970 AND 2100),
  validade date,
  -- Certificações que não expiram. Sem validade e sem esta marca, fica "por confirmar".
  sem_validade boolean NOT NULL DEFAULT false,
  identificador text CHECK (length(identificador) <= 200),
  criada_em timestamptz NOT NULL DEFAULT now(),
  atualizada_em timestamptz NOT NULL DEFAULT now(),
  -- Validade e identificador só fazem sentido numa certificação obtida.
  CHECK (tipo = 'obtida' OR (validade IS NULL AND NOT sem_validade AND identificador IS NULL)),
  CHECK (NOT (sem_validade AND validade IS NOT NULL)),
  FOREIGN KEY (area_id, pessoa_id) REFERENCES whoo.pessoa (area_id, id)
);
CREATE INDEX certificacao_pessoa ON whoo.certificacao (area_id, pessoa_id);
CREATE INDEX certificacao_validade ON whoo.certificacao (area_id, validade) WHERE validade IS NOT NULL;

-- ---------------------------------------------------------------- propostas de competências (RF25)
-- O texto livre ("outras ferramentas", "outros conhecimentos") vira propostas que o gestor de
-- competências aprova (cria uma competência), funde com uma existente ou rejeita.
CREATE TABLE whoo.proposta_competencia (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  area_id uuid NOT NULL,
  pessoa_id uuid NOT NULL,
  -- Área do questionário onde foi escrita; NULL nos campos gerais do F05 (área 29).
  area_competencia_id uuid,
  campo text NOT NULL CHECK (campo IN ('outras_ferramentas', 'outros_conhecimentos')),
  texto text NOT NULL CHECK (length(btrim(texto)) BETWEEN 1 AND 120),
  -- Minúsculas, sem acentos e espaços simples: junta as propostas iguais de várias pessoas.
  texto_normalizado text NOT NULL CHECK (length(texto_normalizado) BETWEEN 1 AND 120),
  estado text NOT NULL DEFAULT 'pendente' CHECK (estado IN ('pendente', 'aprovada', 'fundida', 'rejeitada')),
  -- A competência criada (aprovada) ou a existente (fundida).
  competencia_id uuid,
  motivo text CHECK (length(motivo) <= 500),
  decidida_por uuid,
  decidida_em timestamptz,
  criada_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (area_id, pessoa_id, texto_normalizado),
  CHECK ((estado IN ('aprovada', 'fundida')) = (competencia_id IS NOT NULL)),
  CHECK ((estado = 'pendente') = (decidida_em IS NULL)),
  CHECK ((decidida_em IS NULL) = (decidida_por IS NULL)),
  FOREIGN KEY (area_id, pessoa_id) REFERENCES whoo.pessoa (area_id, id),
  FOREIGN KEY (area_id, decidida_por) REFERENCES whoo.pessoa (area_id, id),
  FOREIGN KEY (area_id, area_competencia_id) REFERENCES whoo.area_competencia (area_id, id),
  FOREIGN KEY (area_id, competencia_id) REFERENCES whoo.competencia (area_id, id)
);
CREATE INDEX proposta_pendente ON whoo.proposta_competencia (area_id, texto_normalizado) WHERE estado = 'pendente';

-- ---------------------------------------------------------------- interesses (RF30, D-12)
-- Por área do catálogo (uma só lista). São preferências, não níveis.
CREATE TABLE whoo.interesse (
  area_id uuid NOT NULL,
  pessoa_id uuid NOT NULL,
  area_competencia_id uuid NOT NULL,
  quer_desenvolver boolean NOT NULL DEFAULT false,
  -- Prioridade para os próximos 12 meses.
  prioritario boolean NOT NULL DEFAULT false,
  -- Disponível para dar formação ou mentoria nesta área.
  pode_partilhar boolean NOT NULL DEFAULT false,
  PRIMARY KEY (pessoa_id, area_competencia_id),
  CHECK (quer_desenvolver OR pode_partilhar),
  CHECK (NOT prioritario OR quer_desenvolver),
  FOREIGN KEY (area_id, pessoa_id) REFERENCES whoo.pessoa (area_id, id),
  FOREIGN KEY (area_id, area_competencia_id) REFERENCES whoo.area_competencia (area_id, id)
);

-- Funções que a pessoa gostaria de ter (F05, área 28).
CREATE TABLE whoo.perfil_funcao_futura (
  area_id uuid NOT NULL,
  pessoa_id uuid NOT NULL,
  funcao_id uuid NOT NULL,
  PRIMARY KEY (pessoa_id, funcao_id),
  FOREIGN KEY (area_id, pessoa_id) REFERENCES whoo.pessoa (area_id, id),
  FOREIGN KEY (area_id, funcao_id) REFERENCES whoo.funcao (area_id, id)
);

-- ---------------------------------------------------------------- idiomas do F05 (área 27)
-- Língua materna e uso profissional. Não são níveis: o nível CEFR fica nas avaliações (D-27).
CREATE TABLE whoo.perfil_idioma (
  area_id uuid NOT NULL,
  pessoa_id uuid NOT NULL,
  competencia_id uuid NOT NULL,
  materna boolean NOT NULL DEFAULT false,
  uso_profissional boolean NOT NULL DEFAULT false,
  PRIMARY KEY (pessoa_id, competencia_id),
  CHECK (materna OR uso_profissional),
  FOREIGN KEY (area_id, pessoa_id) REFERENCES whoo.pessoa (area_id, id),
  FOREIGN KEY (area_id, competencia_id) REFERENCES whoo.competencia (area_id, id)
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['certificacao', 'proposta_competencia', 'interesse', 'perfil_funcao_futura', 'perfil_idioma'] LOOP
    EXECUTE format('ALTER TABLE whoo.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE whoo.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY %I ON whoo.%I USING (area_id = whoo.area_atual()) WITH CHECK (area_id = whoo.area_atual())',
      t || '_isolamento', t);
  END LOOP;
END
$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON whoo.certificacao TO whoo_app;
-- As propostas não se apagam: ficam como registo da decisão.
GRANT SELECT, INSERT, UPDATE ON whoo.proposta_competencia TO whoo_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON whoo.interesse, whoo.perfil_funcao_futura, whoo.perfil_idioma TO whoo_app;

-- ---------------------------------------------------------------- alerta de expiração (RF29)
ALTER TABLE whoo.notificacao DROP CONSTRAINT notificacao_tipo_check;
ALTER TABLE whoo.notificacao ADD CONSTRAINT notificacao_tipo_check CHECK (
  tipo IN ('convite_proposta', 'convite_fim_projeto', 'lembrete_trimestral', 'copia_team_lead', 'certificacao_a_expirar')
);
