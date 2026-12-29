-- Fase 4: pedidos de recursos, candidatos e atribuições (RF11 a RF16), módulo pedidos.
-- Corre como whoo_owner.

-- Pedido de recurso (RF11). Cliente e oportunidade são texto livre até haver a lista
-- oficial (D-10); pelo menos um dos dois é obrigatório. Estados e transições: D-07 e regra 10.
CREATE TABLE whoo.pedido (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  area_id uuid NOT NULL,
  cliente text CHECK (length(cliente) BETWEEN 1 AND 200),
  oportunidade text CHECK (length(oportunidade) BETWEEN 1 AND 200),
  descricao text CHECK (length(descricao) <= 2000),
  quantidade smallint NOT NULL CHECK (quantidade BETWEEN 1 AND 50),
  data_inicio date NOT NULL,
  duracao_meses smallint NOT NULL CHECK (duracao_meses BETWEEN 1 AND 60),
  estado text NOT NULL DEFAULT 'aberto'
    CHECK (estado IN ('aberto', 'em_avaliacao', 'satisfeito', 'fechado_sem_satisfacao')),
  -- RF15: fechar sem satisfação exige motivo.
  motivo_fecho text CHECK (length(motivo_fecho) <= 1000),
  requisitante_id uuid NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  fechado_em timestamptz,
  UNIQUE (area_id, id),
  CHECK (cliente IS NOT NULL OR oportunidade IS NOT NULL),
  CHECK (estado <> 'fechado_sem_satisfacao' OR length(btrim(motivo_fecho)) > 0),
  CHECK ((estado IN ('satisfeito', 'fechado_sem_satisfacao')) = (fechado_em IS NOT NULL)),
  FOREIGN KEY (area_id, requisitante_id) REFERENCES whoo.pessoa (area_id, id)
);
CREATE INDEX pedido_lista ON whoo.pedido (area_id, criado_em DESC);

-- Perfil pretendido (RF11): condições E, cada uma com alternativas OU, como na pesquisa,
-- para os candidatos sugeridos usarem a mesma lógica (RF12). O mínimo é um nível de 0 a 4
-- ou um nível CEFR (regra 6). Não se altera depois de criado.
CREATE TABLE whoo.pedido_competencia (
  area_id uuid NOT NULL,
  pedido_id uuid NOT NULL,
  condicao smallint NOT NULL CHECK (condicao BETWEEN 0 AND 19),
  competencia_id uuid NOT NULL,
  nivel_minimo smallint CHECK (nivel_minimo BETWEEN 0 AND 4),
  cefr_minimo text CHECK (cefr_minimo IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  PRIMARY KEY (pedido_id, condicao, competencia_id),
  CHECK ((nivel_minimo IS NOT NULL)::int + (cefr_minimo IS NOT NULL)::int = 1),
  FOREIGN KEY (area_id, pedido_id) REFERENCES whoo.pedido (area_id, id),
  FOREIGN KEY (area_id, competencia_id) REFERENCES whoo.competencia (area_id, id)
);

-- Candidatos de um pedido (RF13). Estado atual: proposto, aceite, rejeitado ou atribuído;
-- cada decisão guarda quem e quando, e fica também em pedido_evento e na auditoria.
CREATE TABLE whoo.atribuicao (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  area_id uuid NOT NULL,
  pedido_id uuid NOT NULL,
  pessoa_id uuid NOT NULL,
  estado text NOT NULL DEFAULT 'proposto' CHECK (estado IN ('proposto', 'aceite', 'rejeitado', 'atribuido')),
  proposta_por uuid NOT NULL,
  proposta_em timestamptz NOT NULL DEFAULT now(),
  decidida_por uuid,
  decidida_em timestamptz,
  UNIQUE (pedido_id, pessoa_id),
  CHECK ((estado = 'proposto') = (decidida_por IS NULL)),
  CHECK ((decidida_por IS NULL) = (decidida_em IS NULL)),
  FOREIGN KEY (area_id, pedido_id) REFERENCES whoo.pedido (area_id, id),
  FOREIGN KEY (area_id, pessoa_id) REFERENCES whoo.pessoa (area_id, id),
  FOREIGN KEY (area_id, proposta_por) REFERENCES whoo.pessoa (area_id, id),
  FOREIGN KEY (area_id, decidida_por) REFERENCES whoo.pessoa (area_id, id)
);
CREATE INDEX atribuicao_pessoa ON whoo.atribuicao (area_id, pessoa_id);

-- Histórico do pedido (RF14): criação, mudanças de estado, propostas e decisões, com autor
-- e data. Só se acrescenta.
CREATE TABLE whoo.pedido_evento (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  area_id uuid NOT NULL,
  pedido_id uuid NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('criado', 'estado', 'proposta', 'decisao')),
  -- Estado do pedido (tipo estado) ou da atribuição (tipo decisao), antes e depois.
  de text,
  para text,
  pessoa_id uuid,
  motivo text CHECK (length(motivo) <= 1000),
  autor_pessoa_id uuid NOT NULL,
  em timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (area_id, pedido_id) REFERENCES whoo.pedido (area_id, id),
  FOREIGN KEY (area_id, pessoa_id) REFERENCES whoo.pessoa (area_id, id),
  FOREIGN KEY (area_id, autor_pessoa_id) REFERENCES whoo.pessoa (area_id, id)
);
CREATE INDEX pedido_evento_pedido ON whoo.pedido_evento (area_id, pedido_id, seq);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['pedido', 'pedido_competencia', 'atribuicao', 'pedido_evento'] LOOP
    EXECUTE format('ALTER TABLE whoo.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE whoo.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY %I ON whoo.%I USING (area_id = whoo.area_atual()) WITH CHECK (area_id = whoo.area_atual())',
      t || '_isolamento', t);
  END LOOP;
END
$$;

GRANT SELECT, INSERT, UPDATE ON whoo.pedido TO whoo_app;
GRANT SELECT, INSERT ON whoo.pedido_competencia TO whoo_app;
GRANT SELECT, INSERT, UPDATE ON whoo.atribuicao TO whoo_app;
GRANT SELECT, INSERT ON whoo.pedido_evento TO whoo_app;
