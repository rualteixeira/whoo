// @vitest-environment node
// RF31: o texto de um .docx lê-se no browser, sem bibliotecas. Aqui monta-se um ZIP mínimo, com
// uma entrada guardada e outra comprimida, como o Word faz.
import { describe, expect, it } from 'vitest';
import { lerDoZip, textoDeDocx, textoDoXmlWord } from '../src/docx.ts';

async function comprimir(dados: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const fluxo = new Blob([dados]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(fluxo).arrayBuffer());
}

/** Um ZIP com as entradas dadas (sem CRC: o leitor não o verifica). */
async function zip(entradas: { nome: string; texto: string; comprimir: boolean }[]): Promise<ArrayBuffer> {
  const enc = new TextEncoder();
  const locais: Uint8Array[] = [];
  const centrais: Uint8Array[] = [];
  let desvio = 0;
  for (const e of entradas) {
    const nome = enc.encode(e.nome);
    const bruto = enc.encode(e.texto);
    const dados = e.comprimir ? await comprimir(bruto) : bruto;
    const metodo = e.comprimir ? 8 : 0;
    const local = new Uint8Array(30 + nome.length + dados.length);
    const vl = new DataView(local.buffer);
    vl.setUint32(0, 0x04034b50, true);
    vl.setUint16(8, metodo, true);
    vl.setUint32(18, dados.length, true);
    vl.setUint32(22, bruto.length, true);
    vl.setUint16(26, nome.length, true);
    local.set(nome, 30);
    local.set(dados, 30 + nome.length);
    const central = new Uint8Array(46 + nome.length);
    const vc = new DataView(central.buffer);
    vc.setUint32(0, 0x02014b50, true);
    vc.setUint16(10, metodo, true);
    vc.setUint32(20, dados.length, true);
    vc.setUint32(24, bruto.length, true);
    vc.setUint16(28, nome.length, true);
    vc.setUint32(42, desvio, true);
    central.set(nome, 46);
    locais.push(local);
    centrais.push(central);
    desvio += local.length;
  }
  const tamCentral = centrais.reduce((n, c) => n + c.length, 0);
  const fim = new Uint8Array(22);
  const vf = new DataView(fim.buffer);
  vf.setUint32(0, 0x06054b50, true);
  vf.setUint16(8, entradas.length, true);
  vf.setUint16(10, entradas.length, true);
  vf.setUint32(12, tamCentral, true);
  vf.setUint32(16, desvio, true);
  return new Blob([...locais, ...centrais, fim].map((b) => new Uint8Array(b))).arrayBuffer();
}

const XML =
  '<?xml version="1.0"?><w:document><w:body>' +
  '<w:p><w:r><w:t>Experiência com Playwright</w:t></w:r><w:r><w:tab/><w:t>e Postman</w:t></w:r></w:p>' +
  '<w:p><w:r><w:t>Testes &amp; qualidade &lt;API&gt;</w:t></w:r></w:p>' +
  '</w:body></w:document>';

describe('leitura de .docx no browser (RF31)', () => {
  it('lê entradas guardadas e comprimidas', async () => {
    const z = await zip([
      { nome: '[Content_Types].xml', texto: '<Types/>', comprimir: false },
      { nome: 'word/document.xml', texto: XML, comprimir: true },
    ]);
    expect(await lerDoZip(z, '[Content_Types].xml')).toBe('<Types/>');
    expect(await lerDoZip(z, 'word/document.xml')).toBe(XML);
    expect(await lerDoZip(z, 'nao/existe.xml')).toBeNull();
  });

  it('tira as marcas do Word e deixa um parágrafo por linha', async () => {
    expect(textoDoXmlWord(XML)).toBe('Experiência com Playwright e Postman\nTestes & qualidade <API>');
    const z = await zip([{ nome: 'word/document.xml', texto: XML, comprimir: true }]);
    expect(await textoDeDocx(new Blob([z]))).toContain('Playwright e Postman');
  });

  it('recusa o que não é um .docx', async () => {
    await expect(textoDeDocx(new Blob(['texto simples']))).rejects.toThrow('Não é um ficheiro .docx.');
    const z = await zip([{ nome: 'outra.xml', texto: '<x/>', comprimir: false }]);
    await expect(textoDeDocx(new Blob([z]))).rejects.toThrow('Não é um ficheiro .docx.');
  });
});
