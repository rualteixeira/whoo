import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { conditions: ['development'] },
  ssr: { resolve: { conditions: ['development'] } },
  test: {
    environment: 'node',
    testTimeout: 30_000,
    // Cada ficheiro cria uma base temporária e um pool. Com um worker por núcleo, e os outros
    // pacotes a correr ao mesmo tempo, houve workers a morrer no arranque no Windows
    // (0xC0000409) por falta de recursos. Seis chegam e mantêm a suite rápida.
    maxWorkers: 6,
    hookTimeout: 60_000,
    env: { NODE_ENV: 'test' },
    setupFiles: ['test/ajuda/env.ts'],
  },
});
