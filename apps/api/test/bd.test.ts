import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarBaseTemporaria, type BaseTemporaria } from '../src/bd/base-temporaria.ts';
import { aplicarMigracoes, PASTA_MIGRACOES } from '../src/bd/migrador.ts';

let base: BaseTemporaria;
let api: pg.Client;

beforeAll(async () => {
  base = await criarBaseTemporaria();
  api = new pg.Client({ connectionString: base.urlApi });
  await api.connect();
});
afterAll(async () => {
  await api?.end();
  await base?.destruir();
});

describe('utilizador da API na base de dados', () => {
  it('não tem BYPASSRLS, não é superutilizador e não pertence a whoo_owner', async () => {
    const r = await api.query<{ bypass: boolean; super: boolean; dono: boolean; app: boolean }>(`
      SELECT rolbypassrls AS bypass, rolsuper AS super,
             pg_has_role(current_user, 'whoo_owner', 'MEMBER') AS dono,
             pg_has_role(current_user, 'whoo_app', 'MEMBER') AS app
      FROM pg_roles WHERE rolname = current_user`);
    expect(r.rows[0]).toEqual({ bypass: false, super: false, dono: false, app: true });
  });

  it('nenhuma tabela do Whoo pertence ao utilizador da API', async () => {
    const r = await api.query<{ tabela: string; dono: string }>(`
      SELECT c.relname AS tabela, pg_get_userbyid(c.relowner) AS dono
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname IN ('whoo', 'pgboss', 'whoo_meta') AND c.relkind IN ('r', 'p')`);
    expect(r.rows.length).toBeGreaterThan(5);
    for (const t of r.rows) expect(t.dono, t.tabela).toBe('whoo_owner');
  });

  it('não consegue criar tabelas nem mexer no esquema', async () => {
    await expect(api.query('CREATE TABLE whoo.intrusa (id int)')).rejects.toMatchObject({ code: '42501' });
    await expect(api.query('CREATE TABLE public.intrusa (id int)')).rejects.toMatchObject({ code: '42501' });
    await expect(api.query('ALTER TABLE whoo.pessoa DISABLE ROW LEVEL SECURITY')).rejects.toMatchObject({
      code: '42501',
    });
  });

  it('não lê o registo de migrações', async () => {
    await expect(api.query('SELECT * FROM whoo_meta.migracao')).rejects.toMatchObject({ code: '42501' });
  });
});

describe('auditoria só por acrescento', () => {
  it('a API não tem UPDATE nem DELETE na auditoria', async () => {
    await expect(api.query(`UPDATE whoo.auditoria SET acao = 'x'`)).rejects.toMatchObject({ code: '42501' });
    await expect(api.query(`DELETE FROM whoo.auditoria`)).rejects.toMatchObject({ code: '42501' });
  });

  it('nem o dono das tabelas consegue alterar ou apagar registos (trigger)', async () => {
    const dono = new pg.Client({ connectionString: base.urlMigrador });
    await dono.connect();
    try {
      await dono.query('SET ROLE whoo_owner');
      await dono.query('BEGIN');
      await dono.query(
        `INSERT INTO whoo.area (id, codigo, nome) VALUES (gen_random_uuid(), 'AUD', 'Área de teste')`,
      );
      const { rows } = await dono.query<{ id: string }>(`SELECT id FROM whoo.area WHERE codigo = 'AUD'`);
      await dono.query(`SELECT set_config('whoo.area_id', $1, true)`, [rows[0]!.id]);
      await dono.query(
        `INSERT INTO whoo.auditoria (area_id, entidade, entidade_id, acao, autor_tipo) VALUES ($1, 'x', '1', 'teste', 'sistema')`,
        [rows[0]!.id],
      );
      await expect(dono.query(`UPDATE whoo.auditoria SET acao = 'mudada'`)).rejects.toThrow(
        /só aceita novos registos/,
      );
    } finally {
      await dono.query('ROLLBACK');
      await dono.end();
    }
  });
});

describe('migrações', () => {
  it('voltar a correr não aplica nada de novo', async () => {
    const r = await aplicarMigracoes(base.urlMigrador);
    expect(r.every((m) => !m.nova)).toBe(true);
  });

  it('recusa continuar se uma migração já aplicada foi editada', async () => {
    const pasta = await mkdtemp(path.join(tmpdir(), 'whoo-mig-'));
    try {
      await cp(PASTA_MIGRACOES, pasta, { recursive: true });
      const ficheiro = path.join(pasta, '0001_base.sql');
      await writeFile(ficheiro, (await readFile(ficheiro, 'utf8')) + '\n-- editada\n');
      await expect(aplicarMigracoes(base.urlMigrador, pasta)).rejects.toThrow(/foi alterada/);
    } finally {
      await rm(pasta, { recursive: true, force: true });
    }
  });
});
