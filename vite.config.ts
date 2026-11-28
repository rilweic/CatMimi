import { defineConfig } from 'vite';

export default defineConfig({
  clearScreen: false,
  server: {
    port: 15173,
    strictPort: true,
  },
  test: {
    environment: 'node',
  },
});
