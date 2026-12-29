import {
  ConfirmarPedido,
  ValidarPedido,
  GuardarAreaPedido,
  Historico,
  MinhasAvaliacoes,
  Rascunho,
  RespostasArea,
  ResultadoGuardarArea,
  SugerirDoCv,
  SugestoesCv,
  Uuid,
} from '@whoo/contracts';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { analisar, exigirUtilizador, type Dependencias } from '../../http.ts';
import * as s from './servico.ts';

const ParamsArea = z.object({ areaId: Uuid });
const ParamsCompetencia = z.object({ competenciaId: Uuid });

/** A autoavaliação é sempre da própria pessoa: o ID vem da sessão, nunca do pedido. */
export async function rotasAvaliacoes(api: FastifyInstance, d: Dependencias) {
  // RF31: o texto do CV vem do browser e só serve para esta procura.
  api.post('/eu/cv/sugestoes', async (req) => {
    const { texto } = analisar(SugerirDoCv, req.body);
    return SugestoesCv.parse(await s.sugestoesDoCv(d.pool, exigirUtilizador(req), texto));
  });

  api.get('/eu/avaliacoes', async (req) =>
    MinhasAvaliacoes.parse(await s.minhasAvaliacoes(d.pool, exigirUtilizador(req))),
  );

  api.get('/eu/avaliacoes/areas/:areaId', async (req) => {
    const u = exigirUtilizador(req);
    const { areaId } = analisar(ParamsArea, req.params);
    return RespostasArea.parse(await s.respostasArea(d.pool, u, areaId));
  });

  api.put('/eu/avaliacoes/areas/:areaId/rascunho', async (req, reply) => {
    const u = exigirUtilizador(req);
    const { areaId } = analisar(ParamsArea, req.params);
    await s.guardarRascunho(d.pool, u, areaId, analisar(Rascunho, req.body));
    return reply.status(204).send();
  });

  api.delete('/eu/avaliacoes/areas/:areaId/rascunho', async (req, reply) => {
    const u = exigirUtilizador(req);
    const { areaId } = analisar(ParamsArea, req.params);
    await s.descartarRascunho(d.pool, u, areaId);
    return reply.status(204).send();
  });

  api.post('/eu/avaliacoes/areas/:areaId', async (req) => {
    const u = exigirUtilizador(req);
    const { areaId } = analisar(ParamsArea, req.params);
    return ResultadoGuardarArea.parse(
      await s.guardarArea(d.pool, u, areaId, analisar(GuardarAreaPedido, req.body)),
    );
  });

  api.post('/eu/avaliacoes/confirmacoes', async (req, reply) => {
    const u = exigirUtilizador(req);
    await s.confirmar(d.pool, u, analisar(ConfirmarPedido, req.body).competenciaId);
    return reply.status(204).send();
  });

  // RF05: a chefia direta valida um nível de uma pessoa da equipa.
  api.post('/pessoas/:pessoaId/validacoes', async (req, reply) => {
    const u = exigirUtilizador(req);
    const { pessoaId } = analisar(z.object({ pessoaId: Uuid }), req.params);
    await s.validar(d.pool, u, pessoaId, analisar(ValidarPedido, req.body).competenciaId);
    return reply.status(204).send();
  });

  api.get('/eu/avaliacoes/historico/:competenciaId', async (req) => {
    const u = exigirUtilizador(req);
    const { competenciaId } = analisar(ParamsCompetencia, req.params);
    return Historico.parse(await s.historico(d.pool, u, competenciaId));
  });
}
