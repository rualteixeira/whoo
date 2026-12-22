import type { ListaAuditoria } from '@whoo/contracts';
import { desc } from 'drizzle-orm';
import type pg from 'pg';
import { emTransacao, type Transacao } from '../../bd/contexto.ts';
import { auditoria } from '../../bd/esquema.ts';
import { exigir, pode, type Utilizador } from '../../acesso/permissoes.ts';

export type Autor = { tipo: 'pessoa'; pessoaId: string } | { tipo: 'sistema' };

export const autorDe = (u: Utilizador): Autor => ({ tipo: 'pessoa', pessoaId: u.pessoaId });
export const SISTEMA: Autor = { tipo: 'sistema' };

export interface Alteracao {
  areaId: string;
  entidade: string;
  entidadeId: string;
  acao: string;
  autor: Autor;
  antes?: Record<string, unknown> | null;
  depois?: Record<string, unknown> | null;
}

/**
 * Regista uma alteração. Tem de ser chamada com a MESMA transação da alteração (regra 11):
 * se uma falhar, a outra também não fica.
 */
export async function registarAuditoria(tx: Transacao, a: Alteracao): Promise<void> {
  await tx.bd.insert(auditoria).values({
    areaId: a.areaId,
    entidade: a.entidade,
    entidadeId: a.entidadeId,
    acao: a.acao,
    autorTipo: a.autor.tipo,
    autorPessoaId: a.autor.tipo === 'pessoa' ? a.autor.pessoaId : null,
    antes: a.antes ?? null,
    depois: a.depois ?? null,
  });
}

export async function listarAuditoria(pool: pg.Pool, u: Utilizador, limite = 200): Promise<ListaAuditoria> {
  exigir(pode.verAuditoria(u));
  return emTransacao(pool, { areaId: u.areaId, entraOid: u.entraOid }, async (tx) => {
    const linhas = await tx.bd.select().from(auditoria).orderBy(desc(auditoria.em)).limit(limite);
    return {
      registos: linhas.map((l) => ({
        id: l.id,
        entidade: l.entidade,
        entidadeId: l.entidadeId,
        acao: l.acao,
        autorTipo: l.autorTipo,
        autorPessoaId: l.autorPessoaId,
        em: l.em.toISOString(),
      })),
    };
  });
}
