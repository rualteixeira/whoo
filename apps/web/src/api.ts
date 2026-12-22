import { criarClienteApi } from '@whoo/contracts';

/** A web fala com a API na mesma origem; a sessão vai no cookie HttpOnly. */
export const api = criarClienteApi({
  urlBase: '',
  fetch: (url, opcoes) => window.fetch(url, opcoes),
});
