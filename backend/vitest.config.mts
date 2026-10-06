import { defineConfig } from 'vitest/config';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.spec.ts', 'test/**/*.spec.ts', '../shared/src/**/*.test.ts'],
  },
  resolve: {
    alias: {
      '@testsaurus/shared': fileURLToPath(new URL('../shared/src/index.ts', import.meta.url)),
    },
  },
});
