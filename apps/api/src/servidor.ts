import cookie from '@fastify/cookie';
import type { RespostaErro } from '@whoo/contracts';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import { rotasAcesso } from './acesso/rotas.ts';
import { COOKIE_SESSAO, utilizadorDaSessao, utilizadorDoEntraOid } from './acesso/sessoes.ts';
import { ErroHttp, erros } from './erros.ts';
import { PREFIXO, type Dependencias } from './http.ts';
import { rotasAuditoria } from './modulos/auditoria/rotas.ts';
import { rotasAvaliacoes } from './modulos/avaliacoes/rotas.ts';
import { rotasCatalogo } from './modulos/catalogo/rotas.ts';
import { rotasNotificacoes } from './modulos/notificacoes/rotas.ts';
import { rotasPedidos } from './modulos/pedidos/rotas.ts';
import { rotasPesquisa } from './modulos/pesquisa/rotas.ts';
import { rotasPessoas } from './modulos/pessoas/rotas.ts';
import { rotasRelatorios } from './modulos/relatorios/rotas.ts';
import { servirWeb } from './web-estatica.ts';

const METODOS_SEGUROS = new Set(['GET', 'HEAD', 'OPTIONS']);

function corpoErro(
  codigo: RespostaErro['erro']['codigo'],
  mensagem: string,
  detalhes?: { campo: string; mensagem: string }[],
) {
  const erro: RespostaErro = { erro: { codigo, mensagem } };
  if (detalhes) erro.erro.detalhes = detalhes;
  return erro;
}

export async function construirServidor(d: Dependencias): Promise<FastifyInstance> {
  const app = Fastify({
    logger:
      d.logs === false
        ? false
        : {
            level: d.config.ambiente === 'production' ? 'info' : 'debug',
            // Nunca registar cookies, tokens, nomes, emails nem níveis (AGENTS.md).
            redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'],
            serializers: {
              req: (r: FastifyRequest) => ({
                method: r.method,
                url: r.routeOptions?.url ?? 'desconhecida',
                id: r.id,
              }),
            },
          },
    trustProxy: d.config.ambiente === 'production',
    bodyLimit: 1_000_000,
  });

  await app.register(cookie, { secret: d.config.segredoCookies });
  app.decorateRequest('sessao', null);
  app.decorateRequest('viaToken', false);

  // Quem está a pedir: token Bearer do Entra (app móvel) ou cookie de sessão (web).
  // Os dois produzem o mesmo Utilizador, por isso as regras de acesso são as mesmas.
  app.addHook('onRequest', async (req, reply) => {
    if (!req.url.startsWith(PREFIXO)) return;
    const auth = req.headers.authorization;
    if (auth) {
      const [tipo, token] = auth.split(' ');
      if (tipo !== 'Bearer' || !token || !d.verificadorToken) throw erros.naoAutenticado();
      let entraOid: string;
      try {
        ({ entraOid } = await d.verificadorToken(token));
      } catch {
        throw erros.naoAutenticado();
      }
      req.sessao = await utilizadorDoEntraOid(d.pool, entraOid);
      if (!req.sessao)
        throw erros.semPermissao('A tua conta não pertence a nenhuma área do Whoo, ou está inativa.');
      req.viaToken = true;
      return;
    }
    const token = req.cookies[COOKIE_SESSAO];
    if (token) {
      req.sessao = await utilizadorDaSessao(d.pool, token);
      if (!req.sessao) reply.clearCookie(COOKIE_SESSAO, { path: '/' });
    }
  });

  // Proteção CSRF para o login com cookie: os pedidos que mudam estado têm de trazer um
  // cabeçalho que um formulário de outro site não consegue enviar sem CORS.
  app.addHook('preHandler', async (req) => {
    if (METODOS_SEGUROS.has(req.method) || req.viaToken) return;
    if (req.headers['x-whoo-pedido'] !== '1')
      throw erros.semPermissao('Pedido recusado (falta o cabeçalho X-Whoo-Pedido).');
  });

  app.setErrorHandler((erro, req, reply) => {
    if (erro instanceof ErroHttp) return reply.status(erro.estado).send(corpoErro(erro.codigo, erro.message));
    if (erro instanceof ZodError) {
      return reply.status(400).send(
        corpoErro(
          'pedido_invalido',
          'O pedido tem dados inválidos.',
          erro.issues.map((i) => ({ campo: i.path.join('.'), mensagem: i.message })),
        ),
      );
    }
    const estado = (erro as { statusCode?: number }).statusCode;
    if (estado && estado >= 400 && estado < 500) {
      return reply.status(estado).send(corpoErro('pedido_invalido', 'Pedido inválido.'));
    }
    // A mensagem pode trazer dados: regista-se só o tipo e o código.
    req.log.error({ tipo: (erro as Error).name, codigo: (erro as { code?: string }).code }, 'erro interno');
    return reply.status(500).send(corpoErro('erro_interno', 'Ocorreu um erro inesperado. Tenta outra vez.'));
  });

  app.setNotFoundHandler((_req, reply) =>
    reply.status(404).send(corpoErro('nao_encontrado', 'Não encontrado.')),
  );

  await app.register(
    async (api) => {
      api.get('/saude', async () => ({ estado: 'ok' as const, em: new Date().toISOString() }));
      await rotasAcesso(api, d);
      await rotasPessoas(api, d);
      await rotasAuditoria(api, d);
      await rotasCatalogo(api, d);
      await rotasAvaliacoes(api, d);
      await rotasPesquisa(api, d);
      await rotasPedidos(api, d);
      await rotasNotificacoes(api, d);
      await rotasRelatorios(api, d);
    },
    { prefix: PREFIXO },
  );

  if (d.config.pastaWeb) await servirWeb(app, d.config.pastaWeb);
  return app;
}
