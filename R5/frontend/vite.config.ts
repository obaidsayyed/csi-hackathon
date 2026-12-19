import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
const proxy = {
  '/api': { target: 'http://127.0.0.1:' + (process.env.R5_PORT || '8000'), changeOrigin: false },
}
export default defineConfig({
  plugins: [react()],
  build: { assetsDir: 'ui-assets', chunkSizeWarningLimit: 1250 },
  server: { host: '127.0.0.1', proxy },
  preview: { host: '127.0.0.1', proxy },
})
