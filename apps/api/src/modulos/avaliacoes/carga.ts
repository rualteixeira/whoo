// RF03 e D-49: carga inicial das respostas dos formulários F01 a F05 (exportação do Forms).
// Distingue N/A, 0 e em branco (regras 3 e 4); "Não" no filtro de área é 0 em todos os itens (regra 5);
// liga as pessoas por email ao ID Entra no momento da carga; o relatório não leva dados pessoais.
import { normalizarTexto, valoresIguais, type Valor as ValorAvaliacao } from '@whoo/contracts';
import { inArray } from 'drizzle-orm';
import type pg from 'pg';
import { emTransacao, type Transacao } from '../../bd/contexto.ts';
import { avaliacao, revisaoArea } from '../../bd/esquema.ts';
import type { Linhas, Valor } from '../../ficheiros/tabela.ts';
import { registarAuditoria, SISTEMA } from '../auditoria/servico.ts';
import { infoCompetencias, lerCatalogo } from '../catalogo/servico.ts';
import { pessoasPorEmail } from '../pessoas/servico.ts';

export const FORMULARIOS = ['F01', 'F02', 'F03', 'F04', 'F05'] as const;
export type Formulario = (typeof FORMULARIOS)[number];

export interface CompetenciaDaCarga {
  id: string;
  nome: string;
  tipoEscala: 'nivel' | 'cefr';
}

export interface AreaDaCarga {
  id: string;
  codigo: string;
  nome: string;
  formulario: string | null;
  temFiltro: boolean;
  competencias: CompetenciaDaCarga[];
}

/** Um problema do ficheiro. Nunca leva emails, nomes nem valores: só onde está e porquê. */
export interface Rejeicao {
  ficheiro: string;
  /** A linha da folha (como o Excel a numera), ou null se é do ficheiro todo. */
  linha: number | null;
  /** O cabeçalho da coluna, que vem do formulário e não da pessoa. */
  coluna: string | null;
  motivo: string;
}

export interface RespostaLida {
  ficheiro: string;
  linha: number;
  email: string;
  em: Date;
  /** Competência → valor. Sem resposta não entra (regra 4). */
  valores: Map<string, ValorAvaliacao>;
  /** Área → resposta à pergunta de filtro. */
  filtros: Map<string, boolean>;
}

export interface Interpretacao {
  respostas: RespostaLida[];
  rejeicoes: Rejeicao[];
  /** Cabeçalhos que não correspondem a nada do catálogo deste formulário. */
  colunasIgnoradas: string[];
  colunasReconhecidas: number;
}

export interface OpcoesInterpretacao {
  /** Como ler datas em texto "1/2/2026": dia/mês (Portugal) ou mês/dia (Forms em inglês). */
  datas: 'dmy' | 'mdy';
  /** Cabeçalho normalizado → "ignorar", "filtro:<código da área>" ou o nome de uma competência. */
  mapa?: Map<string, string> | undefined;
  /** Para validar datas no futuro. */
  agora?: Date | undefined;
}

// ================================================================ colunas

/** Colunas do Forms que não são respostas. */
const META =
  /^(id|start time|hora de inicio|name|nome|last modified time|hora da ultima modificacao|total points|pontos totais|quiz feedback|comentarios do teste|grade posted time|hora de publicacao da nota)$/;
const EMAIL = /^(email|e-mail|endereco de (e-)?mail|correio eletronico)$/;
const CONCLUSAO = /^(completion time|hora de conclusao)$/;

type Coluna =
  | { tipo: 'email' }
  | { tipo: 'data' }
  | { tipo: 'competencia'; c: CompetenciaDaCarga }
  | { tipo: 'filtro'; area: AreaDaCarga }
  | { tipo: 'ignorar' };

/** O cabeçalho termina no nome (o Forms junta pergunta e linha: "Pergunta.Linha" ou "Pergunta [Linha]"). */
const terminaEm = (h: string, n: string) =>
  h === n || ['.', ' - ', ': ', ' – '].some((s) => h.endsWith(s + n)) || h.endsWith(`[${n}]`);

function classificar(
  cabecalho: string,
  areas: readonly AreaDaCarga[],
  mapa: Map<string, string> | undefined,
): Coluna | 'ambigua' | null {
  const h = normalizarTexto(cabecalho);
  if (!h || META.test(h)) return { tipo: 'ignorar' };
  if (EMAIL.test(h)) return { tipo: 'email' };
  if (CONCLUSAO.test(h)) return { tipo: 'data' };
  const competencias = areas.flatMap((a) => a.competencias);

  const explicito = mapa?.get(h);
  if (explicito !== undefined) {
    if (explicito === 'ignorar') return { tipo: 'ignorar' };
    const filtro = /^filtro:(.+)$/.exec(explicito);
    if (filtro) {
      const area = areas.find((a) => a.codigo === filtro[1]!.trim() && a.temFiltro);
      return area ? { tipo: 'filtro', area } : null;
    }
    const c = competencias.find((x) => normalizarTexto(x.nome) === normalizarTexto(explicito));
    return c ? { tipo: 'competencia', c } : null;
  }

  // A competência com o nome mais comprido que fecha o cabeçalho ("Testes de API REST" e não "REST").
  const candidatas = competencias
    .map((c) => ({ c, n: normalizarTexto(c.nome) }))
    .filter((x) => x.n.length > 1 && terminaEm(h, x.n))
    .sort((a, b) => b.n.length - a.n.length);
  if (candidatas.length) {
    const melhores = candidatas.filter((x) => x.n.length === candidatas[0]!.n.length);
    if (new Set(melhores.map((x) => x.c.id)).size > 1) return 'ambigua';
    return { tipo: 'competencia', c: melhores[0]!.c };
  }

  // A pergunta de filtro nomeia a área ("Tens experiência em Automação de Testes?").
  const filtros = areas
    .filter((a) => a.temFiltro && h.includes(normalizarTexto(a.nome)))
    .sort((a, b) => b.nome.length - a.nome.length);
  if (filtros.length) return { tipo: 'filtro', area: filtros[0]! };
  return null;
}

// ================================================================ valores

const texto = (v: Valor) => (v === null ? '' : normalizarTexto(String(v)));

/** N/A, 0 a 4 ou CEFR; null se em branco; 'invalido' se não se percebe. Nunca inventa (regra 4). */
export function lerValor(v: Valor, escala: 'nivel' | 'cefr'): ValorAvaliacao | null | 'invalido' {
  const s = texto(v);
  if (!s) return null;
  if (escala === 'nivel') {
    if (s === 'na' || s === 'n.a.' || s.startsWith('n/a') || s.startsWith('nao consigo avaliar'))
      return { tipo: 'na' };
    const n = /^([0-4])(?![0-9.,])/.exec(s);
    if (n) return { tipo: 'nivel', nivel: Number(n[1]) as 0 | 1 | 2 | 3 | 4 };
    return 'invalido';
  }
  const c = /^(a1|a2|b1|b2|c1|c2)(?![0-9a-z])/.exec(s);
  return c ? { tipo: 'cefr', cefr: c[1]!.toUpperCase() as 'A1' } : 'invalido';
}

export function lerFiltro(v: Valor): boolean | null | 'invalido' {
  const s = texto(v);
  if (!s) return null;
  if (s === 'sim' || s === 'yes') return true;
  if (s === 'nao' || s === 'no') return false;
  return 'invalido';
}

/** Datas do Forms: número de série do Excel, ISO ou "d/m/aaaa h:mm[:ss]". */
export function lerData(v: Valor, datas: 'dmy' | 'mdy'): Date | null {
  if (v === null) return null;
  if (typeof v === 'number') {
    // Dias desde 30/12/1899; a hora é local, mas um erro de uma hora não muda a frescura.
    return v > 0 ? new Date(Math.round((v - 25569) * 86_400_000)) : null;
  }
  const s = v.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
  if (!m) return null;
  const [a, b] = [Number(m[1]), Number(m[2])];
  const [dia, mes] = datas === 'dmy' ? [a, b] : [b, a];
  const d = new Date(
    Date.UTC(Number(m[3]), mes - 1, dia, Number(m[4] ?? 0), Number(m[5] ?? 0), Number(m[6] ?? 0)),
  );
  return d.getUTCDate() === dia && d.getUTCMonth() === mes - 1 ? d : null;
}

// ================================================================ interpretar um ficheiro

/** Lê as linhas de uma exportação, sem tocar na base de dados. */
export function interpretar(
  ficheiro: string,
  linhas: Linhas,
  areas: readonly AreaDaCarga[],
  o: OpcoesInterpretacao,
): Interpretacao {
  const rejeicoes: Rejeicao[] = [];
  const agora = o.agora ?? new Date();
  const iCabecalho = linhas.findIndex((l) => l.some((v) => v !== null && EMAIL.test(texto(v))));
  if (iCabecalho < 0) {
    return {
      respostas: [],
      rejeicoes: [{ ficheiro, linha: null, coluna: null, motivo: 'Não há uma coluna de email.' }],
      colunasIgnoradas: [],
      colunasReconhecidas: 0,
    };
  }
  const cabecalhos = linhas[iCabecalho]!.map((v) => (v === null ? '' : String(v).trim()));
  const colunas: (Coluna | null)[] = [];
  const colunasIgnoradas: string[] = [];
  const usadas = new Set<string>();
  let iEmail = -1;
  let iData = -1;
  cabecalhos.forEach((cab, j) => {
    const c = classificar(cab, areas, o.mapa);
    if (c === 'ambigua') {
      rejeicoes.push({
        ficheiro,
        linha: null,
        coluna: cab,
        motivo: 'Coluna ambígua: corresponde a várias competências.',
      });
      colunas.push(null);
      return;
    }
    if (c === null) {
      if (cab) colunasIgnoradas.push(cab);
      colunas.push(null);
      return;
    }
    // Uma competência em várias áreas do mesmo formulário tem várias colunas (RF26): contam todas.
    const chave = c.tipo === 'filtro' ? `f:${c.area.id}` : c.tipo;
    if ((c.tipo === 'email' || c.tipo === 'data' || c.tipo === 'filtro') && usadas.has(chave)) {
      rejeicoes.push({ ficheiro, linha: null, coluna: cab, motivo: 'Coluna repetida: só conta a primeira.' });
      colunas.push(null);
      return;
    }
    usadas.add(chave);
    if (c.tipo === 'email') iEmail = j;
    if (c.tipo === 'data') iData = j;
    colunas.push(c);
  });
  if (iData < 0)
    rejeicoes.push({
      ficheiro,
      linha: null,
      coluna: null,
      motivo: 'Não há uma coluna com a hora de conclusão.',
    });

  const respostas: RespostaLida[] = [];
  for (let i = iCabecalho + 1; i < linhas.length; i++) {
    const l = linhas[i] ?? [];
    const numero = i + 1;
    if (l.every((v) => v === null || texto(v) === '')) continue;
    const email = texto(l[iEmail] ?? null);
    if (!email.includes('@')) {
      rejeicoes.push({ ficheiro, linha: numero, coluna: null, motivo: 'Linha sem email.' });
      continue;
    }
    const em = iData < 0 ? null : lerData(l[iData] ?? null, o.datas);
    if (!em || em.getTime() > agora.getTime() + 86_400_000 || em.getUTCFullYear() < 2000) {
      // Sem data não se sabe quando o nível foi confirmado: não se inventa uma (frescura, RF17).
      rejeicoes.push({
        ficheiro,
        linha: numero,
        coluna: null,
        motivo: 'Hora de conclusão em falta ou inválida.',
      });
      continue;
    }
    const r: RespostaLida = { ficheiro, linha: numero, email, em, valores: new Map(), filtros: new Map() };
    const emConflito = new Set<string>();
    colunas.forEach((c, j) => {
      if (!c || (c.tipo !== 'competencia' && c.tipo !== 'filtro')) return;
      const v = l[j] ?? null;
      if (c.tipo === 'filtro') {
        const f = lerFiltro(v);
        if (f === 'invalido')
          rejeicoes.push({
            ficheiro,
            linha: numero,
            coluna: cabecalhos[j]!,
            motivo: 'Resposta ao filtro inválida (Sim ou Não).',
          });
        else if (f !== null) r.filtros.set(c.area.id, f);
        return;
      }
      const valor = lerValor(v, c.c.tipoEscala);
      if (valor === 'invalido')
        rejeicoes.push({
          ficheiro,
          linha: numero,
          coluna: cabecalhos[j]!,
          motivo: c.c.tipoEscala === 'cefr' ? 'Valor inválido (A1 a C2).' : 'Valor inválido (0 a 4 ou N/A).',
        });
      else if (valor !== null) {
        const outro = r.valores.get(c.c.id);
        // A mesma competência respondida duas vezes com valores diferentes: não se escolhe (regra 4).
        if (outro && !valoresIguais(outro, valor)) {
          emConflito.add(c.c.id);
          rejeicoes.push({
            ficheiro,
            linha: numero,
            coluna: cabecalhos[j]!,
            motivo: 'Respostas diferentes para a mesma competência: não se carrega nenhuma.',
          });
        } else r.valores.set(c.c.id, valor);
      }
    });
    for (const id of emConflito) r.valores.delete(id);
    respostas.push(r);
  }
  return {
    respostas,
    rejeicoes,
    colunasIgnoradas,
    colunasReconhecidas: colunas.filter((c) => c && c.tipo !== 'ignorar').length,
  };
}

// ================================================================ catálogo

/** As áreas ativas do catálogo, com o formulário de onde vieram e as competências ativas. */
export async function areasDaCarga(tx: Transacao): Promise<AreaDaCarga[]> {
  const catalogo = await lerCatalogo(tx);
  return catalogo.areas
    .filter((a) => a.estado === 'ativa')
    .map((a) => {
      const vistas = new Map<string, CompetenciaDaCarga>();
      for (const g of a.grupos.filter((x) => x.estado === 'ativa'))
        for (const c of g.competencias.filter((x) => x.estado === 'ativa'))
          vistas.set(c.id, { id: c.id, nome: c.nome, tipoEscala: c.tipoEscala });
      return {
        id: a.id,
        codigo: a.codigo,
        nome: a.nome,
        formulario: a.formulario,
        temFiltro: a.temFiltro,
        competencias: [...vistas.values()],
      };
    });
}

// ================================================================ aplicar

export interface ResultadoCarga {
  aplicada: boolean;
  respostasLidas: number;
  pessoas: number;
  avaliacoes: number;
  /** Competências que a pessoa já tinha (respondidas na app ou numa carga anterior): não se tocam. */
  jaExistiam: number;
  rejeicoes: Rejeicao[];
}

class Ensaio extends Error {
  constructor(readonly resultado: ResultadoCarga) {
    super('ensaio');
  }
}

interface Novo {
  competenciaId: string;
  areaCompetenciaId: string;
  valor: ValorAvaliacao;
  em: Date;
  filtro: boolean | null;
}

/**
 * Grava as respostas interpretadas, numa só transação: ou entra tudo, ou nada. Sem `aplicar`
 * faz exatamente o mesmo e desfaz no fim (ensaio). Regras:
 * - a pessoa liga-se pelo email no momento da carga; sem correspondência ou inativa, rejeita-se;
 * - o que a pessoa já tem (na app ou numa carga anterior) não se toca: a carga pode repetir-se;
 * - se a mesma competência vem de várias respostas, fica a mais recente;
 * - "Não" no filtro grava 0 em todos os itens 0 a 4 da área, como no questionário (regra 5);
 * - cada avaliação fica com a data da resposta, fonte "carga_inicial" e autor "sistema".
 */
export async function aplicarCarga(
  pool: pg.Pool,
  areaId: string,
  lidas: readonly Interpretacao[],
  areas: readonly AreaDaCarga[],
  aplicar: boolean,
): Promise<ResultadoCarga> {
  try {
    return await emTransacao(pool, { areaId }, async (tx) => {
      const r = await gravar(tx, areaId, lidas, areas);
      const resultado = { ...r, aplicada: aplicar };
      if (!aplicar) throw new Ensaio(resultado);
      return resultado;
    });
  } catch (e) {
    if (e instanceof Ensaio) return e.resultado;
    throw e;
  }
}

async function gravar(
  tx: Transacao,
  areaId: string,
  lidas: readonly Interpretacao[],
  areas: readonly AreaDaCarga[],
): Promise<Omit<ResultadoCarga, 'aplicada'>> {
  const rejeicoes = lidas.flatMap((l) => l.rejeicoes);
  const respostas = lidas.flatMap((l) => l.respostas);
  const porEmail = await pessoasPorEmail(tx);
  const areaDe = new Map(areas.flatMap((a) => a.competencias.map((c) => [c.id, a] as const)));
  const areaPorId = new Map(areas.map((a) => [a.id, a]));

  // Por pessoa e competência, a resposta mais recente.
  const porPessoa = new Map<string, Map<string, Novo>>();
  const guardar = (pessoaId: string, n: Novo) => {
    const m = porPessoa.get(pessoaId) ?? new Map<string, Novo>();
    const atual = m.get(n.competenciaId);
    if (!atual || n.em > atual.em) m.set(n.competenciaId, n);
    porPessoa.set(pessoaId, m);
  };
  for (const r of respostas) {
    const p = porEmail.get(r.email);
    if (!p) {
      rejeicoes.push({
        ficheiro: r.ficheiro,
        linha: r.linha,
        coluna: null,
        motivo: 'Email sem correspondência no Entra ID.',
      });
      continue;
    }
    if (p.estado !== 'ativo') {
      rejeicoes.push({
        ficheiro: r.ficheiro,
        linha: r.linha,
        coluna: null,
        motivo: 'Pessoa inativa no Entra ID.',
      });
      continue;
    }
    for (const [areaCompetenciaId, filtro] of r.filtros) {
      if (filtro) continue;
      const a = areaPorId.get(areaCompetenciaId)!;
      const ignoradas = a.competencias.filter((c) => r.valores.has(c.id)).length;
      if (ignoradas)
        rejeicoes.push({
          ficheiro: r.ficheiro,
          linha: r.linha,
          coluna: null,
          motivo: `Filtro "Não" na área ${a.codigo}: ${ignoradas === 1 ? 'uma resposta da área conta' : `${ignoradas} respostas da área contam`} como 0.`,
        });
      for (const c of a.competencias.filter((x) => x.tipoEscala === 'nivel'))
        guardar(p.id, {
          competenciaId: c.id,
          areaCompetenciaId,
          valor: { tipo: 'nivel', nivel: 0 },
          em: r.em,
          filtro: false,
        });
    }
    for (const [competenciaId, valor] of r.valores) {
      const a = areaDe.get(competenciaId)!;
      if (r.filtros.get(a.id) === false) continue;
      guardar(p.id, {
        competenciaId,
        areaCompetenciaId: a.id,
        valor,
        em: r.em,
        filtro: r.filtros.get(a.id) ?? null,
      });
    }
  }

  // O que cada pessoa já tem, pela competência canónica (RF06): não se toca.
  const pessoaIds = [...porPessoa.keys()];
  const info = await infoCompetencias(tx);
  const existentes = new Set<string>();
  if (pessoaIds.length) {
    const linhas = await tx.bd
      .selectDistinct({ pessoaId: avaliacao.pessoaId, competenciaId: avaliacao.competenciaId })
      .from(avaliacao)
      .where(inArray(avaliacao.pessoaId, pessoaIds));
    for (const l of linhas)
      existentes.add(`${l.pessoaId}:${info.get(l.competenciaId)?.canonicaId ?? l.competenciaId}`);
  }

  let avaliacoes = 0;
  let jaExistiam = 0;
  let pessoas = 0;
  for (const [pessoaId, m] of porPessoa) {
    const novas = [...m.values()].filter((n) => {
      const existe = existentes.has(`${pessoaId}:${n.competenciaId}`);
      if (existe) jaExistiam++;
      return !existe;
    });
    if (!novas.length) continue;
    // Pela ordem das respostas: a sequência das avaliações segue o tempo.
    novas.sort((a, b) => a.em.getTime() - b.em.getTime());
    await tx.bd.insert(avaliacao).values(
      novas.map((n) => ({
        areaId,
        pessoaId,
        competenciaId: n.competenciaId,
        tipo: 'declaracao' as const,
        fonte: 'carga_inicial' as const,
        nivel: n.valor.tipo === 'nivel' ? n.valor.nivel : null,
        cefr: n.valor.tipo === 'cefr' ? n.valor.cefr : null,
        na: n.valor.tipo === 'na',
        autorTipo: 'sistema' as const,
        autorPessoaId: null,
        em: n.em,
      })),
    );
    // Uma revisão por área, com a data da resposta mais recente dessa área.
    const porArea = new Map<string, Novo>();
    for (const n of novas) {
      const a = porArea.get(n.areaCompetenciaId);
      if (!a || n.em > a.em) porArea.set(n.areaCompetenciaId, n);
    }
    await tx.bd.insert(revisaoArea).values(
      [...porArea.values()].map((n) => ({
        areaId,
        pessoaId,
        areaCompetenciaId: n.areaCompetenciaId,
        filtro: n.filtro,
        autorTipo: 'sistema' as const,
        autorPessoaId: null,
        em: n.em,
      })),
    );
    await registarAuditoria(tx, {
      areaId,
      entidade: 'avaliacao',
      entidadeId: pessoaId,
      acao: 'carga_inicial',
      autor: SISTEMA,
      depois: { avaliacoes: novas.length, areas: porArea.size },
    });
    avaliacoes += novas.length;
    pessoas++;
  }

  rejeicoes.sort(
    (a, b) =>
      a.ficheiro.localeCompare(b.ficheiro) ||
      (a.linha ?? 0) - (b.linha ?? 0) ||
      (a.coluna ?? '').localeCompare(b.coluna ?? ''),
  );
  return { respostasLidas: respostas.length, pessoas, avaliacoes, jaExistiam, rejeicoes };
}
