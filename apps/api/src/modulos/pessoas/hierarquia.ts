import type { ListaChefias } from '@whoo/contracts';
import { eq } from 'drizzle-orm';
import type pg from 'pg';
import { exigir, pode, type AlvoPessoa, type Utilizador } from '../../acesso/permissoes.ts';
import { emTransacao, type Transacao } from '../../bd/contexto.ts';
import { pessoa } from '../../bd/esquema.ts';

export interface PessoaHierarquia {
  id: string;
  entraOid: string;
  nome: string;
  cargo: string | null;
  chefiaEntraOid: string | null;
  ativa: boolean;
}

/**
 * A hierarquia da área, vinda do Entra ID (RF32). Uma só chefia por pessoa; a chefia de quem
 * reporta a alguém de fora da área não se vê (RLS) e fica como "fora da área".
 */
export interface Hierarquia {
  pessoas: PessoaHierarquia[];
  porId(id: string): PessoaHierarquia | undefined;
  porOid(oid: string): PessoaHierarquia | undefined;
  /** IDs Entra das chefias acima, da direta para cima. */
  cadeiaAcima(id: string): string[];
  /** IDs das pessoas ativas abaixo (equipa direta e indireta). */
  abaixo(id: string): Set<string>;
  /** IDs das pessoas ativas que reportam diretamente. */
  equipaDireta(id: string): string[];
  alvo(id: string): AlvoPessoa | null;
}

export async function lerHierarquia(tx: Transacao): Promise<Hierarquia> {
  const linhas = await tx.bd
    .select({
      id: pessoa.id,
      entraOid: pessoa.entraOid,
      nome: pessoa.nome,
      cargo: pessoa.cargo,
      chefiaEntraOid: pessoa.chefiaEntraOid,
      estado: pessoa.estado,
    })
    .from(pessoa);
  const pessoas = linhas.map((l) => ({ ...l, ativa: l.estado === 'ativo' }));
  const porId = new Map(pessoas.map((p) => [p.id, p]));
  const porOid = new Map(pessoas.map((p) => [p.entraOid, p]));
  const filhos = new Map<string, PessoaHierarquia[]>();
  for (const p of pessoas) {
    if (!p.chefiaEntraOid || !p.ativa) continue;
    filhos.set(p.chefiaEntraOid, [...(filhos.get(p.chefiaEntraOid) ?? []), p]);
  }

  const cadeiaAcima = (id: string) => {
    const r: string[] = [];
    let atual = porId.get(id)?.chefiaEntraOid ?? null;
    // O Entra não deve ter ciclos, mas um ciclo não pode pendurar o servidor.
    while (atual && !r.includes(atual)) {
      r.push(atual);
      atual = porOid.get(atual)?.chefiaEntraOid ?? null;
    }
    return r;
  };

  const abaixo = (id: string) => {
    const r = new Set<string>();
    const raiz = porId.get(id);
    if (!raiz) return r;
    const fila = [raiz.entraOid];
    while (fila.length) {
      for (const f of filhos.get(fila.shift()!) ?? []) {
        if (r.has(f.id)) continue;
        r.add(f.id);
        fila.push(f.entraOid);
      }
    }
    return r;
  };

  return {
    pessoas,
    porId: (id) => porId.get(id),
    porOid: (oid) => porOid.get(oid),
    cadeiaAcima,
    abaixo,
    equipaDireta: (id) => {
      const p = porId.get(id);
      return p ? (filhos.get(p.entraOid) ?? []).map((f) => f.id) : [];
    },
    alvo: (id) => {
      const p = porId.get(id);
      if (!p?.ativa) return null;
      return {
        pessoaId: p.id,
        entraOid: p.entraOid,
        chefiaEntraOid: p.chefiaEntraOid,
        cadeiaChefias: cadeiaAcima(id),
      };
    },
  };
}

/** A chefia como aparece na ficha e nos resultados (RF32). */
export function chefiaDe(h: Hierarquia, p: PessoaHierarquia) {
  if (!p.chefiaEntraOid) return null;
  const c = h.porOid(p.chefiaEntraOid);
  return c ? { pessoaId: c.id, nome: c.nome } : { pessoaId: null, nome: 'Fora da área' };
}

/** Para o filtro "Team lead" da pesquisa: quem tem pessoas ativas a reportar-lhe. */
export function listarChefias(pool: pg.Pool, u: Utilizador): Promise<ListaChefias> {
  exigir(pode.pesquisar(u), 'Só quem pesquisa vê esta lista.');
  return emTransacao(pool, { areaId: u.areaId, entraOid: u.entraOid }, async (tx) => {
    const h = await lerHierarquia(tx);
    const visiveis = pode.pesquisarAreaToda(u) ? null : new Set([u.pessoaId, ...h.abaixo(u.pessoaId)]);
    return {
      chefias: h.pessoas
        .filter((p) => p.ativa && (!visiveis || visiveis.has(p.id)))
        .map((p) => ({ pessoaId: p.id, nome: p.nome, equipa: h.equipaDireta(p.id).length }))
        .filter((c) => c.equipa > 0)
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-PT')),
    };
  });
}

/** Para os outros módulos: o alvo de uma ação, já com a cadeia de chefias. */
export async function alvoPessoa(tx: Transacao, pessoaId: string): Promise<AlvoPessoa | null> {
  const [p] = await tx.bd.select({ id: pessoa.id }).from(pessoa).where(eq(pessoa.id, pessoaId));
  if (!p) return null;
  return (await lerHierarquia(tx)).alvo(pessoaId);
}
