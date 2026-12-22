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
};

export function exigir(permitido: boolean, mensagem?: string): void {
  if (!permitido) throw erros.semPermissao(mensagem);
}
