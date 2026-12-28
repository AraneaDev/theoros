import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import path from 'path'

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, '../shared'),
    },
  },
  build: {
    chunkSizeWarningLimit: 500,
  },
  server: {
    // Hot reload for the dashboard, everything else from the container
    proxy: {
      '/api': { target: 'http://localhost:9000', ws: true },
      '/docs': 'http://localhost:9000',
    },
  },
})
