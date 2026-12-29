// RF03 e D-49: carga inicial das exportações do Forms.
import type { Catalogo, ClienteApi } from '@whoo/contracts';
import { and, eq, inArray } from 'drizzle-orm';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { emTransacao } from '../src/bd/contexto.ts';
import { auditoria, avaliacao, pessoa, revisaoArea } from '../src/bd/esquema.ts';
import { exportacaoFicticia } from '../src/bd/exportacao-ficticia.ts';
import { lerCsv, lerTabela, lerXlsx, type Linhas } from '../src/ficheiros/tabela.ts';
import { ErroZip, lerZip, zip } from '../src/ficheiros/zip.ts';
import {
  areasDaCarga,
  interpretar,
  lerData,
  lerFiltro,
  lerValor,
  type AreaDaCarga,
} from '../src/modulos/avaliacoes/carga.ts';
import {
  carregarPasta,
  formularioDoFicheiro,
  lerMapa,
  relatorioCarga,
  verificarPasta,
} from '../src/modulos/avaliacoes/carga-pasta.ts';
import { AREA_FICTICIA } from '../src/modulos/pessoas/dados-ficticios.ts';
import { paraCsv, paraXlsx } from '../src/modulos/relatorios/folha.ts';
import { AREA_B, criarAmbiente, oidFicticio, type Ambiente } from './ajuda/ambiente.ts';
import { clienteDe } from './ajuda/cliente.ts';

const A = AREA_FICTICIA.id;
const RAIZ = path.resolve(import.meta.dirname, '../../..');
const DIA = 86_400_000;

// ================================================================ leitores de ficheiros

describe('RF03: leitura dos ficheiros (sem bibliotecas)', () => {
  it('lê um .xlsx com textos partilhados, células vazias e linhas saltadas, como o do Forms', () => {
    const xml = (s: string) => `<?xml version="1.0" encoding="UTF-8"?>${s}`;
    const b = zip([
      ['[Content_Types].xml', xml('<Types/>')],
      [
        'xl/workbook.xml',
        xml(
          '<workbook xmlns:r="r"><sheets><sheet name="Form1" sheetId="1" r:id="rId3"/></sheets></workbook>',
        ),
      ],
      [
        'xl/_rels/workbook.xml.rels',
        xml('<Relationships><Relationship Id="rId3" Target="worksheets/folha.xml"/></Relationships>'),
      ],
      [
        'xl/sharedStrings.xml',
        xml(
          '<sst><si><t>E-mail</t></si><si><r><t>Ação </t></r><r><t>&amp; teste</t></r></si><si><t>N/A</t></si></sst>',
        ),
      ],
      [
        'xl/worksheets/folha.xml',
        xml(
          '<worksheet><sheetData>' +
            '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>' +
            '<row r="3"><c r="A3" t="inlineStr"><is><t>x@exemplo.invalid</t></is></c><c r="B3"><v>46000.5</v></c><c r="C3" t="s"><v>2</v></c></row>' +
            '</sheetData></worksheet>',
        ),
      ],
    ]);
    expect(lerXlsx(b)).toEqual([['E-mail', null, 'Ação & teste'], [], ['x@exemplo.invalid', 46000.5, 'N/A']]);
  });

  it('lê os .xlsx que a própria exportação do Whoo escreve', () => {
    const b = paraXlsx({
      nome: 'x',
      colunas: ['A', 'B'],
      linhas: [
        ['um', 2],
        [null, 'três'],
      ],
    });
    expect(lerXlsx(b)).toEqual([
      ['A', 'B'],
      ['um', 2],
      [null, 'três'],
    ]);
  });

  it('lê CSV com ";" ou ",", aspas, BOM e CRLF', () => {
    expect(lerCsv('\uFEFFa;b;c\r\n"x;y";"com ""aspas""";\r\n')).toEqual([
      ['a', 'b', 'c'],
      ['x;y', 'com "aspas"', null],
    ]);
    expect(lerCsv('a,b\n1,"2,5"\n')).toEqual([
      ['a', 'b'],
      ['1', '2,5'],
    ]);
    expect(
      lerCsv(paraCsv({ nome: 'x', colunas: ['Nome', 'N'], linhas: [['Ação', 3]] }).toString('utf8')),
    ).toEqual([
      ['Nome', 'N'],
      ['Ação', '3'],
    ]);
  });

  it('recusa o que não é .xlsx nem .csv, ZIP danificados e ZIP cifrados', () => {
    expect(() => lerTabela('a.pdf', Buffer.from('x'))).toThrow(ErroZip);
    expect(() => lerXlsx(Buffer.from('não é um zip'))).toThrow('Não é um ficheiro ZIP');
    const b = Buffer.from(zip([['xl/workbook.xml', '<x/>']]));
    const central = b.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    b.writeUInt16LE(1, central + 8); // marca de cifra
    expect(() => lerZip(b)).toThrow('palavra-passe');
  });
});

// ================================================================ valores

describe('RF03: N/A, 0 e em branco são três coisas diferentes', () => {
  it('níveis 0 a 4, com ou sem rótulo', () => {
    expect(lerValor('3', 'nivel')).toEqual({ tipo: 'nivel', nivel: 3 });
    expect(lerValor('3 - Autónomo', 'nivel')).toEqual({ tipo: 'nivel', nivel: 3 });
    expect(lerValor(4, 'nivel')).toEqual({ tipo: 'nivel', nivel: 4 });
  });

  it('0 é "sem conhecimentos", N/A é "não consigo avaliar" e em branco é sem resposta', () => {
    expect(lerValor('0', 'nivel')).toEqual({ tipo: 'nivel', nivel: 0 });
    expect(lerValor(0, 'nivel')).toEqual({ tipo: 'nivel', nivel: 0 });
    expect(lerValor('N/A', 'nivel')).toEqual({ tipo: 'na' });
    expect(lerValor('N/A - Não consigo avaliar', 'nivel')).toEqual({ tipo: 'na' });
    expect(lerValor('Não consigo avaliar', 'nivel')).toEqual({ tipo: 'na' });
    expect(lerValor('', 'nivel')).toBeNull();
    expect(lerValor('   ', 'nivel')).toBeNull();
    expect(lerValor(null, 'nivel')).toBeNull();
  });

  it('o que não se percebe é inválido, nunca um nível inventado', () => {
    for (const v of ['5', '10', 'talvez', '2,5', 'B2']) expect(lerValor(v, 'nivel')).toBe('invalido');
  });

  it('idiomas só A1 a C2, num campo separado da escala 0 a 4', () => {
    expect(lerValor('B2', 'cefr')).toEqual({ tipo: 'cefr', cefr: 'B2' });
    expect(lerValor('c1 - Avançado', 'cefr')).toEqual({ tipo: 'cefr', cefr: 'C1' });
    for (const v of ['3', 'N/A', 'B3', 'Nativo']) expect(lerValor(v, 'cefr')).toBe('invalido');
  });

  it('filtro: Sim, Não ou em branco', () => {
    expect(lerFiltro('Sim')).toBe(true);
    expect(lerFiltro('Não')).toBe(false);
    expect(lerFiltro('nao')).toBe(false);
    expect(lerFiltro(null)).toBeNull();
    expect(lerFiltro('Às vezes')).toBe('invalido');
  });

  it('datas: série do Excel, ISO e texto dia/mês ou mês/dia', () => {
    expect(lerData(45658.5, 'dmy')!.toISOString()).toBe('2025-01-01T12:00:00.000Z');
    expect(lerData('2026-03-02T10:00:00Z', 'dmy')!.toISOString()).toBe('2026-03-02T10:00:00.000Z');
    expect(lerData('2/3/2026 10:30', 'dmy')!.toISOString()).toBe('2026-03-02T10:30:00.000Z');
    expect(lerData('2/3/2026 10:30', 'mdy')!.toISOString()).toBe('2026-02-03T10:30:00.000Z');
    expect(lerData('31/2/2026', 'dmy')).toBeNull();
    expect(lerData('ontem', 'dmy')).toBeNull();
    expect(lerData(null, 'dmy')).toBeNull();
  });
});

// ================================================================ colunas

const AREAS: AreaDaCarga[] = [
  {
    id: 'a1',
    codigo: '02',
    nome: 'Tipos e Técnicas de Teste',
    formulario: 'F01',
    temFiltro: true,
    competencias: [
      { id: 'c-exp', nome: 'Testes exploratórios', tipoEscala: 'nivel' },
      { id: 'c-contrato', nome: 'Testes de contrato', tipoEscala: 'nivel' },
    ],
  },
  {
    id: 'a2',
    codigo: '03',
    nome: 'Automação de Testes',
    formulario: 'F01',
    temFiltro: true,
    competencias: [
      { id: 'c-pw', nome: 'Playwright', tipoEscala: 'nivel' },
      { id: 'c-contrato', nome: 'Testes de contrato', tipoEscala: 'nivel' },
      { id: 'c-rest', nome: 'REST', tipoEscala: 'nivel' },
      { id: 'c-api', nome: 'Testes de API REST', tipoEscala: 'nivel' },
    ],
  },
];
const AGORA = new Date('2026-12-01T12:00:00Z');
const ler = (linhas: Linhas, mapa?: Map<string, string>) =>
  interpretar('F01.xlsx', linhas, AREAS, { datas: 'dmy', mapa, agora: AGORA });

describe('RF03: as colunas do Forms ligam-se ao catálogo do formulário', () => {
  const cab = [
    'ID',
    'Hora de início',
    'Hora de conclusão',
    'E-mail',
    'Nome',
    'Tens experiência em Automação de Testes?',
    'Ferramentas.Playwright',
    'Ferramentas [Testes de API REST]',
    'Tipos e Técnicas de Teste.Testes de contrato',
    'Automação de Testes.Testes de contrato',
    'Uma pergunta nova',
  ];

  it('reconhece competências, filtros e metadados; o resto é ignorado e listado', () => {
    const i = ler([cab]);
    expect(i.colunasReconhecidas).toBe(7); // e-mail, conclusão, filtro, 4 competências
    expect(i.colunasIgnoradas).toEqual(['Uma pergunta nova']);
    expect(i.rejeicoes).toEqual([]);
  });

  it('o nome mais comprido ganha: "Testes de API REST" não é "REST"', () => {
    const i = ler([cab, [1, null, '1/11/2026 10:00', 'x@exemplo.invalid', 'X', 'Sim', null, '3']]);
    expect([...i.respostas[0]!.valores]).toEqual([['c-api', { tipo: 'nivel', nivel: 3 }]]);
  });

  it('uma competência em duas áreas: valores iguais contam; diferentes não se carregam', () => {
    const linha = (a: string, b: string) => [
      1,
      null,
      '1/11/2026',
      'x@exemplo.invalid',
      'X',
      null,
      null,
      null,
      a,
      b,
    ];
    expect(ler([cab, linha('2', '2')]).respostas[0]!.valores.get('c-contrato')).toEqual({
      tipo: 'nivel',
      nivel: 2,
    });
    expect(ler([cab, linha('', '4')]).respostas[0]!.valores.get('c-contrato')).toEqual({
      tipo: 'nivel',
      nivel: 4,
    });
    const conflito = ler([cab, linha('1', '4')]);
    expect(conflito.respostas[0]!.valores.has('c-contrato')).toBe(false);
    expect(conflito.rejeicoes).toEqual([
      {
        ficheiro: 'F01.xlsx',
        linha: 2,
        coluna: 'Automação de Testes.Testes de contrato',
        motivo: 'Respostas diferentes para a mesma competência: não se carrega nenhuma.',
      },
    ]);
  });

  it('colunas.csv manda: ignorar, ligar a uma competência ou a um filtro', () => {
    const mapa = lerMapa([
      ['coluna', 'destino'],
      ['Uma pergunta nova', 'Playwright'],
      ['Ferramentas.Playwright', 'ignorar'],
    ]);
    const i = ler(
      [cab, [1, null, '1/11/2026', 'x@exemplo.invalid', 'X', null, '1', null, null, null, '4']],
      mapa,
    );
    expect(i.colunasIgnoradas).toEqual([]);
    expect(i.respostas[0]!.valores.get('c-pw')).toEqual({ tipo: 'nivel', nivel: 4 });
  });

  it('sem coluna de email não se lê nada; sem hora de conclusão, as linhas rejeitam-se', () => {
    expect(ler([['Nome', 'Playwright']]).rejeicoes[0]!.motivo).toBe('Não há uma coluna de email.');
    const i = ler([
      ['E-mail', 'Ferramentas.Playwright'],
      ['x@exemplo.invalid', '3'],
    ]);
    expect(i.respostas).toEqual([]);
    expect(i.rejeicoes.map((r) => r.motivo)).toEqual([
      'Não há uma coluna com a hora de conclusão.',
      'Hora de conclusão em falta ou inválida.',
    ]);
  });

  it('linhas vazias saltam-se; datas no futuro e emails em falta rejeitam-se', () => {
    const i = ler([
      cab,
      [],
      [1, null, '1/1/2030', 'x@exemplo.invalid', 'X'],
      [2, null, '1/11/2026', null, 'Sem email'],
    ]);
    expect(i.respostas).toEqual([]);
    expect(i.rejeicoes.map((r) => [r.linha, r.motivo])).toEqual([
      [3, 'Hora de conclusão em falta ou inválida.'],
      [4, 'Linha sem email.'],
    ]);
  });
});

describe('RF03: a pasta da carga', () => {
  it('fica fora do repositório e tem de existir', async () => {
    const fora = await mkdtemp(path.join(tmpdir(), 'whoo-carga-'));
    try {
      await expect(verificarPasta(fora, RAIZ)).resolves.toBeTruthy();
      await expect(verificarPasta(RAIZ, RAIZ)).rejects.toThrow('fora do repositório');
      await expect(verificarPasta(path.join(RAIZ, 'docs'), RAIZ)).rejects.toThrow('fora do repositório');
      await expect(verificarPasta(path.join(fora, 'nao-existe'), RAIZ)).rejects.toThrow('não existe');
      await mkdir(path.join(fora, 'sub'));
      await expect(verificarPasta(path.join(fora, 'sub', '..', 'sub'), RAIZ)).resolves.toBeTruthy();
    } finally {
      await rm(fora, { recursive: true, force: true });
    }
  });

  it('o formulário vem do nome do ficheiro', () => {
    expect(formularioDoFicheiro('F03 - Automação.xlsx')).toBe('F03');
    expect(formularioDoFicheiro('respostas_f05.csv')).toBe('F05');
    expect(formularioDoFicheiro('F06.xlsx')).toBeNull();
    expect(formularioDoFicheiro('notas.xlsx')).toBeNull();
  });
});

// ================================================================ gravar na base de dados

describe('RF03: carga na base de dados', () => {
  let amb: Ambiente;
  let catalogo: Catalogo;
  let areas: AreaDaCarga[];
  const ids = new Map<number, string>();
  const email = (n: number) =>
    `${['', '', '', '', '', '', '', '', 'ana', 'sofia', 'carla', 'pedro', 'joana'][n]}.exemplo@exemplo.invalid`;
  const comp = (nome: string) =>
    catalogo.areas.flatMap((a) => a.grupos.flatMap((g) => g.competencias)).find((x) => x.nome === nome)!.id;
  const area = (codigo: string) => catalogo.areas.find((a) => a.codigo === codigo)!;
  const ha = (dias: number) => new Date(AGORA_BD.getTime() - dias * DIA);
  const AGORA_BD = new Date();
  let sofia: ClienteApi;

  /** Uma exportação F01 e uma F05, como o Forms as dá. */
  function ficheiros(): Map<string, Linhas> {
    const f01 = (n: string) => `${area('03').nome}.${n}`;
    const cab = [
      'ID',
      'Hora de conclusão',
      'E-mail',
      'Nome',
      `Tens experiência em ${area('03').nome}?`,
      f01('Playwright'),
      f01('Selenium'),
      f01('Cypress'),
      `${area('02').nome}.Testes exploratórios`,
    ];
    const serie = (d: Date) => d.getTime() / DIA + 25569;
    return new Map<string, Linhas>([
      [
        'F01 - exportação.xlsx',
        [
          cab,
          // Ana: 4, N/A, em branco e 0.
          [1, serie(ha(100)), email(8).toUpperCase(), 'Ana Exemplo', 'Sim', '4', 'N/A', null, '0'],
          // Sofia: já respondeu a Playwright na app; Selenium 2 é novo.
          [2, serie(ha(100)), email(9), 'Sofia Exemplo', 'Sim', '1', '2', null, null],
          // Pedro: "Não" na Automação de Testes (e um 3 que conta como 0).
          [3, serie(ha(100)), email(11), 'Pedro Exemplo', 'Não', '3', null, null, '2'],
          // Fora da área (RLS: não se vê), inativo e desconhecido.
          [4, serie(ha(100)), 'beto@exemplo.invalid', 'Beto Exemplo', 'Sim', '3'],
          [5, serie(ha(100)), 'inativo.exemplo@exemplo.invalid', 'Inativo Exemplo', 'Sim', '3'],
          [6, serie(ha(100)), 'ninguem@exemplo.invalid', 'Ninguém', 'Sim', '3'],
          // Carla responde duas vezes: fica a mais recente.
          [7, serie(ha(120)), email(10), 'Carla Exemplo', 'Sim', '1'],
          [8, serie(ha(95)), email(10), 'Carla Exemplo', 'Sim', '3'],
          // Joana: valor inválido.
          [9, serie(ha(100)), email(12), 'Joana Exemplo', 'Sim', '7'],
        ],
      ],
      [
        'F05 - exportação.csv',
        [
          ['ID', 'Hora de conclusão', 'E-mail', 'Idiomas de trabalho.Inglês', 'Idiomas de trabalho.Francês'],
          ['1', '1/9/2026 10:00:00', email(8), 'B2', 'N/A'],
        ],
      ],
    ]);
  }

  const carregar = (aplicar: boolean, areaId = A) => {
    const f = ficheiros();
    return carregarPasta(amb.pool, areaId, {
      aplicar,
      datas: 'dmy',
      listar: async () => [...f.keys(), 'notas.txt'],
      ler: async (n) => f.get(n)!,
    });
  };
  const avaliacoesDe = (n: number) =>
    emTransacao(amb.pool, { areaId: A }, (tx) =>
      tx.bd
        .select()
        .from(avaliacao)
        .where(eq(avaliacao.pessoaId, ids.get(n)!)),
    );
  const daCarga = () =>
    emTransacao(amb.pool, { areaId: A }, (tx) =>
      tx.bd.select().from(avaliacao).where(eq(avaliacao.fonte, 'carga_inicial')),
    );

  beforeAll(async () => {
    amb = await criarAmbiente();
    const app = await amb.criarApp();
    await emTransacao(amb.pool, { areaId: A }, async (tx) => {
      for (const p of await tx.bd.select({ id: pessoa.id, oid: pessoa.entraOid }).from(pessoa))
        ids.set(Number(p.oid.slice(-12)), p.id);
      areas = await areasDaCarga(tx);
    });
    const teresa = clienteDe(app, await amb.entrar(app, oidFicticio(1)));
    catalogo = await teresa.catalogo();
    sofia = clienteDe(app, await amb.entrar(app, oidFicticio(9)));
    await sofia.guardarArea(area('03').id, {
      filtro: true,
      respostas: [{ competenciaId: comp('Playwright'), valor: { tipo: 'nivel', nivel: 4 } }],
    });
  });
  afterAll(async () => amb?.fechar());

  it('o ensaio faz tudo e não grava nada', async () => {
    const r = await carregar(false);
    // A Joana só tem um valor inválido: fica de fora.
    expect(r.resultado).toMatchObject({ aplicada: false, pessoas: 4 });
    expect(r.resultado.avaliacoes).toBeGreaterThan(0);
    expect(await daCarga()).toEqual([]);
    expect(r.ignorados).toEqual(['notas.txt']);
  });

  it('aplica: N/A fica N/A, 0 fica 0, em branco fica sem resposta, CEFR à parte', async () => {
    const r = await carregar(true);
    expect(r.resultado.aplicada).toBe(true);
    const ana = new Map((await avaliacoesDe(8)).map((a) => [a.competenciaId, a]));
    expect(ana.get(comp('Playwright'))).toMatchObject({
      nivel: 4,
      na: false,
      fonte: 'carga_inicial',
      tipo: 'declaracao',
    });
    expect(ana.get(comp('Selenium'))).toMatchObject({ nivel: null, na: true });
    expect(ana.has(comp('Cypress'))).toBe(false);
    expect(ana.get(comp('Testes exploratórios'))).toMatchObject({ nivel: 0, na: false });
    expect(ana.get(comp('Inglês'))).toMatchObject({ cefr: 'B2', nivel: null, na: false });
    // N/A num idioma não existe na escala CEFR: rejeitado, não convertido.
    expect(ana.has(comp('Francês'))).toBe(false);
    for (const a of ana.values()) expect(a).toMatchObject({ autorTipo: 'sistema', autorPessoaId: null });
  });

  it('cada avaliação fica com a data da resposta, para a frescura (RF17)', async () => {
    const ana = new Map((await avaliacoesDe(8)).map((a) => [a.competenciaId, a]));
    expect(Math.abs(ana.get(comp('Playwright'))!.em.getTime() - ha(100).getTime())).toBeLessThan(1000);
    expect(ana.get(comp('Inglês'))!.em.toISOString()).toBe('2026-09-01T10:00:00.000Z');
  });

  it('"Não" no filtro é 0 em todos os itens 0 a 4 da área (regra 5)', async () => {
    const pedro = new Map((await avaliacoesDe(11)).map((a) => [a.competenciaId, a]));
    for (const c of areas.find((a) => a.codigo === '03')!.competencias)
      expect(pedro.get(c.id)).toMatchObject({ nivel: 0, na: false });
    // A outra área do mesmo formulário conta normalmente.
    expect(pedro.get(comp('Testes exploratórios'))).toMatchObject({ nivel: 2 });
    const revisoes = await emTransacao(amb.pool, { areaId: A }, (tx) =>
      tx.bd
        .select()
        .from(revisaoArea)
        .where(and(eq(revisaoArea.pessoaId, ids.get(11)!), eq(revisaoArea.areaCompetenciaId, area('03').id))),
    );
    expect(revisoes).toMatchObject([{ filtro: false, autorTipo: 'sistema' }]);
  });

  it('o que a pessoa já respondeu na app não se toca', async () => {
    const pw = (await avaliacoesDe(9)).filter((a) => a.competenciaId === comp('Playwright'));
    expect(pw).toHaveLength(1);
    expect(pw[0]).toMatchObject({ nivel: 4, fonte: 'autoavaliacao' });
    expect((await avaliacoesDe(9)).find((a) => a.competenciaId === comp('Selenium'))).toMatchObject({
      nivel: 2,
      fonte: 'carga_inicial',
    });
  });

  it('respostas repetidas: fica a mais recente', async () => {
    const carla = (await avaliacoesDe(10)).filter((a) => a.competenciaId === comp('Playwright'));
    expect(carla).toMatchObject([{ nivel: 3 }]);
  });

  it('rejeita, sem dados pessoais, quem não se liga a uma pessoa ativa da área e os valores inválidos', async () => {
    const r = await carregar(false);
    const motivos = r.resultado.rejeicoes.map((x) => [x.ficheiro, x.linha, x.motivo]);
    expect(motivos).toEqual(
      expect.arrayContaining([
        ['F01 - exportação.xlsx', 5, 'Email sem correspondência no Entra ID.'], // outra área (RLS)
        ['F01 - exportação.xlsx', 6, 'Pessoa inativa no Entra ID.'],
        ['F01 - exportação.xlsx', 7, 'Email sem correspondência no Entra ID.'],
        ['F01 - exportação.xlsx', 10, 'Valor inválido (0 a 4 ou N/A).'],
        ['F05 - exportação.csv', 2, 'Valor inválido (A1 a C2).'],
      ]),
    );
    const texto = relatorioCarga(r);
    expect(texto).not.toMatch(/@|Exemplo|Ninguém/);
    expect(texto).toContain('Email sem correspondência no Entra ID.');
  });

  it('repetir a carga não duplica nada', async () => {
    const antes = (await daCarga()).length;
    const r = await carregar(true);
    expect(r.resultado).toMatchObject({ avaliacoes: 0, pessoas: 0 });
    expect(r.resultado.jaExistiam).toBeGreaterThan(0);
    expect((await daCarga()).length).toBe(antes);
  });

  it('cada pessoa carregada fica na auditoria, com autor "sistema" e sem níveis', async () => {
    const registos = await emTransacao(amb.pool, { areaId: A }, (tx) =>
      tx.bd.select().from(auditoria).where(eq(auditoria.acao, 'carga_inicial')),
    );
    expect(registos).toHaveLength(4);
    for (const r of registos) {
      expect(r).toMatchObject({ entidade: 'avaliacao', autorTipo: 'sistema' });
      expect(Object.keys(r.depois as object).sort()).toEqual(['areas', 'avaliacoes']);
    }
  });

  it('isolamento: uma carga noutra área só vê e grava as pessoas dessa área', async () => {
    const antes = (await daCarga()).length;
    const r = await carregar(true, AREA_B.id);
    // Só o Beto, que é da área B; as pessoas desta área não se veem de lá (RLS).
    expect(r.resultado.pessoas).toBe(1);
    expect(
      r.resultado.rejeicoes.filter((x) => x.motivo === 'Email sem correspondência no Entra ID.'),
    ).toHaveLength(9);
    expect((await daCarga()).length).toBe(antes);
    const naB = await emTransacao(amb.pool, { areaId: AREA_B.id }, (tx) =>
      tx.bd
        .select()
        .from(avaliacao)
        .where(inArray(avaliacao.pessoaId, [...ids.values()])),
    );
    expect(naB).toEqual([]);
  });

  it('a exportação fictícia do Forms carrega sem erros inesperados', async () => {
    const f = new Map(exportacaoFicticia(areas, AGORA_BD).map((x) => [x.nome, x.conteudo]));
    const r = await carregarPasta(amb.pool, A, {
      aplicar: false,
      datas: 'dmy',
      listar: async () => [...f.keys()],
      ler: async (n) => lerTabela(n, f.get(n)!),
    });
    expect(r.ficheiros.map((x) => x.formulario)).toEqual(['F01', 'F02', 'F03', 'F04', 'F05']);
    expect(r.ficheiros.every((x) => x.colunasIgnoradas.join() === 'Comentários adicionais')).toBe(true);
    expect(r.resultado.pessoas).toBe(14);
    expect(new Set(r.resultado.rejeicoes.map((x) => x.motivo))).toEqual(
      new Set([
        'Email sem correspondência no Entra ID.',
        'Hora de conclusão em falta ou inválida.',
        'Valor inválido (0 a 4 ou N/A).',
      ]),
    );
  });
});
