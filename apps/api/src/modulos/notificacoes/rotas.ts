import { ListaNotificacoes, ResultadoLembretes, Revisao } from '@whoo/contracts';
import type { FastifyInstance } from 'fastify';
import { exigirUtilizador, type Dependencias } from '../../http.ts';
import { criarCanalDesligado } from './canal.ts';
import { correrLembretes, listarNotificacoes, minhaRevisao } from './servico.ts';

export async function rotasNotificacoes(api: FastifyInstance, d: Dependencias) {
  const canal = d.canal ?? criarCanalDesligado();

  // RF17 e RF18: o que a própria pessoa tem para rever.
  api.get('/eu/revisao', async (req) => Revisao.parse(await minhaRevisao(d.pool, exigirUtilizador(req))));

  // Registo do que foi, ou seria, enviado.
  api.get('/notificacoes', async (req) =>
    ListaNotificacoes.parse(await listarNotificacoes(d.pool, canal, exigirUtilizador(req))),
  );

  api.post('/notificacoes/lembretes', async (req) =>
    ResultadoLembretes.parse(await correrLembretes(d.pool, canal, d.config.urlWeb, exigirUtilizador(req))),
  );
}
