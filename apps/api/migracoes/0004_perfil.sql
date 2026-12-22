-- Fase 2: caracterização profissional (RF01, F01), módulo pessoas. Corre como whoo_owner.
-- Valores em falta ficam a NULL: sem resposta não é zero (regra 4).
-- As alterações ficam na auditoria (regra 11), escrita pelo serviço na mesma transação.

CREATE TABLE whoo.perfil (
  area_id uuid NOT NULL,
  pessoa_id uuid PRIMARY KEY,
  funcao_atual_id uuid,
  anos_ti smallint CHECK (anos_ti BETWEEN 0 AND 60),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (area_id, pessoa_id) REFERENCES whoo.pessoa (area_id, id),
  FOREIGN KEY (area_id, funcao_atual_id) REFERENCES whoo.funcao (area_id, id)
);

CREATE TABLE whoo.perfil_especialidade (
  area_id uuid NOT NULL,
  pessoa_id uuid NOT NULL,
  especialidade_id uuid NOT NULL,
  anos smallint NOT NULL CHECK (anos BETWEEN 0 AND 60),
  PRIMARY KEY (pessoa_id, especialidade_id),
  FOREIGN KEY (area_id, pessoa_id) REFERENCES whoo.pessoa (area_id, id),
  FOREIGN KEY (area_id, especialidade_id) REFERENCES whoo.especialidade (area_id, id)
);

CREATE TABLE whoo.perfil_funcao_anterior (
  area_id uuid NOT NULL,
  pessoa_id uuid NOT NULL,
  funcao_id uuid NOT NULL,
  PRIMARY KEY (pessoa_id, funcao_id),
  FOREIGN KEY (area_id, pessoa_id) REFERENCES whoo.pessoa (area_id, id),
  FOREIGN KEY (area_id, funcao_id) REFERENCES whoo.funcao (area_id, id)
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['perfil', 'perfil_especialidade', 'perfil_funcao_anterior'] LOOP
    EXECUTE format('ALTER TABLE whoo.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE whoo.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY %I ON whoo.%I USING (area_id = whoo.area_atual()) WITH CHECK (area_id = whoo.area_atual())',
      t || '_isolamento', t);
  END LOOP;
END
$$;

GRANT SELECT, INSERT, UPDATE ON whoo.perfil TO whoo_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON whoo.perfil_especialidade, whoo.perfil_funcao_anterior TO whoo_app;
