// Regra 9 e D-04: o limite a partir do qual uma competência fica desatualizada.
import { describe, expect, it } from 'vitest';
import { limiteFrescura } from '../src/modulos/avaliacoes/frescura.ts';

const limite = (agora: string, meses = 3) => limiteFrescura(meses, new Date(agora)).toISOString();

describe('limiteFrescura', () => {
  it('recua os meses pedidos, no mesmo dia e à mesma hora', () => {
    expect(limite('2027-05-15T10:30:00.000Z')).toBe('2027-02-15T10:30:00.000Z');
  });

  it('passa para o ano anterior', () => {
    expect(limite('2027-01-15T00:00:00.000Z')).toBe('2026-10-15T00:00:00.000Z');
  });

  it('no fim do mês fica no último dia do mês de destino, sem saltar para o mês seguinte', () => {
    expect(limite('2027-05-31T12:00:00.000Z')).toBe('2027-02-28T12:00:00.000Z');
    expect(limite('2027-05-29T12:00:00.000Z')).toBe('2027-02-28T12:00:00.000Z');
    expect(limite('2027-03-31T12:00:00.000Z')).toBe('2026-12-31T12:00:00.000Z');
    expect(limite('2027-12-31T12:00:00.000Z')).toBe('2027-09-30T12:00:00.000Z');
  });

  it('respeita os anos bissextos', () => {
    expect(limite('2028-05-31T12:00:00.000Z')).toBe('2028-02-29T12:00:00.000Z');
  });

  it('uma confirmação a 2 de março não está desatualizada a 31 de maio', () => {
    const confirmada = new Date('2027-03-02T09:00:00.000Z');
    expect(confirmada < limiteFrescura(3, new Date('2027-05-31T12:00:00.000Z'))).toBe(false);
  });

  it('não altera a data recebida', () => {
    const agora = new Date('2027-05-31T12:00:00.000Z');
    limiteFrescura(3, agora);
    expect(agora.toISOString()).toBe('2027-05-31T12:00:00.000Z');
  });
});
