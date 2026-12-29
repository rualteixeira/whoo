import { describe, expect, it } from 'vitest';
import { lerConfig } from '../src/config.ts';
import { criarDiretorioSimulado } from '../src/modulos/pessoas/diretorio-simulado.ts';
import { construirServidor } from '../src/servidor.ts';
import { criarPool } from '../src/bd/contexto.ts';

const BASE = {
  DATABASE_URL: 'postgres://ninguem:nada@127.0.0.1:1/nada',
  WHOO_SEGREDO_COOKIES: 'segredo-de-teste-com-mais-de-32-caracteres',
};
const ENTRA = {
  ENTRA_TENANT_ID: '11111111-2222-4333-8444-555555555555',
  ENTRA_CLIENT_ID: '66666666-7777-4888-8999-aaaaaaaaaaaa',
  ENTRA_CLIENT_SECRET: 'nao-e-um-segredo-real',
  ENTRA_REDIRECT_URI: 'https://whoo.exemplo.invalid/api/v1/auth/callback',
};

describe('notificações simuladas só em desenvolvimento (RF18)', () => {
  it('recusa arrancar em produção com as notificações simuladas', () => {
    expect(() =>
      lerConfig({ ...BASE, ...ENTRA, NODE_ENV: 'production', WHOO_NOTIFICACOES: 'simulado' }),
    ).toThrow(/notificações simuladas/i);
  });

  it('em produção ficam desligadas por omissão; em desenvolvimento, simuladas', () => {
    expect(lerConfig({ ...BASE, ...ENTRA, NODE_ENV: 'production' }).notificacoes).toBe('desligado');
    expect(lerConfig({ ...BASE, NODE_ENV: 'development' }).notificacoes).toBe('simulado');
    expect(() => lerConfig({ ...BASE, NODE_ENV: 'development', WHOO_NOTIFICACOES: 'teams' })).toThrow();
  });
});

describe('login simulado só em desenvolvimento (RF23)', () => {
  it('recusa arrancar em produção com o login simulado ligado', () => {
    expect(() => lerConfig({ ...BASE, ...ENTRA, NODE_ENV: 'production', WHOO_LOGIN_SIMULADO: '1' })).toThrow(
      /login simulado/i,
    );
  });

  it('um NODE_ENV em falta ou desconhecido conta como produção', () => {
    expect(() => lerConfig({ ...BASE, ...ENTRA, WHOO_LOGIN_SIMULADO: '1' })).toThrow(/login simulado/i);
    expect(() => lerConfig({ ...BASE, ...ENTRA, NODE_ENV: 'staging', WHOO_LOGIN_SIMULADO: '1' })).toThrow(
      /login simulado/i,
    );
    expect(lerConfig({ ...BASE, ...ENTRA, NODE_ENV: 'qualquer' }).ambiente).toBe('production');
  });

  it('recusa o diretório simulado em produção', () => {
    expect(() =>
      lerConfig({ ...BASE, ...ENTRA, NODE_ENV: 'production', WHOO_DIRETORIO: 'simulado' }),
    ).toThrow(/diretório simulado/i);
  });

  it('em produção exige o Entra ID configurado', () => {
    expect(() => lerConfig({ ...BASE, NODE_ENV: 'production' })).toThrow(/Entra ID/);
  });

  it('em desenvolvimento aceita o login simulado', () => {
    const c = lerConfig({ ...BASE, NODE_ENV: 'development', WHOO_LOGIN_SIMULADO: '1' });
    expect(c.loginSimulado).toBe(true);
    expect(c.diretorio).toBe('simulado');
    expect(c.cookiesSeguros).toBe(false);
  });

  it('em produção os cookies são Secure e o diretório é o Graph', () => {
    const c = lerConfig({ ...BASE, ...ENTRA, NODE_ENV: 'production' });
    expect(c.cookiesSeguros).toBe(true);
    expect(c.diretorio).toBe('graph');
    expect(c.loginSimulado).toBe(false);
  });

  it('recusa um segredo de cookies curto', () => {
    expect(() => lerConfig({ ...BASE, NODE_ENV: 'development', WHOO_SEGREDO_COOKIES: 'curto' })).toThrow(
      /32/,
    );
  });

  it('um servidor de produção não tem as rotas do login simulado', async () => {
    const config = lerConfig({ ...BASE, ...ENTRA, NODE_ENV: 'production' });
    const pool = criarPool(config.urlBd);
    const app = await construirServidor({
      config,
      pool,
      diretorio: criarDiretorioSimulado([]),
      provedorEntra: null,
      verificadorToken: null,
      logs: false,
    });
    try {
      const lista = await app.inject({ method: 'GET', url: '/api/v1/auth/simulado/pessoas' });
      expect(lista.statusCode).toBe(404);
      const entrar = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/simulado',
        headers: { 'x-whoo-pedido': '1' },
        payload: { entraOid: '00000000-0000-4000-8000-000000000001' },
      });
      expect(entrar.statusCode).toBe(404);
      const cfg = await app.inject({ method: 'GET', url: '/api/v1/auth/configuracao' });
      expect(cfg.json()).toMatchObject({ simuladoDisponivel: false });
    } finally {
      await app.close();
      await pool.end();
    }
  });
});
