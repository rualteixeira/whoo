// D-50: em produção, a mesma App Service serve a API e a web compilada (apps/web/dist), na mesma
// origem, para o cookie de sessão HttpOnly e SameSite funcionar sem CORS. Os ficheiros leem-se
// uma vez no arranque: só se serve o que está nessa lista, por isso não há caminhos para fora da pasta.
import type { FastifyInstance } from 'fastify';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const TIPOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.otf': 'font/otf',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
};

/**
 * Política de segurança do conteúdo: tudo da própria origem. Os estilos em linha (atributo
 * style do React) precisam de 'unsafe-inline' nos estilos; os scripts não.
 */
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export const CABECALHOS_SEGURANCA = {
  'content-security-policy': CSP,
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
} as const;

interface Ficheiro {
  conteudo: Buffer;
  tipo: string;
  /** Os ficheiros de assets/ têm o hash no nome: podem ficar em cache um ano. */
  imutavel: boolean;
}

async function lerPasta(raiz: string, rel = ''): Promise<Map<string, Ficheiro>> {
  const r = new Map<string, Ficheiro>();
  for (const e of await readdir(path.join(raiz, rel), { withFileTypes: true })) {
    const caminho = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) for (const [k, v] of await lerPasta(raiz, caminho)) r.set(k, v);
    else if (e.isFile()) {
      const tipo = TIPOS[path.extname(e.name).toLowerCase()];
      if (!tipo) continue;
      r.set(`/${caminho}`, {
        conteudo: await readFile(path.join(raiz, caminho)),
        tipo,
        imutavel: caminho.startsWith('assets/'),
      });
    }
  }
  return r;
}

/** Regista as rotas da web. A navegação é por # (#/pesquisa), por isso só a raiz devolve o index.html. */
export async function servirWeb(app: FastifyInstance, pasta: string): Promise<number> {
  const ficheiros = await lerPasta(pasta);
  const indice = ficheiros.get('/index.html');
  if (!indice) throw new Error('A pasta da web não tem index.html (falta o build da web?).');
  ficheiros.set('/', indice);

  for (const [url, f] of ficheiros) {
    app.get(url, async (_req, reply) =>
      reply
        .headers(CABECALHOS_SEGURANCA)
        .header('content-type', f.tipo)
        .header('cache-control', f.imutavel ? 'public, max-age=31536000, immutable' : 'no-cache')
        .send(f.conteudo),
    );
  }
  return ficheiros.size - 1;
}
