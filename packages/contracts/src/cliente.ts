import type { z } from 'zod';
import {
  ConfiguracaoLogin,
  PessoasSimuladasResposta,
  Saude,
  UtilizadorAtual,
  type LoginSimuladoPedido,
  type Papel,
} from './acesso.ts';
import { ListaAuditoria } from './auditoria.ts';
import { CodigoErro, RespostaErro } from './erros.ts';
import { ListaPessoasComPapeis, ResultadoSincronizacao } from './pessoas.ts';

/**
 * O mínimo de `fetch` de que o cliente precisa. É injetado para que este pacote não dependa
 * das definições do browser nem do Node: a web passa `window.fetch`, a app móvel o `fetch` dela.
 */
export interface RespostaFetch {
  readonly ok: boolean;
  readonly status: number;
  json(): Promise<unknown>;
}
export interface OpcoesFetch {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  credentials?: 'include' | 'same-origin' | 'omit';
}
export type FuncaoFetch = (url: string, opcoes?: OpcoesFetch) => Promise<RespostaFetch>;

export interface OpcoesCliente {
  /** Por exemplo '' na web (mesma origem) ou 'https://whoo.exemplo/' na app móvel. */
  urlBase: string;
  fetch: FuncaoFetch;
  /** Só a app móvel: devolve o token do Entra ID. A web usa o cookie de sessão. */
  obterToken?: () => Promise<string | null>;
}

export class ErroApi extends Error {
  readonly estado: number;
  readonly codigo: CodigoErro;
  constructor(estado: number, codigo: CodigoErro, mensagem: string) {
    super(mensagem);
    this.name = 'ErroApi';
    this.estado = estado;
    this.codigo = codigo;
  }
}

export function criarClienteApi(opcoes: OpcoesCliente) {
  const base = opcoes.urlBase.replace(/\/$/, '') + '/api/v1';

  async function pedir<T extends z.ZodType>(
    esquema: T | null,
    metodo: string,
    caminho: string,
    corpo?: unknown,
  ): Promise<z.infer<T>> {
    const headers: Record<string, string> = { accept: 'application/json', 'x-whoo-pedido': '1' };
    if (corpo !== undefined) headers['content-type'] = 'application/json';
    const token = opcoes.obterToken ? await opcoes.obterToken() : null;
    if (token) headers['authorization'] = `Bearer ${token}`;
    const init: OpcoesFetch = { method: metodo, headers, credentials: 'include' };
    if (corpo !== undefined) init.body = JSON.stringify(corpo);
    const resposta = await opcoes.fetch(base + caminho, init);
    const json: unknown = resposta.status === 204 ? null : await resposta.json().catch(() => null);
    if (!resposta.ok) {
      const erro = RespostaErro.safeParse(json);
      if (erro.success) throw new ErroApi(resposta.status, erro.data.erro.codigo, erro.data.erro.mensagem);
      throw new ErroApi(resposta.status, 'erro_interno', 'Resposta inesperada do servidor.');
    }
    return (esquema ? esquema.parse(json) : undefined) as z.infer<T>;
  }

  return {
    saude: () => pedir(Saude, 'GET', '/saude'),
    configuracaoLogin: () => pedir(ConfiguracaoLogin, 'GET', '/auth/configuracao'),
    pessoasSimuladas: () => pedir(PessoasSimuladasResposta, 'GET', '/auth/simulado/pessoas'),
    loginSimulado: (dados: LoginSimuladoPedido) => pedir(UtilizadorAtual, 'POST', '/auth/simulado', dados),
    terminarSessao: () => pedir(null, 'POST', '/auth/sair'),
    eu: () => pedir(UtilizadorAtual, 'GET', '/eu'),
    listarPessoasComPapeis: () => pedir(ListaPessoasComPapeis, 'GET', '/pessoas/papeis'),
    atribuirPapel: (pessoaId: string, papel: Papel) =>
      pedir(null, 'PUT', `/pessoas/${encodeURIComponent(pessoaId)}/papeis/${encodeURIComponent(papel)}`),
    retirarPapel: (pessoaId: string, papel: Papel) =>
      pedir(null, 'DELETE', `/pessoas/${encodeURIComponent(pessoaId)}/papeis/${encodeURIComponent(papel)}`),
    sincronizarPessoas: () => pedir(ResultadoSincronizacao, 'POST', '/pessoas/sincronizacao'),
    listarAuditoria: () => pedir(ListaAuditoria, 'GET', '/auditoria'),
  };
}

export type ClienteApi = ReturnType<typeof criarClienteApi>;
