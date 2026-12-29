// RF11 a RF16, regra 10, D-03, D-07, D-08 e D-35: pedidos de recursos, candidatos e atribuições.
import type { Catalogo, ClienteApi, CriarPedido, Valor } from '@whoo/contracts';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { emTransacao } from '../src/bd/contexto.ts';
import { auditoria, pessoa } from '../src/bd/esquema.ts';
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
const TERESA = 1, // admin
  JORGE = 2, // requisitante
  LUISA = 3, // gestora de recursos
  PAULA = 4, // team lead sem papel
  ANA = 8,
  SOFIA = 9,
  CARLA = 10,
  RUI = 13,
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

const base = (): CriarPedido => ({
  cliente: 'Cliente Fictício',
  oportunidade: 'Automação de regressão',
  condicoes: [{ alternativas: [minimo('Playwright', 3)] }],
  quantidade: 1,
  dataInicio: '2027-02-01',
  duracaoMeses: 6,
});
const criar = async (quem: number, mudar: Partial<CriarPedido> = {}) =>
  (await c(quem).criarPedido({ ...base(), ...mudar })).id;
const nomes = (l: { nome: string }[]) => l.map((p) => p.nome.replace(' Exemplo', ''));
/** A hora do PostgreSQL, em milissegundos. No WSL 2 difere da do Node em mais de 1 segundo. */
const agoraNaBase = async () =>
  (await amb.pool.query<{ t: Date }>('SELECT clock_timestamp() AS t')).rows[0]!.t.getTime();

beforeAll(async () => {
  amb = await criarAmbiente();
  app = await amb.criarApp();
  for (const n of [TERESA, JORGE, LUISA, PAULA, ANA, SOFIA, CARLA, RUI]) {
    clientes.set(n, clienteDe(app, await amb.entrar(app, oidFicticio(n))));
  }
  await emTransacao(amb.pool, { areaId: A }, async (tx) => {
    for (const p of await tx.bd.select({ id: pessoa.id, oid: pessoa.entraOid }).from(pessoa))
      ids.set(Number(p.oid.slice(-12)), p.id);
  });
  catalogo = await c(TERESA).catalogo();

  // Ana: Playwright 4 validado, disponível já. Sofia: Playwright 3, em projeto até março.
  // Rui: Playwright 4, sem disponibilidade declarada. Carla: Playwright 2.
  await c(ANA).guardarArea(area('03'), { filtro: true, respostas: [pelo('Playwright', 4)] });
  await c(ANA).guardarDisponibilidade(id(ANA), { estado: 'disponivel', data: null, nota: null });
  await c(PAULA).validar(id(ANA), comp('Playwright'));
  await c(SOFIA).guardarArea(area('03'), { filtro: true, respostas: [pelo('Playwright', 3)] });
  await c(SOFIA).guardarDisponibilidade(id(SOFIA), { estado: 'em_projeto', data: '2027-03-31', nota: null });
  await c(RUI).guardarArea(area('03'), { filtro: true, respostas: [pelo('Playwright', 4)] });
  await c(CARLA).guardarArea(area('03'), { filtro: true, respostas: [pelo('Playwright', 2)] });
});
afterAll(async () => amb?.fechar());

describe('RF11: criar um pedido', () => {
  it('guarda cliente, oportunidade, perfil pretendido, quantidade, início, duração e requisitante', async () => {
    const pid = await criar(JORGE, {
      quantidade: 2,
      condicoes: [
        { alternativas: [minimo('Playwright', 3)] },
        {
          alternativas: [
            minimo('Postman', 2),
            { competenciaId: comp('Inglês'), minimo: { tipo: 'cefr', cefr: 'B2' } },
          ],
        },
      ],
    });
    const p = await c(JORGE).pedido(pid);
    expect(p).toMatchObject({
      cliente: 'Cliente Fictício',
      oportunidade: 'Automação de regressão',
      estado: 'aberto',
      quantidade: 2,
      atribuidos: 0,
      dataInicio: '2027-02-01',
      duracaoMeses: 6,
      requisitante: { pessoaId: id(JORGE), nome: 'Jorge Exemplo' },
      fechadoEm: null,
    });
    expect(p.condicoes).toEqual([
      {
        alternativas: [
          { competenciaId: comp('Playwright'), nome: 'Playwright', minimo: { tipo: 'nivel', nivel: 3 } },
        ],
      },
      {
        alternativas: [
          { competenciaId: comp('Postman'), nome: 'Postman', minimo: { tipo: 'nivel', nivel: 2 } },
          { competenciaId: comp('Inglês'), nome: 'Inglês', minimo: { tipo: 'cefr', cefr: 'B2' } },
        ],
      },
    ]);
    expect(p.historico).toMatchObject([{ tipo: 'criado', para: 'aberto', autor: { pessoaId: id(JORGE) } }]);
  });

  it('basta o cliente ou a oportunidade, mas um dos dois é obrigatório', async () => {
    expect(await criar(JORGE, { cliente: null })).toBeTruthy();
    expect(await criar(JORGE, { oportunidade: '' })).toBeTruthy();
    await falhaCom(c(JORGE).criarPedido({ ...base(), cliente: ' ', oportunidade: null }), 400);
  });

  it('recusa pedidos sem competência com nível, sem quantidade, início ou duração', async () => {
    await falhaCom(c(JORGE).criarPedido({ ...base(), condicoes: [] }), 400);
    await falhaCom(c(JORGE).criarPedido({ ...base(), quantidade: 0 }), 400);
    const { dataInicio: _d, ...semInicio } = base();
    await falhaCom(c(JORGE).criarPedido(semInicio as CriarPedido), 400);
    const { duracaoMeses: _m, ...semDuracao } = base();
    await falhaCom(c(JORGE).criarPedido(semDuracao as CriarPedido), 400);
  });

  it('os idiomas pedem A1 a C2 e as outras competências 0 a 4 (regra 6)', async () => {
    await falhaCom(
      c(JORGE).criarPedido({
        ...base(),
        condicoes: [
          { alternativas: [{ competenciaId: comp('Playwright'), minimo: { tipo: 'cefr', cefr: 'B2' } }] },
        ],
      }),
      400,
    );
    await falhaCom(
      c(JORGE).criarPedido({ ...base(), condicoes: [{ alternativas: [minimo('Inglês', 2)] }] }),
      400,
    );
  });

  it('só requisitantes e gestores de recursos criam; o admin vê mas não cria', async () => {
    await falhaCom(c(ANA).criarPedido(base()), 403);
    await falhaCom(c(PAULA).criarPedido(base()), 403);
    await falhaCom(c(TERESA).criarPedido(base()), 403);
    expect(await criar(LUISA)).toBeTruthy();
    expect((await c(TERESA).pedidos()).podeCriar).toBe(false);
    await falhaCom(c(ANA).pedidos(), 403);
    await falhaCom(c(PAULA).pedidos(), 403);
  });
});

describe('RF12: candidatos sugeridos', () => {
  it('usa a mesma pesquisa e a mesma ordem do RF07', async () => {
    const pid = await criar(JORGE);
    const s = await c(JORGE).sugestoesPedido(pid);
    const p = await c(JORGE).pesquisar({ condicoes: [{ alternativas: [minimo('Playwright', 3)] }] });
    expect(nomes(s.pessoas)).toEqual(nomes(p.pessoas));
    expect(nomes(s.pessoas)).toEqual(['Ana', 'Rui', 'Sofia']);
  });

  it('com "só disponíveis", só quem está livre na data de início', async () => {
    const pid = await criar(JORGE);
    const s = await c(JORGE).sugestoesPedido(pid, { soDisponiveis: true });
    // Sofia está em projeto até março e o Rui não declarou: nenhum dos dois passa (regra 4).
    expect(nomes(s.pessoas)).toEqual(['Ana']);
  });

  it('quem não propõe candidatos não vê sugestões', async () => {
    const pid = await criar(JORGE);
    await falhaCom(c(TERESA).sugestoesPedido(pid), 403);
    await falhaCom(c(ANA).sugestoesPedido(pid), 403);
  });
});

describe('RF13: propor e atribuir', () => {
  it('a proposta guarda quem propôs e quando, e passa o pedido a em avaliação (D-07)', async () => {
    const pid = await criar(JORGE);
    // A hora de referência vem do mesmo relógio que grava a proposta: o do PostgreSQL.
    const antes = await agoraNaBase();
    await c(JORGE).propor(pid, id(ANA));
    const p = await c(LUISA).pedido(pid);
    expect(p.estado).toBe('em_avaliacao');
    expect(p.atribuicoes).toMatchObject([
      {
        pessoa: { pessoaId: id(ANA) },
        estado: 'proposto',
        propostaPor: { pessoaId: id(JORGE) },
        decididaPor: null,
      },
    ]);
    expect(new Date(p.atribuicoes[0]!.propostaEm).getTime()).toBeGreaterThanOrEqual(antes);
    expect(p.historico.map((e) => [e.tipo, e.para])).toEqual([
      ['criado', 'aberto'],
      ['proposta', 'proposto'],
      ['estado', 'em_avaliacao'],
    ]);
  });

  it('a decisão guarda quem decidiu e quando (D-08: só o gestor de recursos)', async () => {
    const pid = await criar(JORGE);
    await c(JORGE).propor(pid, id(ANA));
    const a = (await c(JORGE).pedido(pid)).atribuicoes[0]!;
    await falhaCom(c(JORGE).decidir(pid, a.id, { estado: 'aceite' }), 403);
    await falhaCom(c(TERESA).decidir(pid, a.id, { estado: 'aceite' }), 403);
    await c(LUISA).decidir(pid, a.id, { estado: 'aceite' });
    const depois = (await c(JORGE).pedido(pid)).atribuicoes[0]!;
    expect(depois).toMatchObject({
      estado: 'aceite',
      decididaPor: { pessoaId: id(LUISA), nome: 'Luísa Exemplo' },
    });
    expect(depois.decididaEm).not.toBeNull();
  });

  it('não propõe a mesma pessoa duas vezes, nem pessoas inativas ou desconhecidas', async () => {
    const pid = await criar(JORGE);
    await c(JORGE).propor(pid, id(ANA));
    await falhaCom(c(LUISA).propor(pid, id(ANA)), 409);
    await falhaCom(c(JORGE).propor(pid, id(INATIVO)), 404);
    await falhaCom(c(JORGE).propor(pid, '00000000-0000-4000-8000-00000000ffff'), 404);
    await falhaCom(c(ANA).propor(pid, id(CARLA)), 403);
  });

  it('rejeitado e atribuído são finais (D-35)', async () => {
    const pid = await criar(JORGE, { quantidade: 2 });
    await c(JORGE).propor(pid, id(ANA));
    await c(JORGE).propor(pid, id(RUI));
    const [ana, rui] = (await c(JORGE).pedido(pid)).atribuicoes;
    await c(LUISA).decidir(pid, rui!.id, { estado: 'rejeitado' });
    await falhaCom(c(LUISA).decidir(pid, rui!.id, { estado: 'atribuido' }), 409);
    await c(LUISA).decidir(pid, ana!.id, { estado: 'atribuido' });
    await falhaCom(c(LUISA).decidir(pid, ana!.id, { estado: 'rejeitado' }), 409);
  });

  it('atribuir não muda a disponibilidade (D-03)', async () => {
    const antes = (await c(LUISA).ficha(id(ANA))).disponibilidade;
    const pid = await criar(JORGE);
    await c(JORGE).propor(pid, id(ANA));
    const a = (await c(JORGE).pedido(pid)).atribuicoes[0]!;
    await c(LUISA).decidir(pid, a.id, { estado: 'atribuido' });
    expect((await c(LUISA).ficha(id(ANA))).disponibilidade).toEqual(antes);
  });
});

describe('RF14: estados e histórico (regra 10)', () => {
  it('com 2 vagas e 1 pessoa atribuída não fica satisfeito; com 2, fica', async () => {
    const pid = await criar(JORGE, { quantidade: 2 });
    await c(JORGE).propor(pid, id(ANA));
    await c(JORGE).propor(pid, id(SOFIA));
    await c(JORGE).propor(pid, id(RUI));
    const [ana, sofia, rui] = (await c(JORGE).pedido(pid)).atribuicoes;

    await c(LUISA).decidir(pid, ana!.id, { estado: 'atribuido' });
    let p = await c(JORGE).pedido(pid);
    expect(p).toMatchObject({ estado: 'em_avaliacao', atribuidos: 1, emAvaliacao: 2, fechadoEm: null });

    await c(LUISA).decidir(pid, sofia!.id, { estado: 'atribuido' });
    p = await c(JORGE).pedido(pid);
    expect(p).toMatchObject({ estado: 'satisfeito', atribuidos: 2 });
    expect(p.fechadoEm).not.toBeNull();
    expect(p.pode).toEqual({ propor: false, decidir: false, passarAEmAvaliacao: false, fechar: false });

    // Um pedido satisfeito não reabre nem aceita mais decisões (D-07).
    await falhaCom(c(LUISA).decidir(pid, rui!.id, { estado: 'atribuido' }), 409);
    await falhaCom(c(JORGE).propor(pid, id(CARLA)), 409);
    await falhaCom(c(LUISA).fecharPedido(pid, 'Tarde demais'), 409);
  });

  it('cada transição fica no histórico com quem mudou e quando', async () => {
    const pid = await criar(JORGE);
    await c(JORGE).propor(pid, id(ANA));
    const a = (await c(JORGE).pedido(pid)).atribuicoes[0]!;
    await c(LUISA).decidir(pid, a.id, { estado: 'atribuido' });
    const h = (await c(JORGE).pedido(pid)).historico;
    expect(h.map((e) => [e.tipo, e.de, e.para, e.autor.nome])).toEqual([
      ['criado', null, 'aberto', 'Jorge Exemplo'],
      ['proposta', null, 'proposto', 'Jorge Exemplo'],
      ['estado', 'aberto', 'em_avaliacao', 'Jorge Exemplo'],
      ['decisao', 'proposto', 'atribuido', 'Luísa Exemplo'],
      ['estado', 'em_avaliacao', 'satisfeito', 'Luísa Exemplo'],
    ]);
    expect(h.every((e) => !Number.isNaN(Date.parse(e.em)))).toBe(true);
  });

  it('o gestor de recursos passa um pedido aberto a em avaliação à mão', async () => {
    const pid = await criar(JORGE);
    await falhaCom(c(JORGE).passarAEmAvaliacao(pid), 403);
    await c(LUISA).passarAEmAvaliacao(pid);
    expect((await c(JORGE).pedido(pid)).estado).toBe('em_avaliacao');
    await falhaCom(c(LUISA).passarAEmAvaliacao(pid), 409);
  });

  it('as alterações ficam na auditoria (regra 11)', async () => {
    const pid = await criar(JORGE);
    await c(JORGE).propor(pid, id(ANA));
    const acoes = await emTransacao(amb.pool, { areaId: A }, async (tx) =>
      (await tx.bd.select().from(auditoria).where(eq(auditoria.entidade, 'pedido')))
        .filter((l) => l.entidadeId === pid)
        .map((l) => [l.acao, l.autorPessoaId])
        .sort(),
    );
    expect(acoes).toEqual([
      ['pedido.criado', id(JORGE)],
      ['pedido.estado', id(JORGE)],
    ]);
  });

  it('o histórico e o perfil pretendido não se alteram nem se apagam', async () => {
    const tentar = (sql: string) => emTransacao(amb.pool, { areaId: A }, (tx) => tx.bd.execute(sql as never));
    await expect(tentar(`UPDATE whoo.pedido_evento SET motivo = 'x'`)).rejects.toMatchObject({
      cause: { code: '42501' },
    });
    await expect(tentar(`DELETE FROM whoo.pedido_evento`)).rejects.toMatchObject({
      cause: { code: '42501' },
    });
    await expect(tentar(`UPDATE whoo.pedido_competencia SET nivel_minimo = 0`)).rejects.toMatchObject({
      cause: { code: '42501' },
    });
    await expect(tentar(`DELETE FROM whoo.pedido`)).rejects.toMatchObject({ cause: { code: '42501' } });
  });
});

describe('RF15: fechar sem satisfação', () => {
  it('exige motivo, e a API recusa sem ele', async () => {
    const pid = await criar(JORGE);
    await falhaCom(c(LUISA).fecharPedido(pid, ''), 400);
    await falhaCom(c(LUISA).fecharPedido(pid, '   '), 400);
    expect((await c(JORGE).pedido(pid)).estado).toBe('aberto');
  });

  it('guarda o motivo, quem fechou e quando', async () => {
    const pid = await criar(JORGE);
    await falhaCom(c(JORGE).fecharPedido(pid, 'O cliente desistiu'), 403);
    await c(LUISA).fecharPedido(pid, 'O cliente desistiu');
    const p = await c(JORGE).pedido(pid);
    expect(p).toMatchObject({ estado: 'fechado_sem_satisfacao', motivoFecho: 'O cliente desistiu' });
    expect(p.fechadoEm).not.toBeNull();
    expect(p.historico.at(-1)).toMatchObject({
      tipo: 'estado',
      de: 'aberto',
      para: 'fechado_sem_satisfacao',
      motivo: 'O cliente desistiu',
      autor: { pessoaId: id(LUISA) },
    });
    await falhaCom(c(JORGE).propor(pid, id(ANA)), 409);
  });
});

describe('RF16: lista de pedidos com filtros', () => {
  let l1: string, l2: string, l3: string;
  beforeAll(async () => {
    // Pedidos da Luísa, para não se misturarem com os do Jorge criados acima.
    l1 = await criar(LUISA, { cliente: 'Lista Um' });
    l2 = await criar(LUISA, { cliente: 'Lista Dois' });
    l3 = await criar(LUISA, { cliente: 'Lista Três' });
    await c(LUISA).propor(l2, id(CARLA));
    const a = (await c(LUISA).pedido(l2)).atribuicoes[0]!;
    await c(LUISA).decidir(l2, a.id, { estado: 'atribuido' });
    await c(LUISA).fecharPedido(l3, 'Sem orçamento');
  });

  it('filtra por requisitante e conta por estado', async () => {
    const r = await c(JORGE).pedidos({ requisitanteId: id(LUISA) });
    const meus = r.pedidos.filter((p) => p.cliente?.startsWith('Lista '));
    expect(meus.map((p) => p.cliente)).toEqual(['Lista Três', 'Lista Dois', 'Lista Um']);
    expect(r.pedidos.every((p) => p.requisitante.pessoaId === id(LUISA))).toBe(true);
    expect(r.porEstado.satisfeito).toBeGreaterThanOrEqual(1);
    expect(r.porEstado.fechado_sem_satisfacao).toBeGreaterThanOrEqual(1);
    expect(nomes(r.requisitantes)).toEqual(expect.arrayContaining(['Jorge', 'Luísa']));
  });

  it('filtra por estado, sem mudar as contagens dos outros estados', async () => {
    const todos = await c(JORGE).pedidos({ requisitanteId: id(LUISA) });
    const r = await c(JORGE).pedidos({ requisitanteId: id(LUISA), estado: 'fechado_sem_satisfacao' });
    expect(r.pedidos.map((p) => p.id)).toContain(l3);
    expect(r.pedidos.every((p) => p.estado === 'fechado_sem_satisfacao')).toBe(true);
    expect(r.porEstado).toEqual(todos.porEstado);
  });

  it('filtra pelo colaborador atribuído', async () => {
    const r = await c(JORGE).pedidos({ atribuidoId: id(CARLA) });
    expect(r.pedidos.map((p) => p.id)).toEqual([l2]);
    expect(nomes(r.atribuidos)).toContain('Carla');
  });

  it('filtra por período de criação', async () => {
    const hoje = new Date().toISOString().slice(0, 10);
    const r = await c(JORGE).pedidos({ de: hoje, ate: hoje });
    expect(r.pedidos.map((p) => p.id)).toEqual(expect.arrayContaining([l1, l2, l3]));
    expect((await c(JORGE).pedidos({ ate: '2020-01-01' })).pedidos).toEqual([]);
    expect((await c(JORGE).pedidos({ de: '2099-01-01' })).pedidos).toEqual([]);
  });
});

describe('isolamento entre áreas', () => {
  it('um admin da área B não vê nem mexe nos pedidos da área A', async () => {
    const pid = await criar(JORGE);
    const b = clienteDe(app, await amb.entrar(app, OID.adminB));
    expect((await b.pedidos()).pedidos).toEqual([]);
    await falhaCom(b.pedido(pid), 404);
  });
});
