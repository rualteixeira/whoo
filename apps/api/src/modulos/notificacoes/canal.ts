/**
 * Adaptador de envio para Teams e email (RF18). Sem acesso ao Teams nem ao email, só existem
 * o simulado (regista o envio, desenvolvimento e testes) e o desligado (ficam pendentes).
 * O adaptador real entra aqui quando houver acesso, sem mudar o resto do módulo.
 */
export interface MensagemSaida {
  id: string;
  tipo: string;
  destinatarioEntraOid: string;
  assunto: string;
  texto: string;
  /** Endereço do ecrã a abrir, por exemplo "Rever competências". */
  ligacao: string;
}

export type CanalUsado = 'simulado' | 'teams' | 'email';

export interface CanalNotificacoes {
  modo: 'simulado' | 'desligado';
  /** Devolve o canal usado, ou null se ficou por enviar. Lança se o envio falhou. */
  enviar(m: MensagemSaida): Promise<CanalUsado | null>;
}

/** Não envia nada: a notificação fica registada como enviada pelo canal "simulado". */
export function criarCanalSimulado(): CanalNotificacoes {
  return { modo: 'simulado', enviar: async () => 'simulado' };
}

/** Não envia nada e deixa as notificações pendentes, para serem enviadas quando houver canal. */
export function criarCanalDesligado(): CanalNotificacoes {
  return { modo: 'desligado', enviar: async () => null };
}
