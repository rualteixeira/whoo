// Relatórios (RF19 a RF22). Só leem: usam os cálculos dos outros módulos e, como a regra
// permite, leem sem escrever as tabelas deles. Mostram contagens, não servem para avaliação
// de desempenho (regra 14).
import {
  NIVEIS_CEFR,
  NOMES_DISPONIBILIDADE,
  NOMES_ESTADO_PEDIDO,
  NOMES_ESTADO_PERFIL,
  textoValor,
  type AreaMapa,
  type EstadoPedido,
  type EstadoPerfil,
  type FiltroIndicadoresNormalizado,
  type FiltroMapaNormalizado,
  type FormatoExportacao,
  type FuncaoMapa,
  type IndicadoresPedidos,
  type LinhaAtraso,
  type LinhaMapa,
  type MapaCompetencias,
  type MesIndicadores,
  type RelatorioAtraso,
  type RelatorioExportavel,
  type ResultadoPesquisa,
} from '@whoo/contracts';
import { inArray } from 'drizzle-orm';
import type pg from 'pg';
import { exigir, pode, type Utilizador } from '../../acesso/permissoes.ts';
import { emTransacao, type Transacao } from '../../bd/contexto.ts';
import { pedido, pedidoCompetencia, perfil } from '../../bd/esquema.ts';
import { erros } from '../../erros.ts';
import { autorDe, registarAuditoria } from '../auditoria/servico.ts';
import { atuaisDePessoas, type Atual } from '../avaliacoes/servico.ts';
import { infoCompetencias, lerCatalogo, type InfoCompetencia } from '../catalogo/servico.ts';
import { limiteFrescura } from '../notificacoes/servico.ts';
import { hojeEmLisboa } from '../pessoas/desenvolvimento.ts';
import { chefiaDe, lerHierarquia } from '../pessoas/hierarquia.ts';
import { limiarFrescuraMeses } from '../pessoas/servico.ts';
import { paraCsv, paraXlsx, TIPOS_FICHEIRO, type Celula, type Tabela } from './folha.ts';

const contexto = (u: Utilizador) => ({ areaId: u.areaId, entraOid: u.entraOid });
const DIA = 24 * 3600 * 1000;

// ================================================================ perfis em atraso (RF19)

const ORDEM: Record<EstadoPerfil, number> = { em_atraso: 0, sem_respostas: 1, em_dia: 2 };

/**
 * RF19 e D-13: quem tem o perfil em atraso. A chefia vê a sua cadeia; o admin vê a área.
 * Mostra só contagens e datas, nunca níveis, e não serve para avaliação de desempenho.
 */
export function perfisEmAtraso(pool: pg.Pool, u: Utilizador, agora = new Date()): Promise<RelatorioAtraso> {
  exigir(pode.verPerfisEmAtraso(u), 'Só as chefias e o admin veem os perfis em atraso.');
  return emTransacao(pool, contexto(u), async (tx) => {
    const limiar = await limiarFrescuraMeses(tx);
    const limite = limiteFrescura(limiar, agora);
    const h = await lerHierarquia(tx);
    const info = await infoCompetencias(tx);
    const ambito = pode.perfisEmAtrasoDaArea(u) ? 'area' : 'equipa';
    const abaixo = ambito === 'area' ? null : h.abaixo(u.pessoaId);
    const pessoas = h.pessoas.filter((p) => p.ativa && p.id !== u.pessoaId && (!abaixo || abaixo.has(p.id)));
    const atuais = await atuaisDePessoas(
      tx,
      pessoas.map((p) => p.id),
      info,
    );

    const linhas: LinhaAtraso[] = pessoas.map((p) => {
      const a = [...(atuais.get(p.id)?.values() ?? [])].filter(
        (x) => info.get(x.canonicaId)?.estado === 'ativa',
      );
      const desatualizadas = a.filter((x) => x.em < limite).length;
      const ultima = a.length ? new Date(Math.max(...a.map((x) => x.em.getTime()))) : null;
      const estado: EstadoPerfil = !a.length ? 'sem_respostas' : desatualizadas ? 'em_atraso' : 'em_dia';
      return {
        pessoa: { pessoaId: p.id, nome: p.nome },
        chefia: chefiaDe(h, p)?.nome ?? null,
        respondidas: a.length,
        desatualizadas,
        ultimaRevisao: ultima ? ultima.toISOString() : null,
        estado,
      };
    });
    linhas.sort(
      (x, y) =>
        ORDEM[x.estado] - ORDEM[y.estado] ||
        y.desatualizadas - x.desatualizadas ||
        x.pessoa.nome.localeCompare(y.pessoa.nome, 'pt-PT'),
    );
    return { ambito, limiarFrescuraMeses: limiar, pessoas: linhas };
  });
}

// ================================================================ mapa de competências (RF20)

interface CompetenciaDoMapa {
  id: string;
  nome: string;
  tipoEscala: 'nivel' | 'cefr';
  numeroAreas: number;
}

/** As contagens de uma competência numa população. N/A e sem resposta nunca contam como 0. */
function contar(
  c: CompetenciaDoMapa,
  populacao: readonly string[],
  atuais: Map<string, Map<string, Atual>>,
  f: FiltroMapaNormalizado,
): LinhaMapa {
  const cefr = c.tipoEscala === 'cefr';
  const distribuicao = new Array<number>(cefr ? NIVEIS_CEFR.length : 5).fill(0);
  let na = 0;
  for (const p of populacao) {
    const v = atuais.get(p)?.get(c.id)?.valor;
    if (!v) continue;
    if (v.tipo === 'na') na++;
    else if (v.tipo === 'nivel' && !cefr) distribuicao[v.nivel]!++;
    else if (v.tipo === 'cefr' && cefr) distribuicao[NIVEIS_CEFR.indexOf(v.cefr)]!++;
  }
  const respostas = na + distribuicao.reduce((a, b) => a + b, 0);
  const comNivelMinimo = cefr ? null : distribuicao.slice(f.nivelMinimo).reduce((a, b) => a + b, 0);
  return {
    competenciaId: c.id,
    nome: c.nome,
    tipoEscala: c.tipoEscala,
    distribuicao,
    na,
    semResposta: populacao.length - respostas,
    comNivelMinimo,
    lacuna: comNivelMinimo === null ? null : comNivelMinimo < f.minimoPessoas,
    numeroAreas: c.numeroAreas,
  };
}

/**
 * RF20 e D-46: quantas pessoas têm cada nível em cada competência, e onde há lacunas.
 * Quem pesquisa a área vê a área; um team lead vê a sua equipa. Só contagens, nunca nomes.
 */
export function mapaCompetencias(
  pool: pg.Pool,
  u: Utilizador,
  f: FiltroMapaNormalizado,
): Promise<MapaCompetencias> {
  exigir(pode.verMapaCompetencias(u), 'Só os gestores, requisitantes e chefias veem o mapa de competências.');
  return emTransacao(pool, contexto(u), async (tx) => {
    const h = await lerHierarquia(tx);
    const info = await infoCompetencias(tx);
    const catalogo = await lerCatalogo(tx);
    const funcoesAtuais = catalogo.funcoes.filter((x) => x.podeSerAtual);
    if (f.funcaoId && !funcoesAtuais.some((x) => x.id === f.funcaoId))
      throw erros.pedidoInvalido('Essa função não existe no catálogo.');

    const ambito = pode.mapaDaArea(u) ? 'area' : 'equipa';
    const abaixo = ambito === 'area' ? null : h.abaixo(u.pessoaId);
    const noAmbito = h.pessoas.filter((p) => p.ativa && (!abaixo || abaixo.has(p.id))).map((p) => p.id);
    const funcaoDe = await funcoesDasPessoas(tx, noAmbito);
    const atuais = await atuaisDePessoas(tx, noAmbito, info);

    // As áreas e competências ativas, como o questionário as pede (RF26: sem repetidas na área).
    const areas = catalogo.areas
      .filter((a) => a.estado === 'ativa')
      .map((a) => {
        const vistas = new Map<string, CompetenciaDoMapa>();
        for (const g of a.grupos.filter((x) => x.estado === 'ativa'))
          for (const c of g.competencias.filter((x) => x.estado === 'ativa'))
            if (!vistas.has(c.id))
              vistas.set(c.id, {
                id: c.id,
                nome: c.nome,
                tipoEscala: c.tipoEscala,
                numeroAreas: c.numeroAreas,
              });
        return { id: a.id, nome: a.nome, competencias: [...vistas.values()] };
      })
      .filter((a) => a.competencias.length > 0);
    const unicas = new Map(areas.flatMap((a) => a.competencias.map((c) => [c.id, c] as const)));
    const daEscala04 = [...unicas.values()].filter((c) => c.tipoEscala === 'nivel');

    const respondeu = (p: string) =>
      [...(atuais.get(p)?.values() ?? [])].some((a) => info.get(a.canonicaId)?.estado === 'ativa');
    // Lacunas contadas uma vez por competência canónica, mesmo que esteja em várias áreas.
    const lacunasEm = (populacao: readonly string[]) =>
      daEscala04.filter((c) => contar(c, populacao, atuais, f).lacuna).length;

    const populacao = f.funcaoId ? noAmbito.filter((p) => funcaoDe.get(p) === f.funcaoId) : noAmbito;
    const linhasAreas: AreaMapa[] = areas.map((a) => {
      const competencias = a.competencias.map((c) => contar(c, populacao, atuais, f));
      const da04 = new Set(a.competencias.filter((c) => c.tipoEscala === 'nivel').map((c) => c.id));
      const pessoasComNivelMinimo = populacao.filter((p) =>
        [...(atuais.get(p)?.values() ?? [])].some(
          (x) => da04.has(x.canonicaId) && x.valor.tipo === 'nivel' && x.valor.nivel >= f.nivelMinimo,
        ),
      ).length;
      return {
        areaCompetenciaId: a.id,
        nome: a.nome,
        competencias,
        lacunas: competencias.filter((c) => c.lacuna).length,
        pessoasComNivelMinimo,
      };
    });

    // Por função atual (F01). Só as funções com alguém, e quem não indicou a função à parte.
    const porFuncao: FuncaoMapa[] = [];
    const grupos: { funcaoId: string | null; nome: string }[] = [
      ...funcoesAtuais.map((x) => ({ funcaoId: x.id, nome: x.nome })),
      { funcaoId: null, nome: 'Sem função indicada' },
    ];
    for (const g of grupos) {
      const pessoas = noAmbito.filter((p) => (funcaoDe.get(p) ?? null) === g.funcaoId);
      if (!pessoas.length) continue;
      porFuncao.push({
        funcaoId: g.funcaoId,
        nome: g.nome,
        pessoas: pessoas.length,
        respondentes: pessoas.filter(respondeu).length,
        lacunas: lacunasEm(pessoas),
      });
    }

    return {
      ambito,
      funcaoId: f.funcaoId,
      nivelMinimo: f.nivelMinimo,
      minimoPessoas: f.minimoPessoas,
      pessoas: populacao.length,
      respondentes: populacao.filter(respondeu).length,
      competencias: daEscala04.length,
      lacunas: lacunasEm(populacao),
      areas: linhasAreas,
      porFuncao,
    };
  });
}

/** A função atual de cada pessoa (caracterização, RF01). Quem não respondeu fica de fora. */
async function funcoesDasPessoas(tx: Transacao, pessoaIds: readonly string[]): Promise<Map<string, string>> {
  if (!pessoaIds.length) return new Map();
  const linhas = await tx.bd
    .select({ pessoaId: perfil.pessoaId, funcaoId: perfil.funcaoAtualId })
    .from(perfil)
    .where(inArray(perfil.pessoaId, [...pessoaIds]));
  return new Map(linhas.filter((l) => l.funcaoId).map((l) => [l.pessoaId, l.funcaoId!]));
}

// ================================================================ indicadores de pedidos (RF21)

type LinhaPedido = typeof pedido.$inferSelect;

const diasEntre = (de: Date, ate: Date) => Math.round(((ate.getTime() - de.getTime()) / DIA) * 10) / 10;

function mediana(valores: readonly number[]): number {
  const v = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(v.length / 2);
  return v.length % 2 ? v[meio]! : Math.round(((v[meio - 1]! + v[meio]!) / 2) * 10) / 10;
}

/** D-47: os pedidos criados no período, pelo dia de criação em Lisboa. */
async function pedidosDoPeriodo(tx: Transacao, f: FiltroIndicadoresNormalizado): Promise<LinhaPedido[]> {
  const todos = await tx.bd.select().from(pedido);
  return todos
    .filter((p) => {
      const dia = hojeEmLisboa(p.criadoEm);
      return (!f.desde || dia >= f.desde) && (!f.ate || dia <= f.ate);
    })
    .sort((a, b) => a.criadoEm.getTime() - b.criadoEm.getTime());
}

async function calcularIndicadores(
  tx: Transacao,
  f: FiltroIndicadoresNormalizado,
): Promise<{ indicadores: IndicadoresPedidos; pedidos: LinhaPedido[] }> {
  const pedidos = await pedidosDoPeriodo(tx, f);
  const porEstado: Record<EstadoPedido, number> = {
    aberto: 0,
    em_avaliacao: 0,
    satisfeito: 0,
    fechado_sem_satisfacao: 0,
  };
  for (const p of pedidos) porEstado[p.estado]++;
  const fechados = porEstado.satisfeito + porEstado.fechado_sem_satisfacao;

  // Regra 10: satisfeito quando a última vaga foi atribuída; é aí que o pedido fecha.
  const dias = pedidos
    .filter((p) => p.estado === 'satisfeito' && p.fechadoEm)
    .map((p) => diasEntre(p.criadoEm, p.fechadoEm!));

  const meses = new Map<string, MesIndicadores>();
  for (const p of pedidos) {
    const mes = hojeEmLisboa(p.criadoEm).slice(0, 7);
    const m = meses.get(mes) ?? { mes, criados: 0, satisfeitos: 0, fechadosSemSatisfacao: 0 };
    m.criados++;
    if (p.estado === 'satisfeito') m.satisfeitos++;
    if (p.estado === 'fechado_sem_satisfacao') m.fechadosSemSatisfacao++;
    meses.set(mes, m);
  }

  // O que se pediu e não se conseguiu: cada pedido conta uma vez por competência canónica.
  const semSatisfacao = pedidos.filter((p) => p.estado === 'fechado_sem_satisfacao').map((p) => p.id);
  const emFalta = new Map<string, Set<string>>();
  const info: Map<string, InfoCompetencia> = semSatisfacao.length ? await infoCompetencias(tx) : new Map();
  if (semSatisfacao.length) {
    const linhas = await tx.bd
      .select({ pedidoId: pedidoCompetencia.pedidoId, competenciaId: pedidoCompetencia.competenciaId })
      .from(pedidoCompetencia)
      .where(inArray(pedidoCompetencia.pedidoId, semSatisfacao));
    for (const l of linhas) {
      const c = info.get(l.competenciaId)?.canonicaId ?? l.competenciaId;
      emFalta.set(c, (emFalta.get(c) ?? new Set()).add(l.pedidoId));
    }
  }

  const competenciasEmFalta = [...emFalta]
    .map(([competenciaId, s]) => ({
      competenciaId,
      nome: info.get(competenciaId)?.nome ?? 'Competência desconhecida',
      pedidos: s.size,
    }))
    .sort((a, b) => b.pedidos - a.pedidos || a.nome.localeCompare(b.nome, 'pt-PT'))
    .slice(0, 20);

  return {
    pedidos,
    indicadores: {
      desde: f.desde,
      ate: f.ate,
      total: pedidos.length,
      porEstado,
      taxaSatisfacao: fechados ? porEstado.satisfeito / fechados : null,
      diasAteSatisfazer: dias.length
        ? {
            mediana: mediana(dias),
            media: Math.round((dias.reduce((a, b) => a + b, 0) / dias.length) * 10) / 10,
            minimo: Math.min(...dias),
            maximo: Math.max(...dias),
          }
        : null,
      porMes: [...meses.values()].sort((a, b) => a.mes.localeCompare(b.mes)),
      competenciasEmFalta,
    },
  };
}

/** RF21 e D-47: tempo até satisfazer e taxa de satisfação, para quem vê os pedidos. */
export function indicadoresPedidos(
  pool: pg.Pool,
  u: Utilizador,
  f: FiltroIndicadoresNormalizado,
): Promise<IndicadoresPedidos> {
  exigir(pode.verIndicadoresPedidos(u), 'Só quem acompanha os pedidos vê os indicadores.');
  return emTransacao(pool, contexto(u), async (tx) => (await calcularIndicadores(tx, f)).indicadores);
}

// ================================================================ exportação (RF22)

const dia = (iso: string | Date | null) => (iso ? hojeEmLisboa(new Date(iso)) : null);

export function tabelaAtraso(r: RelatorioAtraso): Tabela {
  return {
    nome: 'Perfis em atraso',
    colunas: [
      'Colaborador',
      'Chefia',
      'Estado',
      'Competências respondidas',
      'Por confirmar',
      'Última revisão',
    ],
    linhas: r.pessoas.map((p) => [
      p.pessoa.nome,
      p.chefia,
      NOMES_ESTADO_PERFIL[p.estado],
      p.respondidas,
      p.desatualizadas,
      dia(p.ultimaRevisao),
    ]),
  };
}

export function tabelaMapa(m: MapaCompetencias): Tabela {
  const niveis = ['0', '1', '2', '3', '4'];
  return {
    nome: 'Mapa de competências',
    colunas: [
      'Área',
      'Competência',
      'Escala',
      ...niveis.map((n) => `Nível ${n}`),
      ...NIVEIS_CEFR,
      'N/A',
      'Sem resposta',
      `Com nível ${m.nivelMinimo} ou mais`,
      'Lacuna',
    ],
    linhas: m.areas.flatMap((a) =>
      a.competencias.map((c): Celula[] => {
        const cefr = c.tipoEscala === 'cefr';
        return [
          a.nome,
          c.nome,
          cefr ? 'CEFR' : '0 a 4',
          ...niveis.map((_, i) => (cefr ? null : c.distribuicao[i]!)),
          ...NIVEIS_CEFR.map((_, i) => (cefr ? c.distribuicao[i]! : null)),
          c.na,
          c.semResposta,
          c.comNivelMinimo,
          c.lacuna === null ? null : c.lacuna ? 'Sim' : 'Não',
        ];
      }),
    ),
  };
}

function tabelaPedidos(pedidos: readonly LinhaPedido[]): Tabela {
  return {
    nome: 'Pedidos',
    colunas: [
      'Cliente',
      'Oportunidade',
      'Estado',
      'Vagas',
      'Criado em',
      'Fechado em',
      'Dias até satisfazer',
      'Motivo do fecho',
    ],
    linhas: pedidos.map((p) => [
      p.cliente,
      p.oportunidade,
      NOMES_ESTADO_PEDIDO[p.estado],
      p.quantidade,
      dia(p.criadoEm),
      dia(p.fechadoEm),
      p.estado === 'satisfeito' && p.fechadoEm ? diasEntre(p.criadoEm, p.fechadoEm) : null,
      p.motivoFecho,
    ]),
  };
}

export function tabelaPesquisa(r: ResultadoPesquisa): Tabela {
  return {
    nome: 'Pesquisa',
    colunas: [
      'Colaborador',
      'Cargo',
      'Função atual',
      'Chefia',
      'Disponibilidade',
      'Data da disponibilidade',
      'Competências',
      'Atualizado em',
      'Desatualizado',
    ],
    linhas: r.pessoas.map((p) => [
      p.nome,
      p.cargo,
      p.funcaoAtual,
      p.chefia?.nome ?? null,
      // Sem disponibilidade declarada fica em branco: nunca se presume "disponível" (regra 4).
      p.disponibilidade ? NOMES_DISPONIBILIDADE[p.disponibilidade.estado] : null,
      p.disponibilidade?.data ?? null,
      p.competencias.map((c) => `${c.nome}: ${textoValor(c.valor)}`).join('; ') || null,
      dia(p.atualizadoEm),
      p.atualizadoEm === null ? null : p.desatualizado ? 'Sim' : 'Não',
    ]),
  };
}

export interface Ficheiro {
  nome: string;
  tipo: string;
  conteudo: Buffer;
}

/**
 * RF22: o ficheiro de um relatório. As permissões são as do relatório, verificadas por quem
 * o calculou. A exportação fica na auditoria, com o formato, o número de linhas e os filtros,
 * sem os dados exportados.
 */
export async function exportar(
  pool: pg.Pool,
  u: Utilizador,
  relatorio: RelatorioExportavel,
  formato: FormatoExportacao,
  tabela: Tabela,
  filtros: Record<string, unknown>,
  agora = new Date(),
): Promise<Ficheiro> {
  await emTransacao(pool, contexto(u), (tx) =>
    registarAuditoria(tx, {
      areaId: u.areaId,
      entidade: 'exportacao',
      entidadeId: relatorio,
      acao: 'relatorio.exportado',
      autor: autorDe(u),
      depois: { formato, linhas: tabela.linhas.length, filtros },
    }),
  );
  return {
    nome: `whoo-${relatorio}-${hojeEmLisboa(agora)}.${formato}`,
    tipo: TIPOS_FICHEIRO[formato],
    conteudo: formato === 'csv' ? paraCsv(tabela) : paraXlsx(tabela),
  };
}

/** RF22 dos indicadores: a lista dos pedidos do período, com as mesmas permissões. */
export function tabelaIndicadores(pool: pg.Pool, u: Utilizador, f: FiltroIndicadoresNormalizado) {
  exigir(pode.verIndicadoresPedidos(u), 'Só quem acompanha os pedidos vê os indicadores.');
  return emTransacao(pool, contexto(u), async (tx) =>
    tabelaPedidos((await calcularIndicadores(tx, f)).pedidos),
  );
}
