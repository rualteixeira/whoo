// Apaga a base temporária do e2e no fim, mesmo que o servidor da API tenha sido morto à força.
import { execSync } from 'node:child_process';

export default function limpezaGlobal() {
  execSync('pnpm --filter @whoo/api e2e:limpar', { stdio: 'inherit' });
}
