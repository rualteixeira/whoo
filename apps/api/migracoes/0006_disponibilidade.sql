-- Fase 3: disponibilidade (D-03, módulo pessoas) e índices da pesquisa. Corre como whoo_owner.

-- Disponibilidade declarada na app (D-03): o colaborador declara-a e o gestor de recursos
-- também a pode mudar. Uma linha por pessoa; sem linha é "por declarar", nunca "disponível"
-- (regra 4). As alterações ficam na auditoria, escrita pelo serviço na mesma transação.
CREATE TABLE whoo.disponibilidade (
  area_id uuid NOT NULL,
  pessoa_id uuid PRIMARY KEY,
  estado text NOT NULL CHECK (estado IN ('disponivel', 'em_projeto', 'indisponivel')),
  -- Disponível a partir de, ou em projeto até. Null: já disponível, ou sem data de fim.
  data date,
  nota text CHECK (length(nota) <= 300),
  atualizada_por uuid NOT NULL,
  atualizada_em timestamptz NOT NULL DEFAULT now(),
  CHECK (estado <> 'indisponivel' OR data IS NULL),
  FOREIGN KEY (area_id, pessoa_id) REFERENCES whoo.pessoa (area_id, id),
  FOREIGN KEY (area_id, atualizada_por) REFERENCES whoo.pessoa (area_id, id)
);
ALTER TABLE whoo.disponibilidade ENABLE ROW LEVEL SECURITY;
ALTER TABLE whoo.disponibilidade FORCE ROW LEVEL SECURITY;
CREATE POLICY disponibilidade_isolamento ON whoo.disponibilidade
  USING (area_id = whoo.area_atual()) WITH CHECK (area_id = whoo.area_atual());
GRANT SELECT, INSERT, UPDATE ON whoo.disponibilidade TO whoo_app;

-- Pesquisa: as avaliações de uma competência, de todas as pessoas, por ordem.
CREATE INDEX avaliacao_competencia ON whoo.avaliacao (area_id, competencia_id, pessoa_id, seq);
-- Fusões: encontrar as competências fundidas numa canónica.
CREATE INDEX competencia_fundida_em ON whoo.competencia (area_id, fundida_em) WHERE fundida_em IS NOT NULL;
