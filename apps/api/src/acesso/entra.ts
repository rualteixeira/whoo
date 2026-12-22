import * as oidc from 'openid-client';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import type { ConfigEntra } from '../config.ts';

/**
 * Login da web com o Entra ID: OpenID Connect, código de autorização com PKCE.
 * AINDA NÃO TESTADO CONTRA O ENTRA REAL (falta o registo da aplicação).
 */
export interface ProvedorEntra {
  iniciar(): Promise<{ url: string; estado: EstadoLogin }>;
  concluir(urlCallback: URL, estado: EstadoLogin): Promise<{ entraOid: string }>;
}

export interface EstadoLogin {
  verificador: string;
  state: string;
  nonce: string;
}

const emissor = (tenantId: string) => `https://login.microsoftonline.com/${tenantId}/v2.0`;

export function criarProvedorEntra(cfg: ConfigEntra): ProvedorEntra {
  let configuracao: Promise<oidc.Configuration> | null = null;
  const obterConfiguracao = () =>
    (configuracao ??= oidc
      .discovery(new URL(emissor(cfg.tenantId)), cfg.clientId, cfg.clientSecret)
      .catch((e) => {
        configuracao = null;
        throw e;
      }));

  return {
    async iniciar() {
      const c = await obterConfiguracao();
      const estado: EstadoLogin = {
        verificador: oidc.randomPKCECodeVerifier(),
        state: oidc.randomState(),
        nonce: oidc.randomNonce(),
      };
      const url = oidc.buildAuthorizationUrl(c, {
        redirect_uri: cfg.redirectUri,
        scope: 'openid profile email',
        code_challenge: await oidc.calculatePKCECodeChallenge(estado.verificador),
        code_challenge_method: 'S256',
        state: estado.state,
        nonce: estado.nonce,
      });
      return { url: url.href, estado };
    },
    async concluir(urlCallback, estado) {
      const c = await obterConfiguracao();
      const tokens = await oidc.authorizationCodeGrant(c, urlCallback, {
        pkceCodeVerifier: estado.verificador,
        expectedState: estado.state,
        expectedNonce: estado.nonce,
      });
      const claims = tokens.claims();
      const oid = claims?.['oid'];
      if (typeof oid !== 'string' || claims?.['tid'] !== cfg.tenantId) {
        throw new Error('O token do Entra não traz o ID de objeto ou vem de outro tenant.');
      }
      return { entraOid: oid };
    },
  };
}

/** Verifica um token Bearer do Entra ID (a futura app móvel). Devolve o ID de objeto. */
export type VerificadorToken = (token: string) => Promise<{ entraOid: string }>;

export function criarVerificadorToken(
  cfg: Pick<ConfigEntra, 'tenantId' | 'clientId'>,
  chaves: JWTVerifyGetKey = createRemoteJWKSet(
    new URL(`https://login.microsoftonline.com/${cfg.tenantId}/discovery/v2.0/keys`),
  ),
): VerificadorToken {
  return async (token) => {
    const { payload } = await jwtVerify(token, chaves, {
      issuer: emissor(cfg.tenantId),
      audience: cfg.clientId,
      algorithms: ['RS256'],
    });
    if (typeof payload['oid'] !== 'string' || payload['tid'] !== cfg.tenantId) {
      throw new Error('Token sem ID de objeto ou de outro tenant.');
    }
    return { entraOid: payload['oid'] };
  };
}
