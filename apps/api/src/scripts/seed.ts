// Carrega a área e as pessoas FICTÍCIAS de desenvolvimento. Nunca usar com dados reais.
import { carregarDadosFicticios } from '../bd/dados-ficticios.ts';
import { criarPool } from '../bd/contexto.ts';

const urlMigrador = process.env['MIGRATION_DATABASE_URL'];
const urlApi = process.env['DATABASE_URL'];
if (!urlMigrador || !urlApi) throw new Error('Faltam MIGRATION_DATABASE_URL e DATABASE_URL.');
if (process.env['NODE_ENV'] === 'production')
  throw new Error('Os dados fictícios não se carregam em produção.');

const pool = criarPool(urlApi);
try {
  const r = await carregarDadosFicticios(urlMigrador, pool);
  console.log(
    `Área fictícia pronta: ${r.criadas} pessoas criadas, ${r.atualizadas} atualizadas, ${r.inativadas} inativadas.`,
  );
} finally {
  await pool.end();
}
