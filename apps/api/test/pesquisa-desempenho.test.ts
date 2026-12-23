// RF07: a pesquisa responde em menos de 2 segundos com 500 pessoas e um catálogo de cerca de
// 770 itens. Os dados são fictícios e gerados por SQL, de forma determinística.
import type { ClienteApi } from '@whoo/contracts';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AREA_FICTICIA } from '../src/modulos/pessoas/dados-ficticios.ts';
import { criarAmbiente, OID, type Ambiente } from './ajuda/ambiente.ts';
import { clienteDe } from './ajuda/cliente.ts';

const A = AREA_FICTICIA.id;
const PESSOAS = 500;
const COMPETENCIAS = 750; // mais as 21 do catálogo fictício
const POR_PESSOA = 60;
let amb: Ambiente;
let app: FastifyInstance;
let jorge: ClienteApi;
let comps: string[] = [];

async function sql(texto: string, params: unknown[] = []) {
  const c = await amb.pool.connect();
  try {
    await c.query('BEGIN');
    await c.query(`SELECT set_config('whoo.area_id', $1, true)`, [A]);
    const r = await c.query<Record<string, string>>(texto, params);
    await c.query('COMMIT');
    return r.rows;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

async function cronometrar(f: () => Promise<unknown>): Promise<number> {
  await f(); // aquecimento
  const tempos: number[] = [];
  for (let i = 0; i < 3; i++) {
    const t = performance.now();
    await f();
    tempos.push(performance.now() - t);
  }
  return tempos.sort((a, b) => a - b)[1]!;
}

beforeAll(async () => {
  amb = await criarAmbiente();
  app = await amb.criarApp();
  jorge = clienteDe(app, await amb.entrar(app, OID.requisitante));

  // 500 pessoas fictícias, repartidas por 20 chefias da equipa da Paula.
  await sql(
    `INSERT INTO whoo.pessoa (area_id, entra_oid, nome, cargo, chefia_entra_oid, estado, sincronizado_em)
     SELECT $1, ('00000000-0000-4000-9000-' || lpad(i::text, 12, '0'))::uuid, 'Pessoa ' || i, 'Quality Engineer',
            CASE WHEN i <= 20 THEN '00000000-0000-4000-8000-000000000004'::uuid
                 ELSE ('00000000-0000-4000-9000-' || lpad((1 + i % 20)::text, 12, '0'))::uuid END,
            'ativo', now()
       FROM generate_series(1, $2::int) i`,
    [A, PESSOAS],
  );
  // Uma área de competência com 15 grupos e 750 competências na escala 0 a 4.
  await sql(
    `WITH ac AS (
       INSERT INTO whoo.area_competencia (area_id, codigo, nome, ordem, tem_filtro)
       VALUES ($1, '99', 'Área de carga', 99, true) RETURNING id),
     g AS (
       INSERT INTO whoo.grupo (area_id, area_competencia_id, nome, ordem, estado)
       SELECT $1, ac.id, 'Grupo ' || j, j, 'ativa' FROM ac, generate_series(1, 15) j RETURNING id, ordem),
     c AS (
       INSERT INTO whoo.competencia (area_id, nome, tipo, escala_id)
       SELECT $1, 'Competência ' || k,
              (SELECT codigo FROM whoo.tipo_competencia ORDER BY ordem LIMIT 1),
              (SELECT id FROM whoo.escala WHERE tipo = 'nivel')
         FROM generate_series(1, $2::int) k RETURNING id, nome)
     INSERT INTO whoo.competencia_contexto (area_id, competencia_id, grupo_id, ordem)
     SELECT $1, c.id, g.id, split_part(c.nome, ' ', 2)::int
       FROM c JOIN g ON g.ordem = 1 + split_part(c.nome, ' ', 2)::int % 15`,
    [A, COMPETENCIAS],
  );
  comps = (await sql(`SELECT id FROM whoo.competencia WHERE nome LIKE 'Competência %' ORDER BY nome`)).map(
    (r) => r['id']!,
  );
  // 60 avaliações por pessoa (30 000), com níveis e N/A; metade com uma confirmação posterior.
  await sql(
    `INSERT INTO whoo.avaliacao (area_id, pessoa_id, competencia_id, tipo, fonte, nivel, na, autor_tipo, em)
     SELECT $1, p.id, c.id, 'declaracao', 'carga_inicial',
            CASE WHEN (p.n * 7 + c.n) % 11 = 0 THEN NULL ELSE (p.n + c.n) % 5 END,
            (p.n * 7 + c.n) % 11 = 0, 'sistema', now() - ((p.n % 200) || ' days')::interval
       FROM (SELECT id, row_number() OVER (ORDER BY nome) n FROM whoo.pessoa WHERE nome LIKE 'Pessoa %') p
       JOIN (SELECT id, row_number() OVER (ORDER BY nome) n FROM whoo.competencia WHERE nome LIKE 'Competência %') c
         ON (c.n - p.n * 13) % ($2::int / $3::int) = 0`,
    [A, COMPETENCIAS, POR_PESSOA],
  );
  await sql(
    `INSERT INTO whoo.avaliacao (area_id, pessoa_id, competencia_id, tipo, fonte, nivel, na, autor_tipo)
     SELECT area_id, pessoa_id, competencia_id, 'confirmacao', 'carga_inicial', nivel, na, 'sistema'
       FROM whoo.avaliacao WHERE seq % 2 = 0 ORDER BY seq`,
  );
  await sql('ANALYZE whoo.avaliacao');
}, 120_000);
afterAll(async () => amb?.fechar());

describe('desempenho da pesquisa (RF07)', () => {
  it('os dados de carga têm o tamanho pedido', async () => {
    const [n] = await sql(
      `SELECT (SELECT count(*) FROM whoo.pessoa) pessoas, (SELECT count(*) FROM whoo.competencia) competencias,
              (SELECT count(*) FROM whoo.avaliacao) avaliacoes`,
    );
    expect(Number(n!['pessoas'])).toBeGreaterThanOrEqual(PESSOAS);
    expect(Number(n!['competencias'])).toBeGreaterThanOrEqual(770);
    expect(Number(n!['avaliacoes'])).toBeGreaterThanOrEqual(40_000);
  });

  it('com condições E e OU responde em menos de 2 segundos', async () => {
    const pedido = {
      condicoes: [
        {
          alternativas: [{ competenciaId: comps[0]!, minimo: { tipo: 'nivel' as const, nivel: 2 as const } }],
        },
        {
          alternativas: comps
            .slice(10, 13)
            .map((id) => ({ competenciaId: id, minimo: { tipo: 'nivel' as const, nivel: 1 as const } })),
        },
      ],
    };
    const r = await jorge.pesquisar(pedido);
    expect(r.ambito).toBe('area');
    const ms = await cronometrar(() => jorge.pesquisar(pedido));
    expect(ms).toBeLessThan(2000);
  });

  it('sem condições (todas as pessoas e as competências mais fortes) também', async () => {
    const r = await jorge.pesquisar({});
    expect(r.total).toBeGreaterThanOrEqual(PESSOAS);
    expect(r.pessoas.find((p) => p.nome === 'Pessoa 1')!.competencias).toHaveLength(3);
    const ms = await cronometrar(() => jorge.pesquisar({}));
    expect(ms).toBeLessThan(2000);
  });
});
