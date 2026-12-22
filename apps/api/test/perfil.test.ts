// RF01: o colaborador vê e edita a sua caracterização (F01). Sem resposta não é zero.
import type { ClienteApi } from '@whoo/contracts';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { emTransacao } from '../src/bd/contexto.ts';
import { auditoria, pessoa } from '../src/bd/esquema.ts';
import { AREA_FICTICIA } from '../src/modulos/pessoas/dados-ficticios.ts';
import { criarAmbiente, OID, oidFicticio, type Ambiente } from './ajuda/ambiente.ts';
import { clienteDe, falhaCom } from './ajuda/cliente.ts';

let amb: Ambiente;
let app: FastifyInstance;
let ana: ClienteApi;

beforeAll(async () => {
  amb = await criarAmbiente();
  app = await amb.criarApp();
  ana = clienteDe(app, await amb.entrar(app, OID.colaborador));
});
afterAll(async () => amb?.fechar());

describe('caracterização (RF01)', () => {
  it('antes de responder, tudo está vazio e nada é zero', async () => {
    expect(await ana.perfil()).toEqual({
      funcaoAtualId: null,
      anosTi: null,
      especialidades: [],
      funcoesAnterioresIds: [],
      atualizadoEm: null,
    });
  });

  it('guarda função atual, anos em TI, anos por especialidade e funções anteriores', async () => {
    const c = await ana.catalogo();
    const atual = c.funcoes.find((f) => f.podeSerAtual)!;
    const anterior = c.funcoes.find((f) => !f.podeSerAtual)!;
    const [qualidade, devops] = c.especialidades;
    const dados = {
      funcaoAtualId: atual.id,
      anosTi: 7,
      especialidades: [
        { especialidadeId: qualidade!.id, anos: 5 },
        { especialidadeId: devops!.id, anos: 0 },
      ],
      funcoesAnterioresIds: [anterior.id],
    };
    const guardado = await ana.guardarPerfil(dados);
    expect(guardado.atualizadoEm).not.toBeNull();
    const lido = await ana.perfil();
    expect(lido.funcaoAtualId).toBe(atual.id);
    expect(lido.anosTi).toBe(7);
    expect(lido.especialidades).toEqual(expect.arrayContaining(dados.especialidades));
    expect(lido.funcoesAnterioresIds).toEqual([anterior.id]);
  });

  it('apagar uma resposta deixa-a vazia, não a põe a zero', async () => {
    const antes = await ana.perfil();
    await ana.guardarPerfil({ ...antes, anosTi: null });
    expect((await ana.perfil()).anosTi).toBeNull();
  });

  it('recusa uma função que não pode ser atual, IDs desconhecidos e repetidos', async () => {
    const c = await ana.catalogo();
    const anterior = c.funcoes.find((f) => !f.podeSerAtual)!;
    const base = { funcaoAtualId: null, anosTi: null, especialidades: [], funcoesAnterioresIds: [] };
    await falhaCom(ana.guardarPerfil({ ...base, funcaoAtualId: anterior.id }), 400);
    await falhaCom(ana.guardarPerfil({ ...base, funcoesAnterioresIds: [crypto.randomUUID()] }), 400);
    await falhaCom(ana.guardarPerfil({ ...base, funcoesAnterioresIds: [anterior.id, anterior.id] }), 400);
    await falhaCom(ana.guardarPerfil({ ...base, anosTi: -1 }), 400);
  });

  it('cada alteração fica na auditoria com autor', async () => {
    const anaId = await emTransacao(amb.pool, { areaId: AREA_FICTICIA.id }, async (tx) => {
      const [p] = await tx.bd
        .select({ id: pessoa.id })
        .from(pessoa)
        .where(eq(pessoa.entraOid, OID.colaborador));
      return p!.id;
    });
    const registos = await emTransacao(amb.pool, { areaId: AREA_FICTICIA.id }, (tx) =>
      tx.bd
        .select()
        .from(auditoria)
        .where(and(eq(auditoria.entidadeId, anaId), eq(auditoria.acao, 'caracterizacao.alterada'))),
    );
    expect(registos.length).toBeGreaterThanOrEqual(2);
    expect(registos.every((r) => r.autorPessoaId === anaId)).toBe(true);
  });

  it('cada pessoa só vê a sua caracterização', async () => {
    const outra = clienteDe(app, await amb.entrar(app, oidFicticio(9)));
    expect((await outra.perfil()).anosTi).toBeNull();
  });
});
