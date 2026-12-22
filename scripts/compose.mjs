// Corre `docker compose` diretamente, ou através do WSL quando o Docker só existe lá (D-19).
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const raiz = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const args = ['compose', '-f', 'docker-compose.yml', ...process.argv.slice(2)];
const temDocker = spawnSync('docker', ['version'], { stdio: 'ignore', shell: false }).status === 0;
const [cmd, cmdArgs] =
  temDocker || process.platform !== 'win32' ? ['docker', args] : ['wsl', ['docker', ...args]];
const r = spawnSync(cmd, cmdArgs, { cwd: raiz, stdio: 'inherit' });
process.exit(r.status ?? 1);
