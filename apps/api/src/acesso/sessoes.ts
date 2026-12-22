import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt } from 'drizzle-orm';
import type pg from 'pg';
import { emTransacao } from '../bd/contexto.ts';
import { sessao } from '../bd/esquema.ts';
import { erros } from '../erros.ts';
import {
  carregarUtilizador,
  garantirAdminInicial,
  obterPessoaPorEntraOid,
  type UtilizadorCompleto,
} from '../modulos/pessoas/servico.ts';

export const COOKIE_SESSAO = 'whoo_sessao';
export const DURACAO_SESSAO_MS = 10 * 60 * 60 * 1000;

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export interface SessaoCriada {
  token: string;
  expiraEm: Date;
  utilizador: UtilizadorCompleto;
}

/**
 * Entrada de alguém já autenticado pelo Entra ID (ou pelo login simulado em desenvolvimento).
 * Só entra quem existe numa área e está ativo; não há contas locais.
 */
export async function abrirSessao(
  pool: pg.Pool,
  entraOid: string,
  origem: 'entra' | 'simulado',
  adminInicialOid: string | null,
): Promise<SessaoCriada> {
  const token = randomBytes(32).toString('base64url');
  const expiraEm = new Date(Date.now() + DURACAO_SESSAO_MS);
  return emTransacao(pool, { entraOid }, async (tx) => {
    const p = await obterPessoaPorEntraOid(tx, entraOid);
    if (!p || p.estado !== 'ativo') {
      throw erros.semPermissao('A tua conta não pertence a nenhuma área do Whoo, ou está inativa.');
    }
    await tx.definirArea(p.areaId);
    await garantirAdminInicial(tx, p, adminInicialOid);
    await tx.bd
      .insert(sessao)
      .values({ idHash: hashToken(token), areaId: p.areaId, pessoaId: p.id, origem, expiraEm });
    const utilizador = await carregarUtilizador(tx, p.id);
    if (!utilizador) throw erros.semPermissao();
    return { token, expiraEm, utilizador };
  });
}

export async function utilizadorDaSessao(pool: pg.Pool, token: string): Promise<UtilizadorCompleto | null> {
  const idHash = hashToken(token);
  return emTransacao(pool, { sessaoHash: idHash }, async (tx) => {
    const [s] = await tx.bd
      .select({ areaId: sessao.areaId, pessoaId: sessao.pessoaId })
      .from(sessao)
      .where(and(eq(sessao.idHash, idHash), gt(sessao.expiraEm, new Date())));
    if (!s) return null;
    await tx.definirArea(s.areaId);
    return carregarUtilizador(tx, s.pessoaId);
  });
}

export async function utilizadorDoEntraOid(
  pool: pg.Pool,
  entraOid: string,
): Promise<UtilizadorCompleto | null> {
  return emTransacao(pool, { entraOid }, async (tx) => {
    const p = await obterPessoaPorEntraOid(tx, entraOid);
    if (!p || p.estado !== 'ativo') return null;
    await tx.definirArea(p.areaId);
    return carregarUtilizador(tx, p.id);
  });
}

export async function fecharSessao(pool: pg.Pool, token: string): Promise<void> {
  const idHash = hashToken(token);
  await emTransacao(pool, { sessaoHash: idHash }, (tx) =>
    tx.bd.delete(sessao).where(eq(sessao.idHash, idHash)),
  );
}
