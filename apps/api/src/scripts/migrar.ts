import { aplicarMigracoes } from '../bd/migrador.ts';

const url = process.env['MIGRATION_DATABASE_URL'];
if (!url) throw new Error('Falta MIGRATION_DATABASE_URL.');
for (const m of await aplicarMigracoes(url)) console.log(`${m.nova ? 'aplicada ' : 'já estava'}  ${m.nome}`);
