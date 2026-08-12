import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// Configuración de Vite.
// `base: './'` hace que las rutas generadas sean RELATIVAS, requisito para que
// el sitio funcione publicado en GitHub Pages dentro de un subdirectorio
// (https://usuario.github.io/nombre-repo/) sin tocar nada más.
export default defineConfig({
  plugins: [vue()],
  base: './',
  build: {
    outDir: 'dist',
    target: 'es2020',
  },
})
