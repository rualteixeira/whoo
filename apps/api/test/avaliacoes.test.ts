// RF02, RF04, RF17, RF28 e as regras 2 a 6: a autoavaliação só acrescenta, N/A não é 0,
// sem resposta não é 0 e os idiomas usam CEFR.
import type { Catalogo, ClienteApi } from '@whoo/contracts';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { emTransacao } from '../src/bd/contexto.ts';
import { auditoria, avaliacao, pessoa } from '../src/bd/esquema.ts';
import { AREA_FICTICIA } from '../src/modulos/pessoas/dados-ficticios.ts';
import { criarAmbiente, OID, oidFicticio, type Ambiente } from './ajuda/ambiente.ts';
import { clienteDe, falhaCom } from './ajuda/cliente.ts';

const A = AREA_FICTICIA.id;
let amb: Ambiente;
let app: FastifyInstance;
let admin: ClienteApi;
let catalogo: Catalogo;

const area = (codigo: string) => catalogo.areas.find((a) => a.codigo === codigo)!;
const item = (nome: string) =>
  catalogo.areas.flatMap((a) => a.grupos.flatMap((g) => g.competencias)).find((x) => x.nome === nome)!;
const itensDaArea = (codigo: string) => [
  ...new Set(area(codigo).grupos.flatMap((g) => g.competencias.map((x) => x.id))),
];

/** Cada teste usa uma pessoa diferente, para não depender da ordem. */
async function como(n: number) {
  const oid = oidFicticio(n);
  const cliente = clienteDe(app, await amb.entrar(app, oid));
  const pessoaId = await emTransacao(amb.pool, { areaId: A }, async (tx) => {
    const [p] = await tx.bd.select({ id: pessoa.id }).from(pessoa).where(eq(pessoa.entraOid, oid));
    return p!.id;
  });
  return { cliente, pessoaId };
}

const linhas = (pessoaId: string) =>
  emTransacao(amb.pool, { areaId: A }, (tx) =>
    tx.bd.select().from(avaliacao).where(eq(avaliacao.pessoaId, pessoaId)),
  );

/** SQL como a API (whoo_app), com a área definida. */
async function sqlComoApi(sql: string, params: unknown[] = []) {
  const c = await amb.pool.connect();
  try {
    await c.query('BEGIN');
    await c.query(`SELECT set_config('whoo.area_id', $1, true)`, [A]);
    return await c.query(sql, params);
  } finally {
    await c.query('ROLLBACK');
    c.release();
  }
}

beforeAll(async () => {
  amb = await criarAmbiente();
  app = await amb.criarApp();
  admin = clienteDe(app, await amb.entrar(app, OID.admin));
  catalogo = await admin.catalogo();
});
afterAll(async () => amb?.fechar());

describe('escalas (RF02, regra 6)', () => {
  it('os idiomas só aceitam A1 a C2', async () => {
    const { cliente, pessoaId } = await como(9);
    const ingles = item('Inglês').id;
    const idiomas = area('27').id;
    await falhaCom(
      cliente.guardarArea(idiomas, {
        filtro: null,
        respostas: [{ competenciaId: ingles, valor: { tipo: 'nivel', nivel: 3 } }],
      }),
      400,
    );
    await falhaCom(
      cliente.guardarArea(idiomas, {
        filtro: null,
        respostas: [{ competenciaId: ingles, valor: { tipo: 'na' } }],
      }),
      400,
    );
    await cliente.guardarArea(idiomas, {
      filtro: null,
      respostas: [{ competenciaId: ingles, valor: { tipo: 'cefr', cefr: 'B2' } }],
    });
    const [l] = await linhas(pessoaId);
    expect(l).toMatchObject({ cefr: 'B2', nivel: null, na: false });
  });

  it('as outras competências só aceitam 0 a 4 ou N/A', async () => {
    const { cliente } = await como(10);
    const r = { competenciaId: item('Playwright').id, valor: { tipo: 'cefr' as const, cefr: 'C1' as const } };
    await falhaCom(cliente.guardarArea(area('03').id, { filtro: true, respostas: [r] }), 400);
    const fora = await cliente
      .guardarArea(area('03').id, {
        filtro: true,
        respostas: [{ competenciaId: item('Playwright').id, valor: { tipo: 'nivel', nivel: 5 } as never }],
      })
      .catch((e: { estado: number }) => e.estado);
    expect(fora).toBe(400);
  });

  it('a base de dados também recusa CEFR numa competência de 0 a 4 e N/A num idioma', async () => {
    const { pessoaId } = await como(11);
    const inserir = (competenciaId: string, colunas: string, valores: string) =>
      sqlComoApi(
        `INSERT INTO whoo.avaliacao (area_id, pessoa_id, competencia_id, tipo, fonte, autor_tipo, ${colunas})
         VALUES ($1, $2, $3, 'declaracao', 'autoavaliacao', 'sistema', ${valores})`,
        [A, pessoaId, competenciaId],
      );
    await expect(inserir(item('Playwright').id, 'cefr', `'B1'`)).rejects.toMatchObject({ code: '23514' });
    await expect(inserir(item('Inglês').id, 'na', 'true')).rejects.toMatchObject({ code: '23514' });
    await expect(inserir(item('Playwright').id, 'nivel, na', '2, true')).rejects.toMatchObject({
      code: '23514',
    });
  });
});

describe('N/A e sem resposta (regras 3 e 4)', () => {
  it('N/A grava N/A e lê-se N/A, nunca 0 nem vazio', async () => {
    const { cliente, pessoaId } = await como(12);
    const pw = item('Playwright').id;
    await cliente.guardarArea(area('03').id, {
      filtro: true,
      respostas: [{ competenciaId: pw, valor: { tipo: 'na' } }],
    });
    const [l] = await linhas(pessoaId);
    expect(l).toMatchObject({ na: true, nivel: null, cefr: null });
    const minhas = await cliente.minhasAvaliacoes();
    expect(minhas.atuais.find((a) => a.competenciaId === pw)?.valor).toEqual({ tipo: 'na' });
    expect(minhas.areas.find((a) => a.areaCompetenciaId === area('03').id)?.respondidos).toBe(1);
  });

  it('um item sem resposta não gera avaliação', async () => {
    const { cliente, pessoaId } = await como(13);
    await cliente.guardarArea(area('03').id, {
      filtro: true,
      respostas: [{ competenciaId: item('Playwright').id, valor: { tipo: 'nivel', nivel: 3 } }],
    });
    const l = await linhas(pessoaId);
    expect(l).toHaveLength(1);
    const minhas = await cliente.minhasAvaliacoes();
    expect(minhas.atuais.map((a) => a.competenciaId)).toEqual([item('Playwright').id]);
    expect(minhas.areas.find((a) => a.areaCompetenciaId === area('03').id)).toMatchObject({
      respondidos: 1,
      totalItens: itensDaArea('03').length,
    });
  });

  it('guardar sem nenhuma resposta não inventa níveis', async () => {
    const { cliente, pessoaId } = await como(14);
    await cliente.guardarArea(area('27').id, { filtro: null, respostas: [] });
    expect(await linhas(pessoaId)).toHaveLength(0);
  });
});

describe('filtro da área (regra 5, D-05)', () => {
  it('"Não" grava 0 só nos itens que a área tem nesse momento', async () => {
    const { cliente, pessoaId } = await como(15);
    const api = area('10');
    const r = await cliente.guardarArea(api.id, { filtro: false, respostas: [] });
    expect(r.declaradas).toBe(itensDaArea('10').length);
    const l = await linhas(pessoaId);
    expect(l.map((x) => x.competenciaId).sort()).toEqual(itensDaArea('10').sort());
    expect(l.every((x) => x.nivel === 0 && x.fonte === 'filtro_area' && !x.na)).toBe(true);

    // Um item acrescentado depois fica sem resposta, não passa a 0.
    const { id: novo } = await admin.criarCompetencia({
      nome: 'GraphQL',
      tipo: 'ferramenta',
      escalaId: catalogo.escalas.find((e) => e.tipo === 'nivel')!.id,
      grupoId: api.grupos[0]!.id,
    });
    const minhas = await cliente.minhasAvaliacoes();
    expect(minhas.atuais.some((a) => a.competenciaId === novo)).toBe(false);
    expect(minhas.areas.find((a) => a.areaCompetenciaId === api.id)).toMatchObject({
      filtro: false,
      respondidos: itensDaArea('10').length,
      totalItens: itensDaArea('10').length + 1,
    });
  });

  it('"Não" com respostas, filtro numa área sem filtro e área sem resposta ao filtro são recusados', async () => {
    const { cliente } = await como(16);
    const r = [{ competenciaId: item('Postman').id, valor: { tipo: 'nivel' as const, nivel: 2 } }];
    await falhaCom(cliente.guardarArea(area('10').id, { filtro: false, respostas: r }), 400);
    await falhaCom(cliente.guardarArea(area('10').id, { filtro: null, respostas: r }), 400);
    await falhaCom(cliente.guardarArea(area('27').id, { filtro: false, respostas: [] }), 400);
  });

  it('respostas a itens de outra área são recusadas', async () => {
    const { cliente } = await como(17);
    await falhaCom(
      cliente.guardarArea(area('02').id, {
        filtro: true,
        respostas: [{ competenciaId: item('Kubernetes').id, valor: { tipo: 'nivel', nivel: 2 } }],
      }),
      400,
    );
  });
});

describe('só se acrescenta (RF04, regra 2)', () => {
  it('UPDATE e DELETE em avaliacao falham para a API e para o dono', async () => {
    const { cliente, pessoaId } = await como(18);
    await cliente.guardarArea(area('03').id, {
      filtro: true,
      respostas: [{ competenciaId: item('Playwright').id, valor: { tipo: 'nivel', nivel: 2 } }],
    });
    await expect(
      sqlComoApi('UPDATE whoo.avaliacao SET nivel = 4 WHERE pessoa_id = $1', [pessoaId]),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      sqlComoApi('DELETE FROM whoo.avaliacao WHERE pessoa_id = $1', [pessoaId]),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      sqlComoApi('UPDATE whoo.revisao_area SET filtro = false WHERE pessoa_id = $1', [pessoaId]),
    ).rejects.toMatchObject({ code: '42501' });

    const dono = new pg.Client({ connectionString: amb.base.urlMigrador });
    await dono.connect();
    try {
      await dono.query('SET ROLE whoo_owner');
      await dono.query(`SELECT set_config('whoo.area_id', $1, false)`, [A]);
      await expect(
        dono.query('UPDATE whoo.avaliacao SET nivel = 4 WHERE pessoa_id = $1', [pessoaId]),
      ).rejects.toMatchObject({ code: '42501' });
      await expect(
        dono.query('DELETE FROM whoo.avaliacao WHERE pessoa_id = $1', [pessoaId]),
      ).rejects.toMatchObject({ code: '42501' });
      await expect(dono.query('TRUNCATE whoo.avaliacao')).rejects.toMatchObject({ code: '42501' });
    } finally {
      await dono.end();
    }
  });

  it('o histórico mostra todas as versões, com data, fonte e autor', async () => {
    const { cliente, pessoaId } = await como(19);
    const pw = item('Playwright').id;
    for (const nivel of [1, 2, 2, 3] as const)
      await cliente.guardarArea(area('03').id, {
        filtro: true,
        respostas: [{ competenciaId: pw, valor: { tipo: 'nivel', nivel } }],
      });
    const h = await cliente.historico(pw);
    expect(h.registos.map((r) => [r.tipo, r.valor])).toEqual([
      ['declaracao', { tipo: 'nivel', nivel: 3 }],
      ['confirmacao', { tipo: 'nivel', nivel: 2 }],
      ['declaracao', { tipo: 'nivel', nivel: 2 }],
      ['declaracao', { tipo: 'nivel', nivel: 1 }],
    ]);
    expect(h.registos.every((r) => r.fonte === 'autoavaliacao' && r.autorEhProprio && r.em)).toBe(true);
    const l = await linhas(pessoaId);
    expect(l.every((x) => x.autorPessoaId === pessoaId)).toBe(true);
  });

  it('guardar uma área fica na auditoria na mesma transação', async () => {
    const { cliente, pessoaId } = await como(20);
    await cliente.guardarArea(area('02').id, { filtro: false, respostas: [] });
    const registos = await emTransacao(amb.pool, { areaId: A }, (tx) =>
      tx.bd
        .select()
        .from(auditoria)
        .where(and(eq(auditoria.entidadeId, pessoaId), eq(auditoria.acao, 'area.guardada'))),
    );
    expect(registos).toHaveLength(1);
    const [l] = await linhas(pessoaId);
    expect(registos[0]!.em.getTime()).toBe(l!.em.getTime());
  });
});

describe('data de confirmação por competência (RF17)', () => {
  it('confirmar é um clique, cria uma confirmação com o mesmo valor e renova só essa competência', async () => {
    const { cliente, pessoaId } = await como(21);
    const pw = item('Playwright').id;
    const se = item('Selenium').id;
    // Duas avaliações antigas, gravadas há 4 meses.
    for (const [id, nivel] of [
      [pw, 3],
      [se, 2],
    ] as const)
      await sqlComoApiCommit(
        `INSERT INTO whoo.avaliacao (area_id, pessoa_id, competencia_id, tipo, fonte, nivel, autor_tipo, autor_pessoa_id, em)
         VALUES ($1, $2, $3, 'declaracao', 'autoavaliacao', $4, 'pessoa', $2, now() - interval '4 months')`,
        [A, pessoaId, id, nivel],
      );
    const antes = await cliente.minhasAvaliacoes();
    expect(antes.limiarFrescuraMeses).toBe(3);
    expect(
      antes.atuais
        .filter((a) => a.desatualizada)
        .map((a) => a.competenciaId)
        .sort(),
    ).toEqual([pw, se].sort());

    await cliente.confirmar(pw);

    const depois = await cliente.minhasAvaliacoes();
    const apw = depois.atuais.find((a) => a.competenciaId === pw)!;
    const ase = depois.atuais.find((a) => a.competenciaId === se)!;
    expect(apw).toMatchObject({ valor: { tipo: 'nivel', nivel: 3 }, desatualizada: false });
    expect(ase.desatualizada).toBe(true);
    expect(new Date(apw.confirmadaEm).getTime()).toBeGreaterThan(new Date(ase.confirmadaEm).getTime());
    const l = await linhas(pessoaId);
    expect(l.filter((x) => x.tipo === 'confirmacao')).toHaveLength(1);
    expect(l.find((x) => x.tipo === 'confirmacao')).toMatchObject({ competenciaId: pw, nivel: 3 });
  });

  it('não se confirma o que não tem nível', async () => {
    const { cliente } = await como(22);
    await falhaCom(cliente.confirmar(item('Kubernetes').id), 409);
  });
});

describe('rascunho e progresso (RF28)', () => {
  it('sair a meio e voltar retoma o rascunho na mesma área; guardar apaga-o', async () => {
    const { cliente, pessoaId } = await como(23);
    const automacao = area('03').id;
    const r = {
      filtro: true,
      respostas: [{ competenciaId: item('Playwright').id, valor: { tipo: 'nivel' as const, nivel: 2 } }],
    };
    await cliente.guardarRascunho(area('02').id, { filtro: null, respostas: [] });
    await cliente.guardarRascunho(automacao, r);

    const retoma = await cliente.minhasAvaliacoes();
    expect(retoma.areaParaRetomar).toBe(automacao);
    expect(retoma.areas.find((a) => a.areaCompetenciaId === automacao)).toMatchObject({
      temRascunho: true,
      respondidos: 0,
    });
    expect((await cliente.respostasArea(automacao)).rascunho).toMatchObject(r);
    // O rascunho não é avaliação: nada foi gravado.
    expect(await linhas(pessoaId)).toHaveLength(0);

    await cliente.guardarArea(automacao, r);
    const depois = await cliente.minhasAvaliacoes();
    expect(depois.areas.find((a) => a.areaCompetenciaId === automacao)).toMatchObject({
      temRascunho: false,
      respondidos: 1,
      filtro: true,
    });
    expect(depois.areaParaRetomar).toBe(area('02').id);
    expect((await cliente.respostasArea(automacao)).rascunho).toBeNull();
  });

  it('o progresso por área bate certo e conta cada competência uma vez', async () => {
    const { cliente } = await como(24);
    const contrato = item('Testes de contrato').id;
    await cliente.guardarArea(area('02').id, {
      filtro: true,
      respostas: [{ competenciaId: contrato, valor: { tipo: 'nivel', nivel: 4 } }],
    });
    const minhas = await cliente.minhasAvaliacoes();
    const progresso = (codigo: string) => minhas.areas.find((a) => a.areaCompetenciaId === area(codigo).id)!;
    // A competência canónica responde nas três áreas onde aparece (RF26).
    expect(progresso('02')).toMatchObject({ respondidos: 1, totalItens: itensDaArea('02').length });
    expect(progresso('03').respondidos).toBe(1);
    expect(progresso('10').respondidos).toBe(1);
    expect(minhas.atuais.filter((a) => a.competenciaId === contrato)).toHaveLength(1);
  });

  it('o rascunho também é validado contra a escala', async () => {
    const { cliente } = await como(25);
    await falhaCom(
      cliente.guardarRascunho(area('27').id, {
        filtro: null,
        respostas: [{ competenciaId: item('Inglês').id, valor: { tipo: 'na' } }],
      }),
      400,
    );
  });
});

describe('acesso', () => {
  it('sem sessão: 401', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/v1/eu/avaliacoes' });
    expect(r.statusCode).toBe(401);
  });

  it('uma pessoa da área B não vê nem escreve áreas de competência da área A', async () => {
    const beto = clienteDe(app, await amb.entrar(app, OID.colaboradorB));
    await falhaCom(beto.respostasArea(area('03').id), 404);
    await falhaCom(beto.guardarArea(area('03').id, { filtro: false, respostas: [] }), 404);
  });
});

async function sqlComoApiCommit(sql: string, params: unknown[]) {
  const c = await amb.pool.connect();
  try {
    await c.query('BEGIN');
    await c.query(`SELECT set_config('whoo.area_id', $1, true)`, [A]);
    await c.query(sql, params);
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}
