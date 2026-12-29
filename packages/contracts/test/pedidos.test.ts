// RF11, RF15, D-07 e D-35: as regras do pedido que a web e a app móvel partilham.
import { describe, expect, it } from 'vitest';
import { CriarPedido, DECISOES_POSSIVEIS, estadoFinal, FecharPedido } from '../src/pedidos.ts';

const ID = '00000000-0000-4000-8000-000000000001';
const valido = {
  cliente: 'Cliente Fictício',
  oportunidade: null,
  condicoes: [{ alternativas: [{ competenciaId: ID, minimo: { tipo: 'nivel', nivel: 3 } }] }],
  quantidade: 2,
  dataInicio: '2027-02-01',
  duracaoMeses: 6,
};

describe('CriarPedido (RF11)', () => {
  it('aceita um pedido completo e limpa os textos vazios', () => {
    const p = CriarPedido.parse({ ...valido, oportunidade: '  ', descricao: '' });
    expect(p).toMatchObject({ cliente: 'Cliente Fictício', oportunidade: null, descricao: null });
  });

  it('exige cliente ou oportunidade', () => {
    expect(CriarPedido.safeParse({ ...valido, cliente: '', oportunidade: null }).success).toBe(false);
    expect(CriarPedido.safeParse({ ...valido, cliente: null, oportunidade: 'Regressão' }).success).toBe(true);
  });

  it('exige competência com nível, quantidade, início e duração', () => {
    expect(CriarPedido.safeParse({ ...valido, condicoes: [] }).success).toBe(false);
    expect(CriarPedido.safeParse({ ...valido, quantidade: 0 }).success).toBe(false);
    expect(CriarPedido.safeParse({ ...valido, dataInicio: '01/02/2027' }).success).toBe(false);
    expect(CriarPedido.safeParse({ ...valido, duracaoMeses: 0 }).success).toBe(false);
  });
});

describe('estados', () => {
  it('fechar sem satisfação exige motivo (RF15)', () => {
    expect(FecharPedido.safeParse({ motivo: '  ' }).success).toBe(false);
    expect(FecharPedido.safeParse({ motivo: 'O cliente desistiu' }).success).toBe(true);
  });

  it('satisfeito e fechado sem satisfação são finais (D-07)', () => {
    expect(estadoFinal('aberto')).toBe(false);
    expect(estadoFinal('em_avaliacao')).toBe(false);
    expect(estadoFinal('satisfeito')).toBe(true);
    expect(estadoFinal('fechado_sem_satisfacao')).toBe(true);
  });

  it('rejeitado e atribuído não mudam (D-35)', () => {
    expect(DECISOES_POSSIVEIS.rejeitado).toEqual([]);
    expect(DECISOES_POSSIVEIS.atribuido).toEqual([]);
    expect(DECISOES_POSSIVEIS.proposto).toContain('atribuido');
  });
});
