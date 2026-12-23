// RF07: regras puras da pesquisa, partilhadas pela API, pela web e pela futura app móvel.
import { describe, expect, it } from 'vitest';
import { margem, PesquisaPedido, posicao } from '../src/index.ts';

describe('margem', () => {
  it('conta quanto o nível excede o mínimo', () => {
    expect(margem({ tipo: 'nivel', nivel: 4 }, { tipo: 'nivel', nivel: 3 })).toBe(1);
    expect(margem({ tipo: 'nivel', nivel: 3 }, { tipo: 'nivel', nivel: 3 })).toBe(0);
    expect(margem({ tipo: 'nivel', nivel: 2 }, { tipo: 'nivel', nivel: 3 })).toBeNull();
  });

  it('N/A nunca cumpre, nem o mínimo 0 (N/A não é zero)', () => {
    expect(margem({ tipo: 'na' }, { tipo: 'nivel', nivel: 0 })).toBeNull();
    expect(margem({ tipo: 'nivel', nivel: 0 }, { tipo: 'nivel', nivel: 0 })).toBe(0);
  });

  it('CEFR compara na ordem A1 a C2 e não se mistura com a escala 0 a 4', () => {
    expect(margem({ tipo: 'cefr', cefr: 'C1' }, { tipo: 'cefr', cefr: 'B2' })).toBe(1);
    expect(margem({ tipo: 'cefr', cefr: 'B1' }, { tipo: 'cefr', cefr: 'B2' })).toBeNull();
    expect(margem({ tipo: 'cefr', cefr: 'C2' }, { tipo: 'nivel', nivel: 1 })).toBeNull();
    expect(margem({ tipo: 'nivel', nivel: 4 }, { tipo: 'cefr', cefr: 'A1' })).toBeNull();
  });
});

describe('posicao', () => {
  it('N/A não tem posição', () => {
    expect(posicao({ tipo: 'na' })).toBeNull();
    expect(posicao({ tipo: 'nivel', nivel: 0 })).toBe(0);
    expect(posicao({ tipo: 'cefr', cefr: 'A1' })).toBe(0);
  });
});

describe('PesquisaPedido', () => {
  it('um pedido vazio é válido e não filtra nada', () => {
    expect(PesquisaPedido.parse({})).toMatchObject({ condicoes: [], funcaoIds: [], soValidados: false });
  });

  it('cada condição tem entre 1 e 10 alternativas', () => {
    expect(PesquisaPedido.safeParse({ condicoes: [{ alternativas: [] }] }).success).toBe(false);
  });
});
