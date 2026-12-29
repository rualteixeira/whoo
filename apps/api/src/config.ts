import { z } from 'zod';

export type Ambiente = 'development' | 'test' | 'production';

export interface ConfigEntra {
  tenantId: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export interface Config {
  ambiente: Ambiente;
  porta: number;
  urlBd: string;
  urlWeb: string;
  segredoCookies: string;
  cookiesSeguros: boolean;
  /** Só pode ser true em development ou test. */
  loginSimulado: boolean;
  diretorio: 'simulado' | 'graph';
  entra: ConfigEntra | null;
  adminInicialOid: string | null;
  tarefasLigadas: boolean;
  /** Teams e email: simulado só em development ou test; desligado deixa-as pendentes. */
  notificacoes: 'simulado' | 'desligado';
  /** D-50: a pasta da web compilada, servida pela própria API (produção). Null: não serve a web. */
  pastaWeb?: string | null;
}

export class ErroConfiguracao extends Error {
  override name = 'ErroConfiguracao';
}

/**
 * Lê a configuração do ambiente. Um NODE_ENV desconhecido ou em falta conta como produção,
 * para que nada simulado arranque por engano num servidor real.
 */
export function lerConfig(env: Record<string, string | undefined> = process.env): Config {
  const ambiente: Ambiente =
    env['NODE_ENV'] === 'development' || env['NODE_ENV'] === 'test' ? env['NODE_ENV'] : 'production';
  const producao = ambiente === 'production';

  const loginSimulado = env['WHOO_LOGIN_SIMULADO'] === '1';
  if (loginSimulado && producao) {
    throw new ErroConfiguracao(
      'O login simulado só funciona com NODE_ENV=development ou test. Retira WHOO_LOGIN_SIMULADO.',
    );
  }

  const diretorio = env['WHOO_DIRETORIO'] === 'graph' ? 'graph' : env['WHOO_DIRETORIO'] ? 'simulado' : null;
  if (diretorio === 'simulado' && producao) {
    throw new ErroConfiguracao('O diretório simulado de pessoas não pode ser usado em produção.');
  }

  const notificacoes = env['WHOO_NOTIFICACOES'] ?? (producao ? 'desligado' : 'simulado');
  if (notificacoes !== 'simulado' && notificacoes !== 'desligado') {
    throw new ErroConfiguracao('WHOO_NOTIFICACOES tem de ser "simulado" ou "desligado".');
  }
  if (notificacoes === 'simulado' && producao) {
    throw new ErroConfiguracao('As notificações simuladas não podem ser usadas em produção.');
  }

  const entraCampos = {
    tenantId: env['ENTRA_TENANT_ID'],
    clientId: env['ENTRA_CLIENT_ID'],
    clientSecret: env['ENTRA_CLIENT_SECRET'],
    redirectUri: env['ENTRA_REDIRECT_URI'],
  };
  const entraPreenchido = Object.values(entraCampos).every((v) => v && v.length > 0);
  if (producao && !entraPreenchido) {
    throw new ErroConfiguracao('Em produção é obrigatório configurar o Entra ID (ENTRA_*).');
  }

  const segredoCookies = env['WHOO_SEGREDO_COOKIES'] ?? '';
  if (segredoCookies.length < 32) {
    throw new ErroConfiguracao('WHOO_SEGREDO_COOKIES tem de ter pelo menos 32 caracteres.');
  }

  const urlBd = env['DATABASE_URL'];
  if (!urlBd) throw new ErroConfiguracao('Falta DATABASE_URL.');

  const adminInicial = env['WHOO_ADMIN_INICIAL_OID'] || null;
  if (adminInicial && !z.uuid().safeParse(adminInicial).success) {
    throw new ErroConfiguracao('WHOO_ADMIN_INICIAL_OID tem de ser um ID de objeto do Entra (UUID).');
  }

  return {
    ambiente,
    porta: Number(env['WHOO_PORTA'] ?? 3000),
    urlBd,
    urlWeb: env['WHOO_URL_WEB'] ?? 'http://localhost:5173',
    segredoCookies,
    cookiesSeguros: producao,
    loginSimulado,
    diretorio: diretorio ?? (producao ? 'graph' : 'simulado'),
    entra: entraPreenchido ? (entraCampos as ConfigEntra) : null,
    adminInicialOid: adminInicial,
    tarefasLigadas: env['WHOO_TAREFAS'] !== '0',
    notificacoes,
    pastaWeb: env['WHOO_PASTA_WEB'] || null,
  };
}
