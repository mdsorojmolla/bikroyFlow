import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
// BASE_PATH is /bikroyFlow/ on GitHub Pages and / on any root host.
export default defineConfig({ base: process.env.BASE_PATH || '/', plugins: [react(), tailwind()] })
