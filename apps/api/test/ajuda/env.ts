// Carrega o .env da raiz (se existir) para ter TEST_DATABASE_URL. Na CI vem do ambiente.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ficheiro = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../.env');
if (!process.env['TEST_DATABASE_URL'] && existsSync(ficheiro)) process.loadEnvFile(ficheiro);
