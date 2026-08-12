<script setup>
/**
 * ============================================================================
 *  SISTEMA DE MONGE · Vistas ortogonales y sombras
 * ============================================================================
 *  Componente raíz: guarda el ESTADO de la aplicación (la figura, el tamaño de
 *  la rejilla, la dirección de la luz…) y lo reparte entre los tres
 *  componentes hijos:
 *
 *      <PanelControles>  → botones
 *      <Visor3D>         → modelado en 3D con Three.js
 *      <LienzoVistas>    → las 5 vistas en 2D con sus sombras
 *
 *  NOTA SOBRE LA REACTIVIDAD: la rejilla se guarda en un `shallowRef` y NUNCA
 *  se modifica en el sitio; siempre se crea una copia nueva. Así Vue detecta
 *  el cambio de forma fiable y barata (una rejilla de 7×7×7 son 343 casillas).
 */
import { computed, ref, shallowRef } from 'vue'
import PanelControles from './componentes/PanelControles.vue'
import Visor3D from './componentes/Visor3D.vue'
import LienzoVistas from './componentes/LienzoVistas.vue'
import {
  EJEMPLOS,
  indice,
  listaCubos,
  rejillaDesdeEjemplo,
  rejillaVacia,
} from './logica/geometria.js'
import { DIRECCIONES_LUZ, propagacion } from './logica/sombras.js'

// ---------------------------------------------------------------------------
//  ESTADO
// ---------------------------------------------------------------------------
const N = ref(6)
const rejilla = shallowRef(rejillaDesdeEjemplo(EJEMPLOS[0], N.value))
// Luz por defecto: la del examen (foco arriba-izquierda-DETRÁS), que en la
// planta lanza la sombra hacia la derecha y hacia abajo.
const idLuz = ref('SIT')
const sombrasActivas = ref(false)
const mostrarOcultas = ref(true)
const disposicion = ref('lado') // 'lado' = uno junto al otro · 'apilado' = 3D arriba
const refVistas = ref(null)

const luz = computed(() => DIRECCIONES_LUZ.find((l) => l.id === idLuz.value) ?? DIRECCIONES_LUZ[0])
const dirLuz = computed(() => luz.value.vector)
const numCubos = computed(() => listaCubos(rejilla.value, N.value).length)

const textoPropagacion = computed(() => {
  const p = propagacion(dirLuz.value)
  return `(${p.map((c) => (c > 0 ? '+' : '') + c).join(', ')})`
})

// ---------------------------------------------------------------------------
//  ACCIONES SOBRE LA FIGURA (siempre devolviendo una rejilla nueva)
// ---------------------------------------------------------------------------
function anadirCubo({ x, y, z }) {
  const nueva = rejilla.value.slice()
  nueva[indice(x, y, z, N.value)] = true
  rejilla.value = nueva
}

function quitarCubo({ x, y, z }) {
  const nueva = rejilla.value.slice()
  nueva[indice(x, y, z, N.value)] = false
  rejilla.value = nueva
}

function limpiar() {
  rejilla.value = rejillaVacia(N.value)
}

function cargarEjemplo(id) {
  const ejemplo = EJEMPLOS.find((e) => e.id === id)
  if (!ejemplo) return
  rejilla.value = rejillaDesdeEjemplo(ejemplo, N.value)
}

function cambiarN(nuevo) {
  // La rejilla crece (o se recorta) desde la esquina IZQUIERDA-FONDO-SUELO, que
  // es donde se anclan las figuras: así la pieza no se mueve de sitio respecto
  // al fondo y sigue teniendo delante todo el hueco para la sombra.
  const cubos = listaCubos(rejilla.value, N.value)
  const desplazamientoY = nuevo - N.value
  const nueva = rejillaVacia(nuevo)
  for (const c of cubos) {
    const y = c.y + desplazamientoY
    if (c.x < nuevo && c.z < nuevo && y >= 0 && y < nuevo) {
      nueva[indice(c.x, y, c.z, nuevo)] = true
    }
  }
  N.value = nuevo
  rejilla.value = nueva
}
</script>

<template>
  <div class="app">
    <header class="cabecera">
      <div>
        <h1>Sistema de Monge · Vistas y Sombras</h1>
        <p class="lema">
          Modela la pieza con cubos, comprueba las 5 vistas ortogonales y resuelve las sombras.
        </p>
      </div>
      <div class="luz-info">
        <span class="clave">Dirección al foco</span>
        <strong>({{ dirLuz.join(', ') }})</strong>
        <span class="clave">La luz viaja hacia</span>
        <strong>{{ textoPropagacion }}</strong>
      </div>
    </header>

    <PanelControles
      :N="N"
      :id-luz="idLuz"
      :disposicion="disposicion"
      :sombras-activas="sombrasActivas"
      :mostrar-ocultas="mostrarOcultas"
      :num-cubos="numCubos"
      @limpiar="limpiar"
      @cargar-ejemplo="cargarEjemplo"
      @cambiar-n="cambiarN"
      @cambiar-luz="(id) => (idLuz = id)"
      @cambiar-disposicion="(modo) => (disposicion = modo)"
      @alternar-sombras="sombrasActivas = !sombrasActivas"
      @alternar-ocultas="mostrarOcultas = !mostrarOcultas"
      @descargar="refVistas?.descargar()"
    />

    <main class="tablero" :class="disposicion">
      <section class="columna">
        <h2>1 · Armar la pieza</h2>
        <Visor3D
          :rejilla="rejilla"
          :N="N"
          :dir-luz="dirLuz"
          :sombras-activas="sombrasActivas"
          @anadir-cubo="anadirCubo"
          @quitar-cubo="quitarCubo"
        />
      </section>

      <section class="columna">
        <h2>2 · Vistas ortogonales <span class="sutil">(disposición del examen)</span></h2>
        <LienzoVistas
          ref="refVistas"
          :rejilla="rejilla"
          :N="N"
          :dir-luz="dirLuz"
          :sombras-activas="sombrasActivas"
          :mostrar-ocultas="mostrarOcultas"
        />
      </section>
    </main>

    <footer class="pie">
      <p>
        <strong>Ejes:</strong> X crece hacia la derecha · Y crece hacia atrás (Y = 0 es el frente) ·
        Z crece hacia arriba (Z = 0 es el suelo).
        <strong>Sombra propia:</strong> una cara está iluminada si
        <em>normal · dirección al foco &gt; 0</em>.
        <strong>Sombra arrojada:</strong> se resuelve sólo en la <em>planta</em>, que es donde de
        verdad se posa (en el suelo, y sobre las caras superiores de la pieza cuando algo más alto
        las tapa). En las otras cuatro vistas se dibujan los <em>rayos a 45°</em> hasta su línea de
        tierra: de ese punto sale la referencia con la que se lleva la sombra a la planta.
      </p>
    </footer>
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
}
h1 {
  margin: 0;
  font-size: 21px;
  letter-spacing: -0.01em;
}
.lema { margin: 4px 0 0; color: var(--tenue); font-size: 13px; }
.luz-info {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.luz-info .clave { color: var(--tenue); }
.luz-info strong { color: var(--acento); }

.tablero {
  display: grid;
  gap: 18px;
  align-items: start;
}
/* Uno junto al otro */
.tablero.lado { grid-template-columns: minmax(320px, 5fr) minmax(360px, 6fr); }
/* Visor 3D arriba y lámina abajo, cada uno a todo el ancho */
.tablero.apilado { grid-template-columns: 1fr; }
@media (max-width: 1020px) {
  .tablero.lado { grid-template-columns: 1fr; }
}
.columna { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.columna h2 {
  margin: 0;
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--tenue);
  font-weight: 700;
}
.sutil { text-transform: none; letter-spacing: 0; font-weight: 400; }
.pie {
  border-top: 1px solid var(--borde);
  padding-top: 12px;
  color: var(--tenue);
  font-size: 12px;
  line-height: 1.7;
}
.pie strong { color: var(--texto); }
.pie p { margin: 0; }
</style>
