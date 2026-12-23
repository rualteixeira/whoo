// Avaliações, validações, perfis e disponibilidades FICTÍCIOS, só para desenvolvimento e e2e.
// Determinísticos: a mesma base dá sempre os mesmos níveis. Nunca usar com dados reais.
import type { Cefr, Nivel } from '@whoo/contracts';
import { NIVEIS_CEFR } from '@whoo/contracts';
import { count, eq } from 'drizzle-orm';
import type pg from 'pg';
import { lerCatalogo } from '../modulos/catalogo/servico.ts';
import { registarAuditoria, SISTEMA } from '../modulos/auditoria/servico.ts';
import { oidFicticio } from '../modulos/pessoas/dados-ficticios.ts';
import { emTransacao } from './contexto.ts';
import { avaliacao, disponibilidade, perfil, pessoa, revisaoArea } from './esquema.ts';

/**
 * Pessoas sem respostas: os e2e do perfil (13 a 20) precisam de começar do zero, e o 31 está
 * inativo.
 */
const SEM_DADOS = new Set([13, 14, 15, 16, 17, 18, 19, 20, 31]);
const DIA = 24 * 3600 * 1000;

/** FNV-1a de 32 bits: um número estável a partir de um texto. */
function h(texto: string): number {
  let x = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) x = Math.imul(x ^ texto.charCodeAt(i), 0x01000193) >>> 0;
  return x;
}

function dataDaqui(meses: number): string {
  const d = new Date();
  d.setUTCMonth(d.getUTCMonth() + meses);
  return d.toISOString().slice(0, 10);
}

type Linha = typeof avaliacao.$inferInsert;

/** Carrega uma vez; devolve false se a área já tinha a carga fictícia. */
export async function carregarAvaliacoesFicticias(pool: pg.Pool, areaId: string): Promise<boolean> {
  return emTransacao(pool, { areaId }, async (tx) => {
    const [{ n } = { n: 0 }] = await tx.bd
      .select({ n: count() })
      .from(avaliacao)
      .where(eq(avaliacao.fonte, 'carga_inicial'));
    if (n > 0) return false;

    const catalogo = await lerCatalogo(tx);
    const pessoas = await tx.bd
      .select({ id: pessoa.id, oid: pessoa.entraOid, chefia: pessoa.chefiaEntraOid, estado: pessoa.estado })
      .from(pessoa);
    const porOid = new Map(pessoas.map((p) => [p.oid, p]));
    const funcoesAtuais = catalogo.funcoes.filter((f) => f.podeSerAtual && f.estado === 'ativa');
    const agora = Date.now();

    for (let num = 1; num <= 30; num++) {
      const p = porOid.get(oidFicticio(num));
      if (!p || p.estado !== 'ativo' || SEM_DADOS.has(num)) continue;
      // Um em cada quatro perfis tem mais de 4 meses, para se ver o aviso de desatualizado.
      const em = new Date(num % 4 === 0 ? agora - (125 + num) * DIA : agora - (h(`d${num}`) % 40) * DIA);
      const linhas: Linha[] = [];
      const vistas = new Set<string>();
      const base = { areaId, pessoaId: p.id, tipo: 'declaracao' as const, autorTipo: 'sistema' as const, em };

      for (const area of catalogo.areas.filter((a) => a.estado === 'ativa')) {
        const comps = area.grupos
          .filter((g) => g.estado === 'ativa')
          .flatMap((g) => g.competencias)
          .filter((c) => c.estado === 'ativa');
        if (!area.temFiltro) {
          // Idiomas (D-27): inglês para todos, outros às vezes; nunca N/A.
          for (const c of comps) {
            if (vistas.has(c.id) || c.tipoEscala !== 'cefr') continue;
            if (c.nome !== 'Inglês' && h(`${num}${c.nome}`) % 5 > 1) continue;
            vistas.add(c.id);
            const cefr = NIVEIS_CEFR[1 + (h(`${c.nome}${num}`) % 5)] as Cefr;
            linhas.push({ ...base, competenciaId: c.id, fonte: 'carga_inicial', cefr, na: false });
          }
          await tx.bd
            .insert(revisaoArea)
            .values({
              areaId,
              pessoaId: p.id,
              areaCompetenciaId: area.id,
              filtro: null,
              autorTipo: 'sistema',
              em,
            });
          continue;
        }
        const filtro = h(`${num}${area.codigo}`) % 5 !== 0;
        for (const c of comps) {
          if (vistas.has(c.id) || c.tipoEscala !== 'nivel') continue;
          if (!filtro) {
            vistas.add(c.id);
            linhas.push({ ...base, competenciaId: c.id, fonte: 'filtro_area', nivel: 0, na: false });
            continue;
          }
          const r = h(`${num}:${c.nome}`) % 10;
          if (r === 0) continue; // sem resposta: não gera linha (regra 4)
          vistas.add(c.id);
          if (r === 1) linhas.push({ ...base, competenciaId: c.id, fonte: 'carga_inicial', na: true });
          else
            linhas.push({
              ...base,
              competenciaId: c.id,
              fonte: 'carga_inicial',
              nivel: (h(`${c.nome}:${num}`) % 5) as Nivel,
              na: false,
            });
        }
        await tx.bd
          .insert(revisaoArea)
          .values({ areaId, pessoaId: p.id, areaCompetenciaId: area.id, filtro, autorTipo: 'sistema', em });
      }
      if (linhas.length) await tx.bd.insert(avaliacao).values(linhas);

      // A chefia direta valida dois níveis de 1 ou mais (RF05), depois da declaração.
      const chefia = p.chefia ? porOid.get(p.chefia) : undefined;
      if (chefia?.estado === 'ativo' && num % 3 !== 0) {
        const validaveis = linhas
          .filter((l) => l.nivel != null && l.nivel > 0 && l.fonte === 'carga_inicial')
          .slice(0, 2);
        if (validaveis.length)
          await tx.bd.insert(avaliacao).values(
            validaveis.map((l) => ({
              ...l,
              tipo: 'validacao' as const,
              fonte: 'validacao' as const,
              autorTipo: 'pessoa' as const,
              autorPessoaId: chefia.id,
              em: new Date(Math.min(agora, em.getTime() + DIA)),
            })),
          );
      }

      await tx.bd.insert(perfil).values({
        areaId,
        pessoaId: p.id,
        funcaoAtualId: funcoesAtuais.length ? funcoesAtuais[h(`f${num}`) % funcoesAtuais.length]!.id : null,
        anosTi: num % 7 === 0 ? null : 1 + (h(`a${num}`) % 20),
        atualizadoEm: em,
      });
      // Disponibilidade (D-03): uns disponíveis, uns em projeto até uma data, uns sem declaração.
      const tipo = num % 5;
      if (tipo !== 4)
        await tx.bd.insert(disponibilidade).values({
          areaId,
          pessoaId: p.id,
          estado: tipo === 3 ? 'indisponivel' : tipo === 0 ? 'disponivel' : 'em_projeto',
          data: tipo === 1 ? dataDaqui(1) : tipo === 2 ? dataDaqui(4) : null,
          nota: tipo === 2 ? 'Projeto fictício' : null,
          atualizadaPor: p.id,
          atualizadaEm: em,
        });
      await registarAuditoria(tx, {
        areaId,
        entidade: 'pessoa',
        entidadeId: p.id,
        acao: 'carga_ficticia',
        autor: SISTEMA,
      });
    }
    return true;
  });
}
