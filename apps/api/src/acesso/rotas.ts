import {
  ConfiguracaoLogin,
  LoginSimuladoPedido,
  PessoasSimuladasResposta,
  UtilizadorAtual,
} from '@whoo/contracts';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { erros } from '../erros.ts';
import { ORGANIZACAO_FICTICIA, RESPONSAVEL_FICTICIO } from '../modulos/pessoas/dados-ficticios.ts';
import { criarDiretorioSimulado } from '../modulos/pessoas/diretorio-simulado.ts';
import { analisar, exigirUtilizador, type Dependencias } from '../http.ts';
import type { EstadoLogin } from './entra.ts';
import { abrirSessao, COOKIE_SESSAO, fecharSessao, type SessaoCriada } from './sessoes.ts';

const COOKIE_OIDC = 'whoo_oidc';
const EstadoLoginEsquema = z.object({ verificador: z.string(), state: z.string(), nonce: z.string() });

export async function rotasAcesso(api: FastifyInstance, d: Dependencias) {
  const { config } = d;

  const definirCookieSessao = (reply: FastifyReply, s: SessaoCriada) =>
    reply.setCookie(COOKIE_SESSAO, s.token, {
      httpOnly: true,
      secure: config.cookiesSeguros,
      sameSite: 'lax',
      path: '/',
      expires: s.expiraEm,
    });

  api.get('/auth/configuracao', async () =>
    ConfiguracaoLogin.parse({
      entraDisponivel: Boolean(d.provedorEntra),
      simuladoDisponivel: config.loginSimulado,
    }),
  );

  api.get('/eu', async (req) => {
    exigirUtilizador(req);
    return UtilizadorAtual.parse(req.sessao!.vista);
  });

  api.post('/auth/sair', async (req, reply) => {
    const token = req.cookies[COOKIE_SESSAO];
    if (token) await fecharSessao(d.pool, token);
    reply.clearCookie(COOKIE_SESSAO, { path: '/' });
    return reply.status(204).send();
  });

  // ---- Entra ID (OpenID Connect)
  api.get('/auth/entrar', async (_req, reply) => {
    if (!d.provedorEntra) throw erros.naoEncontrado('O login com o Entra ID não está configurado.');
    const { url, estado } = await d.provedorEntra.iniciar();
    reply.setCookie(COOKIE_OIDC, JSON.stringify(estado), {
      httpOnly: true,
      secure: config.cookiesSeguros,
      sameSite: 'lax',
      path: '/api/v1/auth',
      maxAge: 600,
      signed: true,
    });
    return reply.redirect(url);
  });

  api.get('/auth/callback', async (req, reply) => {
    if (!d.provedorEntra || !config.entra) throw erros.naoEncontrado();
    const bruto = req.cookies[COOKIE_OIDC];
    reply.clearCookie(COOKIE_OIDC, { path: '/api/v1/auth' });
    const assinado = bruto ? req.unsignCookie(bruto) : null;
    const estado =
      assinado?.valid && assinado.value ? EstadoLoginEsquema.safeParse(JSON.parse(assinado.value)) : null;
    if (!estado?.success) return reply.redirect(`${config.urlWeb}/?erro=login`);
    try {
      const urlCallback = new URL(req.url, config.entra.redirectUri);
      const { entraOid } = await d.provedorEntra.concluir(urlCallback, estado.data as EstadoLogin);
      definirCookieSessao(reply, await abrirSessao(d.pool, entraOid, 'entra', config.adminInicialOid));
      return reply.redirect(`${config.urlWeb}/`);
    } catch (e) {
      req.log.warn({ tipo: (e as Error).name }, 'login Entra falhou');
      return reply.redirect(`${config.urlWeb}/?erro=login`);
    }
  });

  // ---- Login simulado: só existe quando a configuração o permite (development ou test).
  if (config.loginSimulado) {
    if (config.ambiente === 'production') throw new Error('Login simulado em produção.');

    api.get('/auth/simulado/pessoas', async () => {
      const naArea = new Set(
        (await criarDiretorioSimulado().listarAbaixoDe(RESPONSAVEL_FICTICIO)).map((p) => p.entraOid),
      );
      return PessoasSimuladasResposta.parse({
        pessoas: ORGANIZACAO_FICTICIA.filter((p) => p.ativo && naArea.has(p.entraOid)).map((p) => ({
          entraOid: p.entraOid,
          nome: p.nome,
          cargo: p.cargo,
          descricao: p.descricao,
        })),
      });
    });

    api.post('/auth/simulado', async (req, reply) => {
      const { entraOid } = analisar(LoginSimuladoPedido, req.body);
      const s = await abrirSessao(d.pool, entraOid, 'simulado', config.adminInicialOid);
      definirCookieSessao(reply, s);
      return UtilizadorAtual.parse(s.utilizador.vista);
    });
  }
}
