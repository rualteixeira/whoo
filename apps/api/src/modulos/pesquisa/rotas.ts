import { Ficha, PesquisaPedido, ResultadoPesquisa, Uuid } from '@whoo/contracts';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { analisar, exigirUtilizador, type Dependencias } from '../../http.ts';
import { ficha, pesquisar } from './servico.ts';

export async function rotasPesquisa(api: FastifyInstance, d: Dependencias) {
  // POST porque o pedido tem uma estrutura (condições E/OU); não altera nada.
  api.post('/pesquisa', async (req) => {
    const u = exigirUtilizador(req);
    return ResultadoPesquisa.parse(await pesquisar(d.pool, u, analisar(PesquisaPedido, req.body ?? {})));
  });

  api.get('/pessoas/:pessoaId/ficha', async (req) => {
    const u = exigirUtilizador(req);
    const { pessoaId } = analisar(z.object({ pessoaId: Uuid }), req.params);
    return Ficha.parse(await ficha(d.pool, u, pessoaId));
  });
}
