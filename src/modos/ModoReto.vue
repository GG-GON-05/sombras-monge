<script setup>
/**
 * ============================================================================
 *  MODO RETO · el ejercicio al revés
 * ============================================================================
 *  La aplicación genera una figura, enseña SÓLO sus vistas, y hay que
 *  reconstruirla en el visor 3D.
 *
 *  Lo que hay que tener claro para entender la corrección:
 *  varias figuras distintas pueden dar las mismas vistas, así que NO se compara
 *  cubo a cubo, se comparan las VISTAS (ver el comentario largo de reto.js). Si
 *  aciertas con una figura distinta a la propuesta, cuenta como acierto y se
 *  avisa, porque justo eso es la lección.
 */
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import Visor3D from '../componentes/Visor3D.vue'
import LienzoVistas from '../componentes/LienzoVistas.vue'
import { indice, listaCubos, rejillaVacia } from '../logica/geometria.js'
import { VISTAS } from '../logica/vistas.js'
import {
  NIVELES,
  corregir,
  cubosImposibles,
  envolventeMaxima,
  generarReto,
  nivelPorId,
  semillaAlAzar,
} from '../logica/reto.js'
import { apuntarAcierto, apuntarRendicion, formatearTiempo, leerProgreso } from '../logica/progreso.js'
import { enlaceAbsoluto, irA } from '../logica/ruta.js'

const props = defineProps({
  /** Vienen del hash de la URL: ?nivel=medio&semilla=48213 */
  parametros: { type: Object, default: () => ({}) },
})

// ---------------------------------------------------------------------------
//  ESTADO
// ---------------------------------------------------------------------------
const reto = shallowRef(null)                 // { nivel, semilla, N, rejilla, numCubos, envolvente }
const miRejilla = shallowRef([])              // lo que va construyendo el alumno
const resultado = ref(null)                   // lo que devuelve corregir()
const solucionVisible = ref(false)

/**
 * AYUDAS · todas apagadas por omisión, y graduadas de menos a más.
 *
 * Hay que tener cuidado con esto: medido sobre 300 retos por nivel, la envolvente
 * máxima COINCIDE con la figura en el 100 % de los fáciles, el 76 % de los medios
 * y el 28 % de los difíciles (y en el resto, el 90-96 % de sus casillas son
 * figura). O sea que enseñar la envolvente es prácticamente dar la solución. Por
 * eso es la última pista y va avisada, no una comodidad de serie.
 */
const ayudaContorno = ref(false)  // huella en el suelo: no revela nada nuevo
const ayudaZona = ref(false)      // envolvente: pista muy fuerte
const pistaUsada = ref(false)     // para poder decir "resuelto con ayuda"

/** Vistas que se están mostrando: las del nivel más las que se hayan revelado. */
const vistasReveladas = ref([])
const progreso = ref(leerProgreso())
const copiado = ref(false)

// Cronómetro
const segundos = ref(0)
let intervalo = null

const nivel = computed(() => reto.value?.nivel ?? NIVELES[0])
const N = computed(() => reto.value?.N ?? NIVELES[0].N)
const misCubos = computed(() => listaCubos(miRejilla.value, N.value).length)

/** La figura que se muestra en el visor: la tuya, o la solución si la has pedido. */
const rejillaEnVisor = computed(() =>
  solucionVisible.value ? reto.value.rejilla : miRejilla.value
)

/** Zona posible (pista fuerte): sólo si se ha pedido expresamente. */
const envolventeVisible = computed(() => {
  if (!reto.value || solucionVisible.value || !ayudaZona.value) return null
  return reto.value.envolvente
})

/**
 * Huella en el suelo: la silueta de la planta de la figura propuesta.
 * No es un chivatazo, porque la planta es una de las vistas que se dan; sólo
 * ahorra el trabajo de situar la pieza en la casilla correcta de la rejilla.
 */
const contornoSuelo = computed(() => {
  if (!reto.value || solucionVisible.value || !ayudaContorno.value) return null
  const n = N.value
  const huella = new Array(n * n).fill(false)
  for (const c of listaCubos(reto.value.rejilla, n)) huella[c.x + n * c.y] = true
  return huella
})

/** Vistas del nivel que todavía no se han revelado (sólo las hay en Difícil). */
const vistasPorRevelar = computed(() =>
  VISTAS.map((v) => v.id).filter((id) => !vistasReveladas.value.includes(id))
)

/**
 * Revela una vista más. Es la pista mejor calibrada de todas: no dice nada de la
 * solución, sólo te da más datos del enunciado, que es exactamente lo que
 * distingue un nivel de otro. La corrección pasa a usar también esa vista.
 */
function revelarVista() {
  const siguiente = vistasPorRevelar.value[0]
  if (!siguiente) return
  vistasReveladas.value = [...vistasReveladas.value, siguiente]
  pistaUsada.value = true
  resultado.value = null
}

/**
 * Cubos mal colocados: están FUERA de la envolvente, así que son errores
 * demostrables. Se enseñan mientras construyes sólo si la ayuda está puesta
 * (sin ella sería un chivatazo gordo), y siempre al corregir.
 */
const cubosMalPuestos = computed(() => {
  if (!reto.value || solucionVisible.value) return []
  if (!ayudaZona.value && !resultado.value) return []
  return cubosImposibles(miRejilla.value, reto.value.envolvente, N.value)
})

/** Marcar la pista fuerte en cuanto se enciende, para poder decirlo al acertar. */
watch(ayudaZona, (puesta) => { if (puesta) pistaUsada.value = true })

/** Superposición para la corrección: tus aristas en rojo sobre las vistas que fallan. */
const superposicion = computed(() => {
  if (!resultado.value?.vistasQueFallan.length) return null
  return { rejilla: miRejilla.value, vistas: resultado.value.vistasQueFallan }
})

const nombresVistasQueFallan = computed(() =>
  (resultado.value?.vistasQueFallan ?? [])
    .map((id) => VISTAS.find((v) => v.id === id)?.nombre ?? id)
    .join(', ')
)

const mejorTiempo = computed(() => progreso.value.porNivel?.[nivel.value.id]?.mejorTiempo ?? null)

/** Mensaje de la corrección: texto, tono y si el reto está resuelto. */
const mensaje = computed(() => {
  const r = resultado.value
  if (!r) return null
  switch (r.estado) {
    case 'vacio':
      return { tono: 'aviso', texto: 'Todavía no has puesto ningún cubo.' }
    case 'correcto':
      return {
        tono: 'bien',
        texto: '¡Correcto! Has dado con la misma figura que había propuesto.' +
          (pistaUsada.value ? ' (Con ayuda: prueba otro sin pistas.)' : ''),
      }
    case 'correcto-distinta':
      return {
        tono: 'bien',
        texto:
          '¡Correcto! Y además tu figura NO es la que yo tenía: es otra distinta que cumple ' +
          'exactamente las mismas vistas. Eso pasa de verdad, y es justo por lo que un ejercicio ' +
          'de vistas se corrige por las vistas y no por los cubos. Pulsa "Ver solución" para ' +
          'comparar las dos.',
      }
    case 'desplazada':
      return {
        tono: 'casi',
        texto:
          'La forma es correcta, pero está colocada en otro sitio de la rejilla. Muévela hasta ' +
          'que encaje con las vistas: fíjate en qué casillas ocupa la silueta en la planta.',
      }
    default: {
      const sobran = r.imposibles.length
      const aviso = sobran
        ? ` Y hay ${sobran} ${sobran === 1 ? 'cubo' : 'cubos'} en rojo en el visor: ` +
          `${sobran === 1 ? 'está' : 'están'} en casillas donde ninguna solución posible puede ` +
          `tener cubo, así que ${sobran === 1 ? 'sobra' : 'sobran'} seguro.`
        : ''
      return {
        tono: 'mal',
        texto:
          `Todavía no cuadra. No coinciden estas vistas: ${nombresVistasQueFallan.value}. ` +
          `En rojo, sobre la lámina, están las aristas de TU figura.${aviso}`,
      }
    }
  }
})

const resuelto = computed(() =>
  resultado.value?.estado === 'correcto' || resultado.value?.estado === 'correcto-distinta'
)

// ---------------------------------------------------------------------------
//  CRONÓMETRO
// ---------------------------------------------------------------------------
function pararCronometro() {
  if (intervalo) { clearInterval(intervalo); intervalo = null }
}
function arrancarCronometro() {
  pararCronometro()
  segundos.value = 0
  const desde = Date.now()
  intervalo = setInterval(() => { segundos.value = Math.floor((Date.now() - desde) / 1000) }, 1000)
}
onBeforeUnmount(pararCronometro)

// ---------------------------------------------------------------------------
//  CARGAR RETOS
// ---------------------------------------------------------------------------
function cargar(semilla, idNivel) {
  reto.value = generarReto(semilla, idNivel)
  miRejilla.value = rejillaVacia(reto.value.N)
  vistasReveladas.value = [...reto.value.nivel.vistas]
  resultado.value = null
  solucionVisible.value = false
  pistaUsada.value = false
  copiado.value = false
  arrancarCronometro()
}

function retoNuevo(idNivel = nivel.value.id) {
  const semilla = semillaAlAzar()
  // Queda escrito en la URL: así el reto es compartible y recargar no lo cambia
  irA('reto', { nivel: idNivel, semilla }, true)
  cargar(semilla, idNivel)
}

function cambiarNivel(idNivel) {
  if (idNivel !== nivel.value.id) retoNuevo(idNivel)
}

// Arranque y respuesta a los cambios de URL (por ejemplo, al abrir un enlace compartido)
watch(
  () => props.parametros,
  (p) => {
    const semilla = Number(p.semilla)
    const idNivel = nivelPorId(p.nivel).id
    if (Number.isFinite(semilla) && semilla > 0) {
      // Si ya estamos en ese mismo reto, no lo reiniciamos (se perdería el avance)
      if (reto.value && reto.value.semilla === semilla && nivel.value.id === idNivel) return
      cargar(semilla, idNivel)
    } else {
      retoNuevo(idNivel)
    }
  },
  { immediate: true, deep: true }
)

// ---------------------------------------------------------------------------
//  ACCIONES
// ---------------------------------------------------------------------------
function anadirCubo({ x, y, z }) {
  if (solucionVisible.value) return
  const nueva = miRejilla.value.slice()
  nueva[indice(x, y, z, N.value)] = true
  miRejilla.value = nueva
  resultado.value = null // cualquier cambio invalida la corrección anterior
}

function quitarCubo({ x, y, z }) {
  if (solucionVisible.value) return
  const nueva = miRejilla.value.slice()
  nueva[indice(x, y, z, N.value)] = false
  miRejilla.value = nueva
  resultado.value = null
}

function limpiar() {
  miRejilla.value = rejillaVacia(N.value)
  resultado.value = null
}

function comprobar() {
  const r = corregir(miRejilla.value, reto.value.rejilla, N.value, vistasReveladas.value)
  resultado.value = r
  if (r.estado === 'correcto' || r.estado === 'correcto-distinta') {
    pararCronometro()
    progreso.value = apuntarAcierto(nivel.value.id, nivel.value.cronometro ? segundos.value : null)
  }
}

function rendirse() {
  solucionVisible.value = true
  resultado.value = null
  pararCronometro()
  progreso.value = apuntarRendicion()
}

async function compartir() {
  const enlace = enlaceAbsoluto('reto', { nivel: nivel.value.id, semilla: reto.value.semilla })
  try {
    await navigator.clipboard.writeText(enlace)
    copiado.value = true
    setTimeout(() => (copiado.value = false), 2500)
  } catch {
    window.prompt('Copia el enlace del reto:', enlace)
  }
}

/** Las vistas que se dan en este nivel, para el rótulo de la lámina. */
const textoVistasDadas = computed(() => {
  const n = vistasReveladas.value.length
  return n === VISTAS.length ? 'las 5 vistas' : `${n} vistas`
})
</script>

<template>
  <div v-if="reto" class="reto">
    <!-- ------------------------------------------------ CONFIGURACIÓN -->
    <section class="config">
      <div class="bloque">
        <span class="etiqueta">Nivel</span>
        <div class="conmutador">
          <button
            v-for="n in NIVELES"
            :key="n.id"
            class="opcion"
            :class="{ activo: n.id === nivel.id }"
            :title="n.descripcion"
            @click="cambiarNivel(n.id)"
          >
            {{ n.nombre }}
          </button>
        </div>
        <p class="nota">{{ nivel.descripcion }}</p>
      </div>

      <div class="bloque">
        <span class="etiqueta">Reto</span>
        <div class="fila">
          <button class="btn btn-primario" @click="retoNuevo()">Otro reto</button>
          <button class="btn" @click="compartir">
            {{ copiado ? '¡Copiado!' : 'Compartir' }}
          </button>
        </div>
        <p class="nota">
          Nº <strong>{{ reto.semilla }}</strong> · el mismo número da siempre la misma figura.
        </p>
      </div>

      <div class="bloque">
        <span class="etiqueta">Tu figura</span>
        <div class="fila">
          <button class="btn" @click="limpiar">Vaciar</button>
          <span class="dato">
            {{ misCubos }}<template v-if="nivel.mostrarContador"> / {{ reto.numCubos }}</template>
            cubos
          </span>
        </div>
      </div>

      <!-- PISTAS · de menos a más, y todas apagadas al empezar -->
      <div class="bloque">
        <span class="etiqueta">Pistas</span>
        <label
          class="casilla"
          title="Pinta en el suelo la silueta de la planta. No revela nada: la planta es una de las vistas dadas."
        >
          <input type="checkbox" v-model="ayudaContorno" />
          Huella en el suelo
        </label>
        <button
          v-if="vistasPorRevelar.length"
          class="btn btn-pequeno"
          @click="revelarVista"
        >
          Dame una vista más ({{ vistasPorRevelar.length }})
        </button>
        <label
          class="casilla"
          title="Enseña todas las casillas donde cabría un cubo. En Fácil eso es la solución entera."
        >
          <input type="checkbox" v-model="ayudaZona" />
          Zona posible
        </label>
        <p class="nota fuerte">Ojo: en Fácil la zona posible es la solución entera.</p>
      </div>

      <div class="bloque">
        <span class="etiqueta">Corregir</span>
        <div class="fila">
          <button class="btn btn-primario" :disabled="solucionVisible" @click="comprobar">
            Comprobar
          </button>
          <button v-if="!solucionVisible" class="btn" @click="rendirse">Ver solución</button>
          <button v-else class="btn" @click="retoNuevo()">Siguiente</button>
        </div>
        <p class="nota">Vale cualquier figura que cumpla las vistas dadas.</p>
      </div>

      <div class="bloque">
        <span class="etiqueta">Marcador</span>
        <p class="nota">
          Resueltos <strong>{{ progreso.resueltos }}</strong> · racha
          <strong>{{ progreso.racha }}</strong>
          <template v-if="progreso.mejorRacha > progreso.racha">
            (mejor {{ progreso.mejorRacha }})</template>
        </p>
        <p v-if="nivel.cronometro" class="nota">
          Tiempo <strong class="crono">{{ formatearTiempo(segundos) }}</strong>
          · mejor <strong>{{ formatearTiempo(mejorTiempo) }}</strong>
        </p>
      </div>
    </section>

    <!-- ------------------------------------------------ MENSAJE -->
    <p v-if="mensaje" class="mensaje" :class="mensaje.tono">{{ mensaje.texto }}</p>
    <p v-else-if="solucionVisible" class="mensaje aviso">
      Esta es la figura que yo tenía. Recuerda que puede haber otras que cumplan las mismas vistas.
    </p>
    <p v-else-if="cubosMalPuestos.length" class="mensaje casi">
      Hay {{ cubosMalPuestos.length }}
      {{ cubosMalPuestos.length === 1 ? 'cubo' : 'cubos' }} en rojo: están en casillas donde
      <strong>ninguna</strong> solución posible puede tener cubo, así que sobran seguro.
    </p>

    <!-- ------------------------------------------------ TABLERO -->
    <main class="tablero">
      <section class="columna">
        <h2>
          {{ solucionVisible ? 'Solución' : 'Arma la figura aquí' }}
          <span class="sutil">· rejilla {{ N }} × {{ N }} × {{ N }}</span>
        </h2>
        <Visor3D
          :rejilla="rejillaEnVisor"
          :N="N"
          :envolvente="envolventeVisible"
          :contorno-suelo="contornoSuelo"
          :celdas-erroneas="cubosMalPuestos"
          @anadir-cubo="anadirCubo"
          @quitar-cubo="quitarCubo"
        />
      </section>

      <section class="columna">
        <h2>
          Vistas dadas <span class="sutil">· {{ textoVistasDadas }}, sin sombras</span>
        </h2>
        <LienzoVistas
          :rejilla="reto.rejilla"
          :N="N"
          :vistas-visibles="vistasReveladas"
          :superposicion="superposicion"
          :mostrar-ocultas="true"
          ocultar-leyenda
        />
        <p class="pieLamina">
          Línea continua: arista vista · discontinua gris: arista oculta
          <template v-if="superposicion"> · discontinua roja: tu figura</template>
        </p>

        <template v-if="nivel.comparacionEnVivo && !solucionVisible">
          <h2>Tus vistas <span class="sutil">· para ir comparando</span></h2>
          <LienzoVistas
            :rejilla="miRejilla"
            :N="N"
            :vistas-visibles="vistasReveladas"
            :mostrar-ocultas="true"
            ocultar-leyenda
          />
        </template>
      </section>
    </main>

    <footer class="pie">
      <p>
        <strong>Cómo se corrige:</strong> comparando las vistas, no los cubos. Varias figuras
        distintas pueden dar exactamente las mismas vistas (un cubo 2×2×2 macizo y cuatro cubos en
        diagonal tienen las tres siluetas idénticas), así que cualquier figura que cumpla las vistas
        dadas cuenta como correcta. La <em>zona posible</em> es la intersección de las tres siluetas
        extruidas: toda solución válida está dentro, de modo que un cubo colocado fuera es un error
        seguro y se marca al momento.
      </p>
    </footer>
  </div>
</template>

<style scoped>
.reto { display: flex; flex-direction: column; gap: 14px; }

/* --- Configuración (mismo lenguaje visual que el modo taller) --- */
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
@media (max-width: 900px) { .bloque { border-left: 0; } }

.etiqueta {
  font-size: 10px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--tenue);
  font-weight: 700;
}
.fila { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; min-width: 0; }
.dato {
  font-size: 12px;
  color: var(--tenue);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.nota { margin: 0; font-size: 11px; line-height: 1.4; color: var(--tenue); }
.nota strong { color: var(--texto); font-variant-numeric: tabular-nums; }
.crono { color: var(--acento); }
.casilla {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  cursor: pointer;
  user-select: none;
}
.nota.fuerte { color: #a2472f; }
.btn-pequeno { padding: 4px 9px; font-size: 12px; width: fit-content; }

.conmutador {
  display: flex;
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
.opcion.activo { background: var(--acento); color: #fff; font-weight: 600; }

/* --- Mensaje de corrección --- */
.mensaje {
  margin: 0;
  padding: 11px 14px;
  border-radius: 9px;
  font-size: 13px;
  line-height: 1.55;
  border: 1px solid;
}
.mensaje.bien { background: #eaf6ee; border-color: #a8d5b5; color: #1c5f33; }
.mensaje.casi { background: #fdf4e3; border-color: #e8cf9a; color: #7a5410; }
.mensaje.mal { background: #fdecea; border-color: #eeb4ac; color: #8d2b20; }
.mensaje.aviso { background: #eef2f8; border-color: #cbd6e6; color: #3f4c63; }

/* --- Tablero --- */
.tablero {
  display: grid;
  grid-template-columns: minmax(320px, 5fr) minmax(360px, 6fr);
  gap: 18px;
  align-items: start;
}
@media (max-width: 1020px) { .tablero { grid-template-columns: 1fr; } }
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
.pieLamina { margin: 0; font-size: 11px; color: var(--tenue); }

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
