import { z } from 'zod';
import { Papel } from './acesso.ts';
import { DataHora, EntraOid, Uuid } from './comum.ts';

export const EstadoPessoa = z.enum(['ativo', 'inativo']);
export type EstadoPessoa = z.infer<typeof EstadoPessoa>;

export const PessoaComPapeis = z.object({
  id: Uuid,
  entraOid: EntraOid,
  nome: z.string(),
  cargo: z.string().nullable(),
  estado: EstadoPessoa,
  papeis: z.array(Papel),
});
export type PessoaComPapeis = z.infer<typeof PessoaComPapeis>;

export const ListaPessoasComPapeis = z.object({ pessoas: z.array(PessoaComPapeis) });
export type ListaPessoasComPapeis = z.infer<typeof ListaPessoasComPapeis>;

export const AtribuirPapelPedido = z.object({ papel: Papel });
export type AtribuirPapelPedido = z.infer<typeof AtribuirPapelPedido>;

export const ResultadoSincronizacao = z.object({
  criadas: z.number().int().nonnegative(),
  atualizadas: z.number().int().nonnegative(),
  inativadas: z.number().int().nonnegative(),
  terminadaEm: DataHora,
});
export type ResultadoSincronizacao = z.infer<typeof ResultadoSincronizacao>;
