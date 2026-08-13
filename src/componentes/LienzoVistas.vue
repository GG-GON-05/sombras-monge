<script setup>
/**
 * LIENZO DE VISTAS (Canvas 2D nativo)
 * -----------------------------------
 * Dibuja las 5 vistas ortogonales colocadas en cruz, tal y como se pide en el
 * examen, y superpone las sombras cuando el usuario pulsa "Resolver sombras".
 *
 *                     ALZADO (de frente)
 *   PERFIL DERECHO      PLANTA          PERFIL IZQUIERDO
 *                     POSTERIOR (de atrás)
 *
 * Todas las vistas comparten LA MISMA ESCALA y el mismo origen, así que las
 * líneas de referencia entre vistas contiguas se corresponden (como debe ser
 * en el Sistema de Monge).
 */
import { computed, onMounted, onBeforeUnmount, ref, watch, nextTick } from 'vue'
import { listaCubos } from '../logica/geometria.js'
import { VISTAS, matrizDeVista, calcularAristas } from '../logica/vistas.js'
import {
  rayosDeLuz,
  siluetaEnSombraPropia,
  sombraArrojadaEnPlanta,
  sombraEnCoordenadasDeVista,
} from '../logica/sombras.js'

const props = defineProps({
  rejilla: { type: Array, required: true },
  N: { type: Number, required: true },
  dirLuz: { type: Array, default: () => [-1, 1, 1] },
  sombrasActivas: { type: Boolean, default: false },
  mostrarOcultas: { type: Boolean, default: true },

  // --- Lo que sigue sólo lo usa el MODO RETO ---
  /**
   * Qué vistas se dibujan; las que no estén salen en blanco, como "no dada".
   * `null` significa "todas" (es lo que quiere el modo taller).
   */
  vistasVisibles: { type: Array, default: null },
  /** Oculta la leyenda de debajo (en el reto estorba). */
  ocultarLeyenda: { type: Boolean, default: false },
  /**
   * Dibuja encima, en rojo, las aristas de OTRA figura, sólo en las vistas
   * indicadas. Es la corrección: se ve de un golpe en qué se desvía tu figura.
   */
  superposicion: { type: Object, default: null },
})

const lienzo = ref(null)
const envoltorio = ref(null)
const tamPanel = ref(200)
let observador

/** Textos de ayuda para orientarse dentro de cada vista. */
const PISTAS = {
  alzado: 'altura ↑ · LT abajo',
  perfilDerecho: 'altura ← · LT a la derecha',
  planta: 'abajo = frente de la pieza',
  perfilIzquierdo: 'altura → · LT a la izquierda',
  posterior: 'altura ↓ · LT arriba',
}

// --- Paleta ---
const C = {
  papel: '#ffffff',
  fondo: '#e9edf3',
  rejilla: '#dfe5ee',
  borde: '#c3ccd9',
  pieza: '#f4f6fa',
  piezaSombraPropia: '#b9c4dc',
  arista: '#111827',
  oculta: '#9aa4b4',
  lt: '#5b6a80',
  rayo: '#c2793a',
  sombra: 'rgba(60, 78, 120, 0.30)',
  tramaSombra: 'rgba(40, 55, 92, 0.75)',
  titulo: '#1f2937',
  tenue: '#8a94a6',
  error: '#c0392b',
  errorFondo: 'rgba(192, 57, 43, 0.07)',
}

/**
 * Calcula, de una sola vez, todo lo que hay que pintar: para cada vista sus
 * aristas (vistas/ocultas), su silueta y sus polígonos de sombra arrojada.
 */
const datos = computed(() => {
  const { rejilla, N, dirLuz, sombrasActivas } = props
  const cubos = listaCubos(rejilla, N)

  // La sombra arrojada se resuelve UNA sola vez, en el plano horizontal: es la
  // que se ve en la planta. Las demás vistas no llevan sombra, sino rayos.
  const sombraPlanta = sombrasActivas ? sombraArrojadaEnPlanta(cubos, N, dirLuz) : []

  const vistas = VISTAS.map((vista) => {
    const visible = !props.vistasVisibles || props.vistasVisibles.includes(vista.id)
    if (!visible) {
      return { vista, visible: false, segmentos: [], silueta: [], sombra: [], rayos: { segmentos: [], impactos: [] }, enSombraPropia: false, diff: [] }
    }

    const T = matrizDeVista(rejilla, N, vista)
    const { segmentos, silueta } = calcularAristas(T, N)
    const esPlanta = vista.id === 'planta'

    const sombra = sombrasActivas && esPlanta
      ? sombraEnCoordenadasDeVista(sombraPlanta, N, vista)
      : []
    const rayos = sombrasActivas && !esPlanta
      ? rayosDeLuz(silueta, N, vista, dirLuz)
      : { segmentos: [], impactos: [] }
    const enSombraPropia = sombrasActivas && cubos.length > 0 && siluetaEnSombraPropia(vista, dirLuz)

    // Aristas de la otra figura, para la corrección del modo reto
    let diff = []
    const sup = props.superposicion
    if (sup?.rejilla && sup.vistas?.includes(vista.id)) {
      diff = calcularAristas(matrizDeVista(sup.rejilla, N, vista), N).segmentos
    }

    return { vista, visible: true, segmentos, silueta, sombra, rayos, enSombraPropia, diff }
  })

  // La sombra de la planta puede salirse de la rejilla: ampliamos el encuadre lo
  // justo, e igual en todas las vistas para que sigan alineadas entre sí.
  let minimo = 0
  let maximo = N
  for (const v of vistas) {
    for (const poligono of v.sombra) {
      for (const [U, V] of poligono) {
        minimo = Math.min(minimo, U, V)
        maximo = Math.max(maximo, U, V)
      }
    }
  }
  const margen = Math.max(0, -minimo, maximo - N)
  return { vistas, margen, hayCubos: cubos.length > 0 }
})

// ---------------------------------------------------------------------------
//  DIBUJO
// ---------------------------------------------------------------------------
const PAD_LADO = 10
const PAD_SUP = 26
const PAD_INF = 16

function dibujar() {
  const canvas = lienzo.value
  if (!canvas) return

  const S = tamPanel.value
  const W = S * 3
  const H = S * 3
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.round(W * dpr)
  canvas.height = Math.round(H * dpr)
  canvas.style.width = `${W}px`
  canvas.style.height = `${H}px`

  const ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.fillStyle = C.fondo
  ctx.fillRect(0, 0, W, H)

  const { vistas, margen, hayCubos } = datos.value
  const N = props.N
  const abarca = N + 2 * margen
  const anchoUtil = S - 2 * PAD_LADO
  const altoUtil = S - PAD_SUP - PAD_INF
  const escala = Math.min(anchoUtil, altoUtil) / abarca
  const despX = (S - abarca * escala) / 2
  const despY = PAD_SUP + (altoUtil - abarca * escala) / 2

  for (const d of vistas) {
    const ox = d.vista.columna * S
    const oy = d.vista.fila * S
    // Conversión coordenadas-de-vista → píxeles
    const px = (U) => ox + despX + (U + margen) * escala
    const py = (V) => oy + despY + (V + margen) * escala
    dibujarPanel(ctx, d, { ox, oy, S, N, escala, px, py, hayCubos })
  }

  dibujarLineasDeTierra(ctx, { S, W, H, N, margen, escala, despX, despY })

  // Marco exterior de la cruz
  ctx.strokeStyle = C.borde
  ctx.lineWidth = 1
  ctx.strokeRect(0.5, 0.5, W - 1, H - 1)
}

/**
 * LÍNEAS DE TIERRA (LT).
 * Son las cuatro charnelas sobre las que ha girado cada plano: coinciden con
 * los bordes del cuadro de la PLANTA, prolongados por toda la lámina. Sirven
 * de referencia para "tirar líneas" de una vista a otra, igual que en el papel.
 */
function dibujarLineasDeTierra(ctx, { S, W, H, N, margen, escala, despX, despY }) {
  // Bordes del cuadro de la planta (panel central: fila 1, columna 1)
  const x0 = S + despX + margen * escala
  const x1 = S + despX + (N + margen) * escala
  const y0 = S + despY + margen * escala
  const y1 = S + despY + (N + margen) * escala

  ctx.save()
  ctx.strokeStyle = C.lt
  ctx.lineWidth = 1.1
  ctx.beginPath()
  ctx.moveTo(Math.round(x0) + 0.5, 0); ctx.lineTo(Math.round(x0) + 0.5, H)
  ctx.moveTo(Math.round(x1) + 0.5, 0); ctx.lineTo(Math.round(x1) + 0.5, H)
  ctx.moveTo(0, Math.round(y0) + 0.5); ctx.lineTo(W, Math.round(y0) + 0.5)
  ctx.moveTo(0, Math.round(y1) + 0.5); ctx.lineTo(W, Math.round(y1) + 0.5)
  ctx.stroke()
  ctx.restore()
  // Las LT no se rotulan sobre el dibujo (chocarían con los títulos de las
  // vistas): van explicadas en la leyenda, y cada panel indica dónde cae la suya.
}

function dibujarPanel(ctx, d, ctx2) {
  const { ox, oy, S, N, escala, px, py, hayCubos } = ctx2
  const { vista, visible, segmentos, silueta, sombra, rayos, enSombraPropia, diff } = d
  const conDiff = diff.length > 0

  ctx.save()
  ctx.beginPath()
  ctx.rect(ox, oy, S, S)
  ctx.clip()

  // --- Fondo del panel y título ---
  ctx.fillStyle = C.papel
  ctx.fillRect(ox, oy, S, S)
  if (conDiff) {
    // La vista que no cuadra se tiñe para localizarla de un vistazo
    ctx.fillStyle = C.errorFondo
    ctx.fillRect(ox, oy, S, S)
  }
  ctx.strokeStyle = conDiff ? C.error : C.borde
  ctx.lineWidth = conDiff ? 1.6 : 1
  ctx.strokeRect(ox + 0.5, oy + 0.5, S - 1, S - 1)

  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = conDiff ? C.error : C.titulo
  ctx.font = '600 11px system-ui, -apple-system, sans-serif'
  ctx.textAlign = 'left'
  ctx.fillText(vista.nombre, ox + 8, oy + 15)
  const anchoTitulo = ctx.measureText(vista.nombre).width

  // El subtítulo sólo se pinta si cabe sin pisar al título (paneles estrechos).
  ctx.fillStyle = C.tenue
  ctx.font = '10px system-ui, -apple-system, sans-serif'
  if (anchoTitulo + ctx.measureText(vista.subtitulo).width + 24 < S) {
    ctx.textAlign = 'right'
    ctx.fillText(vista.subtitulo, ox + S - 8, oy + 15)
  }

  // --- Vista NO DADA (modo reto en dificultad alta) ---
  if (!visible) {
    ctx.fillStyle = C.tenue
    ctx.font = 'italic 11px system-ui, -apple-system, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('vista no dada', ox + S / 2, oy + S / 2)
    ctx.restore()
    return
  }

  // --- Rejilla de referencia (el cubo N×N donde vive la figura) ---
  ctx.strokeStyle = C.rejilla
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let i = 0; i <= N; i++) {
    ctx.moveTo(px(i), py(0)); ctx.lineTo(px(i), py(N))
    ctx.moveTo(px(0), py(i)); ctx.lineTo(px(N), py(i))
  }
  ctx.stroke()

  if (!hayCubos) {
    ctx.fillStyle = C.tenue
    ctx.font = '11px system-ui, -apple-system, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('sin figura', ox + S / 2, oy + S / 2)
    ctx.restore()
    return
  }

  // --- Silueta de la pieza ---
  // Si las caras que miran al observador NO reciben luz, toda la silueta va
  // teñida: es la SOMBRA PROPIA vista desde ese lado.
  ctx.fillStyle = enSombraPropia ? C.piezaSombraPropia : C.pieza
  for (const { u, v } of silueta) {
    ctx.fillRect(px(u), py(v), escala + 0.5, escala + 0.5)
  }

  // --- Sombra arrojada: relleno gris + trama de líneas a 45° ---
  if (sombra.length) {
    const trazado = new Path2D()
    for (const poligono of sombra) {
      poligono.forEach(([U, V], i) => {
        if (i === 0) trazado.moveTo(px(U), py(V))
        else trazado.lineTo(px(U), py(V))
      })
      trazado.closePath()
    }
    ctx.save()
    ctx.clip(trazado, 'nonzero')       // "nonzero" = unión de todos los hexágonos
    ctx.fillStyle = C.sombra
    ctx.fillRect(ox, oy, S, S)
    ctx.strokeStyle = C.tramaSombra
    ctx.lineWidth = 1
    ctx.beginPath()
    const paso = 6
    for (let k = 0; k <= 2 * S; k += paso) {
      ctx.moveTo(ox + k, oy)          // rectas x + y = cte → inclinación de 45°
      ctx.lineTo(ox, oy + k)
    }
    ctx.stroke()
    ctx.restore()
  }

  // --- RAYOS DE LUZ a 45º (líneas guía hacia la LT) ---
  // Van antes que las aristas para que la pieza quede siempre por encima.
  if (rayos.segmentos.length) {
    ctx.strokeStyle = C.rayo
    ctx.lineWidth = 0.9
    ctx.beginPath()
    for (const s of rayos.segmentos) {
      ctx.moveTo(px(s.x1), py(s.y1))
      ctx.lineTo(px(s.x2), py(s.y2))
    }
    ctx.stroke()
    // Punto donde el rayo toca la LT: de ahí sale la referencia hacia la planta
    ctx.fillStyle = C.rayo
    for (const [U, V] of rayos.impactos) {
      ctx.beginPath()
      ctx.arc(px(U), py(V), 1.8, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // --- Aristas OCULTAS (línea discontinua gris) ---
  if (props.mostrarOcultas) {
    ctx.strokeStyle = C.oculta
    ctx.lineWidth = 1.2
    ctx.setLineDash([4, 3])
    ctx.beginPath()
    for (const s of segmentos) {
      if (s.tipo !== 'oculta') continue
      ctx.moveTo(px(s.x1), py(s.y1))
      ctx.lineTo(px(s.x2), py(s.y2))
    }
    ctx.stroke()
    ctx.setLineDash([])
  }

  // --- Aristas VISTAS (línea continua negra) ---
  ctx.strokeStyle = C.arista
  ctx.lineWidth = 1.8
  ctx.lineCap = 'square'
  ctx.beginPath()
  for (const s of segmentos) {
    if (s.tipo !== 'vista') continue
    ctx.moveTo(px(s.x1), py(s.y1))
    ctx.lineTo(px(s.x2), py(s.y2))
  }
  ctx.stroke()

  // --- CORRECCIÓN: aristas de TU figura encima, en rojo ---
  // Van al final para que se lean por encima del dibujo correcto: donde el rojo
  // no coincide con el negro, ahí está el fallo.
  if (conDiff) {
    ctx.strokeStyle = C.error
    ctx.lineWidth = 1.6
    ctx.setLineDash([6, 3])
    ctx.beginPath()
    for (const s of diff) {
      ctx.moveTo(px(s.x1), py(s.y1))
      ctx.lineTo(px(s.x2), py(s.y2))
    }
    ctx.stroke()
    ctx.setLineDash([])
  }

  // --- Pie de panel ---
  ctx.fillStyle = C.tenue
  ctx.font = '9px system-ui, -apple-system, sans-serif'
  ctx.textAlign = 'left'
  ctx.fillText(PISTAS[vista.id] ?? '', ox + 8, oy + S - 6)
  if (conDiff) {
    ctx.fillStyle = C.error
    ctx.font = '600 9px system-ui, -apple-system, sans-serif'
    ctx.textAlign = 'right'
    ctx.fillText('NO CUADRA', ox + S - 8, oy + S - 6)
  } else if (enSombraPropia) {
    ctx.fillStyle = '#3b4a70'
    ctx.font = '600 9px system-ui, -apple-system, sans-serif'
    ctx.textAlign = 'right'
    ctx.fillText('SOMBRA PROPIA', ox + S - 8, oy + S - 6)
  }

  ctx.restore()
}

// ---------------------------------------------------------------------------
//  Tamaño responsivo y ciclo de vida
// ---------------------------------------------------------------------------
function medir() {
  const el = envoltorio.value
  if (!el) return
  const ancho = el.clientWidth || 600
  // Cada panel es un cuadrado; caben tres en el ancho disponible. El tope de
  // 380 evita que la lámina se vuelva gigante con la disposición apilada.
  tamPanel.value = Math.max(140, Math.min(380, Math.floor(ancho / 3)))
}

function descargar() {
  const canvas = lienzo.value
  if (!canvas) return
  const enlace = document.createElement('a')
  enlace.download = 'vistas-monge.png'
  enlace.href = canvas.toDataURL('image/png')
  enlace.click()
}
defineExpose({ descargar })

onMounted(() => {
  medir()
  observador = new ResizeObserver(() => { medir(); dibujar() })
  observador.observe(envoltorio.value)
  nextTick(dibujar)
})
onBeforeUnmount(() => observador?.disconnect())

watch([datos, tamPanel, () => props.mostrarOcultas], dibujar)
</script>

<template>
  <div class="vistas">
    <div ref="envoltorio" class="envoltorio">
      <canvas ref="lienzo"></canvas>
    </div>

    <ul v-if="!ocultarLeyenda" class="leyenda">
      <li><span class="m linea-lt"></span> Líneas de tierra (LT): los cuatro pliegues del diedro</li>
      <li><span class="m linea-vista"></span> Arista vista (línea continua)</li>
      <li><span class="m linea-oculta"></span> Arista oculta (discontinua)</li>
      <li><span class="m trama"></span> Sombra arrojada (sólo en la planta: es donde se posa)</li>
      <li><span class="m propia"></span> Sombra propia (cara que no recibe luz)</li>
      <li><span class="m rayo"></span> Rayos de luz a 45°: líneas guía hasta la LT</li>
    </ul>
  </div>
</template>

<style scoped>
.vistas { display: flex; flex-direction: column; gap: 10px; }
.envoltorio { display: flex; justify-content: center; }
canvas {
  border-radius: 10px;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.12);
  max-width: 100%;
}
.leyenda {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 6px 18px;
  font-size: 12px;
  color: var(--tenue);
}
.leyenda li { display: flex; align-items: center; gap: 7px; }
.m { width: 22px; height: 10px; border-radius: 2px; display: inline-block; }
.linea-lt { height: 0; border-top: 1px solid #5b6a80; }
.linea-vista { height: 0; border-top: 2px solid #111827; }
.linea-oculta { height: 0; border-top: 2px dashed #9aa4b4; }
.trama {
  background: repeating-linear-gradient(45deg, #28375c 0 1px, rgba(60, 78, 120, 0.25) 1px 5px);
}
.propia { background: #b9c4dc; }
.rayo { height: 0; border-top: 1.5px solid #c2793a; }
</style>
