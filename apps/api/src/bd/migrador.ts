import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

export const PASTA_MIGRACOES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../migracoes');

export interface MigracaoAplicada {
  nome: string;
  nova: boolean;
}

/**
 * Aplica as migrações SQL por ordem, cada uma na sua transação, como whoo_owner.
 * Uma migração já aplicada que tenha mudado faz parar tudo: as migrações nunca se editam.
 */
export async function aplicarMigracoes(
  urlMigrador: string,
  pasta = PASTA_MIGRACOES,
): Promise<MigracaoAplicada[]> {
  const ficheiros = (await readdir(pasta)).filter((f) => /^\d{4}_[a-z0-9_]+\.sql$/.test(f)).sort();
  const cliente = new pg.Client({ connectionString: urlMigrador });
  await cliente.connect();
  const resultado: MigracaoAplicada[] = [];
  try {
    await cliente.query('SET ROLE whoo_owner');
    await cliente.query(`
      CREATE SCHEMA IF NOT EXISTS whoo_meta;
      CREATE TABLE IF NOT EXISTS whoo_meta.migracao (
        nome text PRIMARY KEY,
        checksum text NOT NULL,
        aplicada_em timestamptz NOT NULL DEFAULT now()
      )`);
    await cliente.query('SELECT pg_advisory_lock(hashtext($1))', ['whoo_migracoes']);
    const aplicadas = new Map(
      (
        await cliente.query<{ nome: string; checksum: string }>(
          'SELECT nome, checksum FROM whoo_meta.migracao',
        )
      ).rows.map((r) => [r.nome, r.checksum]),
    );
    for (const ficheiro of ficheiros) {
      const sql = await readFile(path.join(pasta, ficheiro), 'utf8');
      const checksum = createHash('sha256').update(sql.replace(/\r\n/g, '\n')).digest('hex');
      const anterior = aplicadas.get(ficheiro);
      if (anterior) {
        if (anterior !== checksum) {
          throw new Error(`A migração ${ficheiro} foi alterada depois de aplicada. Cria uma migração nova.`);
        }
        resultado.push({ nome: ficheiro, nova: false });
        continue;
      }
      await cliente.query('BEGIN');
      try {
        await cliente.query(sql);
        await cliente.query('INSERT INTO whoo_meta.migracao (nome, checksum) VALUES ($1, $2)', [
          ficheiro,
          checksum,
        ]);
        await cliente.query('COMMIT');
      } catch (e) {
        await cliente.query('ROLLBACK');
        throw new Error(`Falhou a migração ${ficheiro}: ${(e as Error).message}`, { cause: e });
      }
      resultado.push({ nome: ficheiro, nova: true });
    }
  } finally {
    await cliente.end();
  }
  return resultado;
}
