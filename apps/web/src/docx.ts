// Texto de um .docx, lido no browser e sem bibliotecas: um .docx é um ZIP com o texto em
// word/document.xml. Usa só DecompressionStream, que os browsers atuais já têm. O ficheiro
// nunca sai do browser; só o texto vai para a API, que não o guarda (RF31).

const ASSINATURA_FIM = 0x06054b50;
const ASSINATURA_CENTRAL = 0x02014b50;
const ASSINATURA_LOCAL = 0x04034b50;

async function inflar(dados: Uint8Array<ArrayBuffer>, metodo: number): Promise<string> {
  if (metodo === 0) return new TextDecoder().decode(dados);
  if (metodo !== 8) throw new Error('Compressão desconhecida.');
  const fluxo = new Blob([dados]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(fluxo).text();
}

/** O conteúdo de um ficheiro dentro de um ZIP, ou null se não existir. */
export async function lerDoZip(zip: ArrayBuffer, nome: string): Promise<string | null> {
  const v = new DataView(zip);
  let fim = -1;
  for (let i = zip.byteLength - 22; i >= Math.max(0, zip.byteLength - 65_557); i--)
    if (v.getUint32(i, true) === ASSINATURA_FIM) {
      fim = i;
      break;
    }
  if (fim < 0) throw new Error('Não é um ficheiro .docx.');
  const entradas = v.getUint16(fim + 10, true);
  let p = v.getUint32(fim + 16, true);
  const texto = new TextDecoder();
  for (let n = 0; n < entradas; n++) {
    if (v.getUint32(p, true) !== ASSINATURA_CENTRAL) throw new Error('Ficheiro .docx danificado.');
    const metodo = v.getUint16(p + 10, true);
    const tamanho = v.getUint32(p + 20, true);
    const tamNome = v.getUint16(p + 28, true);
    const tamExtra = v.getUint16(p + 30, true);
    const tamComentario = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const esteNome = texto.decode(new Uint8Array(zip, p + 46, tamNome));
    if (esteNome === nome) {
      if (v.getUint32(local, true) !== ASSINATURA_LOCAL) throw new Error('Ficheiro .docx danificado.');
      const inicio = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      return inflar(new Uint8Array(zip.slice(inicio, inicio + tamanho)), metodo);
    }
    p += 46 + tamNome + tamExtra + tamComentario;
  }
  return null;
}

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** O texto de word/document.xml: um parágrafo por linha. */
export function textoDoXmlWord(xml: string): string {
  return xml
    .replace(/<w:tab\/>/g, ' ')
    .replace(/<\/w:p>|<w:br\/>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(amp|lt|gt|quot|apos);/g, (_, e: string) => ENTIDADES[e]!)
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

export async function textoDeDocx(ficheiro: Blob): Promise<string> {
  const xml = await lerDoZip(await ficheiro.arrayBuffer(), 'word/document.xml');
  if (xml === null) throw new Error('Não é um ficheiro .docx.');
  return textoDoXmlWord(xml);
}
