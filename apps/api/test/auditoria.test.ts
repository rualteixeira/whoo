// RF24 e regra 11: as alterações registam autor e data, na mesma transação.
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { emTransacao } from '../src/bd/contexto.ts';
import { auditoria, papelAtribuido, pessoa } from '../src/bd/esquema.ts';
import { registarAuditoria } from '../src/modulos/auditoria/servico.ts';
import { AREA_FICTICIA } from '../src/modulos/pessoas/dados-ficticios.ts';
import { criarAmbiente, OID, type Ambiente } from './ajuda/ambiente.ts';

let amb: Ambiente;
let app: FastifyInstance;
const A = AREA_FICTICIA.id;

async function idDe(entraOid: string) {
  return emTransacao(amb.pool, { areaId: A }, async (tx) => {
    const [p] = await tx.bd.select({ id: pessoa.id }).from(pessoa).where(eq(pessoa.entraOid, entraOid));
    return p!.id;
  });
}

beforeAll(async () => {
  amb = await criarAmbiente();
  app = await amb.criarApp();
});
afterAll(async () => amb?.fechar());

describe('auditoria', () => {
  it('atribuir e retirar um papel fica registado com autor e data', async () => {
    const cookie = await amb.entrar(app, OID.admin);
    const admin = await idDe(OID.admin);
    const ana = await idDe(OID.colaborador);
    const h = { cookie, 'x-whoo-pedido': '1' };
    expect(
      (await app.inject({ method: 'PUT', url: `/api/v1/pessoas/${ana}/papeis/requisitante`, headers: h }))
        .statusCode,
    ).toBe(204);
    expect(
      (await app.inject({ method: 'DELETE', url: `/api/v1/pessoas/${ana}/papeis/requisitante`, headers: h }))
        .statusCode,
    ).toBe(204);

    const registos = await emTransacao(amb.pool, { areaId: A }, (tx) =>
      tx.bd.select().from(auditoria).where(eq(auditoria.entidadeId, ana)),
    );
    const acoes = registos.filter((r) => r.acao.startsWith('papel.'));
    expect(acoes.map((r) => r.acao).sort()).toEqual(['papel.atribuido', 'papel.retirado']);
    for (const r of acoes) {
      expect(r.autorTipo).toBe('pessoa');
      expect(r.autorPessoaId).toBe(admin);
      expect(r.em).toBeInstanceOf(Date);
    }
  });

  it('o registo de auditoria e a alteração são da mesma transação (mesmo instante now())', async () => {
    const cookie = await amb.entrar(app, OID.admin);
    const joana = await idDe(oid(12));
    await app.inject({
      method: 'PUT',
      url: `/api/v1/pessoas/${joana}/papeis/gestor_recursos`,
      headers: { cookie, 'x-whoo-pedido': '1' },
    });
    const [papel, registo] = await emTransacao(
      amb.pool,
      { areaId: A },
      async (tx) =>
        [
          (await tx.bd.select().from(papelAtribuido).where(eq(papelAtribuido.pessoaId, joana)))[0]!,
          (await tx.bd.select().from(auditoria).where(eq(auditoria.entidadeId, joana))).find(
            (r) => r.acao === 'papel.atribuido',
          )!,
        ] as const,
    );
    expect(registo.em.getTime()).toBe(papel.atribuidoEm.getTime());
  });

  it('se a auditoria falhar, a alteração também não fica', async () => {
    const rui = await idDe(oid(13));
    await expect(
      emTransacao(amb.pool, { areaId: A }, async (tx) => {
        await tx.bd.insert(papelAtribuido).values({ areaId: A, pessoaId: rui, papel: 'requisitante' });
        // Autor inválido (não é UUID): o INSERT da auditoria falha.
        await registarAuditoria(tx, {
          areaId: A,
          entidade: 'pessoa',
          entidadeId: rui,
          acao: 'papel.atribuido',
          autor: { tipo: 'pessoa', pessoaId: 'nao-e-uuid' },
        });
      }),
    ).rejects.toThrow();
    const papeis = await emTransacao(amb.pool, { areaId: A }, (tx) =>
      tx.bd.select().from(papelAtribuido).where(eq(papelAtribuido.pessoaId, rui)),
    );
    expect(papeis).toEqual([]);
  });

  it('a lista de auditoria só mostra registos da área de quem pede', async () => {
    const cookie = await amb.entrar(app, OID.adminB);
    const r = (await app.inject({ method: 'GET', url: '/api/v1/auditoria', headers: { cookie } })).json() as {
      registos: { entidadeId: string }[];
    };
    const ana = await idDe(OID.colaborador);
    expect(r.registos.length).toBeGreaterThan(0);
    expect(r.registos.map((x) => x.entidadeId)).not.toContain(ana);
  });
});

function oid(n: number) {
  return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
}
