import {
  AlterarAreaPedido,
  AlterarCompetenciaPedido,
  AlterarGrupoPedido,
  Catalogo,
  ContextoPedido,
  Criado,
  CriarAreaPedido,
  CriarCompetenciaPedido,
  CriarGrupoPedido,
  DecidirProposta,
  FundirPedido,
  ListaPropostas,
  MinhasPropostas,
  ProporCompetencias,
  ResultadoPropostas,
  Uuid,
} from '@whoo/contracts';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { analisar, exigirUtilizador, type Dependencias } from '../../http.ts';
import * as propostas from './propostas.ts';
import * as s from './servico.ts';

const ParamsId = z.object({ id: Uuid });
const ParamsContexto = z.object({ id: Uuid, grupoId: Uuid });
const Consulta = z.object({ incluirInativos: z.enum(['0', '1']).optional() });

export async function rotasCatalogo(api: FastifyInstance, d: Dependencias) {
  // RF25: o texto livre gera propostas; o gestor de competências decide.
  api.post('/eu/propostas', async (req) =>
    ResultadoPropostas.parse(
      await propostas.proporCompetencias(
        d.pool,
        exigirUtilizador(req),
        analisar(ProporCompetencias, req.body),
      ),
    ),
  );
  api.get('/eu/propostas', async (req) =>
    MinhasPropostas.parse(await propostas.minhasPropostas(d.pool, exigirUtilizador(req))),
  );
  api.get('/catalogo/propostas', async (req) =>
    ListaPropostas.parse(await propostas.listarPropostas(d.pool, exigirUtilizador(req))),
  );
  api.post('/catalogo/propostas/decisao', async (req, reply) => {
    await propostas.decidirProposta(d.pool, exigirUtilizador(req), analisar(DecidirProposta, req.body));
    return reply.status(204).send();
  });

  api.get('/catalogo', async (req) => {
    const { incluirInativos } = analisar(Consulta, req.query);
    return Catalogo.parse(await s.obterCatalogo(d.pool, exigirUtilizador(req), incluirInativos === '1'));
  });

  api.post('/catalogo/areas', async (req, reply) => {
    const r = await s.criarAreaCompetencia(
      d.pool,
      exigirUtilizador(req),
      analisar(CriarAreaPedido, req.body),
    );
    return reply.status(201).send(Criado.parse(r));
  });
  api.patch('/catalogo/areas/:id', async (req, reply) => {
    const u = exigirUtilizador(req);
    const { id } = analisar(ParamsId, req.params);
    await s.alterarAreaCompetencia(d.pool, u, id, analisar(AlterarAreaPedido, req.body));
    return reply.status(204).send();
  });
  api.post('/catalogo/areas/:id/descontinuar', async (req, reply) => {
    const u = exigirUtilizador(req);
    await s.descontinuarAreaCompetencia(d.pool, u, analisar(ParamsId, req.params).id);
    return reply.status(204).send();
  });
  api.post('/catalogo/areas/:id/fundir', async (req, reply) => {
    const u = exigirUtilizador(req);
    const { id } = analisar(ParamsId, req.params);
    await s.fundirAreaCompetencia(d.pool, u, id, analisar(FundirPedido, req.body).destinoId);
    return reply.status(204).send();
  });

  api.post('/catalogo/grupos', async (req, reply) => {
    const r = await s.criarGrupo(d.pool, exigirUtilizador(req), analisar(CriarGrupoPedido, req.body));
    return reply.status(201).send(Criado.parse(r));
  });
  api.patch('/catalogo/grupos/:id', async (req, reply) => {
    const u = exigirUtilizador(req);
    const { id } = analisar(ParamsId, req.params);
    await s.alterarGrupo(d.pool, u, id, analisar(AlterarGrupoPedido, req.body).nome);
    return reply.status(204).send();
  });

  api.post('/catalogo/competencias', async (req, reply) => {
    const r = await s.criarCompetencia(
      d.pool,
      exigirUtilizador(req),
      analisar(CriarCompetenciaPedido, req.body),
    );
    return reply.status(201).send(Criado.parse(r));
  });
  api.patch('/catalogo/competencias/:id', async (req, reply) => {
    const u = exigirUtilizador(req);
    const { id } = analisar(ParamsId, req.params);
    await s.alterarCompetencia(d.pool, u, id, analisar(AlterarCompetenciaPedido, req.body));
    return reply.status(204).send();
  });
  api.post('/catalogo/competencias/:id/contextos', async (req, reply) => {
    const u = exigirUtilizador(req);
    const { id } = analisar(ParamsId, req.params);
    await s.acrescentarContexto(d.pool, u, id, analisar(ContextoPedido, req.body).grupoId);
    return reply.status(204).send();
  });
  api.delete('/catalogo/competencias/:id/contextos/:grupoId', async (req, reply) => {
    const u = exigirUtilizador(req);
    const { id, grupoId } = analisar(ParamsContexto, req.params);
    await s.retirarContexto(d.pool, u, id, grupoId);
    return reply.status(204).send();
  });
  api.post('/catalogo/competencias/:id/descontinuar', async (req, reply) => {
    const u = exigirUtilizador(req);
    await s.descontinuarCompetencia(d.pool, u, analisar(ParamsId, req.params).id);
    return reply.status(204).send();
  });
  api.post('/catalogo/competencias/:id/fundir', async (req, reply) => {
    const u = exigirUtilizador(req);
    const { id } = analisar(ParamsId, req.params);
    await s.fundirCompetencia(d.pool, u, id, analisar(FundirPedido, req.body).destinoId);
    return reply.status(204).send();
  });
}
