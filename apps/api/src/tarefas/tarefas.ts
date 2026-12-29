import { PgBoss } from 'pg-boss';
import type pg from 'pg';
import type { CanalNotificacoes } from '../modulos/notificacoes/canal.ts';
import { enviarDeTodasAsAreas, lembretesDeTodasAsAreas } from '../modulos/notificacoes/servico.ts';
import type { DiretorioPessoas } from '../modulos/pessoas/diretorio.ts';
import { listarAreas, sincronizarArea } from '../modulos/pessoas/servico.ts';
import {
  CRON_ENVIO,
  CRON_LEMBRETES,
  CRON_SINCRONIZACAO,
  ESQUEMA_TAREFAS,
  FILAS,
  FUSO_HORARIO,
} from './opcoes.ts';

export interface Registo {
  info(obj: object, msg: string): void;
  error(obj: object, msg: string): void;
}

/** Sincroniza todas as áreas. Uma área que falhe não impede as outras. */
export async function sincronizarTodasAsAreas(pool: pg.Pool, diretorio: DiretorioPessoas, log: Registo) {
  for (const area of await listarAreas(pool)) {
    try {
      const r = await sincronizarArea(pool, diretorio, area.id);
      log.info({ area: area.codigo, ...r }, 'sincronização de pessoas concluída');
    } catch (e) {
      log.error({ area: area.codigo, tipo: (e as Error).name }, 'sincronização de pessoas falhou');
    }
  }
}

/**
 * Arranca o pg-boss com a ligação da API (whoo_app). O esquema já foi instalado pela migração
 * 0002, por isso migrate e createSchema ficam desligados.
 */
export async function iniciarTarefas(
  urlBd: string,
  pool: pg.Pool,
  diretorio: DiretorioPessoas,
  log: Registo,
  notificacoes: { canal: CanalNotificacoes; urlWeb: string },
) {
  const boss = new PgBoss({
    connectionString: urlBd,
    schema: ESQUEMA_TAREFAS,
    migrate: false,
    createSchema: false,
    persistQueueStats: false,
  });
  boss.on('error', (e: Error) => log.error({ tipo: e.name }, 'erro no pg-boss'));
  await boss.start();
  await boss.createQueue(FILAS.sincronizarPessoas);
  await boss.schedule(FILAS.sincronizarPessoas, CRON_SINCRONIZACAO, null, { tz: FUSO_HORARIO });
  await boss.work(FILAS.sincronizarPessoas, async () => {
    await sincronizarTodasAsAreas(pool, diretorio, log);
  });

  // RF18 e RF32: convites de fim de projeto, lembretes trimestrais e cópias ao team lead.
  const { canal, urlWeb } = notificacoes;
  await boss.createQueue(FILAS.lembretes);
  await boss.schedule(FILAS.lembretes, CRON_LEMBRETES, null, { tz: FUSO_HORARIO });
  await boss.work(FILAS.lembretes, async () => {
    await lembretesDeTodasAsAreas(pool, canal, urlWeb, log);
  });
  await boss.createQueue(FILAS.enviar);
  await boss.schedule(FILAS.enviar, CRON_ENVIO, null, { tz: FUSO_HORARIO });
  await boss.work(FILAS.enviar, async () => {
    await enviarDeTodasAsAreas(pool, canal, urlWeb);
  });
  return boss;
}
