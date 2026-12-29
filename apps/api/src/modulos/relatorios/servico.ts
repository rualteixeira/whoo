// Relatórios (RF19 nesta fase). Só leem; usam os cálculos do módulo de avaliações.
import type { EstadoPerfil, LinhaAtraso, RelatorioAtraso } from '@whoo/contracts';
import type pg from 'pg';
import { exigir, pode, type Utilizador } from '../../acesso/permissoes.ts';
import { emTransacao } from '../../bd/contexto.ts';
import { atuaisDePessoas } from '../avaliacoes/servico.ts';
import { infoCompetencias } from '../catalogo/servico.ts';
import { limiteFrescura } from '../notificacoes/servico.ts';
import { chefiaDe, lerHierarquia } from '../pessoas/hierarquia.ts';
import { limiarFrescuraMeses } from '../pessoas/servico.ts';

const ORDEM: Record<EstadoPerfil, number> = { em_atraso: 0, sem_respostas: 1, em_dia: 2 };

/**
 * RF19 e D-13: quem tem o perfil em atraso. A chefia vê a sua cadeia; o admin vê a área.
 * Mostra só contagens e datas, nunca níveis, e não serve para avaliação de desempenho.
 */
export function perfisEmAtraso(pool: pg.Pool, u: Utilizador, agora = new Date()): Promise<RelatorioAtraso> {
  exigir(pode.verPerfisEmAtraso(u), 'Só as chefias e o admin veem os perfis em atraso.');
  return emTransacao(pool, { areaId: u.areaId, entraOid: u.entraOid }, async (tx) => {
    const limiar = await limiarFrescuraMeses(tx);
    const limite = limiteFrescura(limiar, agora);
    const h = await lerHierarquia(tx);
    const info = await infoCompetencias(tx);
    const ambito = pode.perfisEmAtrasoDaArea(u) ? 'area' : 'equipa';
    const abaixo = ambito === 'area' ? null : h.abaixo(u.pessoaId);
    const pessoas = h.pessoas.filter((p) => p.ativa && p.id !== u.pessoaId && (!abaixo || abaixo.has(p.id)));
    const atuais = await atuaisDePessoas(
      tx,
      pessoas.map((p) => p.id),
      info,
    );

    const linhas: LinhaAtraso[] = pessoas.map((p) => {
      const a = [...(atuais.get(p.id)?.values() ?? [])].filter(
        (x) => info.get(x.canonicaId)?.estado === 'ativa',
      );
      const desatualizadas = a.filter((x) => x.em < limite).length;
      const ultima = a.length ? new Date(Math.max(...a.map((x) => x.em.getTime()))) : null;
      const estado: EstadoPerfil = !a.length ? 'sem_respostas' : desatualizadas ? 'em_atraso' : 'em_dia';
      return {
        pessoa: { pessoaId: p.id, nome: p.nome },
        chefia: chefiaDe(h, p)?.nome ?? null,
        respondidas: a.length,
        desatualizadas,
        ultimaRevisao: ultima ? ultima.toISOString() : null,
        estado,
      };
    });
    linhas.sort(
      (x, y) =>
        ORDEM[x.estado] - ORDEM[y.estado] ||
        y.desatualizadas - x.desatualizadas ||
        x.pessoa.nome.localeCompare(y.pessoa.nome, 'pt-PT'),
    );
    return { ambito, limiarFrescuraMeses: limiar, pessoas: linhas };
  });
}
