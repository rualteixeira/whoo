// D-50: a API serve a web compilada, na mesma origem, com cabeçalhos de segurança.
import Fastify, { type FastifyInstance } from 'fastify';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { lerConfig } from '../src/config.ts';
import { CSP, servirWeb } from '../src/web-estatica.ts';

let pasta: string;
let app: FastifyInstance;

beforeAll(async () => {
  pasta = await mkdtemp(path.join(tmpdir(), 'whoo-web-'));
  await mkdir(path.join(pasta, 'assets'));
  await writeFile(path.join(pasta, 'index.html'), '<!doctype html><title>Whoo</title>');
  await writeFile(path.join(pasta, 'assets', 'index-abc123.js'), 'console.log(1)');
  await writeFile(path.join(pasta, 'tema-init.js'), '/* tema */');
  // Um ficheiro que não é da web não se serve, mesmo que esteja na pasta.
  await writeFile(path.join(pasta, '.env'), 'SEGREDO=x');
  app = Fastify();
  await servirWeb(app, pasta);
});
afterAll(async () => {
  await app?.close();
  await rm(pasta, { recursive: true, force: true });
});

describe('D-50: a web servida pela API', () => {
  it('a raiz devolve o index.html, sem cache e com os cabeçalhos de segurança', async () => {
    const r = await app.inject({ method: 'GET', url: '/' });
    expect(r.statusCode).toBe(200);
    expect(r.body).toContain('<title>Whoo</title>');
    expect(r.headers).toMatchObject({
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-cache',
      'content-security-policy': CSP,
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'same-origin',
    });
    expect(r.headers['strict-transport-security']).toContain('max-age=');
  });

  it('a CSP só deixa correr scripts da própria origem e não deixa pôr a app num iframe', () => {
    expect(CSP).toContain("script-src 'self'");
    expect(CSP).not.toMatch(/script-src[^;]*unsafe/);
    expect(CSP).toContain("frame-ancestors 'none'");
    expect(CSP).toContain("object-src 'none'");
  });

  it('os ficheiros com hash ficam em cache um ano; os outros revalidam', async () => {
    const js = await app.inject({ method: 'GET', url: '/assets/index-abc123.js' });
    expect(js.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(js.headers['content-type']).toBe('text/javascript; charset=utf-8');
    const tema = await app.inject({ method: 'GET', url: '/tema-init.js' });
    expect(tema.headers['cache-control']).toBe('no-cache');
  });

  it('só se serve o que estava na lista: nada fora da pasta nem ficheiros desconhecidos', async () => {
    for (const url of [
      '/.env',
      '/../package.json',
      '/assets/../../package.json',
      '/%2e%2e/package.json',
      '/nao-existe.js',
    ])
      expect((await app.inject({ method: 'GET', url })).statusCode).toBe(404);
  });

  it('sem index.html não arranca', async () => {
    const vazia = await mkdtemp(path.join(tmpdir(), 'whoo-web-vazia-'));
    try {
      await expect(servirWeb(Fastify(), vazia)).rejects.toThrow('index.html');
    } finally {
      await rm(vazia, { recursive: true, force: true });
    }
  });

  it('a pasta vem de WHOO_PASTA_WEB; sem ela, a API não serve a web', () => {
    const base = {
      NODE_ENV: 'test',
      DATABASE_URL: 'postgres://x',
      WHOO_SEGREDO_COOKIES: 'segredo-de-teste-com-mais-de-32-caracteres',
    };
    expect(lerConfig(base).pastaWeb).toBeNull();
    expect(lerConfig({ ...base, WHOO_PASTA_WEB: '/app/web' }).pastaWeb).toBe('/app/web');
  });
});
