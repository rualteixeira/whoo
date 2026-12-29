// RF25: o texto livre ("outras ferramentas", "outros conhecimentos") gera propostas de
// competência que o gestor de competências aprova, funde com uma existente ou rejeita.
// RF31: procurar no texto de um CV os nomes do catálogo.
import {
  normalizarTexto,
  separarPropostas,
  type DecidirProposta,
  type ListaPropostas,
  type MinhasPropostas,
  type PropostaAgrupada,
  type ProporCompetencias,
  type ResultadoPropostas,
} from '@whoo/contracts';
import { and, desc, eq, inArray, ne } from 'drizzle-orm';
import type pg from 'pg';
import { exigir, pode, type Utilizador } from '../../acesso/permissoes.ts';
import { emTransacao, type Transacao } from '../../bd/contexto.ts';
import { propostaCompetencia } from '../../bd/esquema.ts';
import { erros } from '../../erros.ts';
import { autorDe, registarAuditoria } from '../auditoria/servico.ts';
import { infoCompetencias, inserirCompetencia, lerCatalogo } from './servico.ts';

const contexto = (u: Utilizador) => ({ areaId: u.areaId, entraOid: u.entraOid });

interface ItemCatalogo {
  competenciaId: string;
  nome: string;
  areaCompetenciaId: string;
  area: string;
}

/**
 * As competências ativas, cada uma uma só vez (RF26), com a primeira área onde aparece e o
 * nome normalizado. Inclui os nomes das fundidas, que apontam para a canónica.
 */
async function indiceDoCatalogo(tx: Transacao) {
  const catalogo = await lerCatalogo(tx);
  const info = await infoCompetencias(tx);
  const porId = new Map<string, ItemCatalogo>();
  for (const a of catalogo.areas) {
    if (a.estado !== 'ativa') continue;
    for (const g of a.grupos)
      for (const c of g.competencias)
        if (c.estado === 'ativa' && !porId.has(c.id))
          porId.set(c.id, { competenciaId: c.id, nome: c.nome, areaCompetenciaId: a.id, area: a.nome });
  }
  const porNome = new Map<string, ItemCatalogo>();
  for (const i of porId.values()) porNome.set(normalizarTexto(i.nome), i);
  for (const c of info.values()) {
    const canonica = porId.get(c.canonicaId);
    if (canonica && !porNome.has(normalizarTexto(c.nome))) porNome.set(normalizarTexto(c.nome), canonica);
  }
  return { porId, porNome, areas: new Map(catalogo.areas.map((a) => [a.id, a])) };
}

// ================================================================ colaborador

export function proporCompetencias(
  pool: pg.Pool,
  u: Utilizador,
  d: ProporCompetencias,
): Promise<ResultadoPropostas> {
  return emTransacao(pool, contexto(u), async (tx) => {
    const indice = await indiceDoCatalogo(tx);
    if (d.areaCompetenciaId && indice.areas.get(d.areaCompetenciaId)?.estado !== 'ativa')
      throw erros.pedidoInvalido('Área de competência desconhecida.');

    const r: ResultadoPropostas = { criadas: [], existentes: [], repetidas: [] };
    for (const texto of separarPropostas(d.texto)) {
      const n = normalizarTexto(texto);
      const existente = indice.porNome.get(n);
      if (existente) {
        // Já está no catálogo: não é proposta, é uma competência por responder.
        r.existentes.push({
          texto,
          competenciaId: existente.competenciaId,
          nome: existente.nome,
          areaCompetenciaId: existente.areaCompetenciaId,
        });
        continue;
      }
      const criada = await tx.bd
        .insert(propostaCompetencia)
        .values({
          areaId: u.areaId,
          pessoaId: u.pessoaId,
          areaCompetenciaId: d.areaCompetenciaId,
          campo: d.campo,
          texto,
          textoNormalizado: n,
        })
        .onConflictDoNothing()
        .returning({ id: propostaCompetencia.id });
      (criada.length ? r.criadas : r.repetidas).push(texto);
    }
    if (r.criadas.length)
      await registarAuditoria(tx, {
        areaId: u.areaId,
        entidade: 'proposta_competencia',
        entidadeId: u.pessoaId,
        acao: 'propostas.criadas',
        autor: autorDe(u),
        depois: { areaCompetenciaId: d.areaCompetenciaId, campo: d.campo, propostas: r.criadas },
      });
    return r;
  });
}

export function minhasPropostas(pool: pg.Pool, u: Utilizador): Promise<MinhasPropostas> {
  return emTransacao(pool, contexto(u), async (tx) => {
    const indice = await indiceDoCatalogo(tx);
    const linhas = await tx.bd
      .select()
      .from(propostaCompetencia)
      .where(eq(propostaCompetencia.pessoaId, u.pessoaId))
      .orderBy(desc(propostaCompetencia.criadaEm));
    return {
      propostas: linhas.map((p) => ({
        id: p.id,
        texto: p.texto,
        campo: p.campo,
        area: p.areaCompetenciaId ? (indice.areas.get(p.areaCompetenciaId)?.nome ?? null) : null,
        estado: p.estado,
        competencia: refCompetencia(indice.porId, p.competenciaId),
        motivo: p.motivo,
        criadaEm: p.criadaEm.toISOString(),
        decididaEm: p.decididaEm?.toISOString() ?? null,
      })),
    };
  });
}

function refCompetencia(porId: Map<string, ItemCatalogo>, id: string | null) {
  if (!id) return null;
  const c = porId.get(id);
  // Uma competência entretanto descontinuada continua a ter nome, mas já não abre o questionário.
  return c
    ? { competenciaId: c.competenciaId, nome: c.nome, areaCompetenciaId: c.areaCompetenciaId }
    : { competenciaId: id, nome: 'Competência retirada do catálogo', areaCompetenciaId: null };
}

// ================================================================ gestor de competências

type Linha = typeof propostaCompetencia.$inferSelect;

function agrupar(linhas: Linha[], indice: Awaited<ReturnType<typeof indiceDoCatalogo>>): PropostaAgrupada[] {
  const grupos = new Map<string, Linha[]>();
  for (const l of linhas) {
    // As pendentes juntam-se pelo texto; as decididas também pela decisão.
    const chave = `${l.textoNormalizado}|${l.estado}|${l.decididaEm?.toISOString() ?? ''}`;
    grupos.set(chave, [...(grupos.get(chave) ?? []), l]);
  }
  return [...grupos.values()].map((g) => {
    const porData = [...g].sort((a, b) => a.criadaEm.getTime() - b.criadaEm.getTime());
    const primeira = porData[0]!;
    const areas = [...new Set(g.map((l) => l.areaCompetenciaId).filter((x): x is string => !!x))]
      .map((id) => ({ areaCompetenciaId: id, nome: indice.areas.get(id)?.nome ?? '?' }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-PT'));
    return {
      textoNormalizado: primeira.textoNormalizado,
      texto: primeira.texto,
      pessoas: new Set(g.map((l) => l.pessoaId)).size,
      campos: [...new Set(g.map((l) => l.campo))].sort(),
      areas,
      estado: primeira.estado,
      competencia: refCompetencia(indice.porId, primeira.competenciaId),
      motivo: primeira.motivo,
      primeiraEm: primeira.criadaEm.toISOString(),
      decididaEm: primeira.decididaEm?.toISOString() ?? null,
    };
  });
}

export function listarPropostas(pool: pg.Pool, u: Utilizador): Promise<ListaPropostas> {
  exigir(pode.gerirCatalogo(u));
  return emTransacao(pool, contexto(u), async (tx) => {
    const indice = await indiceDoCatalogo(tx);
    const pendentes = await tx.bd
      .select()
      .from(propostaCompetencia)
      .where(eq(propostaCompetencia.estado, 'pendente'));
    const decididas = await tx.bd
      .select()
      .from(propostaCompetencia)
      .where(ne(propostaCompetencia.estado, 'pendente'))
      .orderBy(desc(propostaCompetencia.decididaEm))
      .limit(500);
    return {
      // As mais pedidas primeiro: são as que mais faltam no catálogo.
      pendentes: agrupar(pendentes, indice).sort(
        (a, b) => b.pessoas - a.pessoas || a.primeiraEm.localeCompare(b.primeiraEm),
      ),
      decididas: agrupar(decididas, indice)
        .sort((a, b) => (b.decididaEm ?? '').localeCompare(a.decididaEm ?? ''))
        .slice(0, 50),
    };
  });
}

/**
 * Decide todas as propostas pendentes com o mesmo texto, de uma vez. Aprovar cria a
 * competência; fundir liga-as a uma existente; rejeitar guarda o motivo. As pessoas que
 * propuseram veem a decisão nas suas propostas. Fica na auditoria (regra 11).
 */
export function decidirProposta(pool: pg.Pool, u: Utilizador, d: DecidirProposta) {
  exigir(pode.gerirCatalogo(u));
  return emTransacao(pool, contexto(u), async (tx) => {
    const linhas = await tx.bd
      .select()
      .from(propostaCompetencia)
      .where(
        and(
          eq(propostaCompetencia.textoNormalizado, d.textoNormalizado),
          eq(propostaCompetencia.estado, 'pendente'),
        ),
      )
      .for('update');
    if (!linhas.length) throw erros.naoEncontrado('Não há propostas por decidir com esse texto.');

    let competenciaId: string | null = null;
    if (d.decisao === 'aprovar') {
      competenciaId = (
        await inserirCompetencia(tx, u.areaId, autorDe(u), {
          nome: d.nome,
          tipo: d.tipo,
          escalaId: d.escalaId,
          grupoId: d.grupoId,
        })
      ).id;
    } else if (d.decisao === 'fundir') {
      const indice = await indiceDoCatalogo(tx);
      if (!indice.porId.has(d.competenciaId)) throw erros.pedidoInvalido('Escolhe uma competência ativa.');
      competenciaId = d.competenciaId;
    }

    const estado = d.decisao === 'aprovar' ? 'aprovada' : d.decisao === 'fundir' ? 'fundida' : 'rejeitada';
    await tx.bd
      .update(propostaCompetencia)
      .set({
        estado,
        competenciaId,
        motivo: d.decisao === 'rejeitar' ? d.motivo : null,
        decididaPor: u.pessoaId,
        decididaEm: new Date(),
      })
      .where(
        inArray(
          propostaCompetencia.id,
          linhas.map((l) => l.id),
        ),
      );
    await registarAuditoria(tx, {
      areaId: u.areaId,
      entidade: 'proposta_competencia',
      entidadeId: linhas[0]!.id,
      acao: `proposta.${estado}`,
      autor: autorDe(u),
      antes: { texto: linhas[0]!.texto, propostas: linhas.length },
      depois: { estado, competenciaId, motivo: d.decisao === 'rejeitar' ? d.motivo : null },
    });
    return { competenciaId };
  });
}

// ================================================================ CV (RF31)

/**
 * Os nomes do catálogo que aparecem no texto, como palavras inteiras, sem ligar a maiúsculas
 * nem acentos. O texto não se guarda nem se escreve nos logs.
 */
export async function competenciasNoTexto(tx: Transacao, texto: string): Promise<ItemCatalogo[]> {
  const { porNome } = await indiceDoCatalogo(tx);
  // Separadores de palavra; mantém + e # para C++, C# e afins.
  const limpo = ` ${normalizarTexto(texto).replace(/[^a-z0-9+#.]+/g, ' ')} `;
  const vistas = new Map<string, ItemCatalogo>();
  for (const [nome, item] of porNome) {
    const termo = nome.replace(/[^a-z0-9+#.]+/g, ' ').trim();
    // Nomes de uma só letra dariam falsos positivos em qualquer texto.
    if (termo.length < 2 || vistas.has(item.competenciaId)) continue;
    if (limpo.includes(` ${termo} `) || limpo.includes(` ${termo}. `)) vistas.set(item.competenciaId, item);
  }
  return [...vistas.values()].sort(
    (a, b) => a.area.localeCompare(b.area, 'pt-PT') || a.nome.localeCompare(b.nome, 'pt-PT'),
  );
}
