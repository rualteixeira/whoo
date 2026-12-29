// RF17, RF18, RF19 e RF32: convites de revisão, lembrete trimestral, cópia ao team lead,
// envio pelo adaptador e perfis em atraso.
import type { Catalogo, ClienteApi, Valor } from '@whoo/contracts';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { emTransacao } from '../src/bd/contexto.ts';
import { auditoria, avaliacao, notificacao, pessoa } from '../src/bd/esquema.ts';
import {
  criarCanalDesligado,
  criarCanalSimulado,
  type CanalNotificacoes,
} from '../src/modulos/notificacoes/canal.ts';
import {
  enviarPendentes,
  gerarLembretes,
  minhaRevisao,
  trimestre,
} from '../src/modulos/notificacoes/servico.ts';
import { somarMeses } from '../src/modulos/pedidos/servico.ts';
import { AREA_FICTICIA } from '../src/modulos/pessoas/dados-ficticios.ts';
import { criarAmbiente, oidFicticio, type Ambiente } from './ajuda/ambiente.ts';
import { clienteDe, falhaCom } from './ajuda/cliente.ts';

const A = AREA_FICTICIA.id;
let amb: Ambiente;
let app: FastifyInstance;
let catalogo: Catalogo;
const ids = new Map<number, string>();
const clientes = new Map<number, ClienteApi>();

const TERESA = 1, // admin
  JORGE = 2, // requisitante
  LUISA = 3, // gestora de recursos
  PAULA = 4, // chefia de 8 a 12
  ANA = 8,
  SOFIA = 9,
  CARLA = 10,
  JOANA = 12;

const DIA = 24 * 3600 * 1000;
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
const diaIso = (d: Date) => d.toISOString().slice(0, 10);

/** As notificações de uma pessoa, por tipo. */
const notificacoesDe = (n: number, tipo?: (typeof notificacao.$inferSelect)['tipo']) =>
  emTransacao(amb.pool, { areaId: A }, (tx) =>
    tx.bd
      .select()
      .from(notificacao)
      .where(
        tipo
          ? and(eq(notificacao.destinatarioId, id(n)), eq(notificacao.tipo, tipo))
          : eq(notificacao.destinatarioId, id(n)),
      ),
  );

/** Uma declaração antiga, como se tivesse sido feita há `dias` dias. */
const declararHa = (n: number, nome: string, valor: 0 | 1 | 2 | 3 | 4, dias: number) =>
  emTransacao(amb.pool, { areaId: A }, (tx) =>
    tx.bd.insert(avaliacao).values({
      areaId: A,
      pessoaId: id(n),
      competenciaId: comp(nome),
      tipo: 'declaracao',
      fonte: 'autoavaliacao',
      nivel: valor,
      na: false,
      autorTipo: 'pessoa',
      autorPessoaId: id(n),
      em: new Date(Date.now() - dias * DIA),
    }),
  );

beforeAll(async () => {
  amb = await criarAmbiente();
  app = await amb.criarApp();
  for (const n of [TERESA, JORGE, LUISA, PAULA, ANA, SOFIA, CARLA, JOANA]) {
    clientes.set(n, clienteDe(app, await amb.entrar(app, oidFicticio(n))));
  }
  await emTransacao(amb.pool, { areaId: A }, async (tx) => {
    for (const p of await tx.bd.select({ id: pessoa.id, oid: pessoa.entraOid }).from(pessoa))
      ids.set(Number(p.oid.slice(-12)), p.id);
  });
  catalogo = await c(TERESA).catalogo();

  // Ana responde hoje a Playwright. Carla responde hoje a Playwright e Postman.
  await c(ANA).guardarArea(area('03'), { filtro: true, respostas: [pelo('Playwright', 4)] });
  await c(CARLA).guardarArea(area('03'), { filtro: true, respostas: [pelo('Playwright', 2)] });
  await c(CARLA).guardarArea(area('10'), { filtro: true, respostas: [pelo('Postman', 3)] });
  // Sofia: Selenium confirmado há 4 meses (desatualizado), Postman há 10 dias (em dia).
  await declararHa(SOFIA, 'Selenium', 3, 120);
  await declararHa(SOFIA, 'Postman', 2, 10);
});
afterAll(async () => amb?.fechar());

describe('RF18: convite após proposta', () => {
  let pid: string;
  it('ao ser proposta, a pessoa recebe um convite com as competências pedidas, sem níveis', async () => {
    pid = (
      await c(JORGE).criarPedido({
        cliente: 'Cliente Fictício',
        oportunidade: 'Convites',
        condicoes: [{ alternativas: [minimo('Playwright', 3)] }, { alternativas: [minimo('Postman', 2)] }],
        quantidade: 1,
        dataInicio: '2027-03-01',
        duracaoMeses: 3,
      })
    ).id;
    await c(JORGE).propor(pid, id(ANA));
    const [n, ...outras] = await notificacoesDe(ANA, 'convite_proposta');
    expect(outras).toEqual([]);
    expect(n).toMatchObject({ estado: 'pendente', assunto: 'Foste proposto para um pedido de recursos' });
    expect(new Set(n!.competenciaIds)).toEqual(new Set([comp('Playwright'), comp('Postman')]));
    expect(n!.texto).toContain('Cliente Fictício · Convites');
    expect(n!.texto).toContain('Playwright, Postman');
    expect(n!.texto).not.toMatch(/nível|ou mais/);
  });

  it('uma proposta recusada não deixa convite (mesma transação)', async () => {
    await falhaCom(c(LUISA).propor(pid, id(ANA)), 409);
    expect(await notificacoesDe(ANA, 'convite_proposta')).toHaveLength(1);
  });

  it('"Rever competências" mostra o convite até cada competência ser revista', async () => {
    let r = await c(ANA).minhaRevisao();
    expect(r.convites).toMatchObject([{ tipo: 'convite_proposta', porRever: 2 }]);
    const porId = new Map(r.competencias.map((x) => [x.competenciaId, x]));
    expect(porId.get(comp('Playwright'))).toMatchObject({ pedidaEmConvite: true, valor: nivel(4) });
    // Sem resposta fica sem resposta: nunca se inventa um nível (regra 4).
    expect(porId.get(comp('Postman'))).toMatchObject({
      pedidaEmConvite: true,
      valor: null,
      confirmadaEm: null,
    });

    // Confirmar é um clique (RF17).
    await c(ANA).confirmar(comp('Playwright'));
    r = await c(ANA).minhaRevisao();
    expect(r.convites).toMatchObject([{ porRever: 1 }]);
    expect(r.competencias.map((x) => x.nome)).toEqual(['Postman']);

    await c(ANA).guardarArea(area('10'), { filtro: true, respostas: [pelo('Postman', 1)] });
    r = await c(ANA).minhaRevisao();
    expect(r.convites).toEqual([]);
    expect(r.competencias).toEqual([]);
  });
});

describe('RF18 e RF32: lembrete trimestral e cópia ao team lead', () => {
  it('só leva as competências com mais de 3 meses e não se repete no trimestre', async () => {
    const criadas = await gerarLembretes(amb.pool, A);
    expect(criadas).toBeGreaterThan(0);
    const [l, ...outros] = await notificacoesDe(SOFIA, 'lembrete_trimestral');
    expect(outros).toEqual([]);
    expect(l).toMatchObject({ referencia: trimestre(new Date()), competenciaIds: [comp('Selenium')] });
    expect(l!.texto).toContain('1 competência no teu perfil sem confirmação há mais de 3 meses: Selenium.');
    expect(l!.texto).not.toContain('Postman');
    // Quem está em dia não recebe nada.
    expect(await notificacoesDe(CARLA, 'lembrete_trimestral')).toEqual([]);
    // Quem nunca respondeu também não: não há nada por confirmar.
    expect(await notificacoesDe(JOANA, 'lembrete_trimestral')).toEqual([]);

    expect(await gerarLembretes(amb.pool, A)).toBe(0);
  });

  it('a chefia direta recebe cópia, só com a contagem', async () => {
    const copias = await notificacoesDe(PAULA, 'copia_team_lead');
    expect(copias).toHaveLength(1);
    expect(copias[0]).toMatchObject({ sobreId: id(SOFIA), assunto: 'Cópia: lembrete a Sofia Exemplo' });
    expect(copias[0]!.texto).toContain('1 competência por confirmar');
    expect(copias[0]!.texto).not.toContain('Selenium');
    expect(copias[0]!.texto).toContain('não para avaliação de desempenho');
  });

  it('a revisão da própria pessoa mostra o que está desatualizado (RF17)', async () => {
    const r = await c(SOFIA).minhaRevisao();
    expect(r.competencias).toMatchObject([
      { nome: 'Selenium', desatualizada: true, pedidaEmConvite: false, valor: nivel(3) },
    ]);
    // Daqui a 6 meses, tudo o que a Carla respondeu hoje está desatualizado.
    const futura = await minhaRevisao(
      amb.pool,
      { pessoaId: id(CARLA), areaId: A, entraOid: oidFicticio(CARLA), papeis: [], ehTeamLead: false },
      new Date(Date.now() + 183 * DIA),
    );
    expect(futura.competencias.map((x) => x.nome).sort()).toEqual(['Playwright', 'Postman']);
  });
});

describe('RF18: convite no fim do projeto', () => {
  it('quem esteve atribuído recebe convite quando o projeto termina; projetos antigos não', async () => {
    const criar = async (cliente: string, inicio: string, meses: number) => {
      const pid = (
        await c(LUISA).criarPedido({
          cliente,
          oportunidade: null,
          condicoes: [{ alternativas: [minimo('Playwright', 1)] }],
          quantidade: 1,
          dataInicio: inicio,
          duracaoMeses: meses,
        })
      ).id;
      await c(LUISA).propor(pid, id(CARLA));
      const a = (await c(LUISA).pedido(pid)).atribuicoes[0]!;
      await c(LUISA).decidir(pid, a.id, { estado: 'atribuido' });
      return pid;
    };
    // Terminou há cerca de 10 dias; outro terminou há mais de 30.
    const recente = await criar('Projeto recente', diaIso(new Date(Date.now() - 70 * DIA)), 2);
    const antigo = await criar('Projeto antigo', diaIso(new Date(Date.now() - 200 * DIA)), 2);
    // Ainda a decorrer.
    await criar('Projeto em curso', diaIso(new Date(Date.now() - 10 * DIA)), 6);

    await gerarLembretes(amb.pool, A);
    const convites = await notificacoesDe(CARLA, 'convite_fim_projeto');
    expect(convites.map((n) => n.referencia)).toEqual([recente]);
    expect(convites.map((n) => n.referencia)).not.toContain(antigo);
    expect(convites[0]!.texto).toContain('O projeto «Projeto recente» terminou.');
  });

  it('soma meses sem passar para o mês seguinte', () => {
    expect(somarMeses('2027-01-31', 1)).toBe('2027-02-28');
    expect(somarMeses('2027-03-15', 2)).toBe('2027-05-15');
    expect(somarMeses('2027-11-30', 3)).toBe('2028-02-29');
  });
});

describe('envio pelo adaptador (Teams e email simulados)', () => {
  it('desligado: nada sai e tudo fica pendente', async () => {
    expect(await enviarPendentes(amb.pool, criarCanalDesligado(), A, 'http://x')).toBe(0);
    const [n] = await notificacoesDe(SOFIA, 'lembrete_trimestral');
    expect(n).toMatchObject({ estado: 'pendente', canal: null, tentativas: 0 });
  });

  it('um canal que falha tenta outra vez e desiste à quinta', async () => {
    const falha: CanalNotificacoes = {
      modo: 'simulado',
      enviar: async (m) => {
        if (m.tipo === 'copia_team_lead') throw new Error('Teams em baixo');
        return null;
      },
    };
    for (let i = 0; i < 5; i++) await enviarPendentes(amb.pool, falha, A, 'http://x');
    const [copia] = await notificacoesDe(PAULA, 'copia_team_lead');
    expect(copia).toMatchObject({ estado: 'falhou', tentativas: 5 });
  });

  it('o admin corre os lembretes à mão; o simulado regista o envio; fica na auditoria', async () => {
    await falhaCom(c(ANA).correrLembretes(), 403);
    await falhaCom(c(PAULA).notificacoes(), 403);
    const r = await c(TERESA).correrLembretes();
    expect(r.enviadas).toBeGreaterThan(0);
    const lista = await c(TERESA).notificacoes();
    expect(lista.modo).toBe('simulado');
    const lembrete = lista.notificacoes.find(
      (n) => n.tipo === 'lembrete_trimestral' && n.destinatario.pessoaId === id(SOFIA),
    );
    expect(lembrete).toMatchObject({ estado: 'enviada', canal: 'simulado' });
    expect(lista.notificacoes.filter((n) => n.estado === 'pendente')).toEqual([]);
    const registos = await emTransacao(amb.pool, { areaId: A }, (tx) =>
      tx.bd.select().from(auditoria).where(eq(auditoria.acao, 'lembretes.corridos')),
    );
    expect(registos).toHaveLength(1);
    expect(registos[0]!.autorPessoaId).toBe(id(TERESA));
  });

  it('o adaptador recebe a ligação para "Rever competências"', async () => {
    const recebidas: string[] = [];
    const canal: CanalNotificacoes = {
      modo: 'simulado',
      enviar: async (m) => {
        recebidas.push(m.ligacao);
        return 'simulado';
      },
    };
    await c(JORGE).propor(
      (
        await c(JORGE).criarPedido({
          cliente: 'Ligação',
          oportunidade: null,
          condicoes: [{ alternativas: [minimo('Playwright', 1)] }],
          quantidade: 1,
          dataInicio: '2027-03-01',
          duracaoMeses: 1,
        })
      ).id,
      id(JOANA),
    );
    expect(await enviarPendentes(amb.pool, canal, A, 'https://whoo.exemplo.invalid/')).toBe(1);
    expect(recebidas).toEqual(['https://whoo.exemplo.invalid/#/rever']);
    expect(criarCanalSimulado().modo).toBe('simulado');
  });
});

describe('RF19: perfis em atraso', () => {
  it('a chefia vê só a sua cadeia, com contagens e sem níveis', async () => {
    const r = await c(PAULA).perfisEmAtraso();
    expect(r.ambito).toBe('equipa');
    const nomes = r.pessoas.map((p) => p.pessoa.nome.replace(' Exemplo', ''));
    expect(nomes.sort()).toEqual(['Ana', 'Carla', 'Joana', 'Pedro', 'Sofia']);
    const sofia = r.pessoas.find((p) => p.pessoa.pessoaId === id(SOFIA))!;
    expect(sofia).toMatchObject({ estado: 'em_atraso', respondidas: 2, desatualizadas: 1 });
    expect(r.pessoas.find((p) => p.pessoa.pessoaId === id(JOANA))).toMatchObject({
      estado: 'sem_respostas',
      respondidas: 0,
      ultimaRevisao: null,
    });
    expect(r.pessoas.find((p) => p.pessoa.pessoaId === id(CARLA))).toMatchObject({ estado: 'em_dia' });
    // Os em atraso primeiro.
    expect(r.pessoas[0]!.estado).toBe('em_atraso');
    expect(JSON.stringify(r)).not.toMatch(/"nivel"|"cefr"|"valor"/);
  });

  it('o admin vê a área; quem não é chefia nem admin não vê', async () => {
    const r = await c(TERESA).perfisEmAtraso();
    expect(r.ambito).toBe('area');
    expect(r.pessoas.length).toBeGreaterThan(20);
    // Um colaborador sem equipa nem papel de admin não vê (o Jorge, requisitante, tem equipa).
    await falhaCom(c(ANA).perfisEmAtraso(), 403);
    await falhaCom(c(CARLA).perfisEmAtraso(), 403);
  });
});
