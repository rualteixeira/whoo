// RF13: propor uma pessoa a partir da ficha. Uma falha ao carregar os pedidos não se confunde com não haver pedidos.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProporParaPedido } from '../src/componentes/ProporParaPedido.tsx';

const SEM_PEDIDOS = {
  pedidos: [],
  porEstado: { aberto: 0, em_avaliacao: 0, satisfeito: 0, fechado_sem_satisfacao: 0 },
  requisitantes: [],
  atribuidos: [],
  podeCriar: true,
};

const mostrar = () =>
  render(
    <ProporParaPedido pessoaId="7b0f7a4e-1c1d-4f39-9a0e-3a3b5d1f0c11" nome="Ana Exemplo" avisar={vi.fn()} />,
  );

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('propor para um pedido', () => {
  it('sem pedidos por satisfazer, diz que não há', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(SEM_PEDIDOS), { status: 200 }));
    mostrar();
    expect(await screen.findByText('Não há pedidos por satisfazer.')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('se os pedidos não carregam, mostra o erro e não diz que não há pedidos', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    mostrar();
    expect((await screen.findByRole('alert')).textContent).toBe('Não foi possível carregar os pedidos.');
    expect(screen.queryByText('Não há pedidos por satisfazer.')).toBeNull();
  });

  it('mostra a mensagem da API quando ela a dá', async () => {
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(
          JSON.stringify({
            erro: { codigo: 'sem_permissao', mensagem: 'Sem permissão para ver os pedidos.' },
          }),
          {
            status: 403,
          },
        ),
    );
    mostrar();
    expect((await screen.findByRole('alert')).textContent).toBe('Sem permissão para ver os pedidos.');
  });
});
