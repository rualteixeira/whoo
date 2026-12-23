// RF05, RF07 a RF10, RF32, D-01 a D-04: pesquisa, ficha, validação e disponibilidade.
import type { Catalogo, ClienteApi, PesquisaPedido, ResultadoPesquisa, Valor } from '@whoo/contracts';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { emTransacao } from '../src/bd/contexto.ts';
import { auditoria, avaliacao, pessoa } from '../src/bd/esquema.ts';
import { AREA_FICTICIA } from '../src/modulos/pessoas/dados-ficticios.ts';
import { criarAmbiente, OID, oidFicticio, type Ambiente } from './ajuda/ambiente.ts';
import { clienteDe, falhaCom } from './ajuda/cliente.ts';

const A = AREA_FICTICIA.id;
let amb: Ambiente;
let app: FastifyInstance;
let catalogo: Catalogo;
const ids = new Map<number, string>();
const clientes = new Map<number, ClienteApi>();

// Pessoas da organização fictícia (ver dados-ficticios.ts).
const TERESA = 1,
  JORGE = 2,
  LUISA = 3,
  PAULA = 4,
  NUNO = 5,
  ANA = 8,
  SOFIA = 9,
  CARLA = 10,
  PEDRO = 11,
  JOANA = 12,
  RUI = 13,
  HUGO = 21,
  INATIVO = 31;

const c = (n: number) => clientes.get(n)!;
const id = (n: number) => ids.get(n)!;
const area = (codigo: string) => catalogo.areas.find((a) => a.codigo === codigo)!.id;
const comp = (nome: string) =>
  catalogo.areas.flatMap((a) => a.grupos.flatMap((g) => g.competencias)).find((x) => x.nome === nome)!.id;
const nivel = (n: 0 | 1 | 2 | 3 | 4): Valor => ({ tipo: 'nivel', nivel: n });
const pelo = (nome: string, n: 0 | 1 | 2 | 3 | 4) => ({ competenciaId: comp(nome), valor: nivel(n) });
const minimo = (nome: string, n: 0 | 1 | 2 | 3 | 4) => ({
  competenciaId: comp(nome),
  minimo: { tipo: 'nivel' as const, nivel: n },
});
const nomes = (r: ResultadoPesquisa) => r.pessoas.map((p) => p.nome.replace(' Exemplo', ''));
const pesquisa = (quem: number, p: PesquisaPedido) => c(quem).pesquisar(p);

beforeAll(async () => {
  amb = await criarAmbiente();
  app = await amb.criarApp();
  for (const n of [TERESA, JORGE, LUISA, PAULA, NUNO, ANA, SOFIA, CARLA, PEDRO, JOANA, RUI, HUGO]) {
    clientes.set(n, clienteDe(app, await amb.entrar(app, oidFicticio(n))));
  }
  await emTransacao(amb.pool, { areaId: A }, async (tx) => {
    for (const p of await tx.bd.select({ id: pessoa.id, oid: pessoa.entraOid }).from(pessoa))
      ids.set(Number(p.oid.slice(-12)), p.id);
  });
  catalogo = await c(TERESA).catalogo();
  const funcao = (nome: string) => catalogo.funcoes.find((f) => f.nome === nome)!.id;

  // Ana: forte em Playwright, N/A em Selenium, Postman 2, inglês C1.
  await c(ANA).guardarArea(area('03'), {
    filtro: true,
    respostas: [pelo('Playwright', 4), { competenciaId: comp('Selenium'), valor: { tipo: 'na' } }],
  });
  await c(ANA).guardarArea(area('10'), { filtro: true, respostas: [pelo('Postman', 2)] });
  await c(ANA).guardarArea(area('27'), {
    filtro: null,
    respostas: [{ competenciaId: comp('Inglês'), valor: { tipo: 'cefr', cefr: 'C1' } }],
  });
  await c(ANA).guardarPerfil({
    funcaoAtualId: funcao('Quality Engineer'),
    anosTi: 6,
    especialidades: [],
    funcoesAnterioresIds: [],
  });
  await c(ANA).guardarDisponibilidade(id(ANA), { estado: 'disponivel', data: null, nota: null });
  // Sofia: Playwright 3, REST Assured 3, inglês B1, em projeto até ao fim de março.
  await c(SOFIA).guardarArea(area('03'), { filtro: true, respostas: [pelo('Playwright', 3)] });
  await c(SOFIA).guardarArea(area('10'), { filtro: true, respostas: [pelo('REST Assured', 3)] });
  await c(SOFIA).guardarArea(area('27'), {
    filtro: null,
    respostas: [{ competenciaId: comp('Inglês'), valor: { tipo: 'cefr', cefr: 'B1' } }],
  });
  await c(SOFIA).guardarPerfil({
    funcaoAtualId: funcao('Quality Engineer'),
    anosTi: 2,
    especialidades: [],
    funcoesAnterioresIds: [],
  });
  await c(SOFIA).guardarDisponibilidade(id(SOFIA), { estado: 'em_projeto', data: '2027-03-31', nota: null });
  // Carla: Playwright 2, Postman 4.
  await c(CARLA).guardarArea(area('03'), { filtro: true, respostas: [pelo('Playwright', 2)] });
  await c(CARLA).guardarArea(area('10'), { filtro: true, respostas: [pelo('Postman', 4)] });
  // Pedro: "Não" em Automação de Testes, por isso Playwright 0.
  await c(PEDRO).guardarArea(area('03'), { filtro: false, respostas: [] });
  // Joana não respondeu a nada. Rui (equipa do Nuno): Playwright 4, Postman 3.
  await c(RUI).guardarArea(area('03'), { filtro: true, respostas: [pelo('Playwright', 4)] });
  await c(RUI).guardarArea(area('10'), { filtro: true, respostas: [pelo('Postman', 3)] });
  await c(RUI).guardarPerfil({
    funcaoAtualId: funcao('Automation Developer'),
    anosTi: 9,
    especialidades: [],
    funcoesAnterioresIds: [],
  });
  // A Paula (chefia direta da Ana) valida o Playwright da Ana.
  await c(PAULA).validar(id(ANA), comp('Playwright'));
});
afterAll(async () => amb?.fechar());

describe('pesquisa por competências (RF07)', () => {
  it('E: todas as condições têm de se cumprir', async () => {
    const r = await pesquisa(JORGE, {
      condicoes: [{ alternativas: [minimo('Playwright', 3)] }, { alternativas: [minimo('Postman', 2)] }],
    });
    expect(nomes(r).sort()).toEqual(['Ana', 'Rui']);
  });

  it('OU: basta uma das alternativas de cada condição', async () => {
    const r = await pesquisa(JORGE, {
      condicoes: [
        { alternativas: [minimo('Playwright', 3)] },
        { alternativas: [minimo('Postman', 2), minimo('REST Assured', 2)] },
      ],
    });
    expect(nomes(r).sort()).toEqual(['Ana', 'Rui', 'Sofia']);
    const sofia = r.pessoas.find((p) => p.nome.startsWith('Sofia'))!;
    expect(sofia.competencias.map((x) => x.nome)).toEqual(['Playwright', 'REST Assured']);
  });

  it('N/A e sem resposta nunca contam como 0', async () => {
    const selenium = await pesquisa(JORGE, { condicoes: [{ alternativas: [minimo('Selenium', 0)] }] });
    expect(nomes(selenium)).not.toContain('Ana'); // N/A
    expect(nomes(selenium)).not.toContain('Joana'); // sem resposta
    const playwright = await pesquisa(JORGE, { condicoes: [{ alternativas: [minimo('Playwright', 0)] }] });
    expect(nomes(playwright)).toContain('Pedro'); // 0 vindo do "Não" no filtro
    expect(nomes(playwright)).not.toContain('Joana');
  });

  it('a competência é a canónica: a mesma em todas as áreas onde aparece (RF26)', async () => {
    await c(CARLA).guardarArea(area('02'), { filtro: true, respostas: [pelo('Testes de contrato', 3)] });
    const r = await pesquisa(JORGE, { condicoes: [{ alternativas: [minimo('Testes de contrato', 3)] }] });
    expect(nomes(r)).toEqual(['Carla']);
    expect(r.pessoas[0]!.competencias).toHaveLength(1);
  });
});

describe('filtros (RF08, RF32)', () => {
  it('idioma com CEFR mínimo, num campo separado da escala 0 a 4', async () => {
    const r = await pesquisa(JORGE, {
      condicoes: [
        { alternativas: [{ competenciaId: comp('Inglês'), minimo: { tipo: 'cefr', cefr: 'B2' } }] },
      ],
    });
    expect(nomes(r)).toEqual(['Ana']);
    await falhaCom(pesquisa(JORGE, { condicoes: [{ alternativas: [minimo('Inglês', 3)] }] }), 400);
    await falhaCom(
      pesquisa(JORGE, {
        condicoes: [
          { alternativas: [{ competenciaId: comp('Postman'), minimo: { tipo: 'cefr', cefr: 'B2' } }] },
        ],
      }),
      400,
    );
  });

  it('função atual e anos em TI (sem resposta não cumpre)', async () => {
    const qe = catalogo.funcoes.find((f) => f.nome === 'Quality Engineer')!.id;
    expect(nomes(await pesquisa(JORGE, { funcaoIds: [qe] })).sort()).toEqual(['Ana', 'Sofia']);
    expect(nomes(await pesquisa(JORGE, { anosTiMinimo: 5 })).sort()).toEqual(['Ana', 'Rui']);
  });

  it('disponibilidade: sem declaração não conta como disponível', async () => {
    expect(nomes(await pesquisa(JORGE, { disponivelAte: '2027-01-15' }))).toEqual(['Ana']);
    expect(nomes(await pesquisa(JORGE, { disponivelAte: '2027-04-01' })).sort()).toEqual(['Ana', 'Sofia']);
  });

  it('só validados: conta só níveis validados por outra pessoa (RF05)', async () => {
    const r = await pesquisa(JORGE, {
      condicoes: [{ alternativas: [minimo('Playwright', 3)] }],
      soValidados: true,
    });
    expect(nomes(r)).toEqual(['Ana']);
    expect(r.pessoas[0]!.competencias[0]!.validacao?.porNome).toBe('Paula Exemplo');
  });

  it('equipa de uma chefia, e a chefia aparece nos resultados', async () => {
    const r = await pesquisa(JORGE, {
      condicoes: [{ alternativas: [minimo('Playwright', 3)] }],
      chefiaPessoaId: id(NUNO),
    });
    expect(nomes(r)).toEqual(['Rui']);
    expect(r.pessoas[0]!.chefia).toEqual({ pessoaId: id(NUNO), nome: 'Nuno Exemplo' });
  });

  it('a lista de chefias conta só pessoas ativas', async () => {
    const { chefias } = await c(JORGE).chefias();
    expect(chefias.find((x) => x.nome === 'Paula Exemplo')?.equipa).toBe(5); // sem o inativo
    await falhaCom(c(ANA).chefias(), 403);
  });
});

describe('ordenação e frescura (RF09, D-04)', () => {
  it('mais adequado primeiro: quem excede mais o mínimo, e validado antes de declarado', async () => {
    const r = await pesquisa(JORGE, { condicoes: [{ alternativas: [minimo('Playwright', 3)] }] });
    expect(nomes(r)).toEqual(['Ana', 'Rui', 'Sofia']);
    expect(r.pessoas.map((p) => p.adequacao)).toEqual([1.5, 1, 0]);
  });

  it('mostra há quanto tempo cada perfil foi atualizado e assinala mais de 3 meses', async () => {
    await emTransacao(amb.pool, { areaId: A }, async (tx) => {
      await tx.bd.insert(avaliacao).values({
        areaId: A,
        pessoaId: id(HUGO),
        competenciaId: comp('Postman'),
        tipo: 'declaracao',
        fonte: 'carga_inicial',
        nivel: 4,
        na: false,
        autorTipo: 'sistema',
        em: new Date(Date.now() - 120 * 24 * 3600 * 1000),
      });
    });
    const r = await pesquisa(JORGE, { condicoes: [{ alternativas: [minimo('Postman', 4)] }] });
    const hugo = r.pessoas.find((p) => p.nome.startsWith('Hugo'))!;
    const carla = r.pessoas.find((p) => p.nome.startsWith('Carla'))!;
    expect(hugo).toMatchObject({ desatualizado: true });
    expect(carla).toMatchObject({ desatualizado: false });
    expect(r.limiarFrescuraMeses).toBe(3);
    // Mesma adequação: o perfil mais recente vem primeiro.
    expect(nomes(r)).toEqual(['Carla', 'Hugo']);
  });

  it('sem condições: todos, por nome, com as competências mais fortes e a última revisão', async () => {
    const r = await pesquisa(JORGE, {});
    expect(r.total).toBe(r.pessoas.length);
    expect(nomes(r)).toContain('Joana');
    expect(nomes(r)).not.toContain('Inativo');
    const ana = r.pessoas.find((p) => p.nome.startsWith('Ana'))!;
    expect(ana.competencias[0]).toMatchObject({ nome: 'Playwright', valor: nivel(4) });
    expect(ana.atualizadoEm).not.toBeNull();
    expect(r.pessoas.find((p) => p.nome.startsWith('Joana'))!.atualizadoEm).toBeNull();
  });
});

describe('quem pesquisa (D-02)', () => {
  it('um colaborador sem outro papel recebe 403', async () => {
    await falhaCom(pesquisa(ANA, {}), 403);
  });

  it('um team lead sem outro papel só vê a sua equipa', async () => {
    const r = await pesquisa(PAULA, {});
    expect(r.ambito).toBe('equipa');
    expect(r.noAmbito).toBe(5);
    expect(nomes(r).sort()).toEqual(['Ana', 'Carla', 'Joana', 'Pedro', 'Sofia']);
  });

  it('requisitante, gestor de recursos e admin pesquisam toda a área', async () => {
    for (const n of [JORGE, LUISA, TERESA]) {
      const r = await pesquisa(n, { condicoes: [{ alternativas: [minimo('Playwright', 4)] }] });
      expect(r.ambito).toBe('area');
      expect(nomes(r).sort()).toEqual(['Ana', 'Rui']);
    }
  });
});

describe('ficha do colaborador (RF10, RF32)', () => {
  it('agrupada por área, com níveis, N/A, validado ou declarado e chefia', async () => {
    const f = await c(JORGE).ficha(id(ANA));
    expect(f.chefia).toEqual({ pessoaId: id(PAULA), nome: 'Paula Exemplo' });
    expect(f.funcaoAtual).toBe('Quality Engineer');
    expect(f.anosTi).toBe(6);
    const automacao = f.areas.find((a) => a.nome === 'Automação de Testes')!;
    expect(automacao.competencias.map((x) => [x.nome, x.valor, Boolean(x.validacao)])).toEqual([
      ['Playwright', nivel(4), true],
      ['Selenium', { tipo: 'na' }, false],
    ]);
    // Sem resposta não aparece como 0.
    expect(f.areas.flatMap((a) => a.competencias).some((x) => x.nome === 'Cypress')).toBe(false);
    expect(f.areas.find((a) => a.nome === 'Idiomas')!.competencias[0]!.valor).toEqual({
      tipo: 'cefr',
      cefr: 'C1',
    });
    expect(f.certificacoes).toEqual([]);
    expect(f.podeValidar).toBe(false);
  });

  it('veem a ficha: o próprio, a cadeia de chefias acima e quem pesquisa a área', async () => {
    for (const n of [ANA, PAULA, JORGE, TERESA, LUISA])
      expect((await c(n).ficha(id(ANA))).pessoaId).toBe(id(ANA));
    await falhaCom(c(SOFIA).ficha(id(ANA)), 403); // colega
    await falhaCom(c(NUNO).ficha(id(ANA)), 403); // team lead de outra equipa
    await falhaCom(c(JORGE).ficha(id(INATIVO)), 404); // inativo (D-14)
  });

  it('uma pessoa de outra área não existe para esta área', async () => {
    const bia = clienteDe(app, await amb.entrar(app, OID.adminB));
    await falhaCom(bia.ficha(id(ANA)), 404);
  });
});

describe('validação (RF05, D-01)', () => {
  it('só a chefia direta valida; nem o próprio, nem outra chefia, nem a chefia acima', async () => {
    await falhaCom(c(ANA).validar(id(ANA), comp('Postman')), 403);
    await falhaCom(c(NUNO).validar(id(ANA), comp('Postman')), 403);
    await falhaCom(c(JORGE).validar(id(ANA), comp('Postman')), 403);
    await falhaCom(c(TERESA).validar(id(ANA), comp('Postman')), 403);
    expect((await c(PAULA).ficha(id(ANA))).podeValidar).toBe(true);
  });

  it('valida o nível atual sem o mudar; não valida N/A, sem resposta nem duas vezes', async () => {
    await c(PAULA).validar(id(ANA), comp('Postman'));
    const f = await c(ANA).ficha(id(ANA));
    const postman = f.areas.flatMap((a) => a.competencias).find((x) => x.nome === 'Postman')!;
    expect(postman).toMatchObject({ valor: nivel(2), validacao: { porNome: 'Paula Exemplo' } });
    await falhaCom(c(PAULA).validar(id(ANA), comp('Postman')), 409);
    await falhaCom(c(PAULA).validar(id(ANA), comp('Selenium')), 409);
    await falhaCom(c(PAULA).validar(id(ANA), comp('Cypress')), 409);

    const [registo] = await emTransacao(amb.pool, { areaId: A }, (tx) =>
      tx.bd
        .select()
        .from(auditoria)
        .where(and(eq(auditoria.entidadeId, id(ANA)), eq(auditoria.acao, 'validada'))),
    );
    expect(registo?.autorPessoaId).toBe(id(PAULA));
  });

  it('confirmar o mesmo nível mantém a validação; mudar o nível volta a declarado', async () => {
    await c(ANA).confirmar(comp('Playwright'));
    let f = await c(ANA).ficha(id(ANA));
    expect(
      f.areas.flatMap((a) => a.competencias).find((x) => x.nome === 'Playwright')!.validacao,
    ).not.toBeNull();

    await c(ANA).guardarArea(area('10'), { filtro: true, respostas: [pelo('Postman', 3)] });
    f = await c(ANA).ficha(id(ANA));
    expect(f.areas.flatMap((a) => a.competencias).find((x) => x.nome === 'Postman')).toMatchObject({
      valor: nivel(3),
      validacao: null,
    });
  });
});

describe('disponibilidade (D-03)', () => {
  it('a própria pessoa e o gestor de recursos alteram; os outros não', async () => {
    await falhaCom(
      c(SOFIA).guardarDisponibilidade(id(ANA), { estado: 'em_projeto', data: null, nota: null }),
      403,
    );
    await falhaCom(
      c(PAULA).guardarDisponibilidade(id(ANA), { estado: 'em_projeto', data: null, nota: null }),
      403,
    );
    await c(LUISA).guardarDisponibilidade(id(ANA), {
      estado: 'em_projeto',
      data: '2027-06-30',
      nota: 'Projeto fictício',
    });
    const f = await c(ANA).ficha(id(ANA));
    expect(f.disponibilidade).toMatchObject({
      estado: 'em_projeto',
      data: '2027-06-30',
      atualizadaPeloProprio: false,
    });
    expect(f.podeAlterarDisponibilidade).toBe(true);
    expect((await c(JORGE).ficha(id(ANA))).podeAlterarDisponibilidade).toBe(false);
    await falhaCom(
      c(ANA).guardarDisponibilidade(id(ANA), { estado: 'indisponivel', data: '2027-01-01', nota: null }),
      400,
    );
    await c(ANA).guardarDisponibilidade(id(ANA), { estado: 'disponivel', data: null, nota: null });
  });

  it('cada alteração fica na auditoria', async () => {
    const registos = await emTransacao(amb.pool, { areaId: A }, (tx) =>
      tx.bd
        .select()
        .from(auditoria)
        .where(and(eq(auditoria.entidadeId, id(ANA)), eq(auditoria.acao, 'disponibilidade.alterada'))),
    );
    expect(registos.map((r) => r.autorPessoaId)).toEqual(expect.arrayContaining([id(ANA), id(LUISA)]));
  });
});
