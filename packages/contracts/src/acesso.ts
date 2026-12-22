import { z } from 'zod';
import { DataHora, EntraOid, Uuid } from './comum.ts';

/**
 * Papéis guardados (D-09). Toda a gente é colaborador, por isso esse papel não se guarda.
 * O team lead também não se guarda: deduz-se da hierarquia do Entra.
 */
export const Papel = z.enum(['requisitante', 'gestor_recursos', 'gestor_competencias']);
export type Papel = z.infer<typeof Papel>;

export const NOMES_PAPEIS: Record<Papel, string> = {
  requisitante: 'Requisitante',
  gestor_recursos: 'Gestor de recursos',
  gestor_competencias: 'Gestor de competências / Admin',
};

export const AreaResumo = z.object({
  id: Uuid,
  codigo: z.string(),
  nome: z.string(),
});
export type AreaResumo = z.infer<typeof AreaResumo>;

export const UtilizadorAtual = z.object({
  pessoaId: Uuid,
  entraOid: EntraOid,
  nome: z.string(),
  cargo: z.string().nullable(),
  area: AreaResumo,
  papeis: z.array(Papel),
  ehTeamLead: z.boolean(),
  chefia: z.object({ entraOid: EntraOid, nome: z.string().nullable() }).nullable(),
});
export type UtilizadorAtual = z.infer<typeof UtilizadorAtual>;

/** Login simulado: só existe em desenvolvimento e testes. */
export const LoginSimuladoPedido = z.object({ entraOid: EntraOid });
export type LoginSimuladoPedido = z.infer<typeof LoginSimuladoPedido>;

export const PessoaSimulada = z.object({
  entraOid: EntraOid,
  nome: z.string(),
  cargo: z.string().nullable(),
  descricao: z.string(),
});
export type PessoaSimulada = z.infer<typeof PessoaSimulada>;

export const PessoasSimuladasResposta = z.object({ pessoas: z.array(PessoaSimulada) });
export type PessoasSimuladasResposta = z.infer<typeof PessoasSimuladasResposta>;

export const ConfiguracaoLogin = z.object({
  entraDisponivel: z.boolean(),
  simuladoDisponivel: z.boolean(),
});
export type ConfiguracaoLogin = z.infer<typeof ConfiguracaoLogin>;

export const Saude = z.object({ estado: z.literal('ok'), em: DataHora });
export type Saude = z.infer<typeof Saude>;
