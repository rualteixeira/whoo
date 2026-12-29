import type { Papel } from '@whoo/contracts';
import { erros } from '../erros.ts';

/**
 * Quem está a fazer o pedido. É igual para o login da web (cookie) e para o token do Entra ID
 * da futura app móvel: as regras de acesso não dependem do tipo de login.
 */
export interface Utilizador {
  pessoaId: string;
  areaId: string;
  entraOid: string;
  papeis: readonly Papel[];
  /** Tem pessoas ativas a reportar-lhe no Entra (D-09). */
  ehTeamLead: boolean;
}

const tem = (u: Utilizador, papel: Papel) => u.papeis.includes(papel);
const temAlgum = (u: Utilizador, ...papeis: Papel[]) => papeis.some((p) => tem(u, p));

/** A pessoa sobre quem se pede alguma coisa (ficha, validação, disponibilidade). */
export interface AlvoPessoa {
  pessoaId: string;
  entraOid: string;
  chefiaEntraOid: string | null;
  /** IDs Entra das chefias acima, da direta para cima (RF32). */
  cadeiaChefias: readonly string[];
}

/** D-02: requisitantes, gestores de recursos e admins pesquisam toda a área. */
const veToda = (u: Utilizador) => temAlgum(u, 'requisitante', 'gestor_recursos', 'gestor_competencias');

/**
 * Matriz de permissões. Todas as regras de acesso ficam aqui, para se poderem mudar num só
 * sítio quando as decisões provisórias (D-01, D-02) tiverem resposta.
 */
export const pode = {
  gerirPapeis: (u: Utilizador) => tem(u, 'gestor_competencias'),
  verAuditoria: (u: Utilizador) => tem(u, 'gestor_competencias'),
  sincronizarPessoas: (u: Utilizador) => tem(u, 'gestor_competencias'),
  /** RF06: criar, renomear, fundir e descontinuar áreas, grupos e competências. */
  gerirCatalogo: (u: Utilizador) => tem(u, 'gestor_competencias'),
  /**
   * D-02: um colaborador sem outro papel não pesquisa outras pessoas. Um team lead pesquisa,
   * mas só na sua equipa (cadeia abaixo dele).
   */
  pesquisar: (u: Utilizador) => veToda(u) || u.ehTeamLead,
  pesquisarAreaToda: veToda,
  /** D-02: veem os níveis o próprio, a cadeia de chefias acima e os papéis que pesquisam a área. */
  verNiveisDe: (u: Utilizador, alvo: AlvoPessoa) =>
    alvo.pessoaId === u.pessoaId || veToda(u) || alvo.cadeiaChefias.includes(u.entraOid),
  /** D-01 e RF32: só a chefia direta valida, e ninguém valida os próprios níveis. */
  validar: (u: Utilizador, alvo: AlvoPessoa) =>
    alvo.pessoaId !== u.pessoaId && alvo.chefiaEntraOid === u.entraOid,
  /** D-03: o próprio declara; o gestor de recursos também pode mudar. */
  alterarDisponibilidade: (u: Utilizador, alvo: AlvoPessoa) =>
    alvo.pessoaId === u.pessoaId || tem(u, 'gestor_recursos'),

  // Pedidos de recursos (RF11 a RF16, D-35). O admin acompanha, mas não decide.
  verPedidos: (u: Utilizador) => veToda(u),
  /** Requisitante: cria e acompanha pedidos; gestor de recursos: aloca. */
  criarPedido: (u: Utilizador) => temAlgum(u, 'requisitante', 'gestor_recursos'),
  proporParaPedido: (u: Utilizador) => temAlgum(u, 'requisitante', 'gestor_recursos'),
  /** D-08: quem aceita, rejeita e atribui é o gestor de recursos. */
  decidirAtribuicao: (u: Utilizador) => tem(u, 'gestor_recursos'),
  /** Passar a "em avaliação" à mão e fechar sem satisfação (D-07). */
  gerirEstadoPedido: (u: Utilizador) => tem(u, 'gestor_recursos'),

  // Atualização e lembretes (RF18, RF19, D-13).
  /** O registo do que se envia e o "correr agora" são de administração. */
  verNotificacoes: (u: Utilizador) => tem(u, 'gestor_competencias'),
  /** D-13: a chefia vê a sua cadeia; o admin vê a área. */
  verPerfisEmAtraso: (u: Utilizador) => u.ehTeamLead || tem(u, 'gestor_competencias'),
  perfisEmAtrasoDaArea: (u: Utilizador) => tem(u, 'gestor_competencias'),

  // Relatórios (RF20, RF21, D-46, D-47). Mostram só contagens, a quem já vê esses dados.
  /** Mapa de competências: quem pesquisa a área vê a área; um team lead vê a sua equipa. */
  verMapaCompetencias: (u: Utilizador) => veToda(u) || u.ehTeamLead,
  mapaDaArea: veToda,
  /** Indicadores de pedidos: quem vê os pedidos. */
  verIndicadoresPedidos: (u: Utilizador) => veToda(u),

  // Desenvolvimento (RF30, D-44). Interesses servem planos de formação, não a alocação.
  /** O que a pessoa quer desenvolver: o próprio, a cadeia de chefias acima e o admin. */
  verInteressesDe: (u: Utilizador, alvo: AlvoPessoa) =>
    alvo.pessoaId === u.pessoaId || tem(u, 'gestor_competencias') || alvo.cadeiaChefias.includes(u.entraOid),
};

export function exigir(permitido: boolean, mensagem?: string): void {
  if (!permitido) throw erros.semPermissao(mensagem);
}
