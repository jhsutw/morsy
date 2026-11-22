import { defineConfig } from 'vite';
export default defineConfig({
  server: {
    host: '127.0.0.1', port: 5174, strictPort: true,
    proxy: { '/api': { target: `http://127.0.0.1:${process.env.MORSY_PORT || 4317}`, changeOrigin: false } },
    fs: { strict: true, deny: ['.env', '.env.*', '**/.git/**', '**/.morsy-data/**', '**/database.json', '**/server.lock', '**/server/**', '**/test-results/**'] },
  },
  build: { rollupOptions: { output: { manualChunks: { three: ['three'] } } } },
});
