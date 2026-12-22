import { describe, expect, it } from 'vitest';
import { criarClienteApi, ErroApi, type FuncaoFetch, type OpcoesFetch } from '../src/index.ts';

function fetchFalso(estado: number, corpo: unknown) {
  const chamadas: { url: string; opcoes: OpcoesFetch | undefined }[] = [];
  const fn: FuncaoFetch = async (url, opcoes) => {
    chamadas.push({ url, opcoes });
    return { ok: estado < 400, status: estado, json: async () => corpo };
  };
  return { fn, chamadas };
}

const eu = {
  pessoaId: '7b0f7a4e-1c1d-4f39-9a0e-3a3b5d1f0c11',
  entraOid: '00000000-0000-4000-8000-000000000001',
  nome: 'Ana Exemplo',
  cargo: 'Quality Engineer',
  area: { id: '5f0c9e7a-7a43-4d4f-9a33-0d2f5b8e6a10', codigo: 'QMDA', nome: 'Área de exemplo' },
  papeis: ['requisitante'],
  ehTeamLead: false,
  chefia: null,
};

describe('cliente da API', () => {
  it('usa /api/v1, envia o cabeçalho anti-CSRF e valida a resposta', async () => {
    const { fn, chamadas } = fetchFalso(200, eu);
    const cliente = criarClienteApi({ urlBase: '', fetch: fn });
    const resultado = await cliente.eu();
    expect(resultado.nome).toBe('Ana Exemplo');
    expect(chamadas[0]!.url).toBe('/api/v1/eu');
    expect(chamadas[0]!.opcoes?.headers?.['x-whoo-pedido']).toBe('1');
    expect(chamadas[0]!.opcoes?.headers?.['authorization']).toBeUndefined();
  });

  it('envia o token Bearer quando a app o fornece (app móvel)', async () => {
    const { fn, chamadas } = fetchFalso(200, eu);
    const cliente = criarClienteApi({
      urlBase: 'https://whoo.exemplo/',
      fetch: fn,
      obterToken: async () => 'abc',
    });
    await cliente.eu();
    expect(chamadas[0]!.url).toBe('https://whoo.exemplo/api/v1/eu');
    expect(chamadas[0]!.opcoes?.headers?.['authorization']).toBe('Bearer abc');
  });

  it('transforma a resposta de erro num ErroApi com o código', async () => {
    const { fn } = fetchFalso(403, { erro: { codigo: 'sem_permissao', mensagem: 'Sem permissão.' } });
    const cliente = criarClienteApi({ urlBase: '', fetch: fn });
    await expect(cliente.listarAuditoria()).rejects.toMatchObject({ estado: 403, codigo: 'sem_permissao' });
    await expect(cliente.listarAuditoria()).rejects.toBeInstanceOf(ErroApi);
  });

  it('recusa uma resposta que não cumpre o contrato', async () => {
    const { fn } = fetchFalso(200, { ...eu, papeis: ['papel_inventado'] });
    const cliente = criarClienteApi({ urlBase: '', fetch: fn });
    await expect(cliente.eu()).rejects.toThrow();
  });
});
