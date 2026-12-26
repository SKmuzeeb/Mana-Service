import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { env: { NODE_ENV: 'test' }, fileParallelism: false, hookTimeout: 60_000, testTimeout: 20_000, include: ['tests/**/*.test.ts'] } });
