-- Fase 5: convites de revisão, lembretes e cópias ao team lead (RF18, RF32), módulo notificacoes.
-- Corre como whoo_owner.

-- Caixa de saída. Cada notificação é criada na mesma transação do que a provoca e é enviada
-- depois por um adaptador (Teams e email; simulado em desenvolvimento). A linha fica como
-- registo do que foi, ou seria, enviado.
CREATE TABLE whoo.notificacao (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  area_id uuid NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('convite_proposta', 'convite_fim_projeto', 'lembrete_trimestral', 'copia_team_lead')),
  destinatario_id uuid NOT NULL,
  -- De quem trata, quando não é o destinatário (a cópia ao team lead).
  sobre_id uuid,
  -- Evita duplicados: a atribuição, o pedido ou o trimestre que a originou.
  referencia text NOT NULL CHECK (length(referencia) BETWEEN 1 AND 200),
  -- Competências a rever (canónicas). Nunca leva níveis.
  competencia_ids uuid[] NOT NULL DEFAULT '{}',
  assunto text NOT NULL CHECK (length(assunto) <= 200),
  texto text NOT NULL CHECK (length(texto) <= 2000),
  estado text NOT NULL DEFAULT 'pendente' CHECK (estado IN ('pendente', 'enviada', 'falhou')),
  canal text CHECK (canal IN ('simulado', 'teams', 'email')),
  tentativas smallint NOT NULL DEFAULT 0,
  criada_em timestamptz NOT NULL DEFAULT now(),
  enviada_em timestamptz,
  UNIQUE (area_id, tipo, destinatario_id, referencia),
  CHECK ((estado = 'enviada') = (enviada_em IS NOT NULL)),
  FOREIGN KEY (area_id, destinatario_id) REFERENCES whoo.pessoa (area_id, id),
  FOREIGN KEY (area_id, sobre_id) REFERENCES whoo.pessoa (area_id, id)
);
CREATE INDEX notificacao_pendente ON whoo.notificacao (area_id, criada_em) WHERE estado = 'pendente';
CREATE INDEX notificacao_destinatario ON whoo.notificacao (area_id, destinatario_id, criada_em DESC);

ALTER TABLE whoo.notificacao ENABLE ROW LEVEL SECURITY;
ALTER TABLE whoo.notificacao FORCE ROW LEVEL SECURITY;
CREATE POLICY notificacao_isolamento ON whoo.notificacao
  USING (area_id = whoo.area_atual()) WITH CHECK (area_id = whoo.area_atual());
-- UPDATE só para marcar o envio; não se apagam.
GRANT SELECT, INSERT, UPDATE ON whoo.notificacao TO whoo_app;
