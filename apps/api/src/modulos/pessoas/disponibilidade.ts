import type { Disponibilidade, GuardarDisponibilidadePedido } from '@whoo/contracts';
import { inArray } from 'drizzle-orm';
import type pg from 'pg';
import { exigir, pode, type Utilizador } from '../../acesso/permissoes.ts';
import { emTransacao, type Transacao } from '../../bd/contexto.ts';
import { disponibilidade } from '../../bd/esquema.ts';
import { erros } from '../../erros.ts';
import { autorDe, registarAuditoria } from '../auditoria/servico.ts';
import { alvoPessoa } from './hierarquia.ts';

/**
 * D-03: a disponibilidade é declarada na app. Fica atrás destas funções para, mais tarde,
 * poder vir de uma ferramenta de planeamento sem mudar a pesquisa.
 */
export async function lerDisponibilidades(
  tx: Transacao,
  pessoaIds?: readonly string[],
): Promise<Map<string, Disponibilidade>> {
  const q = tx.bd.select().from(disponibilidade);
  const linhas = pessoaIds ? await q.where(inArray(disponibilidade.pessoaId, [...pessoaIds])) : await q;
  return new Map(
    linhas.map((l) => [
      l.pessoaId,
      {
        estado: l.estado,
        data: l.data,
        nota: l.nota,
        atualizadaEm: l.atualizadaEm.toISOString(),
        atualizadaPeloProprio: l.atualizadaPor === l.pessoaId,
      },
    ]),
  );
}

/** Está livre até esta data (inclusive)? Sem declaração não está: não se presume (regra 4). */
export function disponivelAte(d: Disponibilidade | undefined, ate: string): boolean {
  if (!d) return false;
  if (d.estado === 'disponivel') return d.data === null || d.data <= ate;
  if (d.estado === 'em_projeto') return d.data !== null && d.data <= ate;
  return false;
}

export function guardarDisponibilidade(
  pool: pg.Pool,
  u: Utilizador,
  pessoaId: string,
  d: GuardarDisponibilidadePedido,
): Promise<void> {
  return emTransacao(pool, { areaId: u.areaId, entraOid: u.entraOid }, async (tx) => {
    const alvo = await alvoPessoa(tx, pessoaId);
    if (!alvo) throw erros.naoEncontrado('Pessoa não encontrada.');
    exigir(
      pode.alterarDisponibilidade(u, alvo),
      'Só a própria pessoa ou um gestor de recursos muda a disponibilidade.',
    );
    const antes = (await lerDisponibilidades(tx, [pessoaId])).get(pessoaId) ?? null;
    const valores = { estado: d.estado, data: d.data, nota: d.nota || null, atualizadaPor: u.pessoaId };
    await tx.bd
      .insert(disponibilidade)
      .values({ areaId: u.areaId, pessoaId, ...valores, atualizadaEm: new Date() })
      .onConflictDoUpdate({
        target: disponibilidade.pessoaId,
        set: { ...valores, atualizadaEm: new Date() },
      });
    await registarAuditoria(tx, {
      areaId: u.areaId,
      entidade: 'pessoa',
      entidadeId: pessoaId,
      acao: 'disponibilidade.alterada',
      autor: autorDe(u),
      antes: antes ? { estado: antes.estado, data: antes.data } : null,
      depois: { estado: d.estado, data: d.data },
    });
  });
}
