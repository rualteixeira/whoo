// RF03: a pasta da carga inicial (fora do repositório), os ficheiros que tem e o relatório.
import { normalizarTexto } from '@whoo/contracts';
import { realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import type pg from 'pg';
import { emTransacao } from '../../bd/contexto.ts';
import type { Linhas } from '../../ficheiros/tabela.ts';
import {
  aplicarCarga,
  areasDaCarga,
  interpretar,
  type Interpretacao,
  type Rejeicao,
  type ResultadoCarga,
} from './carga.ts';

/**
 * As respostas reais nunca entram no repositório: a pasta tem de existir e ficar fora dele
 * (também depois de resolver atalhos e ligações simbólicas).
 */
export async function verificarPasta(pasta: string, raizRepositorio: string): Promise<string> {
  const real = await realpath(pasta).catch(() => {
    throw new Error('A pasta da carga não existe.');
  });
  if (!(await stat(real)).isDirectory()) throw new Error('O caminho da carga não é uma pasta.');
  const raiz = await realpath(raizRepositorio);
  const relativo = path.relative(raiz, real);
  if (!relativo || (!relativo.startsWith('..') && !path.isAbsolute(relativo)))
    throw new Error('A pasta da carga tem de ficar fora do repositório.');
  return real;
}

/** O formulário pelo nome do ficheiro ("F03 - Automação.xlsx" → F03). */
export const formularioDoFicheiro = (nome: string) =>
  /(?:^|[^a-z0-9])(f0[1-5])(?![0-9])/i.exec(nome)?.[1]?.toUpperCase() ?? null;

/** colunas.csv: "coluna;destino", com destino "ignorar", "filtro:<código da área>" ou o nome da competência. */
export function lerMapa(linhas: Linhas): Map<string, string> {
  const m = new Map<string, string>();
  for (const [i, l] of linhas.entries()) {
    const [coluna, destino] = [l[0], l[1]].map((v) =>
      v === null || v === undefined ? '' : String(v).trim(),
    );
    if (i === 0 && normalizarTexto(coluna!) === 'coluna') continue;
    if (coluna && destino) m.set(normalizarTexto(coluna), destino);
  }
  return m;
}

export interface CargaDaPasta {
  ficheiros: {
    nome: string;
    formulario: string;
    respostas: number;
    colunasReconhecidas: number;
    colunasIgnoradas: string[];
  }[];
  ignorados: string[];
  resultado: ResultadoCarga;
}

export async function carregarPasta(
  pool: pg.Pool,
  areaId: string,
  o: {
    aplicar: boolean;
    datas: 'dmy' | 'mdy';
    listar(): Promise<string[]>;
    ler(nome: string): Promise<Linhas>;
    agora?: Date;
  },
): Promise<CargaDaPasta> {
  const nomes = (await o.listar()).sort((a, b) => a.localeCompare(b));
  const areas = await emTransacao(pool, { areaId }, (tx) => areasDaCarga(tx));
  const mapa = nomes.includes('colunas.csv') ? lerMapa(await o.ler('colunas.csv')) : undefined;

  const ficheiros: CargaDaPasta['ficheiros'] = [];
  const ignorados: string[] = [];
  const lidas: Interpretacao[] = [];
  for (const nome of nomes) {
    const formulario = formularioDoFicheiro(nome);
    if (!formulario || !/\.(xlsx|csv)$/i.test(nome) || nome === 'colunas.csv') {
      if (!/^relatorio-carga-/.test(nome) && nome !== 'colunas.csv') ignorados.push(nome);
      continue;
    }
    let linhas: Linhas;
    try {
      linhas = await o.ler(nome);
    } catch (e) {
      const motivo = e instanceof Error ? e.message : 'Não foi possível ler o ficheiro.';
      lidas.push({
        respostas: [],
        rejeicoes: [{ ficheiro: nome, linha: null, coluna: null, motivo }],
        colunasIgnoradas: [],
        colunasReconhecidas: 0,
      });
      continue;
    }
    const doFormulario = areas.filter((a) => a.formulario === formulario);
    const i = interpretar(nome, linhas, doFormulario, { datas: o.datas, mapa, agora: o.agora });
    lidas.push(i);
    ficheiros.push({
      nome,
      formulario,
      respostas: i.respostas.length,
      colunasReconhecidas: i.colunasReconhecidas,
      colunasIgnoradas: i.colunasIgnoradas,
    });
  }
  const resultado = await aplicarCarga(pool, areaId, lidas, areas, o.aplicar);
  return { ficheiros, ignorados, resultado };
}

const celula = (s: string) => s.replaceAll('|', '\\|').replace(/\r?\n/g, ' ');

/** O relatório em Markdown. Só contagens, ficheiros, linhas, colunas e motivos: sem dados pessoais. */
export function relatorioCarga(c: CargaDaPasta, agora = new Date()): string {
  const r = c.resultado;
  const porMotivo = new Map<string, number>();
  for (const x of r.rejeicoes) porMotivo.set(x.motivo, (porMotivo.get(x.motivo) ?? 0) + 1);
  const linhas = [
    `# Carga inicial: ${r.aplicada ? 'aplicada' : 'ensaio (nada foi gravado)'}`,
    '',
    `Gerado a ${agora.toISOString()}. Sem emails, nomes nem níveis: as linhas referem-se à folha original.`,
    '',
    '## Resumo',
    '',
    `- Respostas lidas: ${r.respostasLidas}`,
    `- Pessoas com avaliações novas: ${r.pessoas}`,
    `- Avaliações novas: ${r.avaliacoes}`,
    `- Competências que a pessoa já tinha (não se tocaram): ${r.jaExistiam}`,
    `- Problemas: ${r.rejeicoes.length}`,
    '',
    '## Ficheiros',
    '',
    '| Ficheiro | Formulário | Respostas | Colunas reconhecidas | Colunas ignoradas |',
    '| --- | --- | --- | --- | --- |',
    ...c.ficheiros.map(
      (f) =>
        `| ${celula(f.nome)} | ${f.formulario} | ${f.respostas} | ${f.colunasReconhecidas} | ${f.colunasIgnoradas.length} |`,
    ),
  ];
  if (c.ignorados.length)
    linhas.push('', `Ficheiros sem formulário no nome (ignorados): ${c.ignorados.map(celula).join(', ')}`);
  const ignoradas = c.ficheiros.filter((f) => f.colunasIgnoradas.length);
  if (ignoradas.length) {
    linhas.push(
      '',
      '## Colunas sem correspondência no catálogo',
      '',
      'Acrescenta-as a `colunas.csv` se forem competências.',
      '',
    );
    for (const f of ignoradas)
      for (const col of f.colunasIgnoradas) linhas.push(`- ${celula(f.nome)}: ${celula(col)}`);
  }
  if (porMotivo.size) {
    linhas.push('', '## Problemas por motivo', '', '| Motivo | Quantos |', '| --- | --- |');
    for (const [m, n] of [...porMotivo].sort((a, b) => b[1] - a[1])) linhas.push(`| ${celula(m)} | ${n} |`);
    linhas.push(
      '',
      '## Problemas',
      '',
      '| Ficheiro | Linha | Coluna | Motivo |',
      '| --- | --- | --- | --- |',
    );
    for (const x of r.rejeicoes as Rejeicao[])
      linhas.push(
        `| ${celula(x.ficheiro)} | ${x.linha ?? '—'} | ${celula(x.coluna ?? '—')} | ${celula(x.motivo)} |`,
      );
  }
  return linhas.join('\n') + '\n';
}
