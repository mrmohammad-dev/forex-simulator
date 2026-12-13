import { defineConfig } from 'vitest/config';

// Unit tests cover pure TypeScript modules (engine, trading, indicators, db helpers),
// so no DOM environment or React plugin is needed.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    reporters: ['default'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    pool: 'threads',
    fileParallelism: false,
    maxWorkers: 1,
  },
});
