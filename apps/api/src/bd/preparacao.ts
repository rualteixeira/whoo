import pg from 'pg';

/**
 * Prepara um servidor PostgreSQL para o Whoo, com uma ligação de administrador:
 * - papéis de grupo whoo_owner (dono das tabelas) e whoo_app (a API), sem LOGIN nem BYPASSRLS;
 * - um utilizador de login para as migrações (membro de whoo_owner) e outro para a API
 *   (membro de whoo_app, NOBYPASSRLS);
 * - a base de dados, onde só whoo_owner pode criar objetos.
 * É idempotente. Os testes usam-no com nomes aleatórios para correrem em paralelo.
 */
export interface OpcoesPreparacao {
  urlAdmin: string;
  nomeBd: string;
  migrador: { nome: string; senha: string };
  api: { nome: string; senha: string };
}

const IDENTIFICADOR = /^[a-z_][a-z0-9_]{0,62}$/;

function ident(nome: string): string {
  if (!IDENTIFICADOR.test(nome)) throw new Error(`Identificador inválido: ${nome}`);
  return `"${nome}"`;
}

async function comRepeticao(fn: () => Promise<void>): Promise<void> {
  // Vários processos de teste podem criar os mesmos papéis de grupo ao mesmo tempo.
  for (let tentativa = 0; ; tentativa++) {
    try {
      return await fn();
    } catch (e) {
      const codigo = (e as { code?: string }).code;
      const concorrencia =
        codigo === '23505' || codigo === '42710' || codigo === 'XX000' || codigo === '40001';
      if (!concorrencia || tentativa >= 5) throw e;
      await new Promise((r) => setTimeout(r, 50 + Math.random() * 200));
    }
  }
}

export async function prepararServidor(o: OpcoesPreparacao): Promise<void> {
  const admin = new pg.Client({ connectionString: o.urlAdmin });
  await admin.connect();
  try {
    for (const grupo of ['whoo_owner', 'whoo_app']) {
      await comRepeticao(async () => {
        await admin.query(`
          DO $$ BEGIN
            CREATE ROLE ${grupo} NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB;
          EXCEPTION WHEN duplicate_object THEN NULL;
          END $$`);
      });
    }
    for (const [login, grupo] of [
      [o.migrador, 'whoo_owner'],
      [o.api, 'whoo_app'],
    ] as const) {
      await comRepeticao(async () => {
        const existe = await admin.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [login.nome]);
        const senha = admin.escapeLiteral(login.senha);
        if (existe.rowCount === 0) {
          await admin.query(
            `CREATE ROLE ${ident(login.nome)} LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB PASSWORD ${senha}`,
          );
        } else {
          await admin.query(`ALTER ROLE ${ident(login.nome)} WITH LOGIN NOBYPASSRLS PASSWORD ${senha}`);
        }
        await admin.query(`GRANT ${grupo} TO ${ident(login.nome)}`);
      });
    }
    const bd = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [o.nomeBd]);
    if (bd.rowCount === 0) await admin.query(`CREATE DATABASE ${ident(o.nomeBd)}`);
    await admin.query(`REVOKE ALL ON DATABASE ${ident(o.nomeBd)} FROM PUBLIC`);
    await admin.query(`GRANT CONNECT, CREATE, TEMPORARY ON DATABASE ${ident(o.nomeBd)} TO whoo_owner`);
    await admin.query(`GRANT CONNECT ON DATABASE ${ident(o.nomeBd)} TO whoo_app`);
  } finally {
    await admin.end();
  }

  // Ninguém além do dono cria objetos no esquema public.
  const naBd = new pg.Client({ connectionString: trocarBaseDeDados(o.urlAdmin, o.nomeBd) });
  await naBd.connect();
  try {
    await naBd.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
  } finally {
    await naBd.end();
  }
}

/** Remove a base de dados e os utilizadores de login (os papéis de grupo ficam, porque são partilhados). */
export async function removerBaseDeDados(urlAdmin: string, nomeBd: string, logins: string[]): Promise<void> {
  const admin = new pg.Client({ connectionString: urlAdmin });
  await admin.connect();
  try {
    await admin.query(`DROP DATABASE IF EXISTS ${ident(nomeBd)} WITH (FORCE)`);
    for (const login of logins) await admin.query(`DROP ROLE IF EXISTS ${ident(login)}`);
  } finally {
    await admin.end();
  }
}

export function trocarBaseDeDados(url: string, nomeBd: string): string {
  const u = new URL(url);
  u.pathname = '/' + nomeBd;
  return u.toString();
}

export function comCredenciais(url: string, utilizador: string, senha: string): string {
  const u = new URL(url);
  u.username = encodeURIComponent(utilizador);
  u.password = encodeURIComponent(senha);
  return u.toString();
}
