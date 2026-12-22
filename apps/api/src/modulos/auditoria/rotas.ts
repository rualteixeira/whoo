import { ListaAuditoria } from '@whoo/contracts';
import type { FastifyInstance } from 'fastify';
import { exigirUtilizador, type Dependencias } from '../../http.ts';
import { listarAuditoria } from './servico.ts';

export async function rotasAuditoria(api: FastifyInstance, d: Dependencias) {
  api.get('/auditoria', async (req) =>
    ListaAuditoria.parse(await listarAuditoria(d.pool, exigirUtilizador(req))),
  );
}
