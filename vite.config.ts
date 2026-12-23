import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:4000',
        changeOrigin: true
      }
    }
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (/[/\\]node_modules[/\\](react|react-dom|scheduler)[/\\]/.test(id)) {
            return 'vendor-react';
          }
          if (/[/\\]node_modules[/\\]lucide-react[/\\]/.test(id)) {
            return 'vendor-icons';
          }
          if (/[/\\]node_modules[/\\](qrcode|dijkstrajs|encode-utf8)[/\\]/.test(id)) {
            return 'vendor-qrcode';
          }
          return 'vendor';
        }
      }
    }
  }
});
