// RF25, RF29, RF30 e RF31: propostas de competências, certificações com alerta de expiração,
// interesses e partilha de conhecimento, sugestões a partir do CV.
import type { Catalogo, ClienteApi } from '@whoo/contracts';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { emTransacao } from '../src/bd/contexto.ts';
import { auditoria, notificacao, pessoa } from '../src/bd/esquema.ts';
import type { CanalNotificacoes, MensagemSaida } from '../src/modulos/notificacoes/canal.ts';
import { enviarPendentes, gerarLembretes } from '../src/modulos/notificacoes/servico.ts';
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
  LUISA = 3, // gestora de recursos, fora da cadeia da Ana
  PAULA = 4, // chefia de 8 a 12
  ANA = 8,
  SOFIA = 9,
  CARLA = 10,
  RUI = 13;

const DIA = 24 * 3600 * 1000;
const c = (n: number) => clientes.get(n)!;
const id = (n: number) => ids.get(n)!;
const area = (codigo: string) => catalogo.areas.find((a) => a.codigo === codigo)!;
const comp = (nome: string) =>
  catalogo.areas.flatMap((a) => a.grupos.flatMap((g) => g.competencias)).find((x) => x.nome === nome)!.id;
const dataDaqui = (dias: number) => new Date(Date.now() + dias * DIA).toISOString().slice(0, 10);
const semExtras = { entidade: null, ano: null, validade: null, semValidade: false, identificador: null };

const acoesDe = (acao: string) =>
  emTransacao(amb.pool, { areaId: A }, (tx) =>
    tx.bd.select().from(auditoria).where(eq(auditoria.acao, acao)),
  );

beforeAll(async () => {
  amb = await criarAmbiente();
  app = await amb.criarApp();
  for (const n of [TERESA, JORGE, LUISA, PAULA, ANA, SOFIA, CARLA, RUI])
    clientes.set(n, clienteDe(app, await amb.entrar(app, oidFicticio(n))));
  await emTransacao(amb.pool, { areaId: A }, async (tx) => {
    for (const p of await tx.bd.select({ id: pessoa.id, oid: pessoa.entraOid }).from(pessoa))
      ids.set(Number(p.oid.slice(-12)), p.id);
  });
  catalogo = await c(TERESA).catalogo();
});
afterAll(async () => amb?.fechar());

// ================================================================ RF29

describe('RF29: certificações', () => {
  it('regista obtidas, em preparação e de interesse; a situação vem da validade', async () => {
    await c(ANA).criarCertificacao({
      ...semExtras,
      tipo: 'obtida',
      designacao: 'Certificação Fictícia A',
      entidade: 'Instituto Exemplo',
      ano: 2023,
      validade: dataDaqui(-1),
      identificador: 'EX-1',
    });
    await c(ANA).criarCertificacao({
      ...semExtras,
      tipo: 'obtida',
      designacao: 'Certificação Fictícia B',
      validade: dataDaqui(30),
    });
    await c(ANA).criarCertificacao({
      ...semExtras,
      tipo: 'obtida',
      designacao: 'Certificação Fictícia C',
      semValidade: true,
    });
    await c(ANA).criarCertificacao({ ...semExtras, tipo: 'obtida', designacao: 'Certificação Fictícia D' });
    await c(ANA).criarCertificacao({
      ...semExtras,
      tipo: 'em_preparacao',
      designacao: 'Certificação Fictícia E',
      ano: 2027,
    });
    await c(ANA).criarCertificacao({
      ...semExtras,
      tipo: 'interesse',
      designacao: 'Certificação Fictícia F',
    });

    const { certificacoes } = await c(ANA).certificacoes();
    const porNome = new Map(certificacoes.map((x) => [x.designacao, x]));
    expect(porNome.get('Certificação Fictícia A')).toMatchObject({
      situacao: 'expirada',
      entidade: 'Instituto Exemplo',
      identificador: 'EX-1',
    });
    expect(porNome.get('Certificação Fictícia B')!.situacao).toBe('a_expirar');
    expect(porNome.get('Certificação Fictícia C')!.situacao).toBe('valida');
    // Sem validade e sem "não expira": por confirmar. Nunca se inventa uma data.
    expect(porNome.get('Certificação Fictícia D')).toMatchObject({
      situacao: 'por_confirmar',
      validade: null,
    });
    expect(porNome.get('Certificação Fictícia E')!.situacao).toBeNull();
    expect(certificacoes.map((x) => x.tipo)).toEqual([
      'obtida',
      'obtida',
      'obtida',
      'obtida',
      'em_preparacao',
      'interesse',
    ]);
    expect(await acoesDe('certificacao.criada')).toHaveLength(6);
  });

  it('recusa validade numa certificação que não foi obtida', async () => {
    await falhaCom(
      c(ANA).criarCertificacao({ ...semExtras, tipo: 'interesse', designacao: 'X', validade: '2027-01-01' }),
      400,
    );
  });

  it('só o próprio altera ou apaga; para os outros a certificação não existe', async () => {
    const [cert] = (await c(ANA).certificacoes()).certificacoes;
    const dados = { ...semExtras, tipo: 'obtida' as const, designacao: 'Renomeada', semValidade: true };
    await falhaCom(c(SOFIA).alterarCertificacao(cert!.id, dados), 404);
    await falhaCom(c(TERESA).apagarCertificacao(cert!.id), 404);
    await c(ANA).alterarCertificacao(cert!.id, dados);
    const depois = (await c(ANA).certificacoes()).certificacoes.find((x) => x.id === cert!.id)!;
    expect(depois).toMatchObject({ designacao: 'Renomeada', situacao: 'valida', identificador: null });
    const [a] = await acoesDe('certificacao.alterada');
    expect(a).toMatchObject({ entidadeId: cert!.id, autorPessoaId: id(ANA) });
  });

  it('a ficha mostra as obtidas e em preparação; as de interesse só ao próprio', async () => {
    const daChefia = await c(PAULA).ficha(id(ANA));
    expect(daChefia.certificacoes.map((x) => x.tipo)).not.toContain('interesse');
    expect(daChefia.certificacoes).toHaveLength(5);
    expect((await c(ANA).ficha(id(ANA))).certificacoes).toHaveLength(6);
  });

  it('alerta de expiração: uma vez, 60 dias antes, com ligação para as certificações', async () => {
    await c(CARLA).criarCertificacao({
      ...semExtras,
      tipo: 'obtida',
      designacao: 'Cert Fictícia Longe',
      validade: dataDaqui(100),
    });
    await gerarLembretes(amb.pool, A);
    await gerarLembretes(amb.pool, A);
    const alertas = await emTransacao(amb.pool, { areaId: A }, (tx) =>
      tx.bd.select().from(notificacao).where(eq(notificacao.tipo, 'certificacao_a_expirar')),
    );
    // Da Ana: a B (30 dias). A expirada e a de 100 dias da Carla não geram alerta.
    expect(alertas).toHaveLength(1);
    expect(alertas[0]).toMatchObject({ destinatarioId: id(ANA), assunto: 'Uma certificação está a expirar' });
    expect(alertas[0]!.texto).toContain('Certificação Fictícia B');

    const enviadas: MensagemSaida[] = [];
    const canal: CanalNotificacoes = {
      modo: 'simulado',
      enviar: async (m) => {
        enviadas.push(m);
        return 'simulado';
      },
    };
    await enviarPendentes(amb.pool, canal, A, 'https://whoo.exemplo.invalid/');
    expect(enviadas.find((m) => m.tipo === 'certificacao_a_expirar')!.ligacao).toBe(
      'https://whoo.exemplo.invalid/#/desenvolvimento',
    );
  });
});

// ================================================================ RF30

describe('RF30: interesses, funções futuras e idiomas', () => {
  const interesse = (codigo: string, o: { dev?: boolean; prio?: boolean; partilha?: boolean }) => ({
    areaCompetenciaId: area(codigo).id,
    querDesenvolver: !!o.dev,
    prioritario: !!o.prio,
    podePartilhar: !!o.partilha,
  });

  it('guarda e lê; fica na auditoria', async () => {
    const funcao = catalogo.funcoes.find((f) => f.nome === 'Test Lead')!.id;
    const dados = {
      interesses: [interesse('03', { partilha: true }), interesse('20', { dev: true, prio: true })],
      funcoesFuturasIds: [funcao],
      idiomas: [{ competenciaId: comp('Inglês'), materna: false, usoProfissional: true }],
    };
    const r = await c(ANA).guardarDesenvolvimento(dados);
    expect(new Set(r.interesses.map((i) => i.areaCompetenciaId))).toEqual(
      new Set([area('03').id, area('20').id]),
    );
    expect(await c(ANA).desenvolvimento()).toEqual(r);
    expect(r.funcoesFuturasIds).toEqual([funcao]);
    expect(await acoesDe('desenvolvimento.alterado')).toHaveLength(1);
    await c(RUI).guardarDesenvolvimento({
      interesses: [interesse('03', { partilha: true, dev: true })],
      funcoesFuturasIds: [],
      idiomas: [],
    });
    await c(SOFIA).guardarDesenvolvimento({
      interesses: [interesse('10', { dev: true })],
      funcoesFuturasIds: [],
      idiomas: [],
    });
  });

  it('recusa áreas e idiomas que não existem, e um idioma que não é idioma', async () => {
    const base = { interesses: [], funcoesFuturasIds: [], idiomas: [] };
    await falhaCom(
      c(ANA).guardarDesenvolvimento({
        ...base,
        interesses: [
          { ...interesse('03', { dev: true }), areaCompetenciaId: '00000000-0000-4000-8000-00000000ffff' },
        ],
      }),
      400,
    );
    await falhaCom(
      c(ANA).guardarDesenvolvimento({
        ...base,
        idiomas: [{ competenciaId: comp('Playwright'), materna: true, usoProfissional: false }],
      }),
      400,
    );
  });

  it('qualquer pessoa da área encontra quem pode dar formação ou mentoria', async () => {
    const { areas } = await c(SOFIA).partilha();
    expect(areas).toEqual([
      expect.objectContaining({
        areaCompetenciaId: area('03').id,
        pessoas: [
          expect.objectContaining({ pessoaId: id(ANA), nome: 'Ana Exemplo' }),
          expect.objectContaining({ pessoaId: id(RUI), nome: 'Rui Exemplo' }),
        ],
      }),
    ]);
    // Só quem se ofereceu: a Sofia só quer desenvolver.
    expect(JSON.stringify(areas)).not.toContain(id(SOFIA));
  });

  it('o que quer desenvolver vê-se só pelo próprio, pela cadeia de chefias e pelo admin', async () => {
    const nomeIA = area('20').nome;
    for (const n of [ANA, PAULA, JORGE, TERESA]) {
      const f = await c(n).ficha(id(ANA));
      expect(f.querDesenvolver).toEqual([{ area: nomeIA, prioritario: true }]);
      expect(f.podePartilhar).toEqual([area('03').nome]);
    }
    // A Luísa vê a ficha (gestora de recursos), mas não está na cadeia acima da Ana.
    const daGestora = await c(LUISA).ficha(id(ANA));
    expect(daGestora.querDesenvolver).toBeUndefined();
    expect(daGestora.podePartilhar).toEqual([area('03').nome]);
  });
});

// ================================================================ RF25

describe('RF25: propostas de competências', () => {
  it('o texto livre gera propostas; o que já existe no catálogo não é proposta', async () => {
    const r = await c(ANA).proporCompetencias({
      areaCompetenciaId: area('03').id,
      campo: 'outras_ferramentas',
      texto: 'Ferramenta Fictícia X, postman\nGravador Exemplo',
    });
    expect(r.criadas).toEqual(['Ferramenta Fictícia X', 'Gravador Exemplo']);
    expect(r.existentes).toEqual([
      { texto: 'postman', competenciaId: comp('Postman'), nome: 'Postman', areaCompetenciaId: area('10').id },
    ]);
    expect(r.repetidas).toEqual([]);
    const outra = await c(ANA).proporCompetencias({
      areaCompetenciaId: area('03').id,
      campo: 'outras_ferramentas',
      texto: 'ferramenta ficticia x',
    });
    expect(outra).toEqual({ criadas: [], existentes: [], repetidas: ['ferramenta ficticia x'] });
    await c(SOFIA).proporCompetencias({
      areaCompetenciaId: null,
      campo: 'outros_conhecimentos',
      texto: 'Ferramenta  fictícia x',
    });
    await c(CARLA).proporCompetencias({
      areaCompetenciaId: null,
      campo: 'outros_conhecimentos',
      texto: 'Testes de Sítios Exemplo',
    });
  });

  it('o gestor de competências vê as iguais juntas, sem saber quem propôs', async () => {
    const { pendentes } = await c(TERESA).propostas();
    expect(pendentes[0]).toMatchObject({
      textoNormalizado: 'ferramenta ficticia x',
      texto: 'Ferramenta Fictícia X',
      pessoas: 2,
      campos: ['outras_ferramentas', 'outros_conhecimentos'],
      areas: [{ areaCompetenciaId: area('03').id, nome: area('03').nome }],
      estado: 'pendente',
    });
    expect(JSON.stringify(pendentes)).not.toContain(id(ANA));
    expect(pendentes).toHaveLength(3);
  });

  it('só o gestor de competências vê e decide', async () => {
    await falhaCom(c(PAULA).propostas(), 403);
    await falhaCom(
      c(JORGE).decidirProposta({ decisao: 'rejeitar', textoNormalizado: 'gravador exemplo', motivo: 'X' }),
      403,
    );
  });

  it('aprovar cria a competência no grupo escolhido e responde às duas pessoas', async () => {
    const grupo = area('03').grupos[0]!;
    const escala = catalogo.escalas.find((e) => e.tipo === 'nivel')!;
    await c(TERESA).decidirProposta({
      decisao: 'aprovar',
      textoNormalizado: 'ferramenta ficticia x',
      nome: 'Ferramenta Fictícia X',
      tipo: 'ferramenta',
      escalaId: escala.id,
      grupoId: grupo.id,
    });
    const novo = await c(TERESA).catalogo();
    const criada = novo.areas
      .flatMap((a) => a.grupos)
      .find((g) => g.id === grupo.id)!
      .competencias.find((x) => x.nome === 'Ferramenta Fictícia X')!;
    expect(criada.estado).toBe('ativa');
    for (const n of [ANA, SOFIA]) {
      const p = (await c(n).minhasPropostas()).propostas.find((x) =>
        x.texto.toLowerCase().includes('fictícia x'),
      )!;
      expect(p).toMatchObject({
        estado: 'aprovada',
        competencia: { competenciaId: criada.id, areaCompetenciaId: area('03').id },
      });
    }
    expect(await acoesDe('proposta.aprovada')).toHaveLength(1);
    // Volta a propor o mesmo texto: agora já existe no catálogo.
    const r = await c(RUI).proporCompetencias({
      areaCompetenciaId: null,
      campo: 'outras_ferramentas',
      texto: 'Ferramenta Fictícia X',
    });
    expect(r.existentes.map((x) => x.competenciaId)).toEqual([criada.id]);
  });

  it('fundir liga a proposta a uma competência existente', async () => {
    await c(TERESA).decidirProposta({
      decisao: 'fundir',
      textoNormalizado: 'gravador exemplo',
      competenciaId: comp('Selenium'),
    });
    const p = (await c(ANA).minhasPropostas()).propostas.find((x) => x.texto === 'Gravador Exemplo')!;
    expect(p).toMatchObject({
      estado: 'fundida',
      competencia: { competenciaId: comp('Selenium'), nome: 'Selenium' },
    });
  });

  it('rejeitar exige motivo, que a pessoa vê; não se decide duas vezes', async () => {
    const t = 'testes de sitios exemplo';
    await falhaCom(c(TERESA).decidirProposta({ decisao: 'rejeitar', textoNormalizado: t, motivo: ' ' }), 400);
    await c(TERESA).decidirProposta({
      decisao: 'rejeitar',
      textoNormalizado: t,
      motivo: 'Já coberto por outra área.',
    });
    const [p] = (await c(CARLA).minhasPropostas()).propostas;
    expect(p).toMatchObject({ estado: 'rejeitada', motivo: 'Já coberto por outra área.', area: null });
    await falhaCom(
      c(TERESA).decidirProposta({ decisao: 'rejeitar', textoNormalizado: t, motivo: 'Outra vez' }),
      404,
    );
    const { pendentes, decididas } = await c(TERESA).propostas();
    expect(pendentes).toEqual([]);
    expect(decididas.map((d) => d.estado).sort()).toEqual(['aprovada', 'fundida', 'rejeitada']);
  });
});

// ================================================================ RF31

describe('RF31: sugestões a partir do CV', () => {
  it('encontra os nomes do catálogo no texto, sem níveis; diz o que já foi respondido', async () => {
    await c(ANA).guardarArea(area('03').id, {
      filtro: true,
      respostas: [{ competenciaId: comp('Playwright'), valor: { tipo: 'nivel', nivel: 3 } }],
    });
    const texto =
      'Experiência em PLAYWRIGHT e selenium. Testes de API com Postman.\n' +
      'Conhecimentos de C e de Go. Inglês fluente.';
    const { sugestoes } = await c(ANA).sugestoesCv(texto);
    const porNome = new Map(sugestoes.map((s) => [s.nome, s]));
    expect(porNome.get('Playwright')).toMatchObject({ respondida: true, areaCompetenciaId: area('03').id });
    expect(porNome.get('Selenium')!.respondida).toBe(false);
    expect(porNome.has('Postman')).toBe(true);
    expect(porNome.has('Inglês')).toBe(true);
    for (const s of sugestoes)
      expect(Object.keys(s).sort()).toEqual([
        'area',
        'areaCompetenciaId',
        'competenciaId',
        'nome',
        'respondida',
      ]);
  });

  it('um texto vazio é recusado e nada fica guardado', async () => {
    await falhaCom(c(ANA).sugestoesCv(''), 400);
    const auditadas = await emTransacao(amb.pool, { areaId: A }, (tx) =>
      tx.bd
        .select()
        .from(auditoria)
        .where(and(eq(auditoria.autorPessoaId, id(ANA)), eq(auditoria.entidade, 'cv'))),
    );
    expect(auditadas).toEqual([]);
  });
});
