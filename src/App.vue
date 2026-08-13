<script setup>
/**
 * ============================================================================
 *  SISTEMA DE MONGE · Componente raíz
 * ============================================================================
 *  Sólo hace de armazón: la cabecera, las pestañas y decidir qué modo se
 *  muestra. Cada modo se apaña con su propio estado.
 *
 *      <ModoTaller>  construir una figura y ver sus vistas y sombras
 *      <ModoReto>    al revés: te dan las vistas y hay que armar la figura
 *
 *  La pestaña activa se guarda en el hash de la URL (#/taller, #/reto…), así
 *  que se puede compartir un enlace directo a un reto concreto.
 */
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import ModoTaller from './modos/ModoTaller.vue'
import ModoReto from './modos/ModoReto.vue'
import { irA, leerRuta } from './logica/ruta.js'

const PESTANAS = [
  { id: 'taller', nombre: 'Taller', lema: 'Construye la figura y mira qué vistas y sombras da.' },
  { id: 'reto', nombre: 'Reto', lema: 'Te damos las vistas: arma la figura que las cumple.' },
]

const ruta = ref(leerRuta())
const modo = computed(() => ruta.value.modo)
const pestanaActiva = computed(() => PESTANAS.find((p) => p.id === modo.value) ?? PESTANAS[0])

function sincronizar() {
  ruta.value = leerRuta()
}

onMounted(() => {
  window.addEventListener('hashchange', sincronizar)
  // Si se entra sin hash, dejamos la ruta escrita para que el enlace sea copiable
  if (!window.location.hash) irA('taller', {}, true)
})
onBeforeUnmount(() => window.removeEventListener('hashchange', sincronizar))
</script>

<template>
  <div class="app">
    <header class="cabecera">
      <div class="titulo">
        <h1>Sistema de Monge</h1>
        <p class="lema">{{ pestanaActiva.lema }}</p>
      </div>

      <nav class="pestanas" aria-label="Modos">
        <button
          v-for="p in PESTANAS"
          :key="p.id"
          class="pestana"
          :class="{ activa: p.id === modo }"
          :aria-current="p.id === modo ? 'page' : undefined"
          @click="irA(p.id)"
        >
          {{ p.nombre }}
        </button>
      </nav>
    </header>

    <ModoTaller v-if="modo === 'taller'" />
    <ModoReto v-else :parametros="ruta.parametros" />
  </div>
</template>

<style scoped>
.app {
  max-width: 1400px;
  margin: 0 auto;
  padding: 20px 22px 40px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.cabecera {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 20px;
  flex-wrap: wrap;
  border-bottom: 1px solid var(--borde);
  padding-bottom: 10px;
}
h1 {
  margin: 0;
  font-size: 21px;
  letter-spacing: -0.01em;
}
.lema { margin: 4px 0 0; color: var(--tenue); font-size: 13px; }

.pestanas {
  display: flex;
  gap: 0;
  border: 1px solid var(--borde);
  border-radius: 8px;
  overflow: hidden;
  background: #fff;
}
.pestana {
  border: 0;
  background: transparent;
  color: var(--tenue);
  font-size: 13px;
  font-weight: 600;
  padding: 8px 20px;
  cursor: pointer;
}
.pestana + .pestana { border-left: 1px solid var(--borde); }
.pestana:hover { background: #f3f6fa; color: var(--texto); }
.pestana.activa {
  background: var(--acento);
  color: #fff;
}
</style>
