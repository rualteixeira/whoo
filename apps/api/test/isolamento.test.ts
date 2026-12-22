// Regra 1 do AGENTS.md: cada tabela de negócio tem area_id, RLS forçado e um teste de isolamento.
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { abrirSessao } from '../src/acesso/sessoes.ts';
import { AREA_FICTICIA } from '../src/modulos/pessoas/dados-ficticios.ts';
import { AREA_B, criarAmbiente, OID, type Ambiente } from './ajuda/ambiente.ts';

const A = AREA_FICTICIA.id;
const B = AREA_B.id;

let amb: Ambiente;
let clienteDono: pg.Client;

/** Corre SQL como a API (whoo_app), numa transação com a área definida. */
async function comoApi<T extends pg.QueryResultRow>(
  area: string | null,
  sql: string,
  params: unknown[] = [],
) {
  const c = await amb.pool.connect();
  try {
    await c.query('BEGIN');
    await c.query(`SELECT set_config('whoo.area_id', $1, true)`, [area ?? '']);
    const r = await c.query<T>(sql, params);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

async function idsDe(area: string, tabela: string, coluna = 'area_id') {
  return (
    await comoApi<{ area_id: string }>(area, `SELECT ${coluna} AS area_id FROM whoo.${tabela}`)
  ).rows.map((r) => r.area_id);
}

interface Caso {
  tabela: string;
  /** INSERT de uma linha da área B, feito com a área A definida: tem de falhar. */
  inserirNaOutraArea?: () => Promise<unknown>;
  /** UPDATE que tenta mexer nas linhas da área B estando na área A. */
  alterarOutraArea?: string;
  /** DELETE que tenta apagar as linhas da área B estando na área A. */
  apagarOutraArea?: string;
}

let pessoaB: { id: string };

const CASOS: Caso[] = [
  {
    tabela: 'configuracao_area',
    inserirNaOutraArea: () =>
      comoApi(A, `INSERT INTO whoo.configuracao_area (area_id, responsavel_entra_oid) VALUES ($1, $2)`, [
        B,
        randomUUID(),
      ]),
    alterarOutraArea: `UPDATE whoo.configuracao_area SET limiar_frescura_meses = 6 WHERE area_id = '${B}'`,
  },
  {
    tabela: 'pessoa',
    inserirNaOutraArea: () =>
      comoApi(
        A,
        `INSERT INTO whoo.pessoa (area_id, entra_oid, nome, estado, sincronizado_em) VALUES ($1, $2, 'X', 'ativo', now())`,
        [B, randomUUID()],
      ),
    alterarOutraArea: `UPDATE whoo.pessoa SET cargo = 'alterado' WHERE area_id = '${B}'`,
    apagarOutraArea: `DELETE FROM whoo.pessoa WHERE area_id = '${B}'`,
  },
  {
    tabela: 'papel_atribuido',
    inserirNaOutraArea: () =>
      comoApi(
        A,
        `INSERT INTO whoo.papel_atribuido (area_id, pessoa_id, papel) VALUES ($1, $2, 'requisitante')`,
        [B, pessoaB.id],
      ),
    apagarOutraArea: `DELETE FROM whoo.papel_atribuido WHERE area_id = '${B}'`,
  },
  {
    tabela: 'sessao',
    inserirNaOutraArea: () =>
      comoApi(
        A,
        `INSERT INTO whoo.sessao (id_hash, area_id, pessoa_id, origem, expira_em) VALUES ($1, $2, $3, 'simulado', now() + interval '1 hour')`,
        ['f'.repeat(64), B, pessoaB.id],
      ),
    apagarOutraArea: `DELETE FROM whoo.sessao WHERE area_id = '${B}'`,
  },
  {
    tabela: 'auditoria',
    inserirNaOutraArea: () =>
      comoApi(
        A,
        `INSERT INTO whoo.auditoria (area_id, entidade, entidade_id, acao, autor_tipo) VALUES ($1, 'x', 'x', 'x', 'sistema')`,
        [B],
      ),
  },
];

beforeAll(async () => {
  amb = await criarAmbiente();
  await abrirSessao(amb.pool, OID.colaborador, 'simulado', null);
  await abrirSessao(amb.pool, OID.colaboradorB, 'simulado', null);
  pessoaB = (
    await comoApi<{ id: string }>(B, 'SELECT id FROM whoo.pessoa WHERE entra_oid = $1', [OID.colaboradorB])
  ).rows[0]!;
  clienteDono = new pg.Client({ connectionString: amb.base.urlMigrador });
  await clienteDono.connect();
});

afterAll(async () => {
  await clienteDono?.end();
  await amb?.fechar();
});

describe('isolamento entre áreas (RLS)', () => {
  it('todas as tabelas com area_id têm RLS ativo e forçado e estão neste teste', async () => {
    const r = await clienteDono.query<{ tabela: string; rls: boolean; forcado: boolean }>(`
      SELECT c.relname AS tabela, c.relrowsecurity AS rls, c.relforcerowsecurity AS forcado
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'area_id' AND NOT a.attisdropped
      WHERE n.nspname = 'whoo' AND c.relkind IN ('r', 'p')
      ORDER BY 1`);
    expect(r.rows.length).toBeGreaterThan(0);
    for (const t of r.rows) {
      expect(t.rls, `${t.tabela}: RLS desligado`).toBe(true);
      expect(t.forcado, `${t.tabela}: RLS não forçado`).toBe(true);
    }
    expect(r.rows.map((t) => t.tabela).sort()).toEqual(CASOS.map((c) => c.tabela).sort());
  });

  for (const caso of CASOS) {
    describe(caso.tabela, () => {
      it('na área A só se veem linhas da A; na B só da B', async () => {
        const deA = await idsDe(A, caso.tabela);
        const deB = await idsDe(B, caso.tabela);
        expect(deA.length).toBeGreaterThan(0);
        expect(deB.length).toBeGreaterThan(0);
        expect(new Set(deA)).toEqual(new Set([A]));
        expect(new Set(deB)).toEqual(new Set([B]));
      });

      it('sem área definida não se vê nada', async () => {
        const r = await comoApi(null, `SELECT count(*)::int AS n FROM whoo.${caso.tabela}`);
        expect(r.rows[0]).toEqual({ n: 0 });
      });

      if (caso.inserirNaOutraArea) {
        it('não se escreve na área B estando na área A', async () => {
          await expect(caso.inserirNaOutraArea!()).rejects.toMatchObject({ code: '42501' });
        });
      }

      if (caso.alterarOutraArea) {
        it('um UPDATE na área A não toca nas linhas da B', async () => {
          const r = await comoApi(A, caso.alterarOutraArea!);
          expect(r.rowCount).toBe(0);
        });
      }

      if (caso.apagarOutraArea) {
        it('um DELETE na área A não apaga linhas da B', async () => {
          const antes = (await idsDe(B, caso.tabela)).length;
          await comoApi(A, caso.apagarOutraArea!).catch((e: { code?: string }) => {
            expect(e.code).toBe('42501');
          });
          expect((await idsDe(B, caso.tabela)).length).toBe(antes);
        });
      }

      it('mudar uma linha da A para a área B é recusado', async () => {
        // Recusado pelo WITH CHECK do RLS ou, onde a API não tem UPDATE, por falta de privilégio.
        await expect(comoApi(A, `UPDATE whoo.${caso.tabela} SET area_id = '${B}'`)).rejects.toMatchObject({
          code: '42501',
        });
      });
    });
  }

  it('o dono das tabelas também está sujeito ao RLS (FORCE)', async () => {
    const r = await clienteDono.query('SET ROLE whoo_owner; SELECT count(*)::int AS n FROM whoo.pessoa');
    const resultados = r as unknown as pg.QueryResult[];
    expect(resultados[1]!.rows[0]).toEqual({ n: 0 });
    await clienteDono.query('RESET ROLE');
  });
});
