import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// GitHub Pages serves /docs on main, so the build output is committed there.
export default defineConfig({ base: './', plugins: [react()], build: { outDir: 'docs', emptyOutDir: true } })
