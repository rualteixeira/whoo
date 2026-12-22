export const ESQUEMA_TAREFAS = 'pgboss';

/**
 * Opções da instalação do pg-boss (migração 0002). As filas do Whoo são criadas sem `partition`,
 * por isso criar uma fila só insere uma linha e a API não precisa de privilégios de dono.
 */
export const OPCOES_INSTALACAO_TAREFAS = {} as const;

export const FILAS = {
  sincronizarPessoas: 'pessoas-sincronizar',
} as const;

/** Todas as noites às 02:00, hora de Lisboa. */
export const CRON_SINCRONIZACAO = '0 2 * * *';
export const FUSO_HORARIO = 'Europe/Lisbon';
