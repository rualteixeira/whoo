import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';

export type Bd = NodePgDatabase<Record<string, never>>;

/**
 * O contexto que o RLS usa. A área é o essencial; o ID Entra e o hash da sessão só servem
 * para, antes de se conhecer a área, a pessoa ler a sua própria linha ou a sua sessão.
 */
export interface ContextoBd {
  areaId?: string | null;
  entraOid?: string | null;
  sessaoHash?: string | null;
}

export interface Transacao {
  bd: Bd;
  /** Muda a área a meio da transação (por exemplo, no login, quando se descobre a área da pessoa). */
  definirArea(areaId: string): Promise<void>;
}

export function criarPool(url: string): pg.Pool {
  const pool = new pg.Pool({ connectionString: url, max: 10, application_name: 'whoo-api' });
  // Sem este handler, uma ligação inativa que o servidor feche (reinício, failover) derruba o processo.
  // O pool descarta a ligação e abre outra; regista-se só o código, nunca a mensagem.
  pool.on('error', (e: Error & { code?: string }) => {
    process.emitWarning(`Ligação à base de dados perdida (${e.code ?? e.name}).`);
  });
  return pool;
}

/**
 * Corre `fn` numa transação com o contexto definido por SET LOCAL (set_config(..., true)),
 * por isso o contexto desaparece no fim da transação e nunca passa para o pedido seguinte.
 */
export async function emTransacao<T>(
  pool: pg.Pool,
  contexto: ContextoBd,
  fn: (tx: Transacao) => Promise<T>,
): Promise<T> {
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    await cliente.query(
      `SELECT set_config('whoo.area_id', $1, true), set_config('whoo.entra_oid', $2, true),
              set_config('whoo.sessao_hash', $3, true)`,
      [contexto.areaId ?? '', contexto.entraOid ?? '', contexto.sessaoHash ?? ''],
    );
    const tx: Transacao = {
      bd: drizzle({ client: cliente }),
      definirArea: async (areaId) => {
        await cliente.query(`SELECT set_config('whoo.area_id', $1, true)`, [areaId]);
      },
    };
    const resultado = await fn(tx);
    await cliente.query('COMMIT');
    return resultado;
  } catch (e) {
    await cliente.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    cliente.release();
  }
}
