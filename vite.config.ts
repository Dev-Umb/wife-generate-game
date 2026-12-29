import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { aimon } from './scripts/aimon';
import { preparation } from './scripts/preparation';

export default defineConfig(() => {
  return {
    server: {
      port: 3000,
      host: '127.0.0.1',
      strictPort: true,
    },
    preview: { host: '127.0.0.1', port: 4173, strictPort: true },
    build: {
      rollupOptions: {
        input: {
          main: path.resolve(__dirname, 'index.html'),
          classic: path.resolve(__dirname, 'classic.html'),
        },
      },
    },
    plugins: [react(), aimon(), preparation()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
  };
});
