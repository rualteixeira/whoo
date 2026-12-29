// O pg-boss arranca com o utilizador da API (sem privilégios de dono) e agenda a sincronização noturna.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarBaseTemporaria, type BaseTemporaria } from '../src/bd/base-temporaria.ts';
import { criarPool } from '../src/bd/contexto.ts';
import { criarCanalSimulado } from '../src/modulos/notificacoes/canal.ts';
import { criarDiretorioSimulado } from '../src/modulos/pessoas/diretorio-simulado.ts';
import {
  CRON_ENVIO,
  CRON_LEMBRETES,
  CRON_SINCRONIZACAO,
  FILAS,
  FUSO_HORARIO,
} from '../src/tarefas/opcoes.ts';
import { iniciarTarefas } from '../src/tarefas/tarefas.ts';

let base: BaseTemporaria;

beforeAll(async () => {
  base = await criarBaseTemporaria();
});
afterAll(async () => base?.destruir());

describe('tarefas em segundo plano (pg-boss)', () => {
  it('arranca sem privilégios de dono, cria a fila e agenda a sincronização às 02:00 de Lisboa', async () => {
    const pool = criarPool(base.urlApi);
    const erros: object[] = [];
    const boss = await iniciarTarefas(
      base.urlApi,
      pool,
      criarDiretorioSimulado([]),
      { info: () => undefined, error: (o) => erros.push(o) },
      { canal: criarCanalSimulado(), urlWeb: 'http://localhost:5173' },
    );
    try {
      expect(await boss.getQueue(FILAS.sincronizarPessoas)).toMatchObject({ name: FILAS.sincronizarPessoas });
      const agendas = await boss.getSchedules();
      expect(agendas).toContainEqual(
        expect.objectContaining({
          name: FILAS.sincronizarPessoas,
          cron: CRON_SINCRONIZACAO,
          timezone: FUSO_HORARIO,
        }),
      );
      // RF18: convites e lembretes todos os dias; envio das pendentes a cada 5 minutos.
      expect(agendas).toContainEqual(
        expect.objectContaining({ name: FILAS.lembretes, cron: CRON_LEMBRETES, timezone: FUSO_HORARIO }),
      );
      expect(agendas).toContainEqual(
        expect.objectContaining({ name: FILAS.enviar, cron: CRON_ENVIO, timezone: FUSO_HORARIO }),
      );
      // Corre uma vez já, para provar que o trabalho é aceite e processado com este utilizador.
      const id = await boss.send(FILAS.sincronizarPessoas, {});
      expect(id).toBeTruthy();
      expect(erros).toEqual([]);
    } finally {
      await boss.stop({ graceful: false });
      await pool.end();
    }
  });
});
