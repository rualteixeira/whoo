import { z } from 'zod';

export const CodigoErro = z.enum([
  'nao_autenticado',
  'sem_permissao',
  'pedido_invalido',
  'nao_encontrado',
  'conflito',
  'erro_interno',
]);
export type CodigoErro = z.infer<typeof CodigoErro>;

export const RespostaErro = z.object({
  erro: z.object({
    codigo: CodigoErro,
    mensagem: z.string(),
    detalhes: z.array(z.object({ campo: z.string(), mensagem: z.string() })).optional(),
  }),
});
export type RespostaErro = z.infer<typeof RespostaErro>;
