import { beforeEach, describe, expect, it } from 'vitest';
import { aplicarTema, lerTema, resolverTema } from '../src/tema.ts';

describe('tema', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
  });

  it('"sistema" segue a preferência do sistema operativo', () => {
    expect(resolverTema('sistema', true)).toBe('dark');
    expect(resolverTema('sistema', false)).toBe('light');
    expect(resolverTema('escuro', false)).toBe('dark');
    expect(resolverTema('claro', true)).toBe('light');
  });

  it('guarda a escolha e aplica-a em <html data-theme>', () => {
    aplicarTema('escuro');
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(lerTema()).toBe('escuro');
    aplicarTema('claro');
    expect(document.documentElement.dataset['theme']).toBe('light');
  });

  it('"sistema" apaga a escolha guardada', () => {
    aplicarTema('escuro');
    aplicarTema('sistema');
    expect(localStorage.getItem('whoo-tema')).toBeNull();
    expect(lerTema()).toBe('sistema');
  });
});
