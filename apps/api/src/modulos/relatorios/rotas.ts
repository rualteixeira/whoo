import {
  FiltroIndicadores,
  FiltroMapa,
  FormatoExportacao,
  IndicadoresPedidos,
  MapaCompetencias,
  PesquisaPedido,
  RelatorioAtraso,
} from '@whoo/contracts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { analisar, exigirUtilizador, type Dependencias } from '../../http.ts';
import { pesquisar } from '../pesquisa/servico.ts';
import {
  exportar,
  indicadoresPedidos,
  mapaCompetencias,
  perfisEmAtraso,
  tabelaAtraso,
  tabelaIndicadores,
  tabelaMapa,
  tabelaPesquisa,
  type Ficheiro,
} from './servico.ts';

const formatoDe = (req: FastifyRequest) =>
  analisar(z.object({ formato: FormatoExportacao }), req.query).formato;

function enviar(reply: FastifyReply, f: Ficheiro) {
  return reply
    .header('content-type', f.tipo)
    .header('content-disposition', `attachment; filename="${f.nome}"`)
    .header('cache-control', 'no-store')
    .send(f.conteudo);
}

export async function rotasRelatorios(api: FastifyInstance, d: Dependencias) {
  // RF19
  api.get('/relatorios/atraso', async (req) =>
    RelatorioAtraso.parse(await perfisEmAtraso(d.pool, exigirUtilizador(req))),
  );

  // RF20
  api.get('/relatorios/competencias', async (req) =>
    MapaCompetencias.parse(
      await mapaCompetencias(d.pool, exigirUtilizador(req), analisar(FiltroMapa, req.query)),
    ),
  );

  // RF21
  api.get('/relatorios/pedidos', async (req) =>
    IndicadoresPedidos.parse(
      await indicadoresPedidos(d.pool, exigirUtilizador(req), analisar(FiltroIndicadores, req.query)),
    ),
  );

  // RF22: cada exportação usa o mesmo serviço, e por isso as mesmas permissões, do seu ecrã.
  api.get('/relatorios/atraso/exportar', async (req, reply) => {
    const u = exigirUtilizador(req);
    const formato = formatoDe(req);
    const t = tabelaAtraso(await perfisEmAtraso(d.pool, u));
    return enviar(reply, await exportar(d.pool, u, 'atraso', formato, t, {}));
  });

  api.get('/relatorios/competencias/exportar', async (req, reply) => {
    const u = exigirUtilizador(req);
    const formato = formatoDe(req);
    const f = analisar(FiltroMapa, req.query);
    const t = tabelaMapa(await mapaCompetencias(d.pool, u, f));
    return enviar(reply, await exportar(d.pool, u, 'mapa', formato, t, f));
  });

  api.get('/relatorios/pedidos/exportar', async (req, reply) => {
    const u = exigirUtilizador(req);
    const formato = formatoDe(req);
    const f = analisar(FiltroIndicadores, req.query);
    const t = await tabelaIndicadores(d.pool, u, f);
    return enviar(reply, await exportar(d.pool, u, 'pedidos', formato, t, f));
  });

  // POST como a pesquisa, porque leva a mesma estrutura no corpo; não altera nada além da auditoria.
  api.post('/pesquisa/exportar', async (req, reply) => {
    const u = exigirUtilizador(req);
    const formato = formatoDe(req);
    const p = analisar(PesquisaPedido, req.body ?? {});
    const t = tabelaPesquisa(await pesquisar(d.pool, u, p));
    return enviar(reply, await exportar(d.pool, u, 'pesquisa', formato, t, p));
  });
}
