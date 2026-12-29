import { describe, expect, it } from 'vitest';
import { ha } from '../src/formato.ts';

describe('ha', () => {
  const agora = new Date('2026-12-29T12:00:00Z');
  const antes = (dias: number) => new Date(agora.getTime() - dias * 24 * 60 * 60 * 1000).toISOString();

  it('diz hoje, ontem e dias', () => {
    expect(ha(antes(0), agora)).toBe('hoje');
    expect(ha(antes(1), agora)).toBe('ontem');
    expect(ha(antes(29), agora)).toBe('há 29 dias');
  });

  it('nunca diz "há 0 meses" entre os 30 e os 31 dias', () => {
    expect(ha(antes(30), agora)).toBe('há 1 mês');
    expect(ha(antes(125), agora)).toBe('há 4 meses');
    expect(ha(antes(400), agora)).toBe('há 1 ano');
  });
});
