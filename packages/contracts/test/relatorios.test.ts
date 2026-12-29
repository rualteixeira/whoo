// RF20 a RF22: filtros dos relatórios e caminhos da exportação.
import { describe, expect, it } from 'vitest';
import {
  caminhosExportacao,
  consulta,
  FiltroIndicadores,
  FiltroMapa,
  FormatoExportacao,
} from '../src/index.ts';

describe('RF20: filtro do mapa de competências', () => {
  it('tem valores por omissão e aceita os campos como texto, vindos do URL', () => {
    expect(FiltroMapa.parse({})).toEqual({ funcaoId: null, nivelMinimo: 3, minimoPessoas: 2 });
    expect(FiltroMapa.parse({ funcaoId: '', nivelMinimo: '2', minimoPessoas: '5' })).toEqual({
      funcaoId: null,
      nivelMinimo: 2,
      minimoPessoas: 5,
    });
  });

  it('recusa níveis fora de 1 a 4 e mínimos sem sentido', () => {
    expect(FiltroMapa.safeParse({ nivelMinimo: 0 }).success).toBe(false);
    expect(FiltroMapa.safeParse({ nivelMinimo: 5 }).success).toBe(false);
    expect(FiltroMapa.safeParse({ minimoPessoas: 0 }).success).toBe(false);
    expect(FiltroMapa.safeParse({ funcaoId: 'não é um id' }).success).toBe(false);
  });
});

describe('RF21: filtro dos indicadores de pedidos', () => {
  it('as datas são opcionais e a inicial não pode ser depois da final', () => {
    expect(FiltroIndicadores.parse({ desde: '', ate: '' })).toEqual({ desde: null, ate: null });
    expect(FiltroIndicadores.parse({ desde: '2026-01-01', ate: '2026-12-31' })).toEqual({
      desde: '2026-01-01',
      ate: '2026-12-31',
    });
    expect(FiltroIndicadores.safeParse({ desde: '2026-12-31', ate: '2026-01-01' }).success).toBe(false);
  });
});

describe('RF22: caminhos da exportação', () => {
  it('só CSV e Excel', () => {
    expect(FormatoExportacao.options).toEqual(['csv', 'xlsx']);
  });

  it('levam os mesmos filtros do ecrã e deixam de fora os vazios', () => {
    expect(consulta({ a: 1, b: null, c: '', d: 'x y' })).toBe('?a=1&d=x%20y');
    expect(consulta({})).toBe('');
    expect(caminhosExportacao.pesquisa('csv')).toBe('/pesquisa/exportar?formato=csv');
    expect(caminhosExportacao.atraso('xlsx')).toBe('/relatorios/atraso/exportar?formato=xlsx');
    expect(caminhosExportacao.mapa('xlsx', { nivelMinimo: 2, funcaoId: null })).toBe(
      '/relatorios/competencias/exportar?formato=xlsx&nivelMinimo=2',
    );
    expect(caminhosExportacao.pedidos('csv', { desde: '2026-01-01' })).toBe(
      '/relatorios/pedidos/exportar?formato=csv&desde=2026-01-01',
    );
  });
});
