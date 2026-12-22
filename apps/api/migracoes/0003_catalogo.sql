-- Fase 2: catálogo de competências (módulo catalogo). Corre como whoo_owner.
-- O catálogo é dados (regra 7): o questionário gera-se a partir destas tabelas (RF27).
-- Todas as tabelas têm area_id, RLS forçado e chaves estrangeiras compostas (area_id, id),
-- para que nenhuma linha aponte para outra área.

-- Política de isolamento comum: só a área da transação.
-- (Repetida em cada tabela porque o PostgreSQL não partilha políticas.)

-- Escalas: 0 a 4 ou CEFR. Os valores e as definições são dados (D-17).
CREATE TABLE whoo.escala (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  area_id uuid NOT NULL REFERENCES whoo.area (id),
  codigo text NOT NULL CHECK (codigo ~ '^[a-z0-9_]{1,40}$'),
  nome text NOT NULL CHECK (length(nome) BETWEEN 1 AND 200),
  -- O tipo diz em que campo da avaliação o valor é guardado (regra 6).
  tipo text NOT NULL CHECK (tipo IN ('nivel', 'cefr')),
  UNIQUE (area_id, codigo),
  UNIQUE (area_id, id)
);

CREATE TABLE whoo.escala_valor (
  area_id uuid NOT NULL,
  escala_id uuid NOT NULL,
  valor text NOT NULL,
  ordem integer NOT NULL,
  nome text NOT NULL CHECK (length(nome) BETWEEN 1 AND 200),
  -- Null enquanto a definição do nível não for aprovada (D-17).
  descricao text,
  PRIMARY KEY (escala_id, valor),
  FOREIGN KEY (area_id, escala_id) REFERENCES whoo.escala (area_id, id)
);

CREATE TABLE whoo.tipo_competencia (
  area_id uuid NOT NULL REFERENCES whoo.area (id),
  codigo text NOT NULL CHECK (codigo ~ '^[a-z0-9_]{1,40}$'),
  nome text NOT NULL CHECK (length(nome) BETWEEN 1 AND 200),
  ordem integer NOT NULL DEFAULT 0,
  PRIMARY KEY (area_id, codigo)
);

-- Área de competência (01 a 30 nos formulários). Não confundir com whoo.area, a organização.
CREATE TABLE whoo.area_competencia (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  area_id uuid NOT NULL REFERENCES whoo.area (id),
  codigo text NOT NULL CHECK (codigo ~ '^[0-9A-Za-z]{1,10}$'),
  nome text NOT NULL CHECK (length(nome) BETWEEN 1 AND 200),
  formulario text CHECK (length(formulario) BETWEEN 1 AND 20),
  ordem integer NOT NULL,
  -- Começa com "tens experiência nesta área?" (RF02). Os idiomas não têm filtro (D-27).
  tem_filtro boolean NOT NULL,
  estado text NOT NULL DEFAULT 'ativa' CHECK (estado IN ('ativa', 'descontinuada')),
  fundida_em uuid,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (area_id, codigo),
  UNIQUE (area_id, id),
  FOREIGN KEY (area_id, fundida_em) REFERENCES whoo.area_competencia (area_id, id),
  CHECK (fundida_em IS NULL OR (estado = 'descontinuada' AND fundida_em <> id))
);

-- Grupo: cada pergunta de escala dos formulários.
CREATE TABLE whoo.grupo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  area_id uuid NOT NULL,
  area_competencia_id uuid NOT NULL,
  nome text NOT NULL CHECK (length(nome) BETWEEN 1 AND 300),
  ordem integer NOT NULL,
  estado text NOT NULL DEFAULT 'ativa' CHECK (estado IN ('ativa', 'descontinuada')),
  UNIQUE (area_id, id),
  FOREIGN KEY (area_id, area_competencia_id) REFERENCES whoo.area_competencia (area_id, id)
);
CREATE INDEX grupo_area_competencia ON whoo.grupo (area_id, area_competencia_id);

-- Competência canónica (RF26): existe uma vez e aparece em vários grupos pelos contextos.
-- Fundir não apaga: a de origem fica 'fundida' e aponta para a canónica (RF06).
CREATE TABLE whoo.competencia (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  area_id uuid NOT NULL,
  nome text NOT NULL CHECK (length(nome) BETWEEN 1 AND 200),
  tipo text NOT NULL,
  escala_id uuid NOT NULL,
  estado text NOT NULL DEFAULT 'ativa' CHECK (estado IN ('ativa', 'descontinuada', 'fundida')),
  fundida_em uuid,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (area_id, id),
  FOREIGN KEY (area_id, tipo) REFERENCES whoo.tipo_competencia (area_id, codigo),
  FOREIGN KEY (area_id, escala_id) REFERENCES whoo.escala (area_id, id),
  FOREIGN KEY (area_id, fundida_em) REFERENCES whoo.competencia (area_id, id),
  CHECK ((estado = 'fundida') = (fundida_em IS NOT NULL)),
  CHECK (fundida_em IS DISTINCT FROM id)
);
-- Duas competências ativas não podem ter o mesmo nome na mesma área.
CREATE UNIQUE INDEX competencia_nome_ativa ON whoo.competencia (area_id, lower(nome)) WHERE estado = 'ativa';

CREATE TABLE whoo.competencia_contexto (
  area_id uuid NOT NULL,
  competencia_id uuid NOT NULL,
  grupo_id uuid NOT NULL,
  ordem integer NOT NULL,
  PRIMARY KEY (grupo_id, competencia_id),
  FOREIGN KEY (area_id, competencia_id) REFERENCES whoo.competencia (area_id, id),
  FOREIGN KEY (area_id, grupo_id) REFERENCES whoo.grupo (area_id, id)
);
CREATE INDEX competencia_contexto_competencia ON whoo.competencia_contexto (area_id, competencia_id);

-- Listas do F01: funções (atuais e anteriores) e especialidades da QMDA.
CREATE TABLE whoo.funcao (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  area_id uuid NOT NULL REFERENCES whoo.area (id),
  nome text NOT NULL CHECK (length(nome) BETWEEN 1 AND 200),
  pode_ser_atual boolean NOT NULL,
  ordem integer NOT NULL,
  estado text NOT NULL DEFAULT 'ativa' CHECK (estado IN ('ativa', 'descontinuada')),
  UNIQUE (area_id, id)
);
CREATE UNIQUE INDEX funcao_nome ON whoo.funcao (area_id, lower(nome));

CREATE TABLE whoo.especialidade (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  area_id uuid NOT NULL REFERENCES whoo.area (id),
  nome text NOT NULL CHECK (length(nome) BETWEEN 1 AND 200),
  ordem integer NOT NULL,
  estado text NOT NULL DEFAULT 'ativa' CHECK (estado IN ('ativa', 'descontinuada')),
  UNIQUE (area_id, id)
);
CREATE UNIQUE INDEX especialidade_nome ON whoo.especialidade (area_id, lower(nome));

-- RLS forçado e isolamento por área em todas as tabelas do catálogo.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['escala', 'escala_valor', 'tipo_competencia', 'area_competencia', 'grupo',
                           'competencia', 'competencia_contexto', 'funcao', 'especialidade'] LOOP
    EXECUTE format('ALTER TABLE whoo.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE whoo.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY %I ON whoo.%I USING (area_id = whoo.area_atual()) WITH CHECK (area_id = whoo.area_atual())',
      t || '_isolamento', t);
  END LOOP;
END
$$;

-- A API lê tudo e o gestor de competências altera (a permissão é verificada no serviço).
-- Sem DELETE: descontinuar e fundir guardam o histórico (RF06). A exceção são os contextos:
-- tirar uma competência de um grupo não apaga avaliações, que se ligam à competência.
GRANT SELECT, INSERT ON whoo.escala, whoo.escala_valor, whoo.tipo_competencia TO whoo_app;
GRANT SELECT, INSERT, UPDATE ON whoo.area_competencia, whoo.grupo, whoo.competencia, whoo.funcao,
  whoo.especialidade TO whoo_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON whoo.competencia_contexto TO whoo_app;
GRANT UPDATE (nome, descricao) ON whoo.escala_valor TO whoo_app;
