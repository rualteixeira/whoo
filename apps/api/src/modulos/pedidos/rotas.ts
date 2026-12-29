import {
  CriarPedido,
  Criado,
  DecidirAtribuicao,
  DetalhePedido,
  FecharPedido,
  FiltroPedidos,
  ListaPedidos,
  ProporPedido,
  ResultadoPesquisa,
  Uuid,
} from '@whoo/contracts';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { analisar, exigirUtilizador, type Dependencias } from '../../http.ts';
import {
  criarPedido,
  decidir,
  fecharSemSatisfacao,
  listarPedidos,
  obterPedido,
  passarAEmAvaliacao,
  propor,
  sugerirCandidatos,
} from './servico.ts';

const ParamsPedido = z.object({ id: Uuid });

export async function rotasPedidos(api: FastifyInstance, d: Dependencias) {
  // RF16: lista com filtros por estado, requisitante, período e colaborador atribuído.
  api.get('/pedidos', async (req) => {
    const u = exigirUtilizador(req);
    return ListaPedidos.parse(await listarPedidos(d.pool, u, analisar(FiltroPedidos, req.query)));
  });

  // RF11
  api.post('/pedidos', async (req, reply) => {
    const u = exigirUtilizador(req);
    const criado = await criarPedido(d.pool, u, analisar(CriarPedido, req.body));
    return reply.status(201).send(Criado.parse(criado));
  });

  api.get('/pedidos/:id', async (req) => {
    const u = exigirUtilizador(req);
    const { id } = analisar(ParamsPedido, req.params);
    return DetalhePedido.parse(await obterPedido(d.pool, u, id));
  });

  // RF12
  api.get('/pedidos/:id/sugestoes', async (req) => {
    const u = exigirUtilizador(req);
    const { id } = analisar(ParamsPedido, req.params);
    const { soDisponiveis } = analisar(z.object({ soDisponiveis: z.literal('1').optional() }), req.query);
    return ResultadoPesquisa.parse(await sugerirCandidatos(d.pool, u, id, soDisponiveis === '1'));
  });

  // RF13
  api.post('/pedidos/:id/atribuicoes', async (req, reply) => {
    const u = exigirUtilizador(req);
    const { id } = analisar(ParamsPedido, req.params);
    await propor(d.pool, u, id, analisar(ProporPedido, req.body).pessoaId);
    return reply.status(204).send();
  });

  api.post('/pedidos/:id/atribuicoes/:atribuicaoId/decisao', async (req, reply) => {
    const u = exigirUtilizador(req);
    const { id, atribuicaoId } = analisar(z.object({ id: Uuid, atribuicaoId: Uuid }), req.params);
    await decidir(d.pool, u, id, atribuicaoId, analisar(DecidirAtribuicao, req.body).estado);
    return reply.status(204).send();
  });

  // RF14 e RF15
  api.post('/pedidos/:id/em-avaliacao', async (req, reply) => {
    const u = exigirUtilizador(req);
    const { id } = analisar(ParamsPedido, req.params);
    await passarAEmAvaliacao(d.pool, u, id);
    return reply.status(204).send();
  });

  api.post('/pedidos/:id/fecho', async (req, reply) => {
    const u = exigirUtilizador(req);
    const { id } = analisar(ParamsPedido, req.params);
    await fecharSemSatisfacao(d.pool, u, id, analisar(FecharPedido, req.body ?? {}).motivo);
    return reply.status(204).send();
  });
}
