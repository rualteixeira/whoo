// Escreve exportações FICTÍCIAS do Forms numa pasta fora do repositório, para ensaiar a carga
// inicial (RF03). Usa o catálogo da área fictícia que está na base de dados.
//
//   pnpm --filter @whoo/api carga:ficticia -- --pasta <pasta fora do repositório>
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { criarPool, emTransacao } from '../bd/contexto.ts';
import { exportacaoFicticia } from '../bd/exportacao-ficticia.ts';
import { areasDaCarga } from '../modulos/avaliacoes/carga.ts';
import { verificarPasta } from '../modulos/avaliacoes/carga-pasta.ts';
import { AREA_FICTICIA } from '../modulos/pessoas/dados-ficticios.ts';

if (process.env['NODE_ENV'] === 'production') throw new Error('Os dados fictícios não se geram em produção.');
const { values } = parseArgs({ options: { pasta: { type: 'string' } } });
if (!values.pasta) throw new Error('Indica --pasta.');
const urlApi = process.env['DATABASE_URL'];
if (!urlApi) throw new Error('Falta DATABASE_URL.');
const pasta = await verificarPasta(values.pasta, path.resolve(import.meta.dirname, '../../../..'));

const pool = criarPool(urlApi);
try {
  const areas = await emTransacao(pool, { areaId: AREA_FICTICIA.id }, (tx) => areasDaCarga(tx));
  for (const f of exportacaoFicticia(areas)) await writeFile(path.join(pasta, f.nome), f.conteudo);
  console.log(`Exportações fictícias escritas em ${pasta}.`);
} finally {
  await pool.end();
}
