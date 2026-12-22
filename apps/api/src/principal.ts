import { criarDependencias } from './arranque.ts';
import { lerConfig } from './config.ts';
import { construirServidor } from './servidor.ts';
import { iniciarTarefas } from './tarefas/tarefas.ts';

// lerConfig recusa arrancar em produção com o login ou o diretório simulados.
const config = lerConfig();
const deps = criarDependencias(config);
const app = await construirServidor(deps);
const boss = config.tarefasLigadas
  ? await iniciarTarefas(config.urlBd, deps.pool, deps.diretorio, app.log)
  : null;

if (config.loginSimulado) app.log.warn('Login simulado LIGADO (só desenvolvimento).');
if (config.diretorio === 'simulado') app.log.warn('Diretório de pessoas SIMULADO (dados fictícios).');

await app.listen({ port: config.porta, host: config.ambiente === 'production' ? '0.0.0.0' : '127.0.0.1' });

for (const sinal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(sinal, async () => {
    await boss?.stop({ graceful: true });
    await app.close();
    await deps.pool.end();
    process.exit(0);
  });
}
