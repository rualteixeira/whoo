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
import {
  Historico,
  MinhasAvaliacoes,
  RespostasArea,
  ResultadoGuardarArea,
  type GuardarAreaPedido,
  type Rascunho,
} from './avaliacoes.ts';
import {
  Catalogo,
  Criado,
  type AlterarAreaPedido,
  type AlterarCompetenciaPedido,
  type AlterarGrupoPedido,
  type CriarAreaPedido,
  type CriarCompetenciaPedido,
  type CriarGrupoPedido,
} from './catalogo.ts';
import {
  Desenvolvimento,
  ListaPartilha,
  ListaPropostas,
  MinhasCertificacoes,
  MinhasPropostas,
  ResultadoPropostas,
  SugestoesCv,
  type DecidirProposta,
  type GuardarCertificacao,
  type ProporCompetencias,
} from './desenvolvimento.ts';
import { CodigoErro, RespostaErro } from './erros.ts';
import {
  DetalhePedido,
  ListaPedidos,
  type CriarPedido,
  type DecidirAtribuicao,
  type FiltroPedidos,
} from './pedidos.ts';
import { ListaNotificacoes, RelatorioAtraso, ResultadoLembretes, Revisao } from './notificacoes.ts';
import { Perfil, type GuardarPerfilPedido } from './perfil.ts';
import {
  IndicadoresPedidos,
  MapaCompetencias,
  type FiltroIndicadores,
  type FiltroMapa,
  type FormatoExportacao,
} from './relatorios.ts';
import { Ficha, ResultadoPesquisa, type PesquisaPedido } from './pesquisa.ts';
import {
  ListaChefias,
  ListaPessoasComPapeis,
  ResultadoSincronizacao,
  type GuardarDisponibilidadePedido,
} from './pessoas.ts';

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

const enc = encodeURIComponent;

/** "?a=1&b=2", sem os valores nulos ou vazios. */
export function consulta(valores: Record<string, string | number | boolean | null | undefined>): string {
  const partes = Object.entries(valores)
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([k, v]) => `${enc(k)}=${enc(String(v))}`);
  return partes.length ? `?${partes.join('&')}` : '';
}

/**
 * RF22: o caminho (depois de /api/v1) que devolve o ficheiro. A pesquisa é POST, com a mesma
 * pesquisa no corpo; os relatórios são GET, com os mesmos filtros do ecrã.
 */
export const caminhosExportacao = {
  pesquisa: (formato: FormatoExportacao) => `/pesquisa/exportar${consulta({ formato })}`,
  atraso: (formato: FormatoExportacao) => `/relatorios/atraso/exportar${consulta({ formato })}`,
  mapa: (formato: FormatoExportacao, f: FiltroMapa = {}) =>
    `/relatorios/competencias/exportar${consulta({ formato, ...f })}`,
  pedidos: (formato: FormatoExportacao, f: FiltroIndicadores = {}) =>
    `/relatorios/pedidos/exportar${consulta({ formato, ...f })}`,
};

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

    // Catálogo (RF06, RF26, RF27)
    catalogo: (opcoes: { incluirInativos?: boolean } = {}) =>
      pedir(Catalogo, 'GET', opcoes.incluirInativos ? '/catalogo?incluirInativos=1' : '/catalogo'),
    criarArea: (dados: CriarAreaPedido) => pedir(Criado, 'POST', '/catalogo/areas', dados),
    alterarArea: (id: string, dados: AlterarAreaPedido) =>
      pedir(null, 'PATCH', `/catalogo/areas/${enc(id)}`, dados),
    descontinuarArea: (id: string) => pedir(null, 'POST', `/catalogo/areas/${enc(id)}/descontinuar`),
    fundirArea: (id: string, destinoId: string) =>
      pedir(null, 'POST', `/catalogo/areas/${enc(id)}/fundir`, { destinoId }),
    criarGrupo: (dados: CriarGrupoPedido) => pedir(Criado, 'POST', '/catalogo/grupos', dados),
    alterarGrupo: (id: string, dados: AlterarGrupoPedido) =>
      pedir(null, 'PATCH', `/catalogo/grupos/${enc(id)}`, dados),
    criarCompetencia: (dados: CriarCompetenciaPedido) =>
      pedir(Criado, 'POST', '/catalogo/competencias', dados),
    alterarCompetencia: (id: string, dados: AlterarCompetenciaPedido) =>
      pedir(null, 'PATCH', `/catalogo/competencias/${enc(id)}`, dados),
    acrescentarContexto: (id: string, grupoId: string) =>
      pedir(null, 'POST', `/catalogo/competencias/${enc(id)}/contextos`, { grupoId }),
    retirarContexto: (id: string, grupoId: string) =>
      pedir(null, 'DELETE', `/catalogo/competencias/${enc(id)}/contextos/${enc(grupoId)}`),
    descontinuarCompetencia: (id: string) =>
      pedir(null, 'POST', `/catalogo/competencias/${enc(id)}/descontinuar`),
    fundirCompetencia: (id: string, destinoId: string) =>
      pedir(null, 'POST', `/catalogo/competencias/${enc(id)}/fundir`, { destinoId }),

    // Caracterização (RF01)
    perfil: () => pedir(Perfil, 'GET', '/eu/perfil'),
    guardarPerfil: (dados: GuardarPerfilPedido) => pedir(Perfil, 'PUT', '/eu/perfil', dados),

    // Autoavaliação (RF02, RF04, RF17, RF28)
    minhasAvaliacoes: () => pedir(MinhasAvaliacoes, 'GET', '/eu/avaliacoes'),
    respostasArea: (areaId: string) => pedir(RespostasArea, 'GET', `/eu/avaliacoes/areas/${enc(areaId)}`),
    guardarRascunho: (areaId: string, dados: Rascunho) =>
      pedir(null, 'PUT', `/eu/avaliacoes/areas/${enc(areaId)}/rascunho`, dados),
    descartarRascunho: (areaId: string) =>
      pedir(null, 'DELETE', `/eu/avaliacoes/areas/${enc(areaId)}/rascunho`),
    guardarArea: (areaId: string, dados: GuardarAreaPedido) =>
      pedir(ResultadoGuardarArea, 'POST', `/eu/avaliacoes/areas/${enc(areaId)}`, dados),
    confirmar: (competenciaId: string) =>
      pedir(null, 'POST', '/eu/avaliacoes/confirmacoes', { competenciaId }),
    // Pesquisa e ficha (RF05, RF07 a RF10, RF32)
    pesquisar: (dados: PesquisaPedido) => pedir(ResultadoPesquisa, 'POST', '/pesquisa', dados),
    chefias: () => pedir(ListaChefias, 'GET', '/pessoas/chefias'),
    ficha: (pessoaId: string) => pedir(Ficha, 'GET', `/pessoas/${enc(pessoaId)}/ficha`),
    validar: (pessoaId: string, competenciaId: string) =>
      pedir(null, 'POST', `/pessoas/${enc(pessoaId)}/validacoes`, { competenciaId }),
    guardarDisponibilidade: (pessoaId: string, dados: GuardarDisponibilidadePedido) =>
      pedir(null, 'PUT', `/pessoas/${enc(pessoaId)}/disponibilidade`, dados),

    // Pedidos de recursos (RF11 a RF16)
    pedidos: (filtro: FiltroPedidos = {}) => {
      const q = Object.entries(filtro)
        .filter(([, v]) => v)
        .map(([k, v]) => `${k}=${enc(String(v))}`)
        .join('&');
      return pedir(ListaPedidos, 'GET', q ? `/pedidos?${q}` : '/pedidos');
    },
    pedido: (id: string) => pedir(DetalhePedido, 'GET', `/pedidos/${enc(id)}`),
    criarPedido: (dados: CriarPedido) => pedir(Criado, 'POST', '/pedidos', dados),
    sugestoesPedido: (id: string, opcoes: { soDisponiveis?: boolean } = {}) =>
      pedir(
        ResultadoPesquisa,
        'GET',
        `/pedidos/${enc(id)}/sugestoes${opcoes.soDisponiveis ? '?soDisponiveis=1' : ''}`,
      ),
    propor: (id: string, pessoaId: string) =>
      pedir(null, 'POST', `/pedidos/${enc(id)}/atribuicoes`, { pessoaId }),
    decidir: (id: string, atribuicaoId: string, dados: DecidirAtribuicao) =>
      pedir(null, 'POST', `/pedidos/${enc(id)}/atribuicoes/${enc(atribuicaoId)}/decisao`, dados),
    passarAEmAvaliacao: (id: string) => pedir(null, 'POST', `/pedidos/${enc(id)}/em-avaliacao`),
    fecharPedido: (id: string, motivo: string) =>
      pedir(null, 'POST', `/pedidos/${enc(id)}/fecho`, { motivo }),

    // Revisão, lembretes e perfis em atraso (RF17 a RF19, RF32)
    minhaRevisao: () => pedir(Revisao, 'GET', '/eu/revisao'),
    perfisEmAtraso: () => pedir(RelatorioAtraso, 'GET', '/relatorios/atraso'),

    // Relatórios (RF20, RF21)
    mapaCompetencias: (f: FiltroMapa = {}) =>
      pedir(MapaCompetencias, 'GET', `/relatorios/competencias${consulta({ ...f })}`),
    indicadoresPedidos: (f: FiltroIndicadores = {}) =>
      pedir(IndicadoresPedidos, 'GET', `/relatorios/pedidos${consulta({ ...f })}`),
    notificacoes: () => pedir(ListaNotificacoes, 'GET', '/notificacoes'),
    correrLembretes: () => pedir(ResultadoLembretes, 'POST', '/notificacoes/lembretes'),

    // Certificações, interesses, idiomas, propostas e CV (RF25, RF29 a RF31)
    certificacoes: () => pedir(MinhasCertificacoes, 'GET', '/eu/certificacoes'),
    criarCertificacao: (dados: GuardarCertificacao) => pedir(Criado, 'POST', '/eu/certificacoes', dados),
    alterarCertificacao: (id: string, dados: GuardarCertificacao) =>
      pedir(null, 'PUT', `/eu/certificacoes/${enc(id)}`, dados),
    apagarCertificacao: (id: string) => pedir(null, 'DELETE', `/eu/certificacoes/${enc(id)}`),
    desenvolvimento: () => pedir(Desenvolvimento, 'GET', '/eu/desenvolvimento'),
    guardarDesenvolvimento: (dados: Desenvolvimento) =>
      pedir(Desenvolvimento, 'PUT', '/eu/desenvolvimento', dados),
    partilha: () => pedir(ListaPartilha, 'GET', '/partilha'),
    proporCompetencias: (dados: ProporCompetencias) =>
      pedir(ResultadoPropostas, 'POST', '/eu/propostas', dados),
    minhasPropostas: () => pedir(MinhasPropostas, 'GET', '/eu/propostas'),
    propostas: () => pedir(ListaPropostas, 'GET', '/catalogo/propostas'),
    decidirProposta: (dados: DecidirProposta) => pedir(null, 'POST', '/catalogo/propostas/decisao', dados),
    sugestoesCv: (texto: string) => pedir(SugestoesCv, 'POST', '/eu/cv/sugestoes', { texto }),

    historico: (competenciaId: string) =>
      pedir(Historico, 'GET', `/eu/avaliacoes/historico/${enc(competenciaId)}`),
  };
}

export type ClienteApi = ReturnType<typeof criarClienteApi>;
