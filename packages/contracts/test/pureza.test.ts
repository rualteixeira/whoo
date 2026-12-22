// O pacote é partilhado com a futura app móvel: não pode importar apps/, módulos do Node nem
// usar APIs exclusivas do browser ou do Node (AGENTS.md). O tsconfig já não carrega tipos do
// DOM nem do Node; este teste apanha o resto.
import { readdirSync, readFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const pastaSrc = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
const ficheiros = readdirSync(pastaSrc, { recursive: true, encoding: 'utf8' }).filter((f) =>
  f.endsWith('.ts'),
);
const PERMITIDOS = new Set(['zod']);
const GLOBAIS_PROIBIDOS = [
  'window',
  'document',
  'localStorage',
  'sessionStorage',
  'navigator',
  'process',
  'Buffer',
  'require',
  '__dirname',
];

describe('packages/contracts é portável', () => {
  it('tem ficheiros para verificar', () => {
    expect(ficheiros.length).toBeGreaterThan(0);
  });

  for (const ficheiro of ficheiros) {
    const codigo = readFileSync(path.join(pastaSrc, ficheiro), 'utf8');
    const imports = [...codigo.matchAll(/(?:import|export)[^'"]*from\s*['"]([^'"]+)['"]/g)].map((m) => m[1]!);

    it(`${ficheiro} só importa zod ou ficheiros do próprio pacote`, () => {
      for (const alvo of imports) {
        if (alvo.startsWith('.')) {
          const resolvido = path.resolve(pastaSrc, path.dirname(ficheiro), alvo);
          expect(resolvido.startsWith(pastaSrc), `${alvo} sai de src/`).toBe(true);
          continue;
        }
        expect(builtinModules.includes(alvo.replace(/^node:/, '')), `${alvo} é do Node`).toBe(false);
        expect(PERMITIDOS.has(alvo), `${alvo} não está na lista de dependências permitidas`).toBe(true);
      }
    });

    it(`${ficheiro} não usa globais do browser nem do Node`, () => {
      const semComentarios = codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      for (const global of GLOBAIS_PROIBIDOS) {
        expect(new RegExp(`(?<![\\w.'"])${global}\\b(?!\\s*:)`).test(semComentarios), global).toBe(false);
      }
    });
  }
});
