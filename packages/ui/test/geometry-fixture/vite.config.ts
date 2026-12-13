import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  build: { outDir: '/tmp/usecloud-app-layout-fixture', emptyOutDir: true },
})
