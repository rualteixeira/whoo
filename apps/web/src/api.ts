import { criarClienteApi, ErroApi } from '@whoo/contracts';

/** A web fala com a API na mesma origem; a sessão vai no cookie HttpOnly. */
export const api = criarClienteApi({
  urlBase: '',
  fetch: (url, opcoes) => window.fetch(url, opcoes),
});

/**
 * O texto a mostrar quando uma ação falha. A mensagem da API é escrita para o utilizador; qualquer
 * outro erro (rede, browser) pode ser técnico e dá lugar ao texto `alternativa`.
 */
export function mensagemDeErro(e: unknown, alternativa: string): string {
  return e instanceof ErroApi ? e.message : alternativa;
}
