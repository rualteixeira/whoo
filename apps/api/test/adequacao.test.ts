// RF07, RF09 e D-33: a adequação às condições da pesquisa e as competências mais fortes, sem base de dados.
import type { Minimo, Valor } from '@whoo/contracts';
import { describe, expect, it } from 'vitest';
import type { Atual, Validacao } from '../src/modulos/avaliacoes/servico.ts';
import type { InfoCompetencia } from '../src/modulos/catalogo/servico.ts';
import { avaliarCondicoes, maisFortes, MAIS_FORTES } from '../src/modulos/pesquisa/adequacao.ts';

const EM = new Date('2027-01-10T00:00:00.000Z');
const nivel = (n: 0 | 1 | 2 | 3 | 4): Valor => ({ tipo: 'nivel', nivel: n });
const NA: Valor = { tipo: 'na' };
const pelo = (n: 0 | 1 | 2 | 3 | 4): Minimo => ({ tipo: 'nivel', nivel: n });

const atuais = (valores: Record<string, Valor>) =>
  new Map<string, Atual>(
    Object.entries(valores).map(([id, valor]) => [
      id,
      { canonicaId: id, valor, fonte: 'autoavaliacao', em: EM },
    ]),
  );
const validadas = (...ids: string[]) =>
  new Map<string, Validacao>(ids.map((id) => [id, { em: EM, autorPessoaId: null }]));
const info = (...nomes: [string, InfoCompetencia['estado']?][]) =>
  new Map<string, InfoCompetencia>(
    nomes.map(([id, estado]) => [
      id,
      { id, nome: id, canonicaId: id, estado: estado ?? 'ativa', tipoEscala: 'nivel' },
    ]),
  );

describe('avaliarCondicoes', () => {
  it('soma, por condição, os níveis acima do mínimo', () => {
    const r = avaliarCondicoes(
      [[{ canonicaId: 'selenium', minimo: pelo(2) }], [{ canonicaId: 'sql', minimo: pelo(1) }]],
      atuais({ selenium: nivel(4), sql: nivel(1) }),
      validadas(),
      false,
    );
    expect(r).toEqual({ pontos: 2, encontradas: ['selenium', 'sql'] });
  });

  it('numa condição com alternativas conta a melhor, e o nível validado ganha meio ponto', () => {
    const r = avaliarCondicoes(
      [
        [
          { canonicaId: 'selenium', minimo: pelo(2) },
          { canonicaId: 'playwright', minimo: pelo(2) },
        ],
      ],
      atuais({ selenium: nivel(3), playwright: nivel(3) }),
      validadas('playwright'),
      false,
    );
    expect(r).toEqual({ pontos: 1.5, encontradas: ['playwright'] });
  });

  it('falha se uma condição não se cumpre: abaixo do mínimo, sem resposta ou N/A (regras 3 e 4)', () => {
    const condicoes = [[{ canonicaId: 'sql', minimo: pelo(2) }]];
    expect(avaliarCondicoes(condicoes, atuais({ sql: nivel(1) }), validadas(), false)).toBeNull();
    expect(avaliarCondicoes(condicoes, atuais({}), validadas(), false)).toBeNull();
    expect(avaliarCondicoes(condicoes, atuais({ sql: NA }), validadas(), false)).toBeNull();
  });

  it('o nível 0 cumpre um mínimo de 0', () => {
    const r = avaliarCondicoes(
      [[{ canonicaId: 'sql', minimo: pelo(0) }]],
      atuais({ sql: nivel(0) }),
      validadas(),
      false,
    );
    expect(r).toEqual({ pontos: 0, encontradas: ['sql'] });
  });

  it('só com validados, um nível declarado não conta', () => {
    const condicoes = [[{ canonicaId: 'sql', minimo: pelo(2) }]];
    expect(avaliarCondicoes(condicoes, atuais({ sql: nivel(4) }), validadas(), true)).toBeNull();
    expect(avaliarCondicoes(condicoes, atuais({ sql: nivel(4) }), validadas('sql'), true)?.pontos).toBe(2.5);
  });

  it('a mesma competência em duas condições conta nas duas, mas aparece uma vez', () => {
    const r = avaliarCondicoes(
      [[{ canonicaId: 'sql', minimo: pelo(1) }], [{ canonicaId: 'sql', minimo: pelo(3) }]],
      atuais({ sql: nivel(3) }),
      validadas(),
      false,
    );
    expect(r).toEqual({ pontos: 2, encontradas: ['sql'] });
  });

  it('sem condições, cumpre com zero pontos', () => {
    expect(avaliarCondicoes([], atuais({}), validadas(), false)).toEqual({ pontos: 0, encontradas: [] });
  });
});

describe('maisFortes', () => {
  it('ordena por nível, depois o validado primeiro, depois pelo nome; fica com as mais fortes', () => {
    const r = maisFortes(
      atuais({ c: nivel(3), b: nivel(3), a: nivel(3), d: nivel(4), e: nivel(1) }),
      validadas('c'),
      info(['a'], ['b'], ['c'], ['d'], ['e']),
    );
    expect(r.map((x) => x.canonicaId)).toEqual(['d', 'c', 'a']);
    expect(r).toHaveLength(MAIS_FORTES);
  });

  it('deixa de fora o nível 0, o N/A e as competências que já não estão ativas', () => {
    const r = maisFortes(
      atuais({ zero: nivel(0), na: NA, velha: nivel(4), fundida: nivel(4), boa: nivel(2) }),
      validadas(),
      info(['zero'], ['na'], ['velha', 'descontinuada'], ['fundida', 'fundida'], ['boa']),
    );
    expect(r.map((x) => x.canonicaId)).toEqual(['boa']);
  });
});
