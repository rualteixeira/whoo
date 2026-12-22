import { criarClienteApi, type ClienteApi, type FuncaoFetch } from '@whoo/contracts';
import type { FastifyInstance } from 'fastify';

/**
 * O cliente da API de `contracts` (o mesmo da web e da futura app móvel), ligado ao Fastify
 * por `inject`, com o cookie de sessão de uma pessoa.
 */
export function clienteDe(app: FastifyInstance, cookie: string): ClienteApi {
  const fetch: FuncaoFetch = async (url, o = {}) => {
    const r = await app.inject({
      method: (o.method ?? 'GET') as 'GET',
      url: url.replace(/^https?:\/\/[^/]+/, ''),
      headers: { ...o.headers, cookie },
      ...(o.body !== undefined && { payload: o.body }),
    });
    return {
      ok: r.statusCode >= 200 && r.statusCode < 300,
      status: r.statusCode,
      json: async () => JSON.parse(r.body) as unknown,
    };
  };
  return criarClienteApi({ urlBase: '', fetch });
}

/** Espera que a promessa falhe com este estado HTTP. */
export async function falhaCom(p: Promise<unknown>, estado: number): Promise<string> {
  try {
    await p;
  } catch (e) {
    const erro = e as { estado?: number; message: string };
    if (erro.estado === estado) return erro.message;
    throw new Error(`Esperava ${estado}, recebi ${erro.estado ?? '?'}: ${erro.message}`);
  }
  throw new Error(`Esperava ${estado}, mas o pedido passou.`);
}
