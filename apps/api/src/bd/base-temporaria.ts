import { randomBytes } from 'node:crypto';
import { aplicarMigracoes } from './migrador.ts';
import { comCredenciais, prepararServidor, removerBaseDeDados, trocarBaseDeDados } from './preparacao.ts';

export interface BaseTemporaria {
  nome: string;
  urlApi: string;
  urlMigrador: string;
  utilizadorApi: string;
  logins: string[];
  destruir(): Promise<void>;
}

/**
 * Cria uma base de dados temporária, com utilizadores próprios e todas as migrações, a partir
 * de TEST_DATABASE_URL (superutilizador de um servidor de teste). Cada execução usa nomes
 * aleatórios, para vários tickets poderem correr testes ao mesmo tempo.
 */
export async function criarBaseTemporaria(
  urlAdmin = process.env['TEST_DATABASE_URL'],
): Promise<BaseTemporaria> {
  if (!urlAdmin) throw new Error('Falta TEST_DATABASE_URL (ver .env.example).');
  const sufixo = randomBytes(5).toString('hex');
  const nome = `whoo_teste_${sufixo}`;
  const migrador = { nome: `whoo_mig_${sufixo}`, senha: randomBytes(18).toString('base64url') };
  const api = { nome: `whoo_api_${sufixo}`, senha: randomBytes(18).toString('base64url') };
  await prepararServidor({ urlAdmin, nomeBd: nome, migrador, api });
  const naBase = trocarBaseDeDados(urlAdmin, nome);
  const urlMigrador = comCredenciais(naBase, migrador.nome, migrador.senha);
  const urlApi = comCredenciais(naBase, api.nome, api.senha);
  try {
    await aplicarMigracoes(urlMigrador);
  } catch (e) {
    await removerBaseDeDados(urlAdmin, nome, [migrador.nome, api.nome]);
    throw e;
  }
  return {
    nome,
    urlApi,
    urlMigrador,
    utilizadorApi: api.nome,
    logins: [migrador.nome, api.nome],
    destruir: () => removerBaseDeDados(urlAdmin, nome, [migrador.nome, api.nome]),
  };
}
