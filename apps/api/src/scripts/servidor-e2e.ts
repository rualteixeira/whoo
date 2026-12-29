// Servidor para os testes e2e: cria uma base temporária com dados fictícios, arranca a API com
// login simulado e apaga a base no fim. Nunca corre em produção.
import { criarBaseTemporaria } from '../bd/base-temporaria.ts';
import { carregarDadosFicticios } from '../bd/dados-ficticios.ts';
import { criarPool } from '../bd/contexto.ts';
import { lerConfig } from '../config.ts';
import { criarCanalSimulado } from '../modulos/notificacoes/canal.ts';
import { criarDiretorioSimulado } from '../modulos/pessoas/diretorio-simulado.ts';
import { construirServidor } from '../servidor.ts';
import { guardarEstadoE2e, limparEstadoE2e } from './e2e-estado.ts';

// Restos de uma execução interrompida.
if (process.env['TEST_DATABASE_URL']) await limparEstadoE2e(process.env['TEST_DATABASE_URL']);
const base = await criarBaseTemporaria();
guardarEstadoE2e({ nome: base.nome, logins: base.logins });
const config = lerConfig({
  ...process.env,
  NODE_ENV: 'test',
  DATABASE_URL: base.urlApi,
  WHOO_LOGIN_SIMULADO: '1',
  WHOO_DIRETORIO: 'simulado',
  WHOO_TAREFAS: '0',
  WHOO_PORTA: process.env['WHOO_PORTA_E2E'] ?? '3100',
});
const pool = criarPool(base.urlApi);
await carregarDadosFicticios(base.urlMigrador, pool);
const app = await construirServidor({
  config,
  pool,
  diretorio: criarDiretorioSimulado(),
  provedorEntra: null,
  verificadorToken: null,
  canal: criarCanalSimulado(),
  logs: false,
});
await app.listen({ port: config.porta, host: '127.0.0.1' });
console.log(`API de e2e em http://127.0.0.1:${config.porta} (base ${base.nome})`);

let aTerminar = false;
const terminar = async () => {
  if (aTerminar) return;
  aTerminar = true;
  await app.close();
  await pool.end();
  await limparEstadoE2e(process.env['TEST_DATABASE_URL']!);
  process.exit(0);
};
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.once(s, terminar);
