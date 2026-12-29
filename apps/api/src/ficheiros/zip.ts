// ZIP sem bibliotecas: escrever (o .xlsx da exportação, RF22) e ler (o .xlsx do Forms, RF03).
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';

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

/** Limites contra ficheiros maliciosos (bombas ZIP): por entrada e no total, depois de descomprimir. */
export const LIMITE_ENTRADA = 100 * 1024 * 1024;
const LIMITE_TOTAL = 200 * 1024 * 1024;

export class ErroZip extends Error {}

/**
 * Lê as entradas de um ZIP pelo diretório central (o que o Excel e o Forms escrevem).
 * Só aceita "guardado" (0) e deflate (8); recusa ZIP cifrados e tamanhos acima dos limites.
 */
export function lerZip(b: Buffer, nomes?: (nome: string) => boolean): Map<string, Buffer> {
  let fim = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 0xffff); i--)
    if (b.readUInt32LE(i) === 0x06054b50) {
      fim = i;
      break;
    }
  if (fim < 0) throw new ErroZip('Não é um ficheiro ZIP (.xlsx) válido.');
  const total = b.readUInt16LE(fim + 10);
  let p = b.readUInt32LE(fim + 16);
  const r = new Map<string, Buffer>();
  let descomprimido = 0;
  for (let n = 0; n < total; n++) {
    if (p + 46 > b.length || b.readUInt32LE(p) !== 0x02014b50) throw new ErroZip('ZIP danificado.');
    const flags = b.readUInt16LE(p + 8);
    const metodo = b.readUInt16LE(p + 10);
    const comprimido = b.readUInt32LE(p + 20);
    const tamanho = b.readUInt32LE(p + 24);
    const lNome = b.readUInt16LE(p + 28);
    const lExtra = b.readUInt16LE(p + 30);
    const lComentario = b.readUInt16LE(p + 32);
    const local = b.readUInt32LE(p + 42);
    const nome = b.subarray(p + 46, p + 46 + lNome).toString('utf8');
    p += 46 + lNome + lExtra + lComentario;
    if (nomes && !nomes(nome)) continue;
    if (flags & 1) throw new ErroZip('O ficheiro está protegido por palavra-passe.');
    if (tamanho > LIMITE_ENTRADA || (descomprimido += tamanho) > LIMITE_TOTAL)
      throw new ErroZip('O ficheiro é demasiado grande.');
    if (local + 30 > b.length || b.readUInt32LE(local) !== 0x04034b50) throw new ErroZip('ZIP danificado.');
    const inicio = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
    const dados = b.subarray(inicio, inicio + comprimido);
    let conteudo: Buffer;
    if (metodo === 0) conteudo = Buffer.from(dados);
    else if (metodo === 8) conteudo = inflateRawSync(dados, { maxOutputLength: LIMITE_ENTRADA });
    else throw new ErroZip('Compressão do ZIP não suportada.');
    if (conteudo.length !== tamanho) throw new ErroZip('ZIP danificado.');
    r.set(nome, conteudo);
  }
  return r;
}
