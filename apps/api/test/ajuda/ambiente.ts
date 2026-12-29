import type { FastifyInstance } from 'fastify';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK } from 'jose';
import type pg from 'pg';
import { criarVerificadorToken } from '../../src/acesso/entra.ts';
import { criarArea } from '../../src/bd/areas.ts';
import { criarBaseTemporaria, type BaseTemporaria } from '../../src/bd/base-temporaria.ts';
import { criarPool } from '../../src/bd/contexto.ts';
import { lerConfig } from '../../src/config.ts';
import {
  AREA_FICTICIA,
  ORGANIZACAO_FICTICIA,
  RESPONSAVEL_FICTICIO,
  oidFicticio,
} from '../../src/modulos/pessoas/dados-ficticios.ts';
import { carregarCatalogoFicticio } from '../../src/modulos/catalogo/dados-ficticios.ts';
import { criarCanalSimulado } from '../../src/modulos/notificacoes/canal.ts';
import { criarDiretorioSimulado } from '../../src/modulos/pessoas/diretorio-simulado.ts';
import type { PessoaDiretorio } from '../../src/modulos/pessoas/diretorio.ts';
import { atribuirPapeisPeloSistema, sincronizarArea } from '../../src/modulos/pessoas/servico.ts';
import { construirServidor } from '../../src/servidor.ts';

export { oidFicticio };

/** Segunda área fictícia, para provar o isolamento. */
export const AREA_B = {
  id: '9a1d2c3b-4e5f-4a6b-8c7d-0e1f2a3b4c5d',
  codigo: 'OUTRA',
  nome: 'Área B de exemplo',
};
export const ORGANIZACAO_B: PessoaDiretorio[] = [
  {
    entraOid: oidFicticio(201),
    nome: 'Bia Exemplo',
    email: 'bia@exemplo.invalid',
    cargo: 'Manager',
    chefiaEntraOid: oidFicticio(90),
    ativo: true,
  },
  {
    entraOid: oidFicticio(202),
    nome: 'Beto Exemplo',
    email: 'beto@exemplo.invalid',
    cargo: 'Quality Engineer',
    chefiaEntraOid: oidFicticio(201),
    ativo: true,
  },
];

export const OID = {
  admin: oidFicticio(1), // Teresa, gestor_competencias
  requisitante: oidFicticio(2), // Jorge
  teamLead: oidFicticio(4), // Paula
  colaborador: oidFicticio(8), // Ana
  inativo: oidFicticio(31),
  foraDaArea: oidFicticio(92),
  adminB: oidFicticio(201),
  colaboradorB: oidFicticio(202),
};

export const TENANT = '11111111-2222-4333-8444-555555555555';
export const CLIENTE = '66666666-7777-4888-8999-aaaaaaaaaaaa';

export interface Ambiente {
  base: BaseTemporaria;
  pool: pg.Pool;
  organizacao: PessoaDiretorio[];
  criarApp(env?: Record<string, string>): Promise<FastifyInstance>;
  /** Login simulado; devolve o cabeçalho Cookie. */
  entrar(app: FastifyInstance, entraOid: string): Promise<string>;
  /** Token Bearer assinado por uma chave local que faz de Entra ID. */
  token(entraOid: string, opcoes?: { tenant?: string; audiencia?: string }): Promise<string>;
  fechar(): Promise<void>;
}

export async function criarAmbiente(): Promise<Ambiente> {
  const base = await criarBaseTemporaria();
  const pool = criarPool(base.urlApi);
  const organizacao = [...ORGANIZACAO_FICTICIA, ...ORGANIZACAO_B];
  const diretorio = criarDiretorioSimulado(organizacao);

  await criarArea(base.urlMigrador, { ...AREA_FICTICIA, responsavelEntraOid: RESPONSAVEL_FICTICIO });
  await criarArea(base.urlMigrador, { ...AREA_B, responsavelEntraOid: OID.adminB });
  await sincronizarArea(pool, diretorio, AREA_FICTICIA.id);
  await sincronizarArea(pool, diretorio, AREA_B.id);
  await atribuirPapeisPeloSistema(
    pool,
    AREA_FICTICIA.id,
    new Map(ORGANIZACAO_FICTICIA.filter((p) => p.papeis.length).map((p) => [p.entraOid, p.papeis])),
  );
  await atribuirPapeisPeloSistema(pool, AREA_B.id, new Map([[OID.adminB, ['gestor_competencias' as const]]]));
  await carregarCatalogoFicticio(pool, AREA_FICTICIA.id);
  await carregarCatalogoFicticio(pool, AREA_B.id);

  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const jwk: JWK = { ...(await exportJWK(publicKey)), kid: 'teste', alg: 'RS256', use: 'sig' };
  const verificadorToken = criarVerificadorToken(
    { tenantId: TENANT, clientId: CLIENTE },
    createLocalJWKSet({ keys: [jwk] }),
  );

  const apps: FastifyInstance[] = [];
  return {
    base,
    pool,
    organizacao,
    async criarApp(env = {}) {
      const config = lerConfig({
        NODE_ENV: 'test',
        DATABASE_URL: base.urlApi,
        WHOO_SEGREDO_COOKIES: 'segredo-de-teste-com-mais-de-32-caracteres',
        WHOO_LOGIN_SIMULADO: '1',
        WHOO_DIRETORIO: 'simulado',
        WHOO_TAREFAS: '0',
        ...env,
      });
      const app = await construirServidor({
        config,
        pool,
        diretorio,
        provedorEntra: null,
        verificadorToken,
        canal: criarCanalSimulado(),
        logs: false,
      });
      apps.push(app);
      return app;
    },
    async entrar(app, entraOid) {
      const r = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/simulado',
        headers: { 'x-whoo-pedido': '1' },
        payload: { entraOid },
      });
      if (r.statusCode !== 200) throw new Error(`Login simulado falhou: ${r.statusCode} ${r.body}`);
      const c = r.cookies.find((k) => k.name === 'whoo_sessao');
      return `whoo_sessao=${c!.value}`;
    },
    async token(entraOid, o = {}) {
      return new SignJWT({ oid: entraOid, tid: o.tenant ?? TENANT })
        .setProtectedHeader({ alg: 'RS256', kid: 'teste' })
        .setIssuer(`https://login.microsoftonline.com/${o.tenant ?? TENANT}/v2.0`)
        .setAudience(o.audiencia ?? CLIENTE)
        .setIssuedAt()
        .setExpirationTime('10m')
        .sign(privateKey);
    },
    async fechar() {
      for (const a of apps) await a.close();
      await pool.end();
      await base.destruir();
    },
  };
}
