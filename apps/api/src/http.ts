import type { FastifyRequest } from 'fastify';
import type pg from 'pg';
import type { z } from 'zod';
import type { ProvedorEntra, VerificadorToken } from './acesso/entra.ts';
import type { Utilizador } from './acesso/permissoes.ts';
import type { Config } from './config.ts';
import { erros } from './erros.ts';
import type { CanalNotificacoes } from './modulos/notificacoes/canal.ts';
import type { DiretorioPessoas } from './modulos/pessoas/diretorio.ts';
import type { UtilizadorCompleto } from './modulos/pessoas/servico.ts';

export interface Dependencias {
  config: Config;
  pool: pg.Pool;
  diretorio: DiretorioPessoas;
  provedorEntra: ProvedorEntra | null;
  verificadorToken: VerificadorToken | null;
  /** Teams e email (RF18). Sem canal, as notificações ficam pendentes. */
  canal?: CanalNotificacoes;
  /** false nos testes; nos outros casos, logs JSON sem dados pessoais. */
  logs?: boolean;
}

declare module 'fastify' {
  interface FastifyRequest {
    sessao: UtilizadorCompleto | null;
    viaToken: boolean;
  }
}

export const PREFIXO = '/api/v1';

export function exigirUtilizador(req: FastifyRequest): Utilizador {
  if (!req.sessao) throw erros.naoAutenticado();
  return req.sessao.utilizador;
}

export function analisar<T extends z.ZodType>(esquema: T, dados: unknown): z.infer<T> {
  return esquema.parse(dados);
}
