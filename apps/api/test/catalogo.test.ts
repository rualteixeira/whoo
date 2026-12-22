// RF06, RF26, RF27: o catálogo é dados e o gestor de competências mantém-no sem perder histórico.
import type { Catalogo, ClienteApi } from '@whoo/contracts';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { emTransacao } from '../src/bd/contexto.ts';
import { auditoria } from '../src/bd/esquema.ts';
import { AREA_FICTICIA } from '../src/modulos/pessoas/dados-ficticios.ts';
import { criarAmbiente, OID, oidFicticio, type Ambiente } from './ajuda/ambiente.ts';
import { clienteDe, falhaCom } from './ajuda/cliente.ts';

let amb: Ambiente;
let app: FastifyInstance;
let admin: ClienteApi;
let ana: ClienteApi;

const areaPorCodigo = (c: Catalogo, codigo: string) => c.areas.find((a) => a.codigo === codigo)!;
const itens = (c: Catalogo) => c.areas.flatMap((a) => a.grupos.flatMap((g) => g.competencias));
const competenciaPorNome = (c: Catalogo, nome: string) => itens(c).find((x) => x.nome === nome)!;
const escalaNivel = (c: Catalogo) => c.escalas.find((e) => e.tipo === 'nivel')!.id;

beforeAll(async () => {
  amb = await criarAmbiente();
  app = await amb.criarApp();
  admin = clienteDe(app, await amb.entrar(app, OID.admin));
  ana = clienteDe(app, await amb.entrar(app, OID.colaborador));
});
afterAll(async () => amb?.fechar());

describe('catálogo como dados (RF27)', () => {
  it('uma área, um grupo e um item novos aparecem no questionário sem mudar código', async () => {
    const antes = await ana.minhasAvaliacoes();
    const { id: areaId } = await admin.criarArea({
      codigo: '05',
      nome: 'Acessibilidade e Usabilidade',
      temFiltro: true,
    });
    const { id: grupoId } = await admin.criarGrupo({
      areaCompetenciaId: areaId,
      nome: 'Normas de acessibilidade',
    });
    const c = await ana.catalogo();
    await admin.criarCompetencia({ nome: 'WCAG 2.1', tipo: 'norma', escalaId: escalaNivel(c), grupoId });

    const depois = await ana.catalogo();
    const nova = areaPorCodigo(depois, '05');
    expect(nova.grupos[0]!.nome).toBe('Normas de acessibilidade');
    expect(nova.grupos[0]!.competencias.map((x) => x.nome)).toEqual(['WCAG 2.1']);
    const progresso = await ana.minhasAvaliacoes();
    expect(progresso.areas).toHaveLength(antes.areas.length + 1);
    expect(progresso.areas.find((a) => a.areaCompetenciaId === areaId)).toMatchObject({
      totalItens: 1,
      respondidos: 0,
    });
  });

  it('o catálogo traz as escalas da base de dados: 0 a 4 e CEFR (A1 a C2) separadas', async () => {
    const c = await ana.catalogo();
    expect(c.escalas.find((e) => e.tipo === 'nivel')!.valores.map((v) => v.valor)).toEqual([
      '0',
      '1',
      '2',
      '3',
      '4',
    ]);
    expect(c.escalas.find((e) => e.tipo === 'cefr')!.valores.map((v) => v.valor)).toEqual([
      'A1',
      'A2',
      'B1',
      'B2',
      'C1',
      'C2',
    ]);
    // D-17: sem definição aprovada, a descrição fica vazia em vez de inventada.
    expect(c.escalas.find((e) => e.tipo === 'nivel')!.valores[3]!.descricao).toBeNull();
    expect(areaPorCodigo(c, '27').grupos[0]!.competencias.every((x) => x.tipoEscala === 'cefr')).toBe(true);
  });
});

describe('competência canónica (RF26)', () => {
  it('a mesma competência aparece em várias áreas com o mesmo ID e conta uma vez', async () => {
    const c = await ana.catalogo();
    const ocorrencias = itens(c).filter((x) => x.nome === 'Testes de contrato');
    const areasCom = c.areas.filter((a) =>
      a.grupos.some((g) => g.competencias.some((x) => x.nome === 'Testes de contrato')),
    );
    expect(areasCom.map((a) => a.codigo).sort()).toEqual(['02', '03', '10']);
    expect(new Set(ocorrencias.map((x) => x.id)).size).toBe(1);
    expect(ocorrencias[0]!.numeroAreas).toBe(3);
    const distintas = new Set(itens(c).map((x) => x.id)).size;
    expect(distintas).toBeLessThan(itens(c).length);
  });

  it('acrescentar uma competência existente a outro grupo não cria uma cópia', async () => {
    const c = await admin.catalogo();
    const playwright = competenciaPorNome(c, 'Playwright');
    const grupoApi = areaPorCodigo(c, '10').grupos.find((g) => g.nome === 'Ferramentas de API')!;
    await admin.acrescentarContexto(playwright.id, grupoApi.id);
    const depois = await admin.catalogo();
    const ocorrencias = itens(depois).filter((x) => x.nome === 'Playwright');
    expect(ocorrencias).toHaveLength(2);
    expect(new Set(ocorrencias.map((x) => x.id))).toEqual(new Set([playwright.id]));
    await falhaCom(admin.acrescentarContexto(playwright.id, grupoApi.id), 409);
    await admin.retirarContexto(playwright.id, grupoApi.id);
  });

  it('criar uma competência com o nome de uma ativa é recusado', async () => {
    const c = await admin.catalogo();
    const grupoId = areaPorCodigo(c, '15').grupos[0]!.id;
    await falhaCom(
      admin.criarCompetencia({ nome: 'kubernetes', tipo: 'ferramenta', escalaId: escalaNivel(c), grupoId }),
      409,
    );
  });
});

describe('administração do catálogo (RF06)', () => {
  it('só o gestor de competências altera o catálogo', async () => {
    const c = await ana.catalogo();
    const area = areaPorCodigo(c, '02');
    await falhaCom(ana.criarArea({ codigo: '99', nome: 'X', temFiltro: true }), 403);
    await falhaCom(ana.alterarArea(area.id, { nome: 'X' }), 403);
    await falhaCom(ana.criarGrupo({ areaCompetenciaId: area.id, nome: 'X' }), 403);
    await falhaCom(ana.descontinuarCompetencia(area.grupos[0]!.competencias[0]!.id), 403);
    await falhaCom(ana.catalogo({ incluirInativos: true }), 403);
  });

  it('renomear fica na auditoria com autor e valores antes e depois', async () => {
    const c = await admin.catalogo();
    const kubernetes = competenciaPorNome(c, 'Kubernetes');
    await admin.alterarCompetencia(kubernetes.id, { nome: 'Kubernetes (K8s)' });
    expect(competenciaPorNome(await ana.catalogo(), 'Kubernetes (K8s)').id).toBe(kubernetes.id);
    const [registo] = await emTransacao(amb.pool, { areaId: AREA_FICTICIA.id }, (tx) =>
      tx.bd
        .select()
        .from(auditoria)
        .where(and(eq(auditoria.entidadeId, kubernetes.id), eq(auditoria.acao, 'alterada'))),
    );
    expect(registo).toMatchObject({
      entidade: 'competencia',
      autorTipo: 'pessoa',
      antes: { nome: 'Kubernetes' },
    });
    expect(registo!.depois).toEqual({ nome: 'Kubernetes (K8s)' });
  });

  it('descontinuar tira do questionário e mantém o histórico', async () => {
    const c = await ana.catalogo();
    const area = areaPorCodigo(c, '20');
    const prompts = competenciaPorNome(c, 'Engenharia de prompts');
    await ana.guardarArea(area.id, {
      filtro: true,
      respostas: [{ competenciaId: prompts.id, valor: { tipo: 'nivel', nivel: 2 } }],
    });

    await admin.descontinuarCompetencia(prompts.id);

    const depois = await ana.catalogo();
    expect(itens(depois).some((x) => x.id === prompts.id)).toBe(false);
    const completo = await admin.catalogo({ incluirInativos: true });
    expect(itens(completo).find((x) => x.id === prompts.id)?.estado).toBe('descontinuada');
    const h = await ana.historico(prompts.id);
    expect(h.registos.map((r) => r.valor)).toEqual([{ tipo: 'nivel', nivel: 2 }]);
    await falhaCom(ana.confirmar(prompts.id), 409);
  });

  it('fundir duas competências mantém o histórico das duas na canónica', async () => {
    const c = await ana.catalogo();
    const area = areaPorCodigo(c, '03');
    const selenium = competenciaPorNome(c, 'Selenium');
    const cypress = competenciaPorNome(c, 'Cypress');
    await ana.guardarArea(area.id, {
      filtro: true,
      respostas: [
        { competenciaId: selenium.id, valor: { tipo: 'nivel', nivel: 3 } },
        { competenciaId: cypress.id, valor: { tipo: 'nivel', nivel: 1 } },
      ],
    });

    await admin.fundirCompetencia(cypress.id, selenium.id);

    const depois = await ana.catalogo();
    expect(itens(depois).some((x) => x.id === cypress.id)).toBe(false);
    const h = await ana.historico(selenium.id);
    expect(h.registos.map((r) => r.competenciaId).sort()).toEqual([cypress.id, selenium.id].sort());
    // O histórico pedido pela competência fundida é o mesmo da canónica.
    expect((await ana.historico(cypress.id)).registos).toHaveLength(2);
    const minhas = await ana.minhasAvaliacoes();
    expect(minhas.atuais.some((a) => a.competenciaId === cypress.id)).toBe(false);
    expect(minhas.atuais.find((a) => a.competenciaId === selenium.id)).toBeDefined();
    const completo = await admin.catalogo({ incluirInativos: true });
    expect(
      completo.areas
        .flatMap((a) => a.grupos)
        .flatMap((g) => g.competencias)
        .some((x) => x.id === cypress.id),
    ).toBe(false);
  });

  it('não funde competências com escalas diferentes', async () => {
    const c = await admin.catalogo();
    await falhaCom(
      admin.fundirCompetencia(competenciaPorNome(c, 'Inglês').id, competenciaPorNome(c, 'Postman').id),
      409,
    );
  });

  it('não retira o último grupo de uma competência (usa-se descontinuar)', async () => {
    const c = await admin.catalogo();
    const postman = competenciaPorNome(c, 'Postman');
    const grupo = areaPorCodigo(c, '10').grupos.find((g) => g.competencias.some((x) => x.id === postman.id))!;
    await falhaCom(admin.retirarContexto(postman.id, grupo.id), 409);
  });

  it('fundir áreas passa os grupos para o destino e descontinua a origem', async () => {
    const { id: origem } = await admin.criarArea({ codigo: '98', nome: 'Área a fundir', temFiltro: true });
    const { id: grupo } = await admin.criarGrupo({ areaCompetenciaId: origem, nome: 'Grupo movido' });
    const destino = areaPorCodigo(await admin.catalogo(), '15');

    await admin.fundirArea(origem, destino.id);

    const c = await admin.catalogo({ incluirInativos: true });
    expect(c.areas.find((a) => a.id === origem)).toMatchObject({
      estado: 'descontinuada',
      fundidaEm: destino.id,
      grupos: [],
    });
    expect(areaPorCodigo(c, '15').grupos.map((g) => g.id)).toContain(grupo);
    expect((await ana.catalogo()).areas.some((a) => a.id === origem)).toBe(false);
  });

  it('o catálogo de uma área não aparece na outra', async () => {
    const bia = clienteDe(app, await amb.entrar(app, oidFicticio(201)));
    const deA = await ana.catalogo();
    const deB = await bia.catalogo();
    const idsA = new Set(itens(deA).map((x) => x.id));
    expect(itens(deB).some((x) => idsA.has(x.id))).toBe(false);
    await falhaCom(bia.alterarArea(areaPorCodigo(deA, '02').id, { nome: 'Intrusão' }), 404);
  });
});
