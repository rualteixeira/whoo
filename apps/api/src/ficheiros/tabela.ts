// Ler a primeira folha de um .xlsx, ou um .csv, como linhas de texto (RF03). Sem bibliotecas.
import { lerZip, ErroZip } from './zip.ts';

/** Uma célula lida: texto, número (as datas do Excel são números) ou vazia. */
export type Valor = string | number | null;
export type Linhas = Valor[][];

const desfazerXml = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&');

/** O texto de um <si> ou <is>: junta os <t>, incluindo os de texto com formatação (<r>). */
const textoDe = (xml: string) =>
  [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g)]
    .map((m) => desfazerXml(m[1] ?? ''))
    .join('');

/** "AB12" → 27 (índice da coluna, a começar em 0). */
function indiceColuna(ref: string): number {
  const letras = /^[A-Z]+/.exec(ref)?.[0] ?? 'A';
  let n = 0;
  for (const c of letras) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
}

/** O caminho da primeira folha, pelo workbook e pelas relações (não é sempre sheet1.xml). */
function caminhoPrimeiraFolha(f: Map<string, Buffer>): string {
  const livro = f.get('xl/workbook.xml')?.toString('utf8');
  const rels = f.get('xl/_rels/workbook.xml.rels')?.toString('utf8');
  const rid = livro && /<sheet\b[^>]*\br:id="([^"]+)"/.exec(livro)?.[1];
  if (rid && rels) {
    const rel = [...rels.matchAll(/<Relationship\b[^>]*>/g)]
      .map((m) => m[0])
      .find((r) => r.includes(`Id="${rid}"`));
    const alvo = rel && /Target="([^"]+)"/.exec(rel)?.[1];
    if (alvo) return alvo.startsWith('/') ? alvo.slice(1) : `xl/${alvo}`;
  }
  return 'xl/worksheets/sheet1.xml';
}

export function lerXlsx(b: Buffer): Linhas {
  const f = lerZip(b, (n) => (n.startsWith('xl/') && n.endsWith('.xml')) || n.endsWith('.rels'));
  const caminho = caminhoPrimeiraFolha(f);
  const folha = f.get(caminho)?.toString('utf8');
  if (!folha) throw new ErroZip('O ficheiro não tem folhas.');
  const partilhadas = [
    ...(f.get('xl/sharedStrings.xml')?.toString('utf8') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g),
  ].map((m) => textoDe(m[1]!));

  const linhas: Linhas = [];
  for (const l of folha.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>|<row\b([^>]*)\/>/g)) {
    const atributos = l[1] ?? l[3] ?? '';
    const numero = Number(/\br="(\d+)"/.exec(atributos)?.[1] ?? linhas.length + 1);
    const linha: Valor[] = [];
    for (const c of (l[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const a = c[1]!;
      const ref = /\br="([A-Z]+\d+)"/.exec(a)?.[1];
      const j = ref ? indiceColuna(ref) : linha.length;
      const tipo = /\bt="([^"]+)"/.exec(a)?.[1];
      const corpo = c[2] ?? '';
      const v = /<v>([\s\S]*?)<\/v>/.exec(corpo)?.[1];
      let valor: Valor = null;
      if (tipo === 's') valor = v === undefined ? null : (partilhadas[Number(v)] ?? null);
      else if (tipo === 'inlineStr') valor = textoDe(corpo);
      else if (tipo === 'str' || tipo === 'e') valor = v === undefined ? null : desfazerXml(v);
      else if (tipo === 'b') valor = v === '1' ? 'TRUE' : 'FALSE';
      else if (v !== undefined) valor = Number.isFinite(Number(v)) ? Number(v) : desfazerXml(v);
      while (linha.length < j) linha.push(null);
      linha[j] = valor;
    }
    while (linhas.length < numero - 1) linhas.push([]);
    linhas[numero - 1] = linha;
  }
  return linhas;
}

/**
 * CSV com ";" ou "," (escolhe o que aparece mais na primeira linha), aspas duplas, BOM e
 * fins de linha CRLF ou LF. Todas as células ficam texto.
 */
export function lerCsv(texto: string): Linhas {
  const t = texto.replace(/^\uFEFF/, '');
  const primeira = t.slice(0, t.search(/\r?\n|$/));
  const sep = (primeira.match(/;/g)?.length ?? 0) >= (primeira.match(/,/g)?.length ?? 0) ? ';' : ',';
  const linhas: Linhas = [];
  let linha: Valor[] = [];
  let celula = '';
  let aspas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!;
    if (aspas) {
      if (c === '"' && t[i + 1] === '"') {
        celula += '"';
        i++;
      } else if (c === '"') aspas = false;
      else celula += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) {
      linha.push(celula);
      celula = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      linha.push(celula);
      linhas.push(linha);
      linha = [];
      celula = '';
    } else celula += c;
  }
  if (celula !== '' || linha.length) {
    linha.push(celula);
    linhas.push(linha);
  }
  return linhas.map((l) => l.map((v) => (v === '' ? null : v)));
}

export function lerTabela(nome: string, b: Buffer): Linhas {
  if (/\.xlsx$/i.test(nome)) return lerXlsx(b);
  if (/\.csv$/i.test(nome)) return lerCsv(b.toString('utf8'));
  throw new ErroZip('Só se aceitam ficheiros .xlsx ou .csv.');
}
