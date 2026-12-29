export const ESQUEMA_TAREFAS = 'pgboss';

/**
 * Opções da instalação do pg-boss (migração 0002). As filas do Whoo são criadas sem `partition`,
 * por isso criar uma fila só insere uma linha e a API não precisa de privilégios de dono.
 */
export const OPCOES_INSTALACAO_TAREFAS = {} as const;

export const FILAS = {
  sincronizarPessoas: 'pessoas-sincronizar',
  lembretes: 'notificacoes-lembretes',
  enviar: 'notificacoes-enviar',
} as const;

/** Todas as noites às 02:00, hora de Lisboa. */
export const CRON_SINCRONIZACAO = '0 2 * * *';
export const FUSO_HORARIO = 'Europe/Lisbon';

/** Convites de fim de projeto e lembretes trimestrais: todos os dias às 09:00. */
export const CRON_LEMBRETES = '0 9 * * *';
/** Envio das pendentes (por exemplo, convites após proposta): a cada 5 minutos. */
export const CRON_ENVIO = '*/5 * * * *';
