import { z } from 'zod';

/** UUID das entidades do Whoo. */
export const Uuid = z.uuid();

/** ID de objeto do Entra ID. É a chave das pessoas; o email pode mudar (regra 13). */
export const EntraOid = z.uuid();

/** Data e hora em ISO 8601, sempre com fuso. */
export const DataHora = z.iso.datetime({ offset: true });

/** Data sem hora, AAAA-MM-DD. */
export const Data = z.iso.date();
