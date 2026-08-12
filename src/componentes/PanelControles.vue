<script setup>
/**
 * PANEL DE CONFIGURACIÓN
 * Va arriba de todo, repartido en bloques: FIGURA · REJILLA · LUZ · SOMBRAS · LÁMINA.
 * No calcula nada: sólo avisa al componente padre (App.vue) de lo que pulsa el
 * usuario. La única cosa que guarda es qué ejemplo está elegido en el desplegable.
 */
import { ref } from 'vue'
import { EJEMPLOS, REJILLA_PESADA, TAMANOS_REJILLA } from '../logica/geometria.js'
import { DIRECCIONES_LUZ } from '../logica/sombras.js'

const props = defineProps({
  N: { type: Number, required: true },
  idLuz: { type: String, required: true },
  disposicion: { type: String, required: true },
  sombrasActivas: { type: Boolean, required: true },
  mostrarOcultas: { type: Boolean, required: true },
  numCubos: { type: Number, required: true },
})

const emit = defineEmits([
  'limpiar',
  'cargarEjemplo',
  'cambiarN',
  'cambiarLuz',
  'cambiarDisposicion',
  'alternarSombras',
  'alternarOcultas',
  'descargar',
])

const ejemploElegido = ref(EJEMPLOS[0].id)
</script>

<template>
  <section class="config">
    <!-- FIGURA -->
    <div class="bloque">
      <span class="etiqueta">Figura</span>
      <div class="fila">
        <select class="control crece" v-model="ejemploElegido">
          <option v-for="ej in EJEMPLOS" :key="ej.id" :value="ej.id">{{ ej.nombre }}</option>
        </select>
        <button class="btn btn-primario" @click="emit('cargarEjemplo', ejemploElegido)">
          Cargar
        </button>
      </div>
      <div class="fila">
        <button class="btn" @click="emit('limpiar')">Limpiar todo</button>
        <span class="dato">{{ props.numCubos }} cubos</span>
      </div>
    </div>

    <!-- REJILLA -->
    <div class="bloque">
      <span class="etiqueta">Rejilla</span>
      <div class="fila">
        <select
          class="control"
          :value="props.N"
          @change="emit('cambiarN', Number($event.target.value))"
        >
          <option v-for="t in TAMANOS_REJILLA" :key="t" :value="t">{{ t }} × {{ t }} × {{ t }}</option>
        </select>
      </div>
      <p class="nota">
        <template v-if="props.N >= REJILLA_PESADA">
          Rejilla grande: puede ir algo más lenta.
        </template>
        <template v-else>Las figuras se montan al fondo a la izquierda.</template>
      </p>
    </div>

    <!-- LUZ -->
    <div class="bloque ancho">
      <span class="etiqueta">Luz</span>
      <div class="fila">
        <select
          class="control crece"
          :value="props.idLuz"
          @change="emit('cambiarLuz', $event.target.value)"
        >
          <option v-for="l in DIRECCIONES_LUZ" :key="l.id" :value="l.id">{{ l.nombre }}</option>
        </select>
      </div>
      <p class="nota">Entre paréntesis, hacia dónde se va la sombra en la planta.</p>
    </div>

    <!-- SOMBRAS -->
    <div class="bloque">
      <span class="etiqueta">Sombras</span>
      <div class="fila">
        <button
          class="btn btn-sombra"
          :class="{ activo: props.sombrasActivas }"
          @click="emit('alternarSombras')"
        >
          {{ props.sombrasActivas ? 'Ocultar sombras' : 'Resolver sombras' }}
        </button>
      </div>
      <label class="casilla">
        <input type="checkbox" :checked="props.mostrarOcultas" @change="emit('alternarOcultas')" />
        Dibujar aristas ocultas
      </label>
    </div>

    <!-- LÁMINA -->
    <div class="bloque">
      <span class="etiqueta">Lámina</span>
      <div class="fila conmutador">
        <button
          class="opcion"
          :class="{ activo: props.disposicion === 'lado' }"
          @click="emit('cambiarDisposicion', 'lado')"
          title="Visor 3D y lámina uno al lado del otro"
        >
          Lado a lado
        </button>
        <button
          class="opcion"
          :class="{ activo: props.disposicion === 'apilado' }"
          @click="emit('cambiarDisposicion', 'apilado')"
          title="Visor 3D arriba y lámina abajo, a todo el ancho"
        >
          3D arriba
        </button>
      </div>
      <div class="fila">
        <button class="btn" @click="emit('descargar')">Descargar PNG</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.config {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 4px 0;
  padding: 4px 0;
  background: var(--panel);
  border: 1px solid var(--borde);
  border-radius: 10px;
}
.bloque {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 10px 16px;
  border-left: 1px solid var(--borde);
  min-width: 0;
}
.bloque:first-child { border-left: 0; }
.bloque.ancho { grid-column: span 2; }
@media (max-width: 900px) {
  .bloque { border-left: 0; }
  .bloque.ancho { grid-column: auto; }
}

.etiqueta {
  font-size: 10px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--tenue);
  font-weight: 700;
}
.fila {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  min-width: 0;
}
.crece { flex: 1; min-width: 0; }
.dato {
  font-size: 12px;
  color: var(--tenue);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.nota {
  margin: 0;
  font-size: 11px;
  line-height: 1.35;
  color: var(--tenue);
}
.casilla {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  cursor: pointer;
  user-select: none;
}
.btn-sombra.activo {
  background: var(--acento);
  border-color: var(--acento);
  color: #fff;
}

/* Conmutador de disposición: dos botones pegados, uno activo */
.conmutador {
  gap: 0;
  border: 1px solid var(--borde);
  border-radius: 7px;
  overflow: hidden;
  width: fit-content;
}
.opcion {
  border: 0;
  background: #fff;
  color: var(--tenue);
  font-size: 12px;
  padding: 6px 11px;
  cursor: pointer;
  white-space: nowrap;
}
.opcion + .opcion { border-left: 1px solid var(--borde); }
.opcion:hover { background: #f3f6fa; }
.opcion.activo {
  background: var(--acento);
  color: #fff;
  font-weight: 600;
}
</style>
