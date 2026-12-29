import { ErroApi } from '@whoo/contracts';
import { describe, expect, it } from 'vitest';
import { mensagemDeErro } from '../src/api.ts';

describe('mensagemDeErro', () => {
  it('mostra a mensagem da API, que é escrita para o utilizador', () => {
    const e = new ErroApi(409, 'conflito', 'O pedido já está satisfeito.');
    expect(mensagemDeErro(e, 'Não foi possível guardar.')).toBe('O pedido já está satisfeito.');
  });

  it('troca qualquer outro erro pelo texto alternativo, para não mostrar mensagens técnicas', () => {
    expect(mensagemDeErro(new TypeError('Failed to fetch'), 'Não foi possível guardar.')).toBe(
      'Não foi possível guardar.',
    );
    expect(mensagemDeErro('texto solto', 'Não foi possível guardar.')).toBe('Não foi possível guardar.');
  });
});
