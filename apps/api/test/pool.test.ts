// Uma ligação inativa fechada pelo servidor não pode derrubar a API.
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarBaseTemporaria, type BaseTemporaria } from '../src/bd/base-temporaria.ts';
import { criarPool } from '../src/bd/contexto.ts';

let base: BaseTemporaria;
beforeAll(async () => {
  base = await criarBaseTemporaria();
});
afterAll(async () => base?.destruir());

describe('pool de ligações', () => {
  it('sobrevive a uma ligação terminada pelo servidor e volta a funcionar', async () => {
    const pool = criarPool(base.urlApi);
    try {
      const c = await pool.connect();
      const { rows } = await c.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
      c.release();
      const admin = new pg.Client({ connectionString: process.env['TEST_DATABASE_URL'] });
      await admin.connect();
      await admin.query('SELECT pg_terminate_backend($1)', [rows[0]!.pid]);
      await admin.end();
      await new Promise((r) => setTimeout(r, 200));
      const r = await pool.query<{ n: number }>('SELECT 1 AS n');
      expect(r.rows[0]?.n).toBe(1);
    } finally {
      await pool.end();
    }
  });
});
