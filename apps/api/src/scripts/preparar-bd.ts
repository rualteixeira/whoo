// Cria os papéis, os utilizadores e a base de dados de desenvolvimento. Idempotente.
import { prepararServidor } from '../bd/preparacao.ts';

const precisa = (nome: string) => {
  const v = process.env[nome];
  if (!v) throw new Error(`Falta ${nome} (ver .env.example).`);
  return v;
};

await prepararServidor({
  urlAdmin: precisa('WHOO_BD_ADMIN_URL'),
  nomeBd: process.env['WHOO_BD_NOME'] ?? 'whoo',
  migrador: { nome: 'whoo_migrador', senha: precisa('WHOO_BD_MIGRADOR_SENHA') },
  api: { nome: 'whoo_api', senha: precisa('WHOO_BD_API_SENHA') },
});
console.log('Base de dados preparada.');
