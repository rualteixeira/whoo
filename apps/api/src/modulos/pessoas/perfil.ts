import type { GuardarPerfilPedido, Perfil } from '@whoo/contracts';
import { asc, eq } from 'drizzle-orm';
import type pg from 'pg';
import type { Utilizador } from '../../acesso/permissoes.ts';
import { emTransacao, type Transacao } from '../../bd/contexto.ts';
import { perfil, perfilEspecialidade, perfilFuncaoAnterior } from '../../bd/esquema.ts';
import { erros } from '../../erros.ts';
import { autorDe, registarAuditoria } from '../auditoria/servico.ts';
import { listasPerfil } from '../catalogo/servico.ts';

const contexto = (u: Utilizador) => ({ areaId: u.areaId, entraOid: u.entraOid });

async function lerPerfil(tx: Transacao, pessoaId: string): Promise<Perfil> {
  const [p] = await tx.bd.select().from(perfil).where(eq(perfil.pessoaId, pessoaId));
  const especialidades = await tx.bd
    .select({ especialidadeId: perfilEspecialidade.especialidadeId, anos: perfilEspecialidade.anos })
    .from(perfilEspecialidade)
    .where(eq(perfilEspecialidade.pessoaId, pessoaId))
    .orderBy(asc(perfilEspecialidade.especialidadeId));
  const anteriores = await tx.bd
    .select({ id: perfilFuncaoAnterior.funcaoId })
    .from(perfilFuncaoAnterior)
    .where(eq(perfilFuncaoAnterior.pessoaId, pessoaId))
    .orderBy(asc(perfilFuncaoAnterior.funcaoId));
  return {
    funcaoAtualId: p?.funcaoAtualId ?? null,
    anosTi: p?.anosTi ?? null,
    especialidades,
    funcoesAnterioresIds: anteriores.map((a) => a.id),
    atualizadoEm: p ? p.atualizadoEm.toISOString() : null,
  };
}

/** RF01: cada pessoa vê a sua caracterização. */
export function obterMeuPerfil(pool: pg.Pool, u: Utilizador): Promise<Perfil> {
  return emTransacao(pool, contexto(u), (tx) => lerPerfil(tx, u.pessoaId));
}

/** RF01: cada pessoa edita a sua caracterização. A alteração fica na auditoria (regra 11). */
export function guardarMeuPerfil(pool: pg.Pool, u: Utilizador, d: GuardarPerfilPedido): Promise<Perfil> {
  return emTransacao(pool, contexto(u), async (tx) => {
    const listas = await listasPerfil(tx);
    if (d.funcaoAtualId !== null) {
      const f = listas.funcoes.get(d.funcaoAtualId);
      if (!f?.ativa || !f.podeSerAtual) throw erros.pedidoInvalido('Função atual desconhecida.');
    }
    for (const id of d.funcoesAnterioresIds)
      if (!listas.funcoes.get(id)?.ativa) throw erros.pedidoInvalido('Função anterior desconhecida.');
    for (const e of d.especialidades)
      if (!listas.especialidades.get(e.especialidadeId)?.ativa)
        throw erros.pedidoInvalido('Especialidade desconhecida.');

    const antes = await lerPerfil(tx, u.pessoaId);
    const agora = new Date();
    await tx.bd
      .insert(perfil)
      .values({
        areaId: u.areaId,
        pessoaId: u.pessoaId,
        funcaoAtualId: d.funcaoAtualId,
        anosTi: d.anosTi,
        atualizadoEm: agora,
      })
      .onConflictDoUpdate({
        target: perfil.pessoaId,
        set: { funcaoAtualId: d.funcaoAtualId, anosTi: d.anosTi, atualizadoEm: agora },
      });
    await tx.bd.delete(perfilEspecialidade).where(eq(perfilEspecialidade.pessoaId, u.pessoaId));
    if (d.especialidades.length)
      await tx.bd
        .insert(perfilEspecialidade)
        .values(d.especialidades.map((e) => ({ areaId: u.areaId, pessoaId: u.pessoaId, ...e })));
    await tx.bd.delete(perfilFuncaoAnterior).where(eq(perfilFuncaoAnterior.pessoaId, u.pessoaId));
    if (d.funcoesAnterioresIds.length)
      await tx.bd
        .insert(perfilFuncaoAnterior)
        .values(
          d.funcoesAnterioresIds.map((funcaoId) => ({ areaId: u.areaId, pessoaId: u.pessoaId, funcaoId })),
        );

    const { atualizadoEm: _a, ...antesSemData } = antes;
    await registarAuditoria(tx, {
      areaId: u.areaId,
      entidade: 'perfil',
      entidadeId: u.pessoaId,
      acao: 'caracterizacao.alterada',
      autor: autorDe(u),
      antes: antes.atualizadoEm ? antesSemData : null,
      depois: { ...d },
    });
    return lerPerfil(tx, u.pessoaId);
  });
}
