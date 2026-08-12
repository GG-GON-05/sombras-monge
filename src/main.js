// Punto de entrada de la aplicación.
// Monta el componente raíz App.vue dentro del <div id="app"> de index.html.
import { createApp } from 'vue'
import App from './App.vue'
import './estilos.css'

createApp(App).mount('#app')
