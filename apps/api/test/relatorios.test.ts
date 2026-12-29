// RF20, RF21 e RF22 (D-46, D-47): mapa de competências, indicadores de pedidos e exportação.
import type { Catalogo, ClienteApi, LinhaMapa, MapaCompetencias, Valor } from '@whoo/contracts';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { inflateRawSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { emTransacao } from '../src/bd/contexto.ts';
import { auditoria, pedido, pessoa } from '../src/bd/esquema.ts';
import { zip } from '../src/ficheiros/zip.ts';
import { paraCsv, paraXlsx } from '../src/modulos/relatorios/folha.ts';
import { AREA_FICTICIA } from '../src/modulos/pessoas/dados-ficticios.ts';
import { criarAmbiente, oidFicticio, type Ambiente } from './ajuda/ambiente.ts';
import { clienteDe, falhaCom } from './ajuda/cliente.ts';

const A = AREA_FICTICIA.id;
let amb: Ambiente;
let app: FastifyInstance;
let catalogo: Catalogo;
const ids = new Map<number, string>();
const clientes = new Map<number, ClienteApi>();
const cookies = new Map<number, string>();

const TERESA = 1, // admin
  JORGE = 2, // requisitante
  LUISA = 3, // gestora de recursos
  PAULA = 4, // chefia de 8 a 12
  NUNO = 5, // chefia do Rui
  ANA = 8,
  SOFIA = 9,
  CARLA = 10,
  PEDRO = 11,
  JOANA = 12,
  RUI = 13;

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
const funcao = (nome: string) => catalogo.funcoes.find((f) => f.nome === nome)!.id;
/** A linha de uma competência na primeira área em que aparece. */
const linha = (m: MapaCompetencias, nome: string, codigoArea?: string): LinhaMapa =>
  m.areas
    .filter((a) => !codigoArea || a.areaCompetenciaId === area(codigoArea))
    .flatMap((a) => a.competencias)
    .find((x) => x.nome === nome)!;

let ativosNaArea = 0;

/** Pedido HTTP direto, para ver os cabeçalhos e o ficheiro. */
const pedirFicheiro = (quem: number, url: string, corpo?: unknown) =>
  app.inject({
    method: corpo === undefined ? 'GET' : 'POST',
    url: `/api/v1${url}`,
    headers: {
      cookie: cookies.get(quem)!,
      ...(corpo !== undefined && { 'content-type': 'application/json', 'x-whoo-pedido': '1' }),
    },
    ...(corpo !== undefined && { payload: JSON.stringify(corpo) }),
  });

/** Os ficheiros de um ZIP (só deflate, como os que geramos). */
function deszipar(b: Buffer): Map<string, string> {
  const r = new Map<string, string>();
  let i = 0;
  while (b.readUInt32LE(i) === 0x04034b50) {
    const metodo = b.readUInt16LE(i + 8);
    const tamanho = b.readUInt32LE(i + 18);
    const nome = b.subarray(i + 30, i + 30 + b.readUInt16LE(i + 26)).toString('utf8');
    const inicio = i + 30 + b.readUInt16LE(i + 26) + b.readUInt16LE(i + 28);
    const dados = b.subarray(inicio, inicio + tamanho);
    r.set(nome, (metodo === 8 ? inflateRawSync(dados) : dados).toString('utf8'));
    i = inicio + tamanho;
  }
  return r;
}

beforeAll(async () => {
  amb = await criarAmbiente();
  app = await amb.criarApp();
  for (const n of [TERESA, JORGE, LUISA, PAULA, NUNO, ANA, SOFIA, CARLA, PEDRO, JOANA, RUI]) {
    const cookie = await amb.entrar(app, oidFicticio(n));
    cookies.set(n, cookie);
    clientes.set(n, clienteDe(app, cookie));
  }
  await emTransacao(amb.pool, { areaId: A }, async (tx) => {
    const todas = await tx.bd
      .select({ id: pessoa.id, oid: pessoa.entraOid, estado: pessoa.estado })
      .from(pessoa);
    for (const p of todas) ids.set(Number(p.oid.slice(-12)), p.id);
    ativosNaArea = todas.filter((p) => p.estado === 'ativo').length;
  });
  catalogo = await c(TERESA).catalogo();

  // Ana: Playwright 4, N/A em Selenium, Testes de contrato 4, inglês C1; Quality Engineer.
  await c(ANA).guardarArea(area('03'), {
    filtro: true,
    respostas: [
      pelo('Playwright', 4),
      { competenciaId: comp('Selenium'), valor: { tipo: 'na' } },
      pelo('Testes de contrato', 4),
    ],
  });
  await c(ANA).guardarArea(area('27'), {
    filtro: null,
    respostas: [{ competenciaId: comp('Inglês'), valor: { tipo: 'cefr', cefr: 'C1' } }],
  });
  const qe = { anosTi: 5, especialidades: [], funcoesAnterioresIds: [] };
  await c(ANA).guardarPerfil({ ...qe, funcaoAtualId: funcao('Quality Engineer') });
  // Sofia: Playwright 3, inglês B1; Quality Engineer.
  await c(SOFIA).guardarArea(area('03'), { filtro: true, respostas: [pelo('Playwright', 3)] });
  await c(SOFIA).guardarArea(area('27'), {
    filtro: null,
    respostas: [{ competenciaId: comp('Inglês'), valor: { tipo: 'cefr', cefr: 'B1' } }],
  });
  await c(SOFIA).guardarPerfil({ ...qe, funcaoAtualId: funcao('Quality Engineer') });
  // Carla: Playwright 2. Pedro: "Não" em Automação de Testes, por isso 0 em todos os itens (regra 5).
  await c(CARLA).guardarArea(area('03'), { filtro: true, respostas: [pelo('Playwright', 2)] });
  await c(PEDRO).guardarArea(area('03'), { filtro: false, respostas: [] });
  // Rui (equipa do Nuno): Playwright 4 e Testes de contrato 3, pela área 10; Automation Developer.
  await c(RUI).guardarArea(area('03'), { filtro: true, respostas: [pelo('Playwright', 4)] });
  await c(RUI).guardarArea(area('10'), { filtro: true, respostas: [pelo('Testes de contrato', 3)] });
  await c(RUI).guardarPerfil({ ...qe, funcaoAtualId: funcao('Automation Developer') });
  // Joana não respondeu a nada.
});
afterAll(async () => amb?.fechar());

describe('RF20: mapa de competências', () => {
  it('conta quantas pessoas têm cada nível; N/A e sem resposta ficam à parte e não são 0', async () => {
    const m = await c(TERESA).mapaCompetencias();
    expect(m).toMatchObject({ ambito: 'area', nivelMinimo: 3, minimoPessoas: 2, funcaoId: null });
    expect(m.pessoas).toBe(ativosNaArea);
    expect(m.respondentes).toBe(5);

    // Pedro 0, Carla 2, Sofia 3, Ana e Rui 4.
    expect(linha(m, 'Playwright')).toMatchObject({
      distribuicao: [1, 0, 1, 1, 2],
      na: 0,
      semResposta: ativosNaArea - 5,
      comNivelMinimo: 3,
      lacuna: false,
    });
    // O N/A da Ana não conta como 0; o 0 é só o do Pedro (filtro "Não").
    expect(linha(m, 'Selenium')).toMatchObject({
      distribuicao: [1, 0, 0, 0, 0],
      na: 1,
      semResposta: ativosNaArea - 2,
      comNivelMinimo: 0,
      lacuna: true,
    });
    // Ninguém respondeu: só "sem resposta", nunca 0 inventado (regra 4).
    expect(linha(m, 'Postman')).toMatchObject({
      distribuicao: [0, 0, 0, 0, 0],
      na: 0,
      semResposta: ativosNaArea,
      lacuna: true,
    });
  });

  it('os idiomas usam a escala CEFR e não entram nas lacunas', async () => {
    const m = await c(TERESA).mapaCompetencias();
    expect(linha(m, 'Inglês')).toMatchObject({
      tipoEscala: 'cefr',
      distribuicao: [0, 0, 1, 0, 1, 0], // B1 e C1
      comNivelMinimo: null,
      lacuna: null,
    });
  });

  it('uma competência em várias áreas tem os mesmos números em todas e conta uma só vez', async () => {
    const m = await c(TERESA).mapaCompetencias();
    const contrato = m.areas.flatMap((a) => a.competencias).filter((x) => x.nome === 'Testes de contrato');
    expect(contrato.length).toBeGreaterThan(1);
    for (const x of contrato)
      expect(x).toMatchObject({ distribuicao: [1, 0, 0, 1, 1], numeroAreas: contrato.length, lacuna: false });

    const unicas = new Map(
      m.areas.flatMap((a) =>
        a.competencias.filter((x) => x.tipoEscala === 'nivel').map((x) => [x.competenciaId, x]),
      ),
    );
    const linhas04 = m.areas.flatMap((a) => a.competencias.filter((x) => x.tipoEscala === 'nivel'));
    expect(linhas04.length).toBeGreaterThan(unicas.size);
    expect(m.competencias).toBe(unicas.size);
    expect(m.lacunas).toBe([...unicas.values()].filter((x) => x.lacuna).length);
  });

  it('o nível mínimo e o mínimo de pessoas mudam o que é lacuna (D-46)', async () => {
    const exigente = await c(TERESA).mapaCompetencias({ nivelMinimo: 4, minimoPessoas: 3 });
    expect(linha(exigente, 'Playwright')).toMatchObject({ comNivelMinimo: 2, lacuna: true });
    const brando = await c(TERESA).mapaCompetencias({ nivelMinimo: 1, minimoPessoas: 1 });
    expect(linha(brando, 'Testes de contrato')).toMatchObject({ comNivelMinimo: 2, lacuna: false });
    expect(brando.lacunas).toBeLessThan(exigente.lacunas);
  });

  it('por função: filtra a população e mostra a contagem de cada função', async () => {
    const m = await c(TERESA).mapaCompetencias({ funcaoId: funcao('Quality Engineer') });
    expect(m).toMatchObject({ pessoas: 2, respondentes: 2, funcaoId: funcao('Quality Engineer') });
    expect(linha(m, 'Playwright')).toMatchObject({
      distribuicao: [0, 0, 0, 1, 1],
      comNivelMinimo: 2,
      lacuna: false,
    });
    expect(linha(m, 'Testes de contrato')).toMatchObject({ comNivelMinimo: 1, lacuna: true });

    const porNome = new Map(m.porFuncao.map((f) => [f.nome, f]));
    expect(porNome.get('Quality Engineer')).toMatchObject({ pessoas: 2, respondentes: 2 });
    expect(porNome.get('Automation Developer')).toMatchObject({ pessoas: 1, respondentes: 1 });
    expect(porNome.get('Sem função indicada')).toMatchObject({ pessoas: ativosNaArea - 3, respondentes: 2 });
    // Só as funções com alguém.
    expect(porNome.has('DevOps Engineer')).toBe(false);
  });

  it('um team lead vê só a sua equipa', async () => {
    const m = await c(PAULA).mapaCompetencias();
    expect(m).toMatchObject({ ambito: 'equipa', pessoas: 5, respondentes: 4 });
    // Sem o Rui, que é da equipa do Nuno.
    expect(linha(m, 'Playwright').distribuicao).toEqual([1, 0, 1, 1, 1]);
    const n = await c(NUNO).mapaCompetencias();
    expect(n.ambito).toBe('equipa');
    expect(linha(n, 'Playwright').distribuicao).toEqual([0, 0, 0, 0, 1]);
  });

  it('um colaborador sem papel nem equipa não vê o mapa; uma função desconhecida é recusada', async () => {
    await falhaCom(c(ANA).mapaCompetencias(), 403);
    await falhaCom(c(TERESA).mapaCompetencias({ funcaoId: '00000000-0000-4000-8000-000000000000' }), 400);
    await falhaCom(c(TERESA).mapaCompetencias({ nivelMinimo: 7 }), 400);
  });

  it('só contagens: o mapa não leva nomes de pessoas', async () => {
    const m = await c(TERESA).mapaCompetencias();
    expect(JSON.stringify(m)).not.toMatch(/Exemplo|pessoaId/);
  });
});

describe('RF21: indicadores de pedidos', () => {
  const novo = (oportunidade: string, quantidade = 1, competencia = 'Playwright') =>
    c(JORGE).criarPedido({
      cliente: 'Cliente Fictício',
      oportunidade,
      condicoes: [{ alternativas: [minimo(competencia, 2)] }],
      quantidade,
      dataInicio: '2027-03-01',
      duracaoMeses: 3,
    });
  const atribuir = async (pid: string, n: number) => {
    await c(LUISA).propor(pid, id(n));
    const a = (await c(LUISA).pedido(pid)).atribuicoes.find((x) => x.pessoa.pessoaId === id(n))!;
    await c(LUISA).decidir(pid, a.id, { estado: 'atribuido' });
  };
  const recuar = (pid: string, dias: number) =>
    emTransacao(amb.pool, { areaId: A }, (tx) =>
      tx.bd
        .update(pedido)
        .set({ criadoEm: new Date(Date.now() - dias * DIA) })
        .where(eq(pedido.id, pid)),
    );

  beforeAll(async () => {
    // Satisfeito ao fim de ~10 dias; satisfeito ao fim de ~4; meio atribuído; fechado sem
    // satisfação (Selenium e Cypress); aberto.
    const s1 = (await novo('Satisfeito 1')).id;
    await recuar(s1, 10);
    await atribuir(s1, ANA);
    const s2 = (await novo('Satisfeito 2')).id;
    await recuar(s2, 4);
    await atribuir(s2, SOFIA);
    const meio = (await novo('Meio', 2)).id;
    await atribuir(meio, CARLA);
    const falhou = (
      await c(JORGE).criarPedido({
        cliente: 'Cliente Fictício',
        oportunidade: 'Sem gente',
        condicoes: [{ alternativas: [minimo('Selenium', 3), minimo('Cypress', 3)] }],
        quantidade: 1,
        dataInicio: '2027-03-01',
        duracaoMeses: 3,
      })
    ).id;
    await c(LUISA).fecharPedido(falhou, 'Ninguém com o perfil pedido.');
    await novo('Aberto');
  });

  it('tempo até satisfazer e taxa de satisfação', async () => {
    const r = await c(LUISA).indicadoresPedidos();
    expect(r).toMatchObject({
      total: 5,
      porEstado: { aberto: 1, em_avaliacao: 1, satisfeito: 2, fechado_sem_satisfacao: 1 },
    });
    // 2 satisfeitos em 3 fechados; os abertos ainda não contam.
    expect(r.taxaSatisfacao).toBeCloseTo(2 / 3);
    expect(r.diasAteSatisfazer!.minimo).toBeCloseTo(4, 0);
    expect(r.diasAteSatisfazer!.maximo).toBeCloseTo(10, 0);
    expect(r.diasAteSatisfazer!.mediana).toBeCloseTo(7, 0);
    expect(r.diasAteSatisfazer!.media).toBeCloseTo(7, 0);
    expect(r.porMes.reduce((a, m) => a + m.criados, 0)).toBe(5);
    expect(r.porMes.reduce((a, m) => a + m.satisfeitos, 0)).toBe(2);
  });

  it('mostra o que se pediu nos pedidos fechados sem satisfação', async () => {
    const r = await c(LUISA).indicadoresPedidos();
    expect(r.competenciasEmFalta.map((x) => [x.nome, x.pedidos])).toEqual([
      ['Cypress', 1],
      ['Selenium', 1],
    ]);
  });

  it('filtra pelo dia de criação e valida as datas', async () => {
    const ontem = new Date(Date.now() - DIA).toISOString().slice(0, 10);
    const r = await c(LUISA).indicadoresPedidos({ ate: ontem });
    expect(r).toMatchObject({ total: 2, ate: ontem, taxaSatisfacao: 1 });
    const vazio = await c(LUISA).indicadoresPedidos({ desde: '2000-01-01', ate: '2000-01-31' });
    expect(vazio).toMatchObject({ total: 0, taxaSatisfacao: null, diasAteSatisfazer: null, porMes: [] });
    await falhaCom(c(LUISA).indicadoresPedidos({ desde: '2026-12-31', ate: '2026-01-01' }), 400);
  });

  it('só quem vê os pedidos vê os indicadores', async () => {
    expect((await c(TERESA).indicadoresPedidos()).total).toBe(5);
    expect((await c(JORGE).indicadoresPedidos()).total).toBe(5);
    await falhaCom(c(PAULA).indicadoresPedidos(), 403);
    await falhaCom(c(ANA).indicadoresPedidos(), 403);
  });
});

describe('RF22: exportação para CSV e Excel', () => {
  it('CSV para o Excel em português: BOM, ";", vírgula decimal e aspas quando é preciso', () => {
    const b = paraCsv({
      nome: 'x',
      colunas: ['Nome', 'Valor'],
      linhas: [
        ['Com; ponto e vírgula', 1.5],
        ['Com "aspas"', null],
      ],
    });
    expect(b.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
    expect(b.toString('utf8').slice(1)).toBe(
      'Nome;Valor\r\n"Com; ponto e vírgula";1,5\r\n"Com ""aspas""";\r\n',
    );
  });

  it('o CSV neutraliza fórmulas; no Excel o texto vai como texto, nunca como fórmula', () => {
    const t = {
      nome: 'x',
      colunas: ['A'],
      linhas: [['=HYPERLINK("http://exemplo")'], ['+1'], ['-2'], ['@x']],
    };
    const csv = paraCsv(t).toString('utf8');
    for (const l of csv.split('\r\n').slice(1, 5)) expect(l).toMatch(/^"?'/);
    const folha = deszipar(paraXlsx(t)).get('xl/worksheets/sheet1.xml')!;
    expect(folha).not.toContain('<f>');
    expect(folha).toContain('t="inlineStr"');
    expect(folha).toContain('=HYPERLINK(&quot;http://exemplo&quot;)');
  });

  it('o .xlsx é um ZIP válido com as partes que o Excel exige', () => {
    const b = paraXlsx({
      nome: 'Folha: com / nome [mau]',
      colunas: ['Área', 'N'],
      linhas: [['Ação & <teste>', 3]],
    });
    const f = deszipar(b);
    expect([...f.keys()]).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/workbook.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/worksheets/sheet1.xml',
    ]);
    expect(f.get('xl/workbook.xml')).toContain('name="Folha  com   nome  mau "');
    const folha = f.get('xl/worksheets/sheet1.xml')!;
    expect(folha).toContain(
      '<c r="A2" t="inlineStr"><is><t xml:space="preserve">Ação &amp; &lt;teste&gt;</t></is></c>',
    );
    expect(folha).toContain('<c r="B2"><v>3</v></c>');
    // O mesmo conteúdo dá sempre o mesmo ficheiro.
    expect(zip([['a.txt', 'olá']])).toEqual(zip([['a.txt', 'olá']]));
  });

  it('perfis em atraso: o ficheiro vem com o nome, o tipo e as linhas do relatório', async () => {
    const r = await pedirFicheiro(PAULA, '/relatorios/atraso/exportar?formato=csv');
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(r.headers['content-disposition']).toMatch(
      /^attachment; filename="whoo-atraso-\d{4}-\d{2}-\d{2}\.csv"$/,
    );
    expect(r.headers['cache-control']).toBe('no-store');
    const linhas = r.body
      .replace(/^\uFEFF/, '')
      .trim()
      .split('\r\n');
    expect(linhas[0]).toBe('Colaborador;Chefia;Estado;Competências respondidas;Por confirmar;Última revisão');
    expect(linhas).toHaveLength(1 + (await c(PAULA).perfisEmAtraso()).pessoas.length);
    expect(linhas.find((l) => l.startsWith('Joana'))).toContain(';Sem respostas;0;0;');
  });

  it('mapa de competências em Excel, com os mesmos filtros do ecrã', async () => {
    const r = await pedirFicheiro(
      TERESA,
      `/relatorios/competencias/exportar?formato=xlsx&nivelMinimo=4&minimoPessoas=3&funcaoId=${funcao('Quality Engineer')}`,
    );
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    const folha = deszipar(r.rawPayload).get('xl/worksheets/sheet1.xml')!;
    expect(folha).toContain('Com nível 4 ou mais');
    expect(folha).toContain('Playwright');
    expect(folha).toContain('CEFR');
  });

  it('pedidos: a lista do período, com os dias até satisfazer', async () => {
    const r = await pedirFicheiro(LUISA, '/relatorios/pedidos/exportar?formato=csv');
    expect(r.statusCode).toBe(200);
    const linhas = r.body
      .replace(/^\uFEFF/, '')
      .trim()
      .split('\r\n');
    expect(linhas[0]).toBe(
      'Cliente;Oportunidade;Estado;Vagas;Criado em;Fechado em;Dias até satisfazer;Motivo do fecho',
    );
    expect(linhas).toHaveLength(6);
    expect(linhas.find((l) => l.includes('Sem gente'))).toMatch(
      /Fechado sem satisfação;1;.*;Ninguém com o perfil pedido\.$/,
    );
    expect(linhas.find((l) => l.includes('Satisfeito 1'))).toMatch(/;Satisfeito;1;.*;(9|10)(,\d)?;$/);
  });

  it('pesquisa: a mesma pesquisa no corpo, com os níveis que quem pesquisa já vê', async () => {
    const r = await pedirFicheiro(JORGE, '/pesquisa/exportar?formato=csv', {
      condicoes: [{ alternativas: [minimo('Playwright', 3)] }],
    });
    expect(r.statusCode).toBe(200);
    const linhas = r.body
      .replace(/^\uFEFF/, '')
      .trim()
      .split('\r\n');
    expect(linhas[0]).toBe(
      'Colaborador;Cargo;Função atual;Chefia;Disponibilidade;Data da disponibilidade;Competências;Atualizado em;Desatualizado',
    );
    expect(
      linhas
        .slice(1)
        .map((l) => l.split(' Exemplo')[0])
        .sort(),
    ).toEqual(['Ana', 'Rui', 'Sofia']);
    expect(linhas.find((l) => l.startsWith('Ana'))).toContain('Playwright: 4');
    // Sem disponibilidade declarada fica em branco: nunca "disponível" por omissão.
    expect(linhas.find((l) => l.startsWith('Rui'))).toMatch(/;;;Playwright: 4;/);
  });

  it('as permissões são as do ecrã de onde vem', async () => {
    expect((await pedirFicheiro(ANA, '/relatorios/atraso/exportar?formato=csv')).statusCode).toBe(403);
    expect((await pedirFicheiro(ANA, '/relatorios/competencias/exportar?formato=csv')).statusCode).toBe(403);
    expect((await pedirFicheiro(PAULA, '/relatorios/pedidos/exportar?formato=xlsx')).statusCode).toBe(403);
    expect((await pedirFicheiro(ANA, '/pesquisa/exportar?formato=csv', {})).statusCode).toBe(403);
    // Um team lead exporta só a sua equipa, como no ecrã.
    const r = await pedirFicheiro(PAULA, '/pesquisa/exportar?formato=csv', {});
    const nomes = r.body
      .replace(/^\uFEFF/, '')
      .trim()
      .split('\r\n')
      .slice(1)
      .map((l) => l.split(' ')[0]);
    expect(nomes.sort()).toEqual(['Ana', 'Carla', 'Joana', 'Pedro', 'Sofia']);
  });

  it('formato desconhecido, sessão em falta ou POST sem o cabeçalho X-Whoo-Pedido são recusados', async () => {
    expect((await pedirFicheiro(TERESA, '/relatorios/atraso/exportar?formato=pdf')).statusCode).toBe(400);
    expect((await pedirFicheiro(TERESA, '/relatorios/atraso/exportar')).statusCode).toBe(400);
    const semSessao = await app.inject({
      method: 'GET',
      url: '/api/v1/relatorios/atraso/exportar?formato=csv',
    });
    expect(semSessao.statusCode).toBe(401);
    const semCabecalho = await app.inject({
      method: 'POST',
      url: '/api/v1/pesquisa/exportar?formato=csv',
      headers: { cookie: cookies.get(JORGE)!, 'content-type': 'application/json' },
      payload: '{}',
    });
    expect(semCabecalho.statusCode).toBe(403);
  });

  it('cada exportação fica na auditoria, com o formato e o número de linhas, sem os dados', async () => {
    await pedirFicheiro(TERESA, '/relatorios/atraso/exportar?formato=xlsx');
    const registos = await emTransacao(amb.pool, { areaId: A }, (tx) =>
      tx.bd
        .select()
        .from(auditoria)
        .where(and(eq(auditoria.entidade, 'exportacao'), eq(auditoria.autorPessoaId, id(TERESA)))),
    );
    const atraso = registos.filter((r) => r.entidadeId === 'atraso');
    expect(atraso).toHaveLength(1);
    expect(atraso[0]).toMatchObject({ acao: 'relatorio.exportado', autorTipo: 'pessoa' });
    expect(atraso[0]!.depois).toMatchObject({ formato: 'xlsx', linhas: ativosNaArea - 1 });
    expect(JSON.stringify(registos.map((r) => r.depois))).not.toMatch(/Exemplo/);
    // A exportação recusada não fica registada.
    const daAna = await emTransacao(amb.pool, { areaId: A }, (tx) =>
      tx.bd
        .select()
        .from(auditoria)
        .where(and(eq(auditoria.entidade, 'exportacao'), eq(auditoria.autorPessoaId, id(ANA)))),
    );
    expect(daAna).toEqual([]);
  });
});
