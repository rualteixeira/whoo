import { z } from 'zod';
import { DataHora, Uuid } from './comum.ts';

export const TipoAutor = z.enum(['pessoa', 'sistema']);
export type TipoAutor = z.infer<typeof TipoAutor>;

export const RegistoAuditoria = z.object({
  id: Uuid,
  entidade: z.string(),
  entidadeId: z.string(),
  acao: z.string(),
  autorTipo: TipoAutor,
  autorPessoaId: Uuid.nullable(),
  em: DataHora,
});
export type RegistoAuditoria = z.infer<typeof RegistoAuditoria>;

export const ListaAuditoria = z.object({ registos: z.array(RegistoAuditoria) });
export type ListaAuditoria = z.infer<typeof ListaAuditoria>;
