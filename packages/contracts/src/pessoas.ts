import { z } from 'zod';
import { Papel } from './acesso.ts';
import { Data, DataHora, EntraOid, Uuid } from './comum.ts';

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

// ---------------------------------------------------------------- disponibilidade (D-03)

export const EstadoDisponibilidade = z.enum(['disponivel', 'em_projeto', 'indisponivel']);
export type EstadoDisponibilidade = z.infer<typeof EstadoDisponibilidade>;

/**
 * `data` é "disponível a partir de" ou "em projeto até"; null quer dizer "já" ou "sem fim".
 * Sem disponibilidade declarada, a API devolve null: nunca se presume "disponível" (regra 4).
 */
export const GuardarDisponibilidadePedido = z
  .object({
    estado: EstadoDisponibilidade,
    data: Data.nullable(),
    nota: z.string().trim().max(300).nullable(),
  })
  .refine((d) => d.estado !== 'indisponivel' || d.data === null, {
    message: 'Indisponível não leva data.',
    path: ['data'],
  });
export type GuardarDisponibilidadePedido = z.infer<typeof GuardarDisponibilidadePedido>;

export const Disponibilidade = z.object({
  estado: EstadoDisponibilidade,
  data: Data.nullable(),
  nota: z.string().nullable(),
  atualizadaEm: DataHora,
  /** Declarada pela própria pessoa ou por um gestor de recursos. */
  atualizadaPeloProprio: z.boolean(),
});
export type Disponibilidade = z.infer<typeof Disponibilidade>;

export const Chefia = z.object({ pessoaId: Uuid, nome: z.string(), equipa: z.number().int().positive() });
export type Chefia = z.infer<typeof Chefia>;

export const ListaChefias = z.object({ chefias: z.array(Chefia) });
export type ListaChefias = z.infer<typeof ListaChefias>;
