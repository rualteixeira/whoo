// Pesquisa e ficha do colaborador (RF07 a RF10, RF32). Este módulo só lê: pode ler as tabelas
// dos outros módulos, mas os cálculos de valor atual e de validação são os do módulo de
// avaliações, para haver uma só regra.
import {
  margem,
  type CompetenciaResultado,
  type Ficha,
  type PesquisaNormalizada,
  type PessoaResultado,
  type ResultadoPesquisa,
} from '@whoo/contracts';
import { and, asc, inArray, max, ne } from 'drizzle-orm';
import type pg from 'pg';
import { exigir, pode, type Utilizador } from '../../acesso/permissoes.ts';
import { emTransacao, type Transacao } from '../../bd/contexto.ts';
import {
  avaliacao,
  especialidade,
  funcao,
  perfil,
  perfilEspecialidade,
  perfilFuncaoAnterior,
  revisaoArea,
} from '../../bd/esquema.ts';
import { erros } from '../../erros.ts';
import {
  calcularAtuais,
  calcularValidacoes,
  COLUNAS_LINHA,
  type Atual,
  type Linha,
  type Validacao,
} from '../avaliacoes/servico.ts';
import { infoCompetencias, lerCatalogo, type InfoCompetencia } from '../catalogo/servico.ts';
import { disponivelAte, lerDisponibilidades } from '../pessoas/disponibilidade.ts';
import { certificacoesDe, hojeEmLisboa, lerDesenvolvimento } from '../pessoas/desenvolvimento.ts';
import { chefiaDe, lerHierarquia, type Hierarquia } from '../pessoas/hierarquia.ts';
import { limiarFrescuraMeses } from '../pessoas/servico.ts';

const contexto = (u: Utilizador) => ({ areaId: u.areaId, entraOid: u.entraOid });

/** Bónus por nível validado, para desempatar a adequação (RF09). */
const BONUS_VALIDADO = 0.5;
/** Sem condições, mostra-se as competências mais fortes de cada pessoa. */
const MAIS_FORTES = 3;

function limiteFrescura(meses: number, agora = new Date()) {
  const d = new Date(agora);
  d.setMonth(d.getMonth() - meses);
  return d;
}

function agruparPorPessoa(linhas: Linha[]) {
  const r = new Map<string, Linha[]>();
  for (const l of linhas) r.set(l.pessoaId, [...(r.get(l.pessoaId) ?? []), l]);
  return r;
}

interface Estado {
  atuais: Map<string, Atual>;
  validacoes: Map<string, Validacao>;
}

function resultadoDe(
  canonicaId: string,
  e: Estado,
  info: Map<string, InfoCompetencia>,
  h: Hierarquia,
  limite: Date,
): CompetenciaResultado {
  const a = e.atuais.get(canonicaId)!;
  const v = e.validacoes.get(canonicaId);
  return {
    competenciaId: canonicaId,
    nome: info.get(canonicaId)?.nome ?? '?',
    valor: a.valor,
    confirmadaEm: a.em.toISOString(),
    desatualizada: a.em < limite,
    validacao: v
      ? { em: v.em.toISOString(), porNome: v.autorPessoaId ? (h.porId(v.autorPessoaId)?.nome ?? null) : null }
      : null,
  };
}

/** Lê as avaliações de várias pessoas, só das competências pedidas (ou todas). */
async function lerLinhas(tx: Transacao, pessoaIds: string[], competenciaIds: string[] | null) {
  if (!pessoaIds.length) return [];
  const filtro = competenciaIds
    ? and(inArray(avaliacao.pessoaId, pessoaIds), inArray(avaliacao.competenciaId, competenciaIds))
    : inArray(avaliacao.pessoaId, pessoaIds);
  return tx.bd.select(COLUNAS_LINHA).from(avaliacao).where(filtro).orderBy(asc(avaliacao.seq));
}

/** D-04: a última revisão do perfil é a última vez que a pessoa respondeu ou guardou uma área. */
async function ultimasRevisoes(tx: Transacao, pessoaIds: string[]): Promise<Map<string, Date>> {
  const r = new Map<string, Date>();
  if (!pessoaIds.length) return r;
  const a = await tx.bd
    .select({ pessoaId: avaliacao.pessoaId, em: max(avaliacao.em) })
    .from(avaliacao)
    .where(and(inArray(avaliacao.pessoaId, pessoaIds), ne(avaliacao.tipo, 'validacao')))
    .groupBy(avaliacao.pessoaId);
  const b = await tx.bd
    .select({ pessoaId: revisaoArea.pessoaId, em: max(revisaoArea.em) })
    .from(revisaoArea)
    .where(inArray(revisaoArea.pessoaId, pessoaIds))
    .groupBy(revisaoArea.pessoaId);
  for (const x of [...a, ...b]) {
    if (!x.em) continue;
    const atual = r.get(x.pessoaId);
    if (!atual || x.em > atual) r.set(x.pessoaId, x.em);
  }
  return r;
}

// ================================================================ pesquisa (RF07 a RF09)

export function pesquisar(pool: pg.Pool, u: Utilizador, p: PesquisaNormalizada): Promise<ResultadoPesquisa> {
  exigir(pode.pesquisar(u), 'Só requisitantes, gestores e team leads pesquisam colaboradores.');
  return emTransacao(pool, contexto(u), async (tx) => {
    const limiar = await limiarFrescuraMeses(tx);
    const limite = limiteFrescura(limiar);
    const h = await lerHierarquia(tx);
    const info = await infoCompetencias(tx);

    // As condições referem-se sempre à competência canónica (RF06, RF26).
    const condicoes = p.condicoes.map((c) =>
      c.alternativas.map((a) => {
        const i = info.get(a.competenciaId);
        if (!i) throw erros.pedidoInvalido('Há uma competência desconhecida na pesquisa.');
        if ((i.tipoEscala === 'cefr') !== (a.minimo.tipo === 'cefr'))
          throw erros.pedidoInvalido('Os idiomas usam A1 a C2; as outras competências, 0 a 4.');
        return { canonicaId: i.canonicaId, minimo: a.minimo };
      }),
    );
    const canonicas = new Set(condicoes.flat().map((a) => a.canonicaId));

    // Quem pode aparecer: toda a área, ou só a equipa de um team lead (D-02).
    const ambito = pode.pesquisarAreaToda(u) ? 'area' : 'equipa';
    const visiveis = ambito === 'area' ? null : h.abaixo(u.pessoaId);
    let candidatos = h.pessoas.filter((x) => x.ativa && (!visiveis || visiveis.has(x.id)));
    const noAmbito = candidatos.length;
    if (p.chefiaPessoaId) {
      const equipa = new Set(h.equipaDireta(p.chefiaPessoaId));
      candidatos = candidatos.filter((x) => equipa.has(x.id));
    }

    // Caracterização (RF01): sem resposta nunca cumpre um mínimo (regra 4).
    const ids = candidatos.map((x) => x.id);
    const perfis = new Map(
      ids.length
        ? (await tx.bd.select().from(perfil).where(inArray(perfil.pessoaId, ids))).map((x) => [x.pessoaId, x])
        : [],
    );
    const nomesFuncoes = new Map(
      (await tx.bd.select({ id: funcao.id, nome: funcao.nome }).from(funcao)).map((f) => [f.id, f.nome]),
    );
    if (p.funcaoIds.length) {
      const f = new Set(p.funcaoIds);
      candidatos = candidatos.filter((x) => f.has(perfis.get(x.id)?.funcaoAtualId ?? ''));
    }
    if (p.anosTiMinimo !== null) {
      const m = p.anosTiMinimo;
      candidatos = candidatos.filter((x) => (perfis.get(x.id)?.anosTi ?? -1) >= m);
    }
    if (p.especialidade && candidatos.length) {
      const { especialidadeId, anosMinimo } = p.especialidade;
      const anos = await tx.bd
        .select()
        .from(perfilEspecialidade)
        .where(
          inArray(
            perfilEspecialidade.pessoaId,
            candidatos.map((x) => x.id),
          ),
        );
      const ok = new Set(
        anos
          .filter((a) => a.especialidadeId === especialidadeId && a.anos >= anosMinimo)
          .map((a) => a.pessoaId),
      );
      candidatos = candidatos.filter((x) => ok.has(x.id));
    }
    const disponibilidades = await lerDisponibilidades(
      tx,
      candidatos.map((x) => x.id),
    );
    if (p.disponivelAte) {
      const ate = p.disponivelAte;
      candidatos = candidatos.filter((x) => disponivelAte(disponibilidades.get(x.id), ate));
    }

    // Avaliações: só as das competências pedidas (incluindo as que nelas foram fundidas).
    const idsCompetencias = canonicas.size
      ? [...info.values()].filter((i) => canonicas.has(i.canonicaId)).map((i) => i.id)
      : null;
    const porPessoa = agruparPorPessoa(
      await lerLinhas(
        tx,
        candidatos.map((x) => x.id),
        idsCompetencias,
      ),
    );
    const revisoes = canonicas.size
      ? new Map<string, Date>()
      : await ultimasRevisoes(
          tx,
          candidatos.map((x) => x.id),
        );

    const pessoas: PessoaResultado[] = [];
    for (const x of candidatos) {
      const linhas = porPessoa.get(x.id) ?? [];
      const atuais = calcularAtuais(linhas, info);
      const e: Estado = { atuais, validacoes: calcularValidacoes(linhas, info, atuais) };

      let adequacao = 0;
      const encontradas: string[] = [];
      let cumpre = true;
      for (const alternativas of condicoes) {
        let melhor: { canonicaId: string; pontos: number } | null = null;
        for (const a of alternativas) {
          const atual = atuais.get(a.canonicaId);
          if (!atual) continue; // sem resposta não cumpre (regra 4)
          const validada = e.validacoes.has(a.canonicaId);
          if (p.soValidados && !validada) continue;
          const m = margem(atual.valor, a.minimo); // N/A nunca cumpre (regra 3)
          if (m === null) continue;
          const pontos = m + (validada ? BONUS_VALIDADO : 0);
          if (!melhor || pontos > melhor.pontos) melhor = { canonicaId: a.canonicaId, pontos };
        }
        if (!melhor) {
          cumpre = false;
          break;
        }
        adequacao += melhor.pontos;
        if (!encontradas.includes(melhor.canonicaId)) encontradas.push(melhor.canonicaId);
      }
      if (!cumpre) continue;

      let competencias: CompetenciaResultado[];
      let atualizadoEm: Date | null;
      if (condicoes.length) {
        competencias = encontradas.map((c) => resultadoDe(c, e, info, h, limite));
        // D-04: a confirmação mais antiga entre as competências procuradas.
        atualizadoEm = new Date(Math.min(...encontradas.map((c) => atuais.get(c)!.em.getTime())));
      } else {
        competencias = [...atuais.values()]
          .filter(
            (a) =>
              a.valor.tipo === 'nivel' && a.valor.nivel > 0 && info.get(a.canonicaId)?.estado === 'ativa',
          )
          .sort(
            (a, b) =>
              (b.valor.tipo === 'nivel' ? b.valor.nivel : 0) -
                (a.valor.tipo === 'nivel' ? a.valor.nivel : 0) ||
              Number(e.validacoes.has(b.canonicaId)) - Number(e.validacoes.has(a.canonicaId)) ||
              (info.get(a.canonicaId)?.nome ?? '').localeCompare(info.get(b.canonicaId)?.nome ?? '', 'pt-PT'),
          )
          .slice(0, MAIS_FORTES)
          .map((a) => resultadoDe(a.canonicaId, e, info, h, limite));
        atualizadoEm = revisoes.get(x.id) ?? null;
      }

      const pf = perfis.get(x.id);
      pessoas.push({
        pessoaId: x.id,
        nome: x.nome,
        cargo: x.cargo,
        funcaoAtual: pf?.funcaoAtualId ? (nomesFuncoes.get(pf.funcaoAtualId) ?? null) : null,
        chefia: chefiaDe(h, x),
        disponibilidade: disponibilidades.get(x.id) ?? null,
        competencias,
        atualizadoEm: atualizadoEm ? atualizadoEm.toISOString() : null,
        desatualizado: atualizadoEm !== null && atualizadoEm < limite,
        adequacao,
      });
    }

    // RF09: mais adequado primeiro; depois o mais recente; depois o nome.
    pessoas.sort((a, b) =>
      condicoes.length
        ? b.adequacao - a.adequacao ||
          (b.atualizadoEm ?? '').localeCompare(a.atualizadoEm ?? '') ||
          a.nome.localeCompare(b.nome, 'pt-PT')
        : a.nome.localeCompare(b.nome, 'pt-PT'),
    );
    return { total: pessoas.length, noAmbito, limiarFrescuraMeses: limiar, ambito, pessoas };
  });
}

// ================================================================ ficha (RF10, RF32)

export function ficha(pool: pg.Pool, u: Utilizador, pessoaId: string): Promise<Ficha> {
  return emTransacao(pool, contexto(u), async (tx) => {
    const h = await lerHierarquia(tx);
    const alvo = h.alvo(pessoaId);
    if (!alvo) throw erros.naoEncontrado('Pessoa não encontrada.');
    exigir(pode.verNiveisDe(u, alvo), 'Não tens acesso ao perfil desta pessoa.');
    const p = h.porId(pessoaId)!;
    const limiar = await limiarFrescuraMeses(tx);
    const limite = limiteFrescura(limiar);
    const info = await infoCompetencias(tx);
    const linhas = await lerLinhas(tx, [pessoaId], null);
    const atuais = calcularAtuais(linhas, info);
    const e: Estado = { atuais, validacoes: calcularValidacoes(linhas, info, atuais) };

    const [pf] = await tx.bd
      .select()
      .from(perfil)
      .where(inArray(perfil.pessoaId, [pessoaId]));
    const nomesFuncoes = new Map(
      (await tx.bd.select({ id: funcao.id, nome: funcao.nome }).from(funcao)).map((f) => [f.id, f.nome]),
    );
    const nomesEsp = new Map(
      (await tx.bd.select({ id: especialidade.id, nome: especialidade.nome }).from(especialidade)).map(
        (x) => [x.id, x.nome],
      ),
    );
    const esp = await tx.bd
      .select()
      .from(perfilEspecialidade)
      .where(inArray(perfilEspecialidade.pessoaId, [pessoaId]));
    const anteriores = await tx.bd
      .select()
      .from(perfilFuncaoAnterior)
      .where(inArray(perfilFuncaoAnterior.pessoaId, [pessoaId]));

    // Agrupada pelas áreas do catálogo atual; só o que tem resposta (sem resposta não é 0).
    const catalogo = await lerCatalogo(tx);
    const areas = catalogo.areas
      .map((a) => {
        const vistas = new Set<string>();
        const competencias: CompetenciaResultado[] = [];
        for (const g of a.grupos)
          for (const c of g.competencias) {
            if (vistas.has(c.id) || !atuais.has(c.id)) continue;
            vistas.add(c.id);
            competencias.push(resultadoDe(c.id, e, info, h, limite));
          }
        return { areaCompetenciaId: a.id, nome: a.nome, competencias };
      })
      .filter((a) => a.competencias.length > 0);

    const disponibilidade = (await lerDisponibilidades(tx, [pessoaId])).get(pessoaId) ?? null;

    // RF29: as obtidas e em preparação; as de interesse ficam só para o próprio.
    const certificacoes = (await certificacoesDe(tx, pessoaId, hojeEmLisboa()))
      .filter((c) => c.tipo !== 'interesse' || pessoaId === u.pessoaId)
      .map((c) => ({
        nome: c.designacao,
        tipo: c.tipo,
        entidade: c.entidade,
        ano: c.ano,
        validade: c.validade,
        situacao: c.situacao,
      }));
    // RF30 e D-44: partilhar é público na área; o que quer desenvolver, não.
    const dev = await lerDesenvolvimento(tx, pessoaId);
    const nomeArea = new Map(catalogo.areas.map((a) => [a.id, a.nome]));
    const nomesDe = (ids: string[]) =>
      ids
        .flatMap((id) => (nomeArea.has(id) ? [nomeArea.get(id)!] : []))
        .sort((a, b) => a.localeCompare(b, 'pt-PT'));
    const podePartilhar = nomesDe(
      dev.interesses.filter((i) => i.podePartilhar).map((i) => i.areaCompetenciaId),
    );
    const querDesenvolver = pode.verInteressesDe(u, alvo)
      ? dev.interesses
          .filter((i) => i.querDesenvolver && nomeArea.has(i.areaCompetenciaId))
          .map((i) => ({ area: nomeArea.get(i.areaCompetenciaId)!, prioritario: i.prioritario }))
          .sort(
            (a, b) => Number(b.prioritario) - Number(a.prioritario) || a.area.localeCompare(b.area, 'pt-PT'),
          )
      : undefined;
    return {
      pessoaId,
      nome: p.nome,
      cargo: p.cargo,
      chefia: chefiaDe(h, p),
      funcaoAtual: pf?.funcaoAtualId ? (nomesFuncoes.get(pf.funcaoAtualId) ?? null) : null,
      anosTi: pf?.anosTi ?? null,
      especialidades: esp.map((x) => ({ nome: nomesEsp.get(x.especialidadeId) ?? '?', anos: x.anos })),
      funcoesAnteriores: anteriores.map((x) => nomesFuncoes.get(x.funcaoId) ?? '?'),
      disponibilidade,
      podeAlterarDisponibilidade: pode.alterarDisponibilidade(u, alvo),
      podeValidar: pode.validar(u, alvo),
      limiarFrescuraMeses: limiar,
      areas,
      certificacoes,
      podePartilhar,
      ...(querDesenvolver ? { querDesenvolver } : {}),
    };
  });
}
