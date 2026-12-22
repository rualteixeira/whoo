import { limparEstadoE2e } from './e2e-estado.ts';

const url = process.env['TEST_DATABASE_URL'];
if (!url) throw new Error('Falta TEST_DATABASE_URL.');
const nome = await limparEstadoE2e(url);
console.log(nome ? `Base de e2e apagada: ${nome}` : 'Nada a limpar.');
