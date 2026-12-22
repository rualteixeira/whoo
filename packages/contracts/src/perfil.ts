import { z } from 'zod';
import { DataHora, Uuid } from './comum.ts';

/** Anos de experiência. Null é "sem resposta", nunca 0 (regra 4). */
const Anos = z.number().int().min(0).max(60);

/** Caracterização profissional (RF01, formulário F01). */
export const Perfil = z.object({
  funcaoAtualId: Uuid.nullable(),
  anosTi: Anos.nullable(),
  especialidades: z.array(z.object({ especialidadeId: Uuid, anos: Anos })),
  funcoesAnterioresIds: z.array(Uuid),
  /** Null se a pessoa ainda não guardou a caracterização. */
  atualizadoEm: DataHora.nullable(),
});
export type Perfil = z.infer<typeof Perfil>;

export const GuardarPerfilPedido = Perfil.omit({ atualizadoEm: true }).superRefine((v, ctx) => {
  const ids = v.especialidades.map((e) => e.especialidadeId);
  if (new Set(ids).size !== ids.length)
    ctx.addIssue({ code: 'custom', message: 'Especialidade repetida.', path: ['especialidades'] });
  if (new Set(v.funcoesAnterioresIds).size !== v.funcoesAnterioresIds.length)
    ctx.addIssue({ code: 'custom', message: 'Função repetida.', path: ['funcoesAnterioresIds'] });
});
export type GuardarPerfilPedido = z.infer<typeof GuardarPerfilPedido>;
