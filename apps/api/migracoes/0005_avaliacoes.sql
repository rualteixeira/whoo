-- Fase 2: autoavaliação (RF02, RF04, RF17, RF28), módulo avaliacoes. Corre como whoo_owner.

-- Avaliação: só se acrescenta (regra 2). Cada linha guarda valor, data, fonte e autor (RF04).
-- O valor é exatamente um de: nível 0 a 4, CEFR, ou N/A (regras 3 e 6). Sem resposta não
-- gera linha (regra 4). A data de confirmação é por competência (RF17): é a data da linha
-- mais recente, seja declaração ou confirmação.
CREATE TABLE whoo.avaliacao (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Ordem estável entre linhas da mesma transação (mesmo now()).
  seq bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  area_id uuid NOT NULL,
  pessoa_id uuid NOT NULL,
  competencia_id uuid NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('declaracao', 'confirmacao', 'validacao')),
  fonte text NOT NULL CHECK (fonte IN ('autoavaliacao', 'filtro_area', 'carga_inicial', 'validacao')),
  nivel smallint CHECK (nivel BETWEEN 0 AND 4),
  cefr text CHECK (cefr IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  na boolean NOT NULL DEFAULT false,
  comentario text CHECK (length(comentario) <= 2000),
  autor_tipo text NOT NULL CHECK (autor_tipo IN ('pessoa', 'sistema')),
  autor_pessoa_id uuid,
  em timestamptz NOT NULL DEFAULT now(),
  CHECK ((nivel IS NOT NULL)::int + (cefr IS NOT NULL)::int + na::int = 1),
  CHECK (autor_tipo = 'sistema' OR autor_pessoa_id IS NOT NULL),
  CHECK (fonte <> 'filtro_area' OR nivel = 0),
  FOREIGN KEY (area_id, pessoa_id) REFERENCES whoo.pessoa (area_id, id),
  FOREIGN KEY (area_id, autor_pessoa_id) REFERENCES whoo.pessoa (area_id, id),
  FOREIGN KEY (area_id, competencia_id) REFERENCES whoo.competencia (area_id, id)
);
CREATE INDEX avaliacao_pessoa ON whoo.avaliacao (area_id, pessoa_id, competencia_id, seq DESC);

-- O campo do valor tem de bater com a escala da competência: CEFR só em idiomas,
-- nível ou N/A nas outras (regra 6). Os idiomas não aceitam N/A nem 0 (RF02).
CREATE FUNCTION whoo.avaliacao_valida_escala() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
DECLARE tipo_escala text;
BEGIN
  -- Os triggers BEFORE correm antes do WITH CHECK do RLS: recusa-se já a escrita noutra área.
  IF NEW.area_id IS DISTINCT FROM whoo.area_atual() THEN
    RAISE EXCEPTION 'Avaliação fora da área atual.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT e.tipo INTO tipo_escala
    FROM whoo.competencia c JOIN whoo.escala e ON e.area_id = c.area_id AND e.id = c.escala_id
   WHERE c.area_id = NEW.area_id AND c.id = NEW.competencia_id;
  IF tipo_escala IS NULL THEN
    RAISE EXCEPTION 'Competência desconhecida.' USING ERRCODE = 'foreign_key_violation';
  END IF;
  IF (tipo_escala = 'cefr' AND NEW.cefr IS NULL) OR (tipo_escala = 'nivel' AND NEW.cefr IS NOT NULL) THEN
    RAISE EXCEPTION 'O valor não pertence à escala da competência.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER avaliacao_escala BEFORE INSERT ON whoo.avaliacao
  FOR EACH ROW EXECUTE FUNCTION whoo.avaliacao_valida_escala();

-- Cada vez que a pessoa guarda uma área: a resposta ao filtro (null se a área não tem
-- filtro) e a data. Também só se acrescenta.
CREATE TABLE whoo.revisao_area (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  area_id uuid NOT NULL,
  pessoa_id uuid NOT NULL,
  area_competencia_id uuid NOT NULL,
  filtro boolean,
  autor_tipo text NOT NULL CHECK (autor_tipo IN ('pessoa', 'sistema')),
  autor_pessoa_id uuid,
  em timestamptz NOT NULL DEFAULT now(),
  CHECK (autor_tipo = 'sistema' OR autor_pessoa_id IS NOT NULL),
  FOREIGN KEY (area_id, pessoa_id) REFERENCES whoo.pessoa (area_id, id),
  FOREIGN KEY (area_id, autor_pessoa_id) REFERENCES whoo.pessoa (area_id, id),
  FOREIGN KEY (area_id, area_competencia_id) REFERENCES whoo.area_competencia (area_id, id)
);
CREATE INDEX revisao_area_pessoa ON whoo.revisao_area (area_id, pessoa_id, area_competencia_id, seq DESC);

-- Rascunho por área (RF28): muda à vontade e desaparece quando a área é guardada.
CREATE TABLE whoo.rascunho (
  area_id uuid NOT NULL,
  pessoa_id uuid NOT NULL,
  area_competencia_id uuid NOT NULL,
  filtro boolean,
  respostas jsonb NOT NULL CHECK (jsonb_typeof(respostas) = 'array'),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (pessoa_id, area_competencia_id),
  FOREIGN KEY (area_id, pessoa_id) REFERENCES whoo.pessoa (area_id, id),
  FOREIGN KEY (area_id, area_competencia_id) REFERENCES whoo.area_competencia (area_id, id)
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['avaliacao', 'revisao_area', 'rascunho'] LOOP
    EXECUTE format('ALTER TABLE whoo.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE whoo.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY %I ON whoo.%I USING (area_id = whoo.area_atual()) WITH CHECK (area_id = whoo.area_atual())',
      t || '_isolamento', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['avaliacao', 'revisao_area'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON whoo.%I
                    FOR EACH ROW EXECUTE FUNCTION whoo.recusar_alteracao()', t || '_so_acrescenta', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON whoo.%I
                    FOR EACH STATEMENT EXECUTE FUNCTION whoo.recusar_alteracao()', t || '_sem_truncate', t);
  END LOOP;
END
$$;

-- Sem UPDATE nem DELETE para a API nas tabelas só de acrescento; o trigger trava até o dono.
GRANT SELECT, INSERT ON whoo.avaliacao, whoo.revisao_area TO whoo_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON whoo.rascunho TO whoo_app;
