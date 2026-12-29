// Carga fictícia de desenvolvimento: respeita as regras de domínio e deixa os e2e do perfil a zero.
import { inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { carregarAvaliacoesFicticias } from '../src/bd/avaliacoes-ficticias.ts';
import { emTransacao } from '../src/bd/contexto.ts';
import { avaliacao, pessoa } from '../src/bd/esquema.ts';
import { carregarPedidosFicticios } from '../src/bd/pedidos-ficticios.ts';
import { AREA_FICTICIA } from '../src/modulos/pessoas/dados-ficticios.ts';
import { criarAmbiente, OID, oidFicticio, type Ambiente } from './ajuda/ambiente.ts';
import { clienteDe } from './ajuda/cliente.ts';

const A = AREA_FICTICIA.id;
let amb: Ambiente;

beforeAll(async () => {
  amb = await criarAmbiente();
});
afterAll(async () => amb?.fechar());

describe('avaliações fictícias', () => {
  it('carrega uma só vez', async () => {
    expect(await carregarAvaliacoesFicticias(amb.pool, A)).toBe(true);
    expect(await carregarAvaliacoesFicticias(amb.pool, A)).toBe(false);
  });

  it('as pessoas dos e2e do perfil e os inativos ficam sem respostas', async () => {
    const oids = [13, 14, 15, 16, 17, 18, 19, 20, 31].map(oidFicticio);
    const linhas = await emTransacao(amb.pool, { areaId: A }, async (tx) => {
      const ids = (
        await tx.bd.select({ id: pessoa.id }).from(pessoa).where(inArray(pessoa.entraOid, oids))
      ).map((p) => p.id);
      return tx.bd.select().from(avaliacao).where(inArray(avaliacao.pessoaId, ids));
    });
    expect(linhas).toEqual([]);
  });

  it('mostra na pesquisa níveis validados, declarados e perfis desatualizados', async () => {
    const app = await amb.criarApp();
    const jorge = clienteDe(app, await amb.entrar(app, OID.requisitante));
    const r = await jorge.pesquisar({});
    const comDados = r.pessoas.filter((p) => p.atualizadoEm);
    expect(comDados.length).toBeGreaterThan(15);
    expect(comDados.some((p) => p.desatualizado)).toBe(true);
    expect(comDados.some((p) => !p.desatualizado)).toBe(true);
    expect(r.pessoas.some((p) => p.competencias.some((c) => c.validacao))).toBe(true);
    expect(r.pessoas.some((p) => p.disponibilidade?.estado === 'em_projeto')).toBe(true);
  });
});

describe('pedidos fictícios', () => {
  it('carregam uma só vez, com um pedido em cada estado', async () => {
    expect(await carregarPedidosFicticios(amb.pool, A)).toBe(true);
    expect(await carregarPedidosFicticios(amb.pool, A)).toBe(false);
    const app = await amb.criarApp();
    const luisa = clienteDe(app, await amb.entrar(app, oidFicticio(3)));
    const r = await luisa.pedidos();
    expect(r.porEstado).toEqual({ aberto: 1, em_avaliacao: 1, satisfeito: 1, fechado_sem_satisfacao: 1 });
    const satisfeito = r.pedidos.find((p) => p.estado === 'satisfeito')!;
    expect(satisfeito).toMatchObject({ quantidade: 1, atribuidos: 1 });
  });
});

describe('lembretes fictícios', () => {
  it('há lembretes e cópias ao team lead para os perfis fictícios desatualizados', async () => {
    const { gerarLembretes } = await import('../src/modulos/notificacoes/servico.ts');
    expect(await gerarLembretes(amb.pool, A)).toBeGreaterThan(0);
    const app = await amb.criarApp();
    const teresa = clienteDe(app, await amb.entrar(app, OID.admin));
    const tipos = new Set((await teresa.notificacoes()).notificacoes.map((n) => n.tipo));
    expect(tipos).toEqual(new Set(['convite_proposta', 'lembrete_trimestral', 'copia_team_lead']));
  });
});

describe('certificações, interesses e propostas fictícios (fase 6)', () => {
  it('carregam uma vez, com uma certificação a expirar, quem ensina e propostas juntas', async () => {
    const { carregarDesenvolvimentoFicticio } = await import('../src/bd/desenvolvimento-ficticio.ts');
    const { gerarLembretes } = await import('../src/modulos/notificacoes/servico.ts');
    expect(await carregarDesenvolvimentoFicticio(amb.pool, A)).toBe(true);
    expect(await carregarDesenvolvimentoFicticio(amb.pool, A)).toBe(false);

    const app = await amb.criarApp();
    const teresa = clienteDe(app, await amb.entrar(app, OID.admin));
    const { pendentes } = await teresa.propostas();
    expect(pendentes.find((p) => p.textoNormalizado === 'ferramenta ficticia de carga')?.pessoas).toBe(2);
    const { areas } = await teresa.partilha();
    expect(areas.flatMap((a) => a.pessoas.map((p) => p.nome))).toEqual(
      expect.arrayContaining(['Ana Exemplo', 'Rui Exemplo', 'Hugo Exemplo']),
    );
    const carla = clienteDe(app, await amb.entrar(app, oidFicticio(10)));
    expect((await carla.certificacoes()).certificacoes.map((c) => c.situacao)).toEqual(['a_expirar']);

    await gerarLembretes(amb.pool, A);
    const alertas = (await teresa.notificacoes()).notificacoes.filter(
      (n) => n.tipo === 'certificacao_a_expirar',
    );
    expect(alertas.map((n) => n.destinatario.nome)).toEqual(['Carla Exemplo']);
  });
});
