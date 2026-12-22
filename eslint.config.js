import js from '@eslint/js';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      'docs/prototipo/**',
      '**/test-results/**',
      '**/playwright-report/**',
      'apps/web/public/tema-init.js',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      // Não escrever dados pessoais nos logs: na API usa-se o logger do Fastify, com campos escolhidos.
      'no-console': ['error', { allow: ['warn', 'error'] }],
    },
  },
  {
    files: ['apps/api/**/*.ts', 'scripts/**/*.mjs', '**/*.config.ts', 'apps/web/e2e/**/*.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    // Os scripts de linha de comando escrevem o resultado para o terminal.
    files: ['apps/api/src/scripts/**/*.ts'],
    rules: { 'no-console': 'off' },
  },
  {
    files: ['apps/web/src/**/*.{ts,tsx}', 'apps/web/test/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks, 'jsx-a11y': jsxA11y },
    rules: {
      ...reactHooks.configs.recommended.rules,
      ...jsxA11y.flatConfigs.strict.rules,
    },
  },
  {
    // packages/contracts é partilhado com a futura app móvel: sem Node, sem browser, sem apps/.
    files: ['packages/contracts/src/**/*.ts'],
    languageOptions: { globals: {} },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['node:*'], message: 'packages/contracts não pode usar módulos do Node.' },
            {
              group: ['**/apps/**', '@whoo/api', '@whoo/web'],
              message: 'packages/contracts não importa de apps/.',
            },
          ],
          paths: ['fs', 'path', 'crypto', 'os', 'http', 'https', 'url', 'buffer', 'react', 'react-dom'].map(
            (name) => ({
              name,
              message: 'packages/contracts só pode depender do zod.',
            }),
          ),
        },
      ],
      'no-restricted-globals': [
        'error',
        'window',
        'document',
        'localStorage',
        'navigator',
        'process',
        'Buffer',
      ],
    },
  },
);
