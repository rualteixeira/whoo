import { describe, expect, it } from 'vitest';
import {
  DecidirProposta,
  Desenvolvimento,
  GuardarCertificacao,
  InteresseArea,
  normalizarTexto,
  ProporCompetencias,
  separarPropostas,
  situacaoCertificacao,
  somarDias,
} from '../src/index.ts';

const ID = '00000000-0000-4000-8000-000000000001';
const ID2 = '00000000-0000-4000-8000-000000000002';

describe('situação de uma certificação (RF29)', () => {
  const hoje = '2026-12-29';
  const obtida = (validade: string | null, semValidade = false) =>
    situacaoCertificacao({ tipo: 'obtida', validade, semValidade }, hoje);

  it('expirada, a expirar nos próximos 90 dias, ou válida', () => {
    expect(obtida('2026-12-28')).toBe('expirada');
    expect(obtida('2026-12-29')).toBe('a_expirar');
    expect(obtida(somarDias(hoje, 90))).toBe('a_expirar');
    expect(obtida(somarDias(hoje, 91))).toBe('valida');
  });

  it('sem validade e sem a marca "não expira" fica por confirmar; nunca se inventa uma data', () => {
    expect(obtida(null)).toBe('por_confirmar');
    expect(obtida(null, true)).toBe('valida');
  });

  it('em preparação e de interesse não têm situação', () => {
    expect(
      situacaoCertificacao({ tipo: 'em_preparacao', validade: null, semValidade: false }, hoje),
    ).toBeNull();
    expect(situacaoCertificacao({ tipo: 'interesse', validade: null, semValidade: false }, hoje)).toBeNull();
  });

  it('somarDias atravessa meses e anos', () => {
    expect(somarDias('2026-12-29', 3)).toBe('2027-01-01');
    expect(somarDias('2028-02-28', 1)).toBe('2028-02-29');
  });
});

describe('guardar uma certificação', () => {
  const base = {
    tipo: 'obtida' as const,
    designacao: ' ISTQB Foundation ',
    entidade: '',
    ano: 2024,
    validade: null,
    semValidade: true,
    identificador: null,
  };

  it('apara o texto e trata vazio como sem resposta', () => {
    const v = GuardarCertificacao.parse(base);
    expect(v.designacao).toBe('ISTQB Foundation');
    expect(v.entidade).toBeNull();
  });

  it('validade e identificador só numa obtida', () => {
    expect(GuardarCertificacao.safeParse({ ...base, tipo: 'interesse' }).success).toBe(false);
    expect(
      GuardarCertificacao.safeParse({
        ...base,
        tipo: 'em_preparacao',
        semValidade: false,
        identificador: 'X',
      }).success,
    ).toBe(false);
    expect(
      GuardarCertificacao.safeParse({ ...base, tipo: 'em_preparacao', semValidade: false }).success,
    ).toBe(true);
  });

  it('"não expira" e uma data de validade não podem ir juntos', () => {
    expect(GuardarCertificacao.safeParse({ ...base, validade: '2027-01-01' }).success).toBe(false);
  });
});

describe('interesses (RF30)', () => {
  it('cada área tem de querer desenvolver ou partilhar; prioritário só no que se quer desenvolver', () => {
    const i = { areaCompetenciaId: ID, querDesenvolver: false, prioritario: false, podePartilhar: false };
    expect(InteresseArea.safeParse(i).success).toBe(false);
    expect(InteresseArea.safeParse({ ...i, podePartilhar: true, prioritario: true }).success).toBe(false);
    expect(InteresseArea.safeParse({ ...i, querDesenvolver: true, prioritario: true }).success).toBe(true);
  });

  it('recusa áreas, funções e idiomas repetidos', () => {
    const i = { areaCompetenciaId: ID, querDesenvolver: true, prioritario: false, podePartilhar: false };
    const ok = { interesses: [i], funcoesFuturasIds: [ID, ID2], idiomas: [] };
    expect(Desenvolvimento.safeParse(ok).success).toBe(true);
    expect(Desenvolvimento.safeParse({ ...ok, interesses: [i, i] }).success).toBe(false);
    expect(Desenvolvimento.safeParse({ ...ok, funcoesFuturasIds: [ID, ID] }).success).toBe(false);
    const idioma = { competenciaId: ID, materna: true, usoProfissional: false };
    expect(Desenvolvimento.safeParse({ ...ok, idiomas: [idioma, idioma] }).success).toBe(false);
    expect(Desenvolvimento.safeParse({ ...ok, idiomas: [{ ...idioma, materna: false }] }).success).toBe(
      false,
    );
  });
});

describe('propostas de competências (RF25)', () => {
  it('normaliza acentos, maiúsculas e espaços', () => {
    expect(normalizarTexto('  Gestão   de  Testes ')).toBe('gestao de testes');
    expect(normalizarTexto('JMETER')).toBe(normalizarTexto('JMeter'));
  });

  it('separa por linha, vírgula e ponto e vírgula, sem repetidas', () => {
    expect(separarPropostas('Ferramenta A, ferramenta  a;Ferramenta B\nFerramenta C,,  ')).toEqual([
      'Ferramenta A',
      'Ferramenta B',
      'Ferramenta C',
    ]);
  });

  it('recusa texto vazio e propostas compridas', () => {
    const p = { areaCompetenciaId: null, campo: 'outras_ferramentas' as const };
    expect(ProporCompetencias.safeParse({ ...p, texto: ' , ; ' }).success).toBe(false);
    expect(ProporCompetencias.safeParse({ ...p, texto: 'x'.repeat(121) }).success).toBe(false);
    expect(ProporCompetencias.safeParse({ ...p, texto: 'Ferramenta A' }).success).toBe(true);
  });

  it('rejeitar exige motivo', () => {
    expect(
      DecidirProposta.safeParse({ decisao: 'rejeitar', textoNormalizado: 'x', motivo: ' ' }).success,
    ).toBe(false);
    expect(
      DecidirProposta.safeParse({
        decisao: 'rejeitar',
        textoNormalizado: 'x',
        motivo: 'Já está no catálogo.',
      }).success,
    ).toBe(true);
  });
});
