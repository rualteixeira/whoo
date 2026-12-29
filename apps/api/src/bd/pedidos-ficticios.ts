// Pedidos de recursos FICTÍCIOS, só para desenvolvimento e e2e. Passam pelos serviços do
// módulo de pedidos, por isso têm histórico e auditoria como os verdadeiros.
import { count, inArray } from 'drizzle-orm';
import type pg from 'pg';
import type { Utilizador } from '../acesso/permissoes.ts';
import { infoCompetencias } from '../modulos/catalogo/servico.ts';
import {
  criarPedido,
  decidir,
  fecharSemSatisfacao,
  obterPedido,
  propor,
} from '../modulos/pedidos/servico.ts';
import { oidFicticio } from '../modulos/pessoas/dados-ficticios.ts';
import { emTransacao } from './contexto.ts';
import { pedido, pessoa } from './esquema.ts';

const nivel = (n: number) => ({ tipo: 'nivel' as const, nivel: n });

function dataDaqui(dias: number): string {
  return new Date(Date.now() + dias * 24 * 3600 * 1000).toISOString().slice(0, 10);
}

/** Carrega uma vez; devolve false se a área já tinha pedidos. */
export async function carregarPedidosFicticios(pool: pg.Pool, areaId: string): Promise<boolean> {
  const prep = await emTransacao(pool, { areaId }, async (tx) => {
    const [{ n } = { n: 0 }] = await tx.bd.select({ n: count() }).from(pedido);
    if (n > 0) return null;
    const oids = [2, 3, 8, 9, 10, 21, 22, 23].map(oidFicticio);
    const pessoas = await tx.bd
      .select({ id: pessoa.id, oid: pessoa.entraOid })
      .from(pessoa)
      .where(inArray(pessoa.entraOid, oids));
    const porNumero = new Map(pessoas.map((p) => [Number(p.oid.slice(-12)), p]));
    const comp = new Map([...(await infoCompetencias(tx)).values()].map((i) => [i.nome, i.id]));
    return { porNumero, comp };
  });
  if (!prep) return false;
  const { porNumero, comp } = prep;
  const id = (n: number) => porNumero.get(n)!.id;
  const c = (nome: string) => {
    const x = comp.get(nome);
    if (!x) throw new Error(`Competência fictícia em falta: ${nome}`);
    return x;
  };
  const quem = (n: number, papel: 'requisitante' | 'gestor_recursos'): Utilizador => ({
    pessoaId: id(n),
    areaId,
    entraOid: porNumero.get(n)!.oid,
    papeis: [papel],
    ehTeamLead: false,
  });
  const jorge = quem(2, 'requisitante');
  const luisa = quem(3, 'gestor_recursos');
  const atribuicoes = async (pid: string) => (await obterPedido(pool, luisa, pid)).atribuicoes;

  // Aberto, sem candidatos.
  await criarPedido(pool, jorge, {
    cliente: 'Banco Fictício',
    oportunidade: 'Regressão do homebanking',
    descricao: 'Automatizar a regressão antes da próxima versão.',
    condicoes: [{ alternativas: [{ competenciaId: c('Playwright'), minimo: nivel(3) }] }],
    quantidade: 2,
    dataInicio: dataDaqui(30),
    duracaoMeses: 6,
  });

  // Em avaliação: dois propostos, um aceite.
  const api = await criarPedido(pool, jorge, {
    cliente: 'Seguradora Exemplo',
    oportunidade: 'Testes de API',
    descricao: null,
    condicoes: [
      {
        alternativas: [
          { competenciaId: c('Postman'), minimo: nivel(2) },
          { competenciaId: c('REST Assured'), minimo: nivel(2) },
        ],
      },
      { alternativas: [{ competenciaId: c('Inglês'), minimo: { tipo: 'cefr', cefr: 'B2' } }] },
    ],
    quantidade: 1,
    dataInicio: dataDaqui(14),
    duracaoMeses: 3,
  });
  await propor(pool, jorge, api.id, id(9));
  await propor(pool, luisa, api.id, id(21));
  await decidir(pool, luisa, api.id, (await atribuicoes(api.id))[0]!.id, 'aceite');

  // Satisfeito: uma vaga, atribuída.
  const web = await criarPedido(pool, luisa, {
    cliente: 'Operadora Fictícia',
    oportunidade: null,
    descricao: null,
    condicoes: [
      {
        alternativas: [
          { competenciaId: c('Selenium'), minimo: nivel(2) },
          { competenciaId: c('Cypress'), minimo: nivel(2) },
        ],
      },
    ],
    quantidade: 1,
    dataInicio: dataDaqui(-20),
    duracaoMeses: 12,
  });
  await propor(pool, luisa, web.id, id(10));
  await propor(pool, luisa, web.id, id(22));
  const [carla, outra] = await atribuicoes(web.id);
  await decidir(pool, luisa, web.id, outra!.id, 'rejeitado');
  await decidir(pool, luisa, web.id, carla!.id, 'atribuido');

  // Fechado sem satisfação, com motivo.
  const fechado = await criarPedido(pool, jorge, {
    cliente: null,
    oportunidade: 'Migração de testes manuais',
    descricao: null,
    condicoes: [{ alternativas: [{ competenciaId: c('Selenium'), minimo: nivel(3) }] }],
    quantidade: 3,
    dataInicio: dataDaqui(-10),
    duracaoMeses: 4,
  });
  await propor(pool, jorge, fechado.id, id(23));
  await fecharSemSatisfacao(pool, luisa, fechado.id, 'O cliente adiou o projeto.');
  return true;
}
