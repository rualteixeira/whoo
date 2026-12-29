// Certificações, interesses, idiomas e propostas FICTÍCIOS, só para desenvolvimento e e2e.
// Passam pelos serviços, por isso têm auditoria como os verdadeiros. Nomes de certificações
// inventados: nada aqui vem dos formulários reais.
import { count, inArray } from 'drizzle-orm';
import type pg from 'pg';
import type { Utilizador } from '../acesso/permissoes.ts';
import { proporCompetencias } from '../modulos/catalogo/propostas.ts';
import { infoCompetencias, lerCatalogo, listasPerfil } from '../modulos/catalogo/servico.ts';
import { criarCertificacao, guardarDesenvolvimento } from '../modulos/pessoas/desenvolvimento.ts';
import { oidFicticio } from '../modulos/pessoas/dados-ficticios.ts';
import { emTransacao } from './contexto.ts';
import { certificacao, funcao, pessoa } from './esquema.ts';

function dataDaqui(dias: number): string {
  return new Date(Date.now() + dias * 24 * 3600 * 1000).toISOString().slice(0, 10);
}

/** Carrega uma vez; devolve false se a área já tinha certificações. */
export async function carregarDesenvolvimentoFicticio(pool: pg.Pool, areaId: string): Promise<boolean> {
  const prep = await emTransacao(pool, { areaId }, async (tx) => {
    const [{ n } = { n: 0 }] = await tx.bd.select({ n: count() }).from(certificacao);
    if (n > 0) return null;
    const pessoas = await tx.bd
      .select({ id: pessoa.id, oid: pessoa.entraOid })
      .from(pessoa)
      .where(inArray(pessoa.entraOid, [8, 9, 10, 11, 12, 13, 21].map(oidFicticio)));
    const areas = new Map((await lerCatalogo(tx)).areas.map((a) => [a.nome, a.id]));
    const comp = new Map([...(await infoCompetencias(tx)).values()].map((i) => [i.nome, i.id]));
    const listas = await listasPerfil(tx);
    const funcoes = new Map(
      (await tx.bd.select({ id: funcao.id, nome: funcao.nome }).from(funcao))
        .filter((f) => listas.funcoes.get(f.id)?.ativa)
        .map((f) => [f.nome, f.id]),
    );
    return { pessoas: new Map(pessoas.map((p) => [Number(p.oid.slice(-12)), p])), areas, comp, funcoes };
  });
  if (!prep) return false;
  const obter = <T>(m: Map<string, T>, nome: string) => {
    const x = m.get(nome);
    if (x === undefined) throw new Error(`Dado fictício em falta: ${nome}`);
    return x;
  };
  const quem = (n: number): Utilizador => {
    const p = prep.pessoas.get(n)!;
    return { pessoaId: p.id, areaId, entraOid: p.oid, papeis: [], ehTeamLead: false };
  };
  const area = (nome: string) => obter(prep.areas, nome);

  const ana = quem(8);
  const sofia = quem(9);
  const carla = quem(10);
  const pedro = quem(11);
  const joana = quem(12);
  const rui = quem(13);
  const hugo = quem(21);
  const vazia = { entidade: null, ano: null, validade: null, semValidade: false, identificador: null };

  // RF29: uma de cada situação.
  await criarCertificacao(pool, ana, {
    ...vazia,
    tipo: 'obtida',
    designacao: 'Certificação Fictícia de Testes, nível base',
    entidade: 'Instituto Exemplo',
    ano: 2023,
    semValidade: true,
    identificador: 'EX-0001',
  });
  await criarCertificacao(pool, carla, {
    ...vazia,
    tipo: 'obtida',
    designacao: 'Certificação Fictícia de Cloud',
    entidade: 'Fornecedor Exemplo',
    ano: 2024,
    validade: dataDaqui(45),
  });
  await criarCertificacao(pool, pedro, {
    ...vazia,
    tipo: 'obtida',
    designacao: 'Certificação Fictícia de Agilidade',
    entidade: 'Associação Exemplo',
    ano: 2021,
    validade: dataDaqui(-20),
  });
  await criarCertificacao(pool, pedro, {
    ...vazia,
    tipo: 'obtida',
    designacao: 'Certificação Fictícia de Automação',
    ano: 2022,
  });
  await criarCertificacao(pool, joana, {
    ...vazia,
    tipo: 'em_preparacao',
    designacao: 'Certificação Fictícia de Testes, nível avançado',
    entidade: 'Instituto Exemplo',
    ano: 2027,
  });
  await criarCertificacao(pool, sofia, {
    ...vazia,
    tipo: 'interesse',
    designacao: 'Certificação Fictícia de IA',
  });

  // RF30: quem pode ensinar e o que se quer desenvolver.
  const interesse = (nome: string, o: { dev?: boolean; prio?: boolean; partilha?: boolean }) => ({
    areaCompetenciaId: area(nome),
    querDesenvolver: !!o.dev,
    prioritario: !!o.prio,
    podePartilhar: !!o.partilha,
  });
  await guardarDesenvolvimento(pool, ana, {
    interesses: [
      interesse('Automação de Testes', { partilha: true }),
      interesse('Inteligência Artificial e Machine Learning', { dev: true, prio: true }),
    ],
    funcoesFuturasIds: [obter(prep.funcoes, 'Test Lead')],
    idiomas: [{ competenciaId: obter(prep.comp, 'Inglês'), materna: false, usoProfissional: true }],
  });
  await guardarDesenvolvimento(pool, rui, {
    interesses: [
      interesse('API e Integração', { partilha: true }),
      interesse('Automação de Testes', { partilha: true, dev: true }),
    ],
    funcoesFuturasIds: [],
    idiomas: [],
  });
  await guardarDesenvolvimento(pool, sofia, {
    interesses: [interesse('Automação de Testes', { dev: true, prio: true })],
    funcoesFuturasIds: [obter(prep.funcoes, 'Automation Developer')],
    idiomas: [],
  });
  await guardarDesenvolvimento(pool, hugo, {
    interesses: [interesse('CI/CD e DevOps', { partilha: true })],
    funcoesFuturasIds: [],
    idiomas: [],
  });

  // RF25: a mesma ferramenta proposta por duas pessoas, e uma que já existe no catálogo.
  await proporCompetencias(pool, ana, {
    areaCompetenciaId: area('Automação de Testes'),
    campo: 'outras_ferramentas',
    texto: 'Ferramenta Fictícia de Carga, Gravador Exemplo',
  });
  await proporCompetencias(pool, pedro, {
    areaCompetenciaId: area('Automação de Testes'),
    campo: 'outras_ferramentas',
    texto: 'ferramenta fictícia de carga; Postman',
  });
  await proporCompetencias(pool, carla, {
    areaCompetenciaId: null,
    campo: 'outros_conhecimentos',
    texto: 'Acessibilidade em aplicações móveis',
  });
  return true;
}
