// RF22: CSV e Excel (.xlsx) sem bibliotecas. O .xlsx é um ZIP com XML (Office Open XML);
// o Node já traz o deflate e o CRC-32.
import { crc32, deflateRawSync } from 'node:zlib';

export type Celula = string | number | null;

export interface Tabela {
  /** O nome da folha no Excel (até 31 carateres). */
  nome: string;
  colunas: readonly string[];
  linhas: readonly (readonly Celula[])[];
}

// ---------------------------------------------------------------- CSV

/**
 * Uma célula de texto que comece por = + - @ ou tabulação seria lida como fórmula pelo Excel
 * (injeção de fórmulas). Leva um apóstrofo à frente, que o Excel não mostra como fórmula.
 */
function seguro(texto: string): string {
  return /^[=+\-@\t\r]/.test(texto) ? `'${texto}` : texto;
}

function celulaCsv(c: Celula): string {
  if (c === null) return '';
  if (typeof c === 'number') return String(c).replace('.', ',');
  const t = seguro(c);
  return /[;"\r\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t;
}

/**
 * CSV como o Excel em português o abre com um duplo clique: separador ";", vírgula decimal,
 * fim de linha CRLF e marca UTF-8 (BOM) para os acentos.
 */
export function paraCsv(t: Tabela): Buffer {
  const linhas = [t.colunas, ...t.linhas].map((l) => l.map(celulaCsv).join(';'));
  return Buffer.from('\uFEFF' + linhas.join('\r\n') + '\r\n', 'utf8');
}

// ---------------------------------------------------------------- XLSX

const xml = (s: string) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    // Carateres de controlo não são XML válido: retiram-se, e por isso a expressão tem de os nomear.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

/** A, B, …, Z, AA, AB, … */
function letraColuna(i: number): string {
  let r = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) r = String.fromCharCode(65 + ((n - 1) % 26)) + r;
  return r;
}

function celulaXlsx(c: Celula, ref: string, estilo: number): string {
  const s = estilo ? ` s="${estilo}"` : '';
  if (c === null) return '';
  if (typeof c === 'number' && Number.isFinite(c)) return `<c r="${ref}"${s}><v>${c}</v></c>`;
  // Texto em linha: nunca é fórmula, por isso não há injeção.
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xml(String(c))}</t></is></c>`;
}

function folhaXml(t: Tabela): string {
  const linhas = [t.colunas, ...t.linhas].map((l, i) => {
    const celulas = l.map((c, j) => celulaXlsx(c, `${letraColuna(j)}${i + 1}`, i === 0 ? 1 : 0)).join('');
    return `<row r="${i + 1}">${celulas}</row>`;
  });
  const largura = t.colunas
    .map((c, j) => {
      const maior = Math.max(c.length, ...t.linhas.map((l) => String(l[j] ?? '').length));
      return `<col min="${j + 1}" max="${j + 1}" width="${Math.min(60, Math.max(8, maior + 2))}" customWidth="1"/>`;
    })
    .join('');
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    (largura ? `<cols>${largura}</cols>` : '') +
    `<sheetData>${linhas.join('')}</sheetData></worksheet>`
  );
}

/** O Excel recusa nomes de folha com : \ / ? * [ ] ou com mais de 31 carateres. */
const nomeFolha = (n: string) => n.replace(/[:\\/?*[\]]/g, ' ').slice(0, 31) || 'Folha1';

function ficheirosXlsx(t: Tabela): [string, string][] {
  const cabecalho = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  return [
    [
      '[Content_Types].xml',
      cabecalho +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        '</Types>',
    ],
    [
      '_rels/.rels',
      cabecalho +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>',
    ],
    [
      'xl/workbook.xml',
      cabecalho +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        `<sheets><sheet name="${xml(nomeFolha(t.nome))}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ],
    [
      'xl/_rels/workbook.xml.rels',
      cabecalho +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        '</Relationships>',
    ],
    [
      'xl/styles.xml',
      cabecalho +
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
        '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
        '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
        '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' +
        '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
        '</styleSheet>',
    ],
    ['xl/worksheets/sheet1.xml', folhaXml(t)],
  ];
}

/** Um ZIP mínimo (deflate, sem pastas nem comentários), como o .xlsx precisa. */
export function zip(ficheiros: readonly [string, string | Buffer][]): Buffer {
  const locais: Buffer[] = [];
  const centrais: Buffer[] = [];
  let posicao = 0;
  // Data fixa (1/1/1980): o conteúdo do ficheiro não depende da hora a que é gerado.
  const hora = 0,
    data = (0 << 9) | (1 << 5) | 1;
  for (const [nome, conteudo] of ficheiros) {
    const dados = Buffer.isBuffer(conteudo) ? conteudo : Buffer.from(conteudo, 'utf8');
    const comprimido = deflateRawSync(dados);
    const n = Buffer.from(nome, 'utf8');
    const crc = crc32(dados);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // versão necessária
    local.writeUInt16LE(0x0800, 6); // nomes em UTF-8
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(hora, 10);
    local.writeUInt16LE(data, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comprimido.length, 18);
    local.writeUInt32LE(dados.length, 22);
    local.writeUInt16LE(n.length, 26);
    local.writeUInt16LE(0, 28);
    locais.push(local, n, comprimido);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(hora, 12);
    central.writeUInt16LE(data, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(comprimido.length, 20);
    central.writeUInt32LE(dados.length, 24);
    central.writeUInt16LE(n.length, 28);
    central.writeUInt32LE(posicao, 42);
    centrais.push(central, n);

    posicao += local.length + n.length + comprimido.length;
  }
  const diretorio = Buffer.concat(centrais);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0);
  fim.writeUInt16LE(ficheiros.length, 8);
  fim.writeUInt16LE(ficheiros.length, 10);
  fim.writeUInt32LE(diretorio.length, 12);
  fim.writeUInt32LE(posicao, 16);
  return Buffer.concat([...locais, diretorio, fim]);
}

export function paraXlsx(t: Tabela): Buffer {
  return zip(ficheirosXlsx(t));
}

export const TIPOS_FICHEIRO = {
  csv: 'text/csv; charset=utf-8',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
} as const;
