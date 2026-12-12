import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
// base './' makes every path relative, so the same build works on Vercel (site root) and GitHub Pages (/<repo>/)
export default defineConfig({ plugins: [react()], base: './' })
