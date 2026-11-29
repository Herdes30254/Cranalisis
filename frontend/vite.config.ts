import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    fs: {
      allow: ['..'],
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, '/');
          if (
            normalized.includes('/backend/src/') ||
            normalized.includes('/node_modules/mathjs/')
          ) {
            return 'backend-core';
          }
          if (normalized.includes('/node_modules/katex/')) {
            return 'katex';
          }
          if (
            normalized.includes('/node_modules/react/') ||
            normalized.includes('/node_modules/react-dom/') ||
            normalized.includes('/node_modules/scheduler/') ||
            normalized.includes('/node_modules/radix-ui/') ||
            normalized.includes('/node_modules/@radix-ui/') ||
            normalized.includes('/node_modules/motion/') ||
            normalized.includes('/node_modules/framer-motion/') ||
            normalized.includes('/node_modules/lucide-react/')
          ) {
            return 'ui-vendor';
          }
          return undefined;
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
