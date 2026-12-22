// Estado da base temporária do e2e, para a poder apagar mesmo que o servidor seja morto à força
// (no Windows o Playwright termina os processos sem sinal).
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { removerBaseDeDados } from '../bd/preparacao.ts';

export const FICHEIRO_ESTADO_E2E = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../.estado-e2e.json',
);

interface EstadoE2e {
  nome: string;
  logins: string[];
}

export function guardarEstadoE2e(e: EstadoE2e): void {
  writeFileSync(FICHEIRO_ESTADO_E2E, JSON.stringify(e));
}

/** Apaga a base registada (se existir) e o ficheiro de estado. */
export async function limparEstadoE2e(urlAdmin: string): Promise<string | null> {
  if (!existsSync(FICHEIRO_ESTADO_E2E)) return null;
  const e = JSON.parse(readFileSync(FICHEIRO_ESTADO_E2E, 'utf8')) as EstadoE2e;
  if (!/^whoo_teste_[0-9a-f]+$/.test(e.nome)) throw new Error('Estado de e2e inválido.');
  await removerBaseDeDados(urlAdmin, e.nome, e.logins);
  rmSync(FICHEIRO_ESTADO_E2E);
  return e.nome;
}
