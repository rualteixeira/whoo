import pg from 'pg';

/**
 * Cria uma área e a sua configuração. Só o dono das tabelas cria áreas (a API não pode),
 * por isso isto corre com a ligação do migrador. Idempotente.
 */
export async function criarArea(
  urlMigrador: string,
  a: { id: string; codigo: string; nome: string; responsavelEntraOid: string },
): Promise<void> {
  const c = new pg.Client({ connectionString: urlMigrador });
  await c.connect();
  try {
    await c.query('SET ROLE whoo_owner');
    await c.query('BEGIN');
    await c.query('INSERT INTO whoo.area (id, codigo, nome) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING', [
      a.id,
      a.codigo,
      a.nome,
    ]);
    await c.query(`SELECT set_config('whoo.area_id', $1, true)`, [a.id]);
    await c.query(
      `INSERT INTO whoo.configuracao_area (area_id, responsavel_entra_oid) VALUES ($1, $2)
       ON CONFLICT (area_id) DO NOTHING`,
      [a.id, a.responsavelEntraOid],
    );
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    await c.end();
  }
}
