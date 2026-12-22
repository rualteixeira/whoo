-- Fase 1: base. Corre como whoo_owner (o migrador faz SET ROLE whoo_owner).
-- A API liga-se como membro de whoo_app: não é dona das tabelas nem tem BYPASSRLS.
-- As políticas não têm TO, por isso aplicam-se a toda a gente, dono incluído (FORCE).

CREATE SCHEMA whoo;
GRANT USAGE ON SCHEMA whoo TO whoo_app;

-- Contexto da transação, definido pela API com set_config(..., true).
CREATE FUNCTION whoo.area_atual() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('whoo.area_id', true), '')::uuid $$;

CREATE FUNCTION whoo.entra_oid_atual() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('whoo.entra_oid', true), '')::uuid $$;

CREATE FUNCTION whoo.sessao_hash_atual() RETURNS text
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('whoo.sessao_hash', true), '') $$;

-- Impede UPDATE e DELETE em tabelas só de acrescento, mesmo para o dono.
CREATE FUNCTION whoo.recusar_alteracao() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  RAISE EXCEPTION 'A tabela % só aceita novos registos.', TG_TABLE_NAME
    USING ERRCODE = 'insufficient_privilege';
END
$$;

-- Área (organização, o "tenant"). Não tem area_id porque é a própria área.
-- Toda a gente pode ler a lista de áreas; só o dono cria áreas.
CREATE TABLE whoo.area (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL UNIQUE CHECK (codigo ~ '^[A-Z0-9_]{2,20}$'),
  nome text NOT NULL CHECK (length(nome) BETWEEN 1 AND 200),
  criado_em timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE whoo.area ENABLE ROW LEVEL SECURITY;
CREATE POLICY area_leitura ON whoo.area FOR SELECT USING (true);
GRANT SELECT ON whoo.area TO whoo_app;

CREATE TABLE whoo.configuracao_area (
  area_id uuid PRIMARY KEY REFERENCES whoo.area (id),
  -- Pertence à área quem está abaixo desta pessoa na hierarquia do Entra (D-15).
  responsavel_entra_oid uuid NOT NULL,
  limiar_frescura_meses integer NOT NULL DEFAULT 3 CHECK (limiar_frescura_meses BETWEEN 1 AND 24),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE whoo.configuracao_area ENABLE ROW LEVEL SECURITY;
ALTER TABLE whoo.configuracao_area FORCE ROW LEVEL SECURITY;
CREATE POLICY configuracao_area_isolamento ON whoo.configuracao_area
  USING (area_id = whoo.area_atual()) WITH CHECK (area_id = whoo.area_atual());
GRANT SELECT, UPDATE ON whoo.configuracao_area TO whoo_app;

-- Pessoas, sincronizadas do Entra ID. A chave é o ID de objeto; o email pode mudar (regra 13).
-- A chefia é uma só e vem do Entra; a app não a edita (regra 12).
CREATE TABLE whoo.pessoa (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  area_id uuid NOT NULL REFERENCES whoo.area (id),
  entra_oid uuid NOT NULL UNIQUE,
  nome text NOT NULL,
  email text,
  cargo text,
  chefia_entra_oid uuid CHECK (chefia_entra_oid IS DISTINCT FROM entra_oid),
  estado text NOT NULL DEFAULT 'ativo' CHECK (estado IN ('ativo', 'inativo')),
  sincronizado_em timestamptz NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (area_id, id)
);
CREATE INDEX pessoa_chefia ON whoo.pessoa (area_id, chefia_entra_oid);
ALTER TABLE whoo.pessoa ENABLE ROW LEVEL SECURITY;
ALTER TABLE whoo.pessoa FORCE ROW LEVEL SECURITY;
-- No login ainda não se conhece a área: a pessoa pode ler só a sua linha, pelo ID Entra.
CREATE POLICY pessoa_leitura ON whoo.pessoa FOR SELECT
  USING (area_id = whoo.area_atual() OR entra_oid = whoo.entra_oid_atual());
CREATE POLICY pessoa_insercao ON whoo.pessoa FOR INSERT WITH CHECK (area_id = whoo.area_atual());
CREATE POLICY pessoa_alteracao ON whoo.pessoa FOR UPDATE
  USING (area_id = whoo.area_atual()) WITH CHECK (area_id = whoo.area_atual());
-- Sem DELETE: quem sai passa a inativo (D-14).
GRANT SELECT, INSERT, UPDATE ON whoo.pessoa TO whoo_app;

CREATE TABLE whoo.papel_atribuido (
  area_id uuid NOT NULL,
  pessoa_id uuid NOT NULL,
  papel text NOT NULL CHECK (papel IN ('requisitante', 'gestor_recursos', 'gestor_competencias')),
  atribuido_por uuid,
  atribuido_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (pessoa_id, papel),
  FOREIGN KEY (area_id, pessoa_id) REFERENCES whoo.pessoa (area_id, id)
);
ALTER TABLE whoo.papel_atribuido ENABLE ROW LEVEL SECURITY;
ALTER TABLE whoo.papel_atribuido FORCE ROW LEVEL SECURITY;
CREATE POLICY papel_atribuido_isolamento ON whoo.papel_atribuido
  USING (area_id = whoo.area_atual()) WITH CHECK (area_id = whoo.area_atual());
GRANT SELECT, INSERT, DELETE ON whoo.papel_atribuido TO whoo_app;

-- Sessões da web. Guarda-se só o hash do token do cookie.
CREATE TABLE whoo.sessao (
  id_hash text PRIMARY KEY CHECK (id_hash ~ '^[0-9a-f]{64}$'),
  area_id uuid NOT NULL,
  pessoa_id uuid NOT NULL,
  origem text NOT NULL CHECK (origem IN ('entra', 'simulado')),
  criada_em timestamptz NOT NULL DEFAULT now(),
  expira_em timestamptz NOT NULL,
  FOREIGN KEY (area_id, pessoa_id) REFERENCES whoo.pessoa (area_id, id)
);
CREATE INDEX sessao_pessoa ON whoo.sessao (area_id, pessoa_id);
ALTER TABLE whoo.sessao ENABLE ROW LEVEL SECURITY;
ALTER TABLE whoo.sessao FORCE ROW LEVEL SECURITY;
-- Ao receber um pedido ainda não se conhece a área: lê-se a sessão pelo hash do cookie.
CREATE POLICY sessao_leitura ON whoo.sessao FOR SELECT
  USING (area_id = whoo.area_atual() OR id_hash = whoo.sessao_hash_atual());
CREATE POLICY sessao_insercao ON whoo.sessao FOR INSERT WITH CHECK (area_id = whoo.area_atual());
CREATE POLICY sessao_remocao ON whoo.sessao FOR DELETE
  USING (area_id = whoo.area_atual() OR id_hash = whoo.sessao_hash_atual());
GRANT SELECT, INSERT, DELETE ON whoo.sessao TO whoo_app;

-- Auditoria: só se acrescenta (regra 11). Grava-se na mesma transação da alteração.
CREATE TABLE whoo.auditoria (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  area_id uuid NOT NULL REFERENCES whoo.area (id),
  entidade text NOT NULL,
  entidade_id text NOT NULL,
  acao text NOT NULL,
  autor_tipo text NOT NULL CHECK (autor_tipo IN ('pessoa', 'sistema')),
  autor_pessoa_id uuid,
  em timestamptz NOT NULL DEFAULT now(),
  antes jsonb,
  depois jsonb,
  CHECK (autor_tipo = 'sistema' OR autor_pessoa_id IS NOT NULL)
);
CREATE INDEX auditoria_entidade ON whoo.auditoria (area_id, entidade, entidade_id);
CREATE INDEX auditoria_em ON whoo.auditoria (area_id, em DESC);
ALTER TABLE whoo.auditoria ENABLE ROW LEVEL SECURITY;
ALTER TABLE whoo.auditoria FORCE ROW LEVEL SECURITY;
CREATE POLICY auditoria_isolamento ON whoo.auditoria
  USING (area_id = whoo.area_atual()) WITH CHECK (area_id = whoo.area_atual());
CREATE TRIGGER auditoria_so_acrescenta
  BEFORE UPDATE OR DELETE ON whoo.auditoria
  FOR EACH ROW EXECUTE FUNCTION whoo.recusar_alteracao();
CREATE TRIGGER auditoria_sem_truncate
  BEFORE TRUNCATE ON whoo.auditoria
  FOR EACH STATEMENT EXECUTE FUNCTION whoo.recusar_alteracao();
GRANT SELECT, INSERT ON whoo.auditoria TO whoo_app;
