// O adaptador do Graph contra respostas simuladas: ainda não há acesso ao Graph real.
import { describe, expect, it } from 'vitest';
import { criarDiretorioGraph } from '../src/modulos/pessoas/diretorio-graph.ts';

const u = (id: string, nome: string, extra: Record<string, unknown> = {}) => ({
  id,
  displayName: nome,
  mail: `${id}@exemplo.invalid`,
  jobTitle: 'Quality Engineer',
  accountEnabled: true,
  ...extra,
});

function graphFalso() {
  const pedidos: string[] = [];
  const R = '/directReports/microsoft.graph.user';
  const respostas: Record<string, unknown> = {
    '/users/r': u('r', 'Responsável Exemplo'),
    '/users/r/manager': { id: 'topo' },
    ['/users/r' + R]: { value: [u('a', 'A Exemplo')], '@odata.nextLink': 'https://graph.falso/v1.0/pagina2' },
    '/pagina2': { value: [u('b', 'B Exemplo', { accountEnabled: false })] },
    ['/users/a' + R]: {
      value: [u('c', 'C Exemplo', { mail: null, userPrincipalName: 'c@exemplo.invalid' })],
    },
    ['/users/b' + R]: { value: [] },
    // Um ciclo no diretório não pode pôr a sincronização em ciclo infinito.
    ['/users/c' + R]: { value: [u('r', 'Ciclo Exemplo')] },
  };
  const fn = (async (url: string | URL, init?: RequestInit) => {
    const s = String(url);
    pedidos.push(s);
    if (s.includes('/oauth2/v2.0/token')) {
      expect(init?.method).toBe('POST');
      return new Response(JSON.stringify({ access_token: 'tok', expires_in: 3600 }));
    }
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer tok');
    const corpo = respostas[new URL(s).pathname.replace('/v1.0', '')];
    return corpo === undefined ? new Response('{}', { status: 404 }) : new Response(JSON.stringify(corpo));
  }) as typeof fetch;
  return { fn, pedidos };
}

describe('diretório Microsoft Graph', () => {
  it('percorre a hierarquia abaixo do responsável, com paginação, e guarda a chefia de cada um', async () => {
    const { fn, pedidos } = graphFalso();
    const d = criarDiretorioGraph({
      tenantId: 't',
      clientId: 'c',
      clientSecret: 's',
      fetch: fn,
      urlGraph: 'https://graph.falso/v1.0',
      urlLogin: 'https://login.falso',
    });
    const lista = await d.listarAbaixoDe('r');
    expect(lista.map((p) => [p.entraOid, p.chefiaEntraOid])).toEqual([
      ['r', 'topo'],
      ['a', 'r'],
      ['b', 'r'],
      ['c', 'a'],
    ]);
    expect(lista.find((p) => p.entraOid === 'b')?.ativo).toBe(false);
    expect(lista.find((p) => p.entraOid === 'c')?.email).toBe('c@exemplo.invalid');
    // Um só pedido de token para a sincronização inteira.
    expect(pedidos.filter((p) => p.includes('/token')).length).toBe(1);
    expect(pedidos.some((p) => p.includes('/pagina2'))).toBe(true);
  });

  it('um responsável inexistente devolve uma lista vazia', async () => {
    const { fn } = graphFalso();
    const d = criarDiretorioGraph({
      tenantId: 't',
      clientId: 'c',
      clientSecret: 's',
      fetch: fn,
      urlGraph: 'https://graph.falso/v1.0',
      urlLogin: 'https://login.falso',
    });
    expect(await d.listarAbaixoDe('naoexiste')).toEqual([]);
  });
});
