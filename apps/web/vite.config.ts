import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Em desenvolvimento a API corre noutra porta; o proxy mantém a web e a API na mesma origem,
// para o cookie de sessão (HttpOnly, SameSite=Lax) funcionar sem CORS.
const api = process.env['WHOO_API_URL'] ?? 'http://127.0.0.1:3000';

export default defineConfig({
  plugins: [react()],
  // O lightningcss recusa ::picker(select):popover-open, que vem do CSS do protótipo e é válido nos browsers
  // recentes. O esbuild minifica sem alterar a regra.
  build: { cssMinify: 'esbuild' },
  resolve: { conditions: ['development'] },
  // O e2e usa uma cache própria, para poder correr ao lado do `pnpm dev` sem as duas se pisarem.
  ...(process.env['WHOO_VITE_CACHE'] && { cacheDir: process.env['WHOO_VITE_CACHE'] }),
  server: {
    host: '127.0.0.1',
    port: Number(process.env['WHOO_WEB_PORTA'] ?? 5173),
    strictPort: true,
    proxy: { '/api': api },
  },
  preview: {
    host: '127.0.0.1',
    port: Number(process.env['WHOO_WEB_PORTA'] ?? 4173),
    strictPort: true,
    proxy: { '/api': api },
  },
  test: { environment: 'jsdom', include: ['test/**/*.test.{ts,tsx}'] },
});
