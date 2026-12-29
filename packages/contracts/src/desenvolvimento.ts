import { z } from 'zod';
import { Data, DataHora, Uuid } from './comum.ts';

const TextoCurto = (max: number) => z.string().trim().min(1).max(max);
/** Texto opcional: vazio conta como "sem resposta" (null), nunca como um valor inventado. */
const TextoOpcional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((v) => (v ? v : null));

// ================================================================ certificações (RF29, D-11)

export const TipoCertificacao = z.enum(['obtida', 'em_preparacao', 'interesse']);
export type TipoCertificacao = z.infer<typeof TipoCertificacao>;

export const NOMES_TIPO_CERTIFICACAO: Record<TipoCertificacao, string> = {
  obtida: 'Obtida',
  em_preparacao: 'Em preparação',
  interesse: 'De interesse',
};

/** Só para as obtidas. Calcula-se sempre a partir da validade, nunca se guarda. */
export const SituacaoCertificacao = z.enum(['valida', 'a_expirar', 'expirada', 'por_confirmar']);
export type SituacaoCertificacao = z.infer<typeof SituacaoCertificacao>;

export const NOMES_SITUACAO_CERTIFICACAO: Record<SituacaoCertificacao, string> = {
  valida: 'Válida',
  a_expirar: 'A expirar',
  expirada: 'Expirada',
  por_confirmar: 'Validade por confirmar',
};

/** Alerta de expiração: a certificação expira nos próximos 90 dias. */
export const DIAS_AVISO_EXPIRACAO = 90;

/** Soma dias a uma data AAAA-MM-DD, sem fusos. */
export function somarDias(data: string, dias: number): string {
  const d = new Date(`${data}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/**
 * Situação de uma certificação obtida, no dia `hoje` (AAAA-MM-DD). Sem validade e sem a marca
 * "não expira", fica por confirmar: não se inventa uma validade.
 */
export function situacaoCertificacao(
  c: { tipo: TipoCertificacao; validade: string | null; semValidade: boolean },
  hoje: string,
): SituacaoCertificacao | null {
  if (c.tipo !== 'obtida') return null;
  if (c.semValidade) return 'valida';
  if (!c.validade) return 'por_confirmar';
  if (c.validade < hoje) return 'expirada';
  return c.validade <= somarDias(hoje, DIAS_AVISO_EXPIRACAO) ? 'a_expirar' : 'valida';
}

export const Certificacao = z.object({
  id: Uuid,
  tipo: TipoCertificacao,
  designacao: z.string(),
  entidade: z.string().nullable(),
  ano: z.number().int().nullable(),
  validade: Data.nullable(),
  semValidade: z.boolean(),
  identificador: z.string().nullable(),
  situacao: SituacaoCertificacao.nullable(),
  atualizadaEm: DataHora,
});
export type Certificacao = z.infer<typeof Certificacao>;

export const GuardarCertificacao = z
  .object({
    tipo: TipoCertificacao,
    designacao: TextoCurto(200),
    entidade: TextoOpcional(200),
    ano: z.number().int().min(1970).max(2100).nullable(),
    validade: Data.nullable(),
    semValidade: z.boolean(),
    identificador: TextoOpcional(200),
  })
  .superRefine((v, ctx) => {
    if (v.tipo !== 'obtida' && (v.validade || v.semValidade || v.identificador))
      ctx.addIssue({
        code: 'custom',
        message: 'Validade e identificador só numa certificação obtida.',
        path: ['tipo'],
      });
    if (v.semValidade && v.validade)
      ctx.addIssue({
        code: 'custom',
        message: 'Uma certificação sem validade não tem data de validade.',
        path: ['validade'],
      });
  });
export type GuardarCertificacao = z.input<typeof GuardarCertificacao>;

export const MinhasCertificacoes = z.object({ certificacoes: z.array(Certificacao) });
export type MinhasCertificacoes = z.infer<typeof MinhasCertificacoes>;

// ================================================================ interesses e idiomas (RF30, D-12)

/** Por área do catálogo (D-12). São preferências, não níveis. */
export const InteresseArea = z
  .object({
    areaCompetenciaId: Uuid,
    querDesenvolver: z.boolean(),
    /** Prioridade para os próximos 12 meses. */
    prioritario: z.boolean(),
    /** Disponível para dar formação ou mentoria nesta área. */
    podePartilhar: z.boolean(),
  })
  .refine((v) => v.querDesenvolver || v.podePartilhar, 'Escolhe desenvolver ou partilhar.')
  .refine((v) => !v.prioritario || v.querDesenvolver, 'Só é prioritário o que queres desenvolver.');
export type InteresseArea = z.infer<typeof InteresseArea>;

/** F05, área 27: não são níveis; o nível CEFR fica na autoavaliação (D-27). */
export const IdiomaPerfil = z
  .object({ competenciaId: Uuid, materna: z.boolean(), usoProfissional: z.boolean() })
  .refine((v) => v.materna || v.usoProfissional, 'Escolhe língua materna ou uso profissional.');
export type IdiomaPerfil = z.infer<typeof IdiomaPerfil>;

/** Valida que uma lista não tem a mesma chave duas vezes. */
const semRepetidos =
  <T>(chave: (x: T) => string, mensagem: string) =>
  (lista: T[], ctx: z.RefinementCtx) => {
    const vistas = lista.map(chave);
    if (new Set(vistas).size !== vistas.length) ctx.addIssue({ code: 'custom', message: mensagem });
  };

export const Desenvolvimento = z.object({
  interesses: z
    .array(InteresseArea)
    .max(200)
    .superRefine(semRepetidos((x) => x.areaCompetenciaId, 'Área repetida.')),
  funcoesFuturasIds: z
    .array(Uuid)
    .max(50)
    .superRefine(semRepetidos((x) => x, 'Função repetida.')),
  idiomas: z
    .array(IdiomaPerfil)
    .max(50)
    .superRefine(semRepetidos((x) => x.competenciaId, 'Idioma repetido.')),
});
export type Desenvolvimento = z.infer<typeof Desenvolvimento>;

/** RF30: quem se ofereceu para dar formação ou mentoria, por área do catálogo. */
export const ListaPartilha = z.object({
  areas: z.array(
    z.object({
      areaCompetenciaId: Uuid,
      nome: z.string(),
      pessoas: z.array(z.object({ pessoaId: Uuid, nome: z.string(), cargo: z.string().nullable() })),
    }),
  ),
});
export type ListaPartilha = z.infer<typeof ListaPartilha>;

// ================================================================ propostas de competências (RF25)

export const CampoProposta = z.enum(['outras_ferramentas', 'outros_conhecimentos']);
export type CampoProposta = z.infer<typeof CampoProposta>;

export const NOMES_CAMPO_PROPOSTA: Record<CampoProposta, string> = {
  outras_ferramentas: 'Outras ferramentas',
  outros_conhecimentos: 'Outros conhecimentos',
};

export const EstadoProposta = z.enum(['pendente', 'aprovada', 'fundida', 'rejeitada']);
export type EstadoProposta = z.infer<typeof EstadoProposta>;

export const NOMES_ESTADO_PROPOSTA: Record<EstadoProposta, string> = {
  pendente: 'Por decidir',
  aprovada: 'Aprovada',
  fundida: 'Junta a uma existente',
  rejeitada: 'Rejeitada',
};

/** Minúsculas, sem acentos e com espaços simples: "Ferramenta  X" e "ferramenta x" são iguais. */
export function normalizarTexto(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export const MAX_TEXTO_PROPOSTA = 120;

/** Separa o texto livre em propostas: uma por linha, vírgula ou ponto e vírgula, sem repetidas. */
export function separarPropostas(texto: string): string[] {
  const vistas = new Set<string>();
  const itens: string[] = [];
  for (const parte of texto.split(/[\n\r,;]+/)) {
    const t = parte.replace(/\s+/g, ' ').trim();
    const n = normalizarTexto(t);
    if (!n || vistas.has(n)) continue;
    vistas.add(n);
    itens.push(t);
  }
  return itens;
}

export const ProporCompetencias = z
  .object({
    /** Área do questionário; null nos campos gerais do F05. */
    areaCompetenciaId: Uuid.nullable(),
    campo: CampoProposta,
    texto: z.string().max(2000),
  })
  .superRefine((v, ctx) => {
    const itens = separarPropostas(v.texto);
    if (itens.length === 0)
      ctx.addIssue({ code: 'custom', message: 'Escreve pelo menos uma.', path: ['texto'] });
    if (itens.length > 20)
      ctx.addIssue({ code: 'custom', message: 'No máximo 20 de cada vez.', path: ['texto'] });
    if (itens.some((i) => i.length > MAX_TEXTO_PROPOSTA))
      ctx.addIssue({
        code: 'custom',
        message: `Cada uma com até ${MAX_TEXTO_PROPOSTA} caracteres.`,
        path: ['texto'],
      });
  });
export type ProporCompetencias = z.infer<typeof ProporCompetencias>;

const CompetenciaRef = z.object({
  competenciaId: Uuid,
  nome: z.string(),
  /** A primeira área onde aparece, para abrir o questionário. */
  areaCompetenciaId: Uuid.nullable(),
});

export const ResultadoPropostas = z.object({
  /** Propostas novas, por decidir. */
  criadas: z.array(z.string()),
  /** Já existem no catálogo: basta responder no questionário. */
  existentes: z.array(CompetenciaRef.extend({ texto: z.string() })),
  /** Já tinhas proposto antes. */
  repetidas: z.array(z.string()),
});
export type ResultadoPropostas = z.infer<typeof ResultadoPropostas>;

export const MinhaProposta = z.object({
  id: Uuid,
  texto: z.string(),
  campo: CampoProposta,
  area: z.string().nullable(),
  estado: EstadoProposta,
  competencia: CompetenciaRef.nullable(),
  motivo: z.string().nullable(),
  criadaEm: DataHora,
  decididaEm: DataHora.nullable(),
});
export type MinhaProposta = z.infer<typeof MinhaProposta>;

export const MinhasPropostas = z.object({ propostas: z.array(MinhaProposta) });
export type MinhasPropostas = z.infer<typeof MinhasPropostas>;

/** Para o gestor de competências: as propostas iguais de várias pessoas aparecem juntas. */
export const PropostaAgrupada = z.object({
  textoNormalizado: z.string(),
  /** Como foi escrita da primeira vez. */
  texto: z.string(),
  /** Quantas pessoas propuseram (sem dizer quem). */
  pessoas: z.number().int().positive(),
  campos: z.array(CampoProposta),
  areas: z.array(z.object({ areaCompetenciaId: Uuid, nome: z.string() })),
  estado: EstadoProposta,
  competencia: CompetenciaRef.nullable(),
  motivo: z.string().nullable(),
  primeiraEm: DataHora,
  decididaEm: DataHora.nullable(),
});
export type PropostaAgrupada = z.infer<typeof PropostaAgrupada>;

export const ListaPropostas = z.object({
  pendentes: z.array(PropostaAgrupada),
  /** As 50 decisões mais recentes. */
  decididas: z.array(PropostaAgrupada),
});
export type ListaPropostas = z.infer<typeof ListaPropostas>;

export const DecidirProposta = z.discriminatedUnion('decisao', [
  z.object({
    decisao: z.literal('aprovar'),
    textoNormalizado: TextoCurto(MAX_TEXTO_PROPOSTA),
    nome: TextoCurto(200),
    tipo: TextoCurto(40),
    escalaId: Uuid,
    grupoId: Uuid,
  }),
  z.object({
    decisao: z.literal('fundir'),
    textoNormalizado: TextoCurto(MAX_TEXTO_PROPOSTA),
    competenciaId: Uuid,
  }),
  z.object({
    decisao: z.literal('rejeitar'),
    textoNormalizado: TextoCurto(MAX_TEXTO_PROPOSTA),
    motivo: TextoCurto(500),
  }),
]);
export type DecidirProposta = z.infer<typeof DecidirProposta>;

// ================================================================ sugestões a partir do CV (RF31)

/** O texto do CV só serve para procurar nomes do catálogo: não se guarda nem vai para os logs. */
export const SugerirDoCv = z.object({ texto: z.string().min(1).max(200_000) });
export type SugerirDoCv = z.infer<typeof SugerirDoCv>;

/** Nunca leva nível: o nível é sempre indicado pelo colaborador (RF31). */
export const SugestoesCv = z.object({
  sugestoes: z.array(
    z.object({
      competenciaId: Uuid,
      nome: z.string(),
      areaCompetenciaId: Uuid,
      area: z.string(),
      respondida: z.boolean(),
    }),
  ),
});
export type SugestoesCv = z.infer<typeof SugestoesCv>;
