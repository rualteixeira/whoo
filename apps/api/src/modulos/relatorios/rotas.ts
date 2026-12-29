import { RelatorioAtraso } from '@whoo/contracts';
import type { FastifyInstance } from 'fastify';
import { exigirUtilizador, type Dependencias } from '../../http.ts';
import { perfisEmAtraso } from './servico.ts';

export async function rotasRelatorios(api: FastifyInstance, d: Dependencias) {
  // RF19
  api.get('/relatorios/atraso', async (req) =>
    RelatorioAtraso.parse(await perfisEmAtraso(d.pool, exigirUtilizador(req))),
  );
}
