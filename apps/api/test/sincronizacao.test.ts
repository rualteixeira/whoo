// RF32 (parte da fase 1): hierarquia do Entra, uma só chefia, ID Entra como chave, pertença à área (D-15).
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { emTransacao } from '../src/bd/contexto.ts';
import { auditoria, pessoa } from '../src/bd/esquema.ts';
import { AREA_FICTICIA } from '../src/modulos/pessoas/dados-ficticios.ts';
import { criarDiretorioSimulado } from '../src/modulos/pessoas/diretorio-simulado.ts';
import type { PessoaDiretorio } from '../src/modulos/pessoas/diretorio.ts';
import { aplicarSincronizacao, sincronizarArea } from '../src/modulos/pessoas/servico.ts';
import { sincronizarTodasAsAreas } from '../src/tarefas/tarefas.ts';
import { AREA_B, criarAmbiente, OID, type Ambiente } from './ajuda/ambiente.ts';

let amb: Ambiente;
const A = AREA_FICTICIA.id;

const pessoasDe = (area: string) =>
  emTransacao(amb.pool, { areaId: area }, (tx) => tx.bd.select().from(pessoa));
const porOid = async (area: string, oid: string) => (await pessoasDe(area)).find((p) => p.entraOid === oid);
const auditoriaDe = (area: string, id: string) =>
  emTransacao(amb.pool, { areaId: area }, (tx) =>
    tx.bd.select().from(auditoria).where(eq(auditoria.entidadeId, id)),
  );

/** A organização da área A com uma alteração aplicada. */
function organizacaoCom(alterar: (o: PessoaDiretorio[]) => PessoaDiretorio[]) {
  return alterar(amb.organizacao.map((p) => ({ ...p })));
}

beforeAll(async () => {
  amb = await criarAmbiente();
});
afterAll(async () => amb?.fechar());

describe('sincronização de pessoas com o Entra ID', () => {
  it('traz o responsável e toda a gente abaixo dele, e mais ninguém', async () => {
    const oids = (await pessoasDe(A)).map((p) => p.entraOid);
    expect(oids).toContain(OID.admin);
    expect(oids).toContain(OID.colaborador);
    expect(oids).not.toContain(OID.foraDaArea);
    expect(oids).not.toContain('00000000-0000-4000-8000-000000000090');
    expect(oids).not.toContain(OID.colaboradorB);
  });

  it('guarda uma só chefia por pessoa, vinda do diretório', async () => {
    const ana = await porOid(A, OID.colaborador);
    expect(ana?.chefiaEntraOid).toBe(OID.teamLead);
  });

  it('uma conta desativada no Entra fica inativa', async () => {
    expect((await porOid(A, OID.inativo))?.estado).toBe('inativo');
  });

  it('uma mudança de email atualiza a mesma pessoa (a chave é o ID Entra)', async () => {
    const antes = (await porOid(A, OID.colaborador))!;
    const org = organizacaoCom((o) =>
      o.map((p) => (p.entraOid === OID.colaborador ? { ...p, email: 'ana.nova@exemplo.invalid' } : p)),
    );
    const r = await sincronizarArea(amb.pool, criarDiretorioSimulado(org), A);
    expect(r).toMatchObject({ criadas: 0, atualizadas: 1, inativadas: 0 });
    const depois = (await porOid(A, OID.colaborador))!;
    expect(depois.id).toBe(antes.id);
    expect(depois.email).toBe('ana.nova@exemplo.invalid');
    const reg = (await auditoriaDe(A, antes.id)).find((x) => x.acao === 'pessoa.atualizada')!;
    expect(reg.autorTipo).toBe('sistema');
    expect(reg.depois).toEqual({ email: 'ana.nova@exemplo.invalid' });
  });

  it('uma mudança de chefia fica registada', async () => {
    const org = organizacaoCom((o) =>
      o.map((p) =>
        p.entraOid === OID.colaborador ? { ...p, chefiaEntraOid: '00000000-0000-4000-8000-000000000005' } : p,
      ),
    );
    await sincronizarArea(amb.pool, criarDiretorioSimulado(org), A);
    const ana = (await porOid(A, OID.colaborador))!;
    expect(ana.chefiaEntraOid).toBe('00000000-0000-4000-8000-000000000005');
    const reg = (await auditoriaDe(A, ana.id)).find(
      (x) =>
        x.acao === 'pessoa.atualizada' &&
        (x.depois as Record<string, unknown>)['chefiaEntraOid'] !== undefined,
    )!;
    expect(reg.antes).toMatchObject({ chefiaEntraOid: OID.teamLead });
  });

  it('quem sai da hierarquia da área passa a inativo, sem ser apagado (D-14)', async () => {
    const org = organizacaoCom((o) =>
      o.map((p) =>
        p.entraOid === OID.colaborador ? { ...p, chefiaEntraOid: '00000000-0000-4000-8000-000000000091' } : p,
      ),
    );
    const r = await sincronizarArea(amb.pool, criarDiretorioSimulado(org), A);
    expect(r.inativadas).toBe(1);
    const ana = (await porOid(A, OID.colaborador))!;
    expect(ana.estado).toBe('inativo');
    expect((await auditoriaDe(A, ana.id)).map((x) => x.acao)).toContain('pessoa.inativada');
    // Volta à área: fica ativa outra vez, com o mesmo id.
    await sincronizarArea(amb.pool, criarDiretorioSimulado(amb.organizacao), A);
    expect((await porOid(A, OID.colaborador))!).toMatchObject({ id: ana.id, estado: 'ativo' });
  });

  it('um diretório com a mesma pessoa duas vezes é recusado e nada muda', async () => {
    const antes = await pessoasDe(A);
    const lista = await criarDiretorioSimulado(amb.organizacao).listarAbaixoDe(OID.admin);
    await expect(
      aplicarSincronizacao(amb.pool, A, [...lista, { ...lista[5]!, email: 'x@exemplo.invalid' }]),
    ).rejects.toThrow(/duas vezes/);
    expect(await pessoasDe(A)).toEqual(antes);
  });

  it('um diretório vazio não inativa a área inteira', async () => {
    await expect(sincronizarArea(amb.pool, criarDiretorioSimulado([]), A)).rejects.toThrow(
      /não devolveu ninguém/,
    );
    expect((await porOid(A, OID.colaborador))?.estado).toBe('ativo');
  });

  it('a tarefa noturna sincroniza todas as áreas, e uma falha numa não trava as outras', async () => {
    const erros: object[] = [];
    const info: object[] = [];
    const soAreaB = criarDiretorioSimulado(amb.organizacao.filter((p) => p.entraOid !== OID.admin));
    await sincronizarTodasAsAreas(amb.pool, soAreaB, {
      info: (o) => info.push(o),
      error: (o) => erros.push(o),
    });
    expect(erros).toEqual([expect.objectContaining({ area: AREA_FICTICIA.codigo })]);
    expect(info).toEqual([expect.objectContaining({ area: AREA_B.codigo })]);
    // A área A ficou como estava.
    expect((await porOid(A, OID.colaborador))?.estado).toBe('ativo');
  });
});
