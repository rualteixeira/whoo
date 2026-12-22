import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Entrada } from '../src/ecras/Entrada.tsx';

const PESSOAS = {
  pessoas: [
    {
      entraOid: '00000000-0000-4000-8000-000000000008',
      nome: 'Ana Exemplo',
      cargo: 'Quality Engineer',
      descricao: 'Quality Engineer',
    },
  ],
};
const ANA = {
  pessoaId: '7b0f7a4e-1c1d-4f39-9a0e-3a3b5d1f0c11',
  entraOid: '00000000-0000-4000-8000-000000000008',
  nome: 'Ana Exemplo',
  cargo: 'Quality Engineer',
  area: { id: '5f0c9e7a-7a43-4d4f-9a33-0d2f5b8e6a10', codigo: 'QMDA', nome: 'Área de exemplo' },
  papeis: [],
  ehTeamLead: false,
  chefia: null,
};

function simularApi(respostas: Record<string, unknown>) {
  const chamadas: { url: string; init: RequestInit | undefined }[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    chamadas.push({ url, init });
    const corpo = respostas[`${init?.method ?? 'GET'} ${url}`];
    return new Response(JSON.stringify(corpo ?? {}), { status: corpo === undefined ? 404 : 200 });
  });
  return chamadas;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ecrã de entrada', () => {
  it('com o login simulado disponível, mostra as pessoas fictícias e entra', async () => {
    const chamadas = simularApi({
      'GET /api/v1/auth/configuracao': { entraDisponivel: false, simuladoDisponivel: true },
      'GET /api/v1/auth/simulado/pessoas': PESSOAS,
      'POST /api/v1/auth/simulado': ANA,
    });
    const aoEntrar = vi.fn();
    render(<Entrada aoEntrar={aoEntrar} />);
    expect(await screen.findByRole('option', { name: /Ana Exemplo/ })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    await vi.waitFor(() => expect(aoEntrar).toHaveBeenCalledWith(ANA));
    const login = chamadas.find((c) => c.url === '/api/v1/auth/simulado')!;
    expect(new Headers(login.init?.headers).get('x-whoo-pedido')).toBe('1');
  });

  it('sem login simulado (produção), só oferece a conta da organização', async () => {
    simularApi({ 'GET /api/v1/auth/configuracao': { entraDisponivel: true, simuladoDisponivel: false } });
    render(<Entrada aoEntrar={vi.fn()} />);
    const ligacao = await screen.findByRole('link', { name: 'Entrar com a conta da organização' });
    expect(ligacao.getAttribute('href')).toBe('/api/v1/auth/entrar');
    expect(screen.queryByText('Login simulado')).toBeNull();
  });

  it('avisa quando o login com o Entra falhou', async () => {
    simularApi({ 'GET /api/v1/auth/configuracao': { entraDisponivel: true, simuladoDisponivel: false } });
    window.history.replaceState(null, '', '/?erro=login');
    render(<Entrada aoEntrar={vi.fn()} />);
    expect((await screen.findByRole('alert')).textContent).toMatch(/Não foi possível entrar/);
    window.history.replaceState(null, '', '/');
  });
});
