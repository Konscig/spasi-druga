import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

const reviewTarget = process.env.REVIEW_SERVER_PORT
  ? `http://127.0.0.1:${process.env.REVIEW_SERVER_PORT}`
  : 'http://127.0.0.1:8787';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': { target: reviewTarget, changeOrigin: false },
    },
  },
  preview: {
    proxy: {
      '/api': { target: reviewTarget, changeOrigin: false },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    testTimeout: 15000,
    hookTimeout: 15000,
  },
});
