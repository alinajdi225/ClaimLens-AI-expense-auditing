import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    setupFiles: ['./tests/setup.js'],
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 120000,
    env: { NODE_ENV: 'test', JWT_SECRET: 'test-secret', MONGODB_URI: 'mongodb://unused', BCRYPT_ROUNDS: '4' },
  },
});
