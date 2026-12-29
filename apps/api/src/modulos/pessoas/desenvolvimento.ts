// Certificações (RF29, D-11), interesses (RF30, D-12) e idiomas do F05. Tudo é do próprio: o ID
// vem da sessão e nunca do pedido. As alterações ficam na auditoria (regra 11).
import {
  situacaoCertificacao,
  type Certificacao,
  type Desenvolvimento,
  type GuardarCertificacao,
  type ListaPartilha,
} from '@whoo/contracts';
import { and, asc, eq, gte, inArray, isNotNull, lte } from 'drizzle-orm';
import type pg from 'pg';
import type { Utilizador } from '../../acesso/permissoes.ts';
import { emTransacao, type Transacao } from '../../bd/contexto.ts';
import { certificacao, interesse, perfilFuncaoFutura, perfilIdioma, pessoa } from '../../bd/esquema.ts';
import { erros } from '../../erros.ts';
import { autorDe, registarAuditoria } from '../auditoria/servico.ts';
import { infoCompetencias, lerCatalogo, listasPerfil } from '../catalogo/servico.ts';

const contexto = (u: Utilizador) => ({ areaId: u.areaId, entraOid: u.entraOid });

/** Hoje em Lisboa, AAAA-MM-DD. */
export function hojeEmLisboa(agora = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' }).format(agora);
}

// ================================================================ certificações (RF29)

type LinhaCertificacao = typeof certificacao.$inferSelect;

function paraCertificacao(c: LinhaCertificacao, hoje: string): Certificacao {
  return {
    id: c.id,
    tipo: c.tipo,
    designacao: c.designacao,
    entidade: c.entidade,
    ano: c.ano,
    validade: c.validade,
    semValidade: c.semValidade,
    identificador: c.identificador,
    situacao: situacaoCertificacao(c, hoje),
    atualizadaEm: c.atualizadaEm.toISOString(),
  };
}

const ORDEM_TIPO = { obtida: 0, em_preparacao: 1, interesse: 2 } as const;

/** As certificações de uma pessoa: obtidas primeiro, depois em preparação e de interesse. */
export async function certificacoesDe(
  tx: Transacao,
  pessoaId: string,
  hoje: string,
): Promise<Certificacao[]> {
  const linhas = await tx.bd
    .select()
    .from(certificacao)
    .where(eq(certificacao.pessoaId, pessoaId))
    .orderBy(asc(certificacao.designacao));
  return linhas.sort((a, b) => ORDEM_TIPO[a.tipo] - ORDEM_TIPO[b.tipo]).map((c) => paraCertificacao(c, hoje));
}

export function minhasCertificacoes(pool: pg.Pool, u: Utilizador, agora = new Date()) {
  return emTransacao(pool, contexto(u), async (tx) => ({
    certificacoes: await certificacoesDe(tx, u.pessoaId, hojeEmLisboa(agora)),
  }));
}

/** Os campos a gravar; o que não se aplica ao tipo fica vazio. */
function campos(d: GuardarCertificacao) {
  const obtida = d.tipo === 'obtida';
  return {
    tipo: d.tipo,
    designacao: d.designacao,
    entidade: d.entidade ?? null,
    ano: d.ano,
    validade: obtida ? d.validade : null,
    semValidade: obtida && d.semValidade,
    identificador: obtida ? (d.identificador ?? null) : null,
  };
}

export function criarCertificacao(pool: pg.Pool, u: Utilizador, d: GuardarCertificacao) {
  return emTransacao(pool, contexto(u), async (tx) => {
    const [c] = await tx.bd
      .insert(certificacao)
      .values({ areaId: u.areaId, pessoaId: u.pessoaId, ...campos(d) })
      .returning({ id: certificacao.id });
    await registarAuditoria(tx, {
      areaId: u.areaId,
      entidade: 'certificacao',
      entidadeId: c!.id,
      acao: 'certificacao.criada',
      autor: autorDe(u),
      depois: campos(d),
    });
    return { id: c!.id };
  });
}

async function minha(tx: Transacao, u: Utilizador, id: string) {
  const [c] = await tx.bd
    .select()
    .from(certificacao)
    .where(and(eq(certificacao.id, id), eq(certificacao.pessoaId, u.pessoaId)))
    .for('update');
  // Uma certificação de outra pessoa é "não encontrada": não se confirma que existe.
  if (!c) throw erros.naoEncontrado('Certificação não encontrada.');
  return c;
}

const semDatas = ({
  id: _i,
  areaId: _a,
  pessoaId: _p,
  criadaEm: _c,
  atualizadaEm: _u,
  ...resto
}: LinhaCertificacao) => resto;

export function alterarCertificacao(pool: pg.Pool, u: Utilizador, id: string, d: GuardarCertificacao) {
  return emTransacao(pool, contexto(u), async (tx) => {
    const antes = await minha(tx, u, id);
    await tx.bd
      .update(certificacao)
      .set({ ...campos(d), atualizadaEm: new Date() })
      .where(eq(certificacao.id, id));
    await registarAuditoria(tx, {
      areaId: u.areaId,
      entidade: 'certificacao',
      entidadeId: id,
      acao: 'certificacao.alterada',
      autor: autorDe(u),
      antes: semDatas(antes),
      depois: campos(d),
    });
  });
}

export function apagarCertificacao(pool: pg.Pool, u: Utilizador, id: string) {
  return emTransacao(pool, contexto(u), async (tx) => {
    const antes = await minha(tx, u, id);
    await tx.bd.delete(certificacao).where(eq(certificacao.id, id));
    await registarAuditoria(tx, {
      areaId: u.areaId,
      entidade: 'certificacao',
      entidadeId: id,
      acao: 'certificacao.apagada',
      autor: autorDe(u),
      antes: semDatas(antes),
    });
  });
}

/** Para o alerta de expiração: certificações obtidas de pessoas ativas que expiram entre as duas datas. */
export async function certificacoesAExpirar(tx: Transacao, de: string, ate: string) {
  return tx.bd
    .select({
      id: certificacao.id,
      pessoaId: certificacao.pessoaId,
      designacao: certificacao.designacao,
      validade: certificacao.validade,
    })
    .from(certificacao)
    .innerJoin(pessoa, eq(pessoa.id, certificacao.pessoaId))
    .where(
      and(
        eq(certificacao.tipo, 'obtida'),
        eq(pessoa.estado, 'ativo'),
        isNotNull(certificacao.validade),
        gte(certificacao.validade, de),
        lte(certificacao.validade, ate),
      ),
    ) as Promise<{ id: string; pessoaId: string; designacao: string; validade: string }[]>;
}

// ================================================================ interesses e idiomas (RF30, F05)

/** As áreas do catálogo que servem de lista de interesses (D-12): ativas e com competências ativas. */
async function areasDeInteresse(tx: Transacao) {
  const catalogo = await lerCatalogo(tx);
  return catalogo.areas.filter(
    (a) => a.estado === 'ativa' && a.grupos.some((g) => g.competencias.some((c) => c.estado === 'ativa')),
  );
}

export async function lerDesenvolvimento(tx: Transacao, pessoaId: string): Promise<Desenvolvimento> {
  const interesses = await tx.bd
    .select({
      areaCompetenciaId: interesse.areaCompetenciaId,
      querDesenvolver: interesse.querDesenvolver,
      prioritario: interesse.prioritario,
      podePartilhar: interesse.podePartilhar,
    })
    .from(interesse)
    .where(eq(interesse.pessoaId, pessoaId))
    .orderBy(asc(interesse.areaCompetenciaId));
  const funcoes = await tx.bd
    .select({ id: perfilFuncaoFutura.funcaoId })
    .from(perfilFuncaoFutura)
    .where(eq(perfilFuncaoFutura.pessoaId, pessoaId))
    .orderBy(asc(perfilFuncaoFutura.funcaoId));
  const idiomas = await tx.bd
    .select({
      competenciaId: perfilIdioma.competenciaId,
      materna: perfilIdioma.materna,
      usoProfissional: perfilIdioma.usoProfissional,
    })
    .from(perfilIdioma)
    .where(eq(perfilIdioma.pessoaId, pessoaId))
    .orderBy(asc(perfilIdioma.competenciaId));
  return { interesses, funcoesFuturasIds: funcoes.map((f) => f.id), idiomas };
}

export function obterDesenvolvimento(pool: pg.Pool, u: Utilizador) {
  return emTransacao(pool, contexto(u), (tx) => lerDesenvolvimento(tx, u.pessoaId));
}

export function guardarDesenvolvimento(pool: pg.Pool, u: Utilizador, d: Desenvolvimento) {
  return emTransacao(pool, contexto(u), async (tx) => {
    const areas = new Set((await areasDeInteresse(tx)).map((a) => a.id));
    for (const i of d.interesses)
      if (!areas.has(i.areaCompetenciaId)) throw erros.pedidoInvalido('Área de interesse desconhecida.');
    const listas = await listasPerfil(tx);
    for (const id of d.funcoesFuturasIds)
      if (!listas.funcoes.get(id)?.ativa) throw erros.pedidoInvalido('Função desconhecida.');
    const info = await infoCompetencias(tx);
    for (const i of d.idiomas) {
      const c = info.get(i.competenciaId);
      if (!c || c.estado !== 'ativa' || c.tipoEscala !== 'cefr')
        throw erros.pedidoInvalido('Idioma desconhecido.');
    }

    const antes = await lerDesenvolvimento(tx, u.pessoaId);
    const base = { areaId: u.areaId, pessoaId: u.pessoaId };
    await tx.bd.delete(interesse).where(eq(interesse.pessoaId, u.pessoaId));
    if (d.interesses.length)
      await tx.bd.insert(interesse).values(d.interesses.map((i) => ({ ...base, ...i })));
    await tx.bd.delete(perfilFuncaoFutura).where(eq(perfilFuncaoFutura.pessoaId, u.pessoaId));
    if (d.funcoesFuturasIds.length)
      await tx.bd
        .insert(perfilFuncaoFutura)
        .values(d.funcoesFuturasIds.map((funcaoId) => ({ ...base, funcaoId })));
    await tx.bd.delete(perfilIdioma).where(eq(perfilIdioma.pessoaId, u.pessoaId));
    if (d.idiomas.length) await tx.bd.insert(perfilIdioma).values(d.idiomas.map((i) => ({ ...base, ...i })));

    await registarAuditoria(tx, {
      areaId: u.areaId,
      entidade: 'perfil',
      entidadeId: u.pessoaId,
      acao: 'desenvolvimento.alterado',
      autor: autorDe(u),
      antes: { ...antes },
      depois: { ...d },
    });
    return lerDesenvolvimento(tx, u.pessoaId);
  });
}

/**
 * RF30 e D-44: quem se ofereceu para dar formação ou mentoria. Qualquer pessoa da área vê esta
 * lista, porque cada um escolheu aparecer nela; não mostra níveis nem o que querem desenvolver.
 */
export function listarPartilha(pool: pg.Pool, u: Utilizador): Promise<ListaPartilha> {
  return emTransacao(pool, contexto(u), async (tx) => {
    const areas = await areasDeInteresse(tx);
    if (!areas.length) return { areas: [] };
    const linhas = await tx.bd
      .select({
        areaCompetenciaId: interesse.areaCompetenciaId,
        pessoaId: pessoa.id,
        nome: pessoa.nome,
        cargo: pessoa.cargo,
      })
      .from(interesse)
      .innerJoin(pessoa, eq(pessoa.id, interesse.pessoaId))
      .where(
        and(
          eq(interesse.podePartilhar, true),
          eq(pessoa.estado, 'ativo'),
          inArray(
            interesse.areaCompetenciaId,
            areas.map((a) => a.id),
          ),
        ),
      );
    return {
      areas: areas
        .map((a) => ({
          areaCompetenciaId: a.id,
          nome: a.nome,
          pessoas: linhas
            .filter((l) => l.areaCompetenciaId === a.id)
            .map(({ pessoaId, nome, cargo }) => ({ pessoaId, nome, cargo }))
            .sort((x, y) => x.nome.localeCompare(y.nome, 'pt-PT')),
        }))
        .filter((a) => a.pessoas.length > 0),
    };
  });
}
