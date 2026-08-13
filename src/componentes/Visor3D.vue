<script setup>
/**
 * VISOR 3D (Three.js)
 * -------------------
 * · Dibuja la figura hecha de cubos.
 * · Permite girar la cámara (OrbitControls: arrastrar = girar, rueda = zoom).
 * · CLIC IZQUIERDO sobre una cara → añade un cubo pegado a esa cara.
 * · CLIC DERECHO sobre un cubo    → elimina ese cubo.
 * · Si la figura está vacía, se puede hacer clic en el suelo para empezar.
 *
 * EQUIVALENCIA DE EJES (importante para no perderse):
 *      Nuestros ejes          Ejes de Three.js
 *        X (ancho)      →       X
 *        Z (altura)     →       Y
 *        Y (fondo)      →      -Z   (Y=0, el frente, queda hacia la cámara)
 */
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { listaCubos, leer, dentro, indice } from '../logica/geometria.js'
import { caraIluminada, sombraArrojadaEnPlanta } from '../logica/sombras.js'

const props = defineProps({
  rejilla: { type: Array, required: true },
  N: { type: Number, required: true },
  dirLuz: { type: Array, default: () => [-1, 1, 1] },
  sombrasActivas: { type: Boolean, default: false },

  // --- Lo que sigue sólo lo usa el MODO RETO ---
  /**
   * Casillas donde PODRÍA haber cubo sin contradecir las vistas dadas (la
   * envolvente máxima), dibujadas como jaulas de alambre.
   *
   * OJO: esto es una pista MUY fuerte, no una comodidad. En los retos fáciles la
   * envolvente coincide con la figura el 100 % de las veces, o sea que las jaulas
   * son la solución. Va siempre desactivada por omisión.
   */
  envolvente: { type: Array, default: null },
  /**
   * Huella de la pieza en el suelo (silueta de la planta), como array de N×N
   * indexado x + N*y. Esto NO revela nada: la planta es una de las vistas que se
   * dan, así que sólo ahorra el trabajo de situar la pieza en la rejilla.
   */
  contornoSuelo: { type: Array, default: null },
  /** Cubos mal puestos (fuera de la envolvente): se pintan en rojo. */
  celdasErroneas: { type: Array, default: () => [] },
})
const emit = defineEmits(['anadirCubo', 'quitarCubo'])

const contenedor = ref(null)

// --- Objetos de Three.js que sobreviven a todo el ciclo de vida ---
let escena, camara, renderizador, controles, animando
let grupoFigura, grupoSombra, sueloMalla, ejesGrupo
let observadorTamano

const raycaster = new THREE.Raycaster()
const puntero = new THREE.Vector2()

/** Colores de las caras ILUMINADAS, según a dónde miran. */
const COLOR_LUZ = {
  arriba: 0xf1f4f9,
  delante: 0xdde3ec,
  detras: 0xccd4e0,
  derecha: 0xe4e9f1,
  izquierda: 0xd3dae5,
  abajo: 0xc0c8d4,
}
/** Colores de las caras en SOMBRA PROPIA (tono azulado oscuro). */
const COLOR_SOMBRA = {
  arriba: 0x4a5a80,
  delante: 0x3f4e70,
  detras: 0x374465,
  derecha: 0x445474,
  izquierda: 0x3a4868,
  abajo: 0x323e5c,
}

/**
 * Orden de los materiales en una BoxGeometry de Three.js: +X, -X, +Y, -Y, +Z, -Z.
 * Los traducimos a las caras de NUESTRO sistema de ejes.
 */
const CARAS_CAJA = [
  { clave: 'derecha', normal: [1, 0, 0] },    // +X de Three = +X nuestro
  { clave: 'izquierda', normal: [-1, 0, 0] },
  { clave: 'arriba', normal: [0, 0, 1] },     // +Y de Three = +Z nuestro (altura)
  { clave: 'abajo', normal: [0, 0, -1] },
  { clave: 'delante', normal: [0, -1, 0] },   // +Z de Three = -Y nuestro (hacia el frente)
  { clave: 'detras', normal: [0, 1, 0] },
]

/** Colores de un cubo MAL COLOCADO en el modo reto. */
const COLOR_ERROR = {
  arriba: 0xe8837a, delante: 0xd9685e, detras: 0xc55349,
  derecha: 0xe07669, izquierda: 0xcf5c50, abajo: 0xb84a41,
}

const cacheMateriales = new Map()
function material(clave, enSombra, erroneo = false) {
  const id = `${clave}-${enSombra}-${erroneo}`
  if (!cacheMateriales.has(id)) {
    const paleta = erroneo ? COLOR_ERROR : enSombra ? COLOR_SOMBRA : COLOR_LUZ
    cacheMateriales.set(id, new THREE.MeshBasicMaterial({ color: paleta[clave] }))
  }
  return cacheMateriales.get(id)
}

/** Centro del cubo (x,y,z) en coordenadas del mundo de Three.js. */
function mundoDesdeCelda(x, y, z, N) {
  return new THREE.Vector3(x + 0.5 - N / 2, z + 0.5, N / 2 - (y + 0.5))
}

// ---------------------------------------------------------------------------
//  CONSTRUCCIÓN DE LA ESCENA
// ---------------------------------------------------------------------------
function crearEscena() {
  const el = contenedor.value
  escena = new THREE.Scene()
  escena.background = new THREE.Color(0x0f1420)

  camara = new THREE.PerspectiveCamera(45, 1, 0.1, 200)
  renderizador = new THREE.WebGLRenderer({ antialias: true })
  renderizador.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  el.appendChild(renderizador.domElement)

  controles = new OrbitControls(camara, renderizador.domElement)
  controles.enableDamping = true
  controles.dampingFactor = 0.08
  controles.minDistance = 3
  controles.maxDistance = 60
  // Impedimos mirar desde debajo del suelo
  controles.maxPolarAngle = Math.PI / 2 - 0.02

  grupoFigura = new THREE.Group()
  grupoSombra = new THREE.Group()
  ejesGrupo = new THREE.Group()
  escena.add(grupoFigura, grupoSombra, ejesGrupo)

  // Suelo (además sirve para detectar clics cuando no hay ningún cubo)
  sueloMalla = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color: 0x1a2233 })
  )
  sueloMalla.rotation.x = -Math.PI / 2
  sueloMalla.position.y = -0.002
  escena.add(sueloMalla)

  reconstruirEstatico()
  reconstruirFigura()

  // Bucle de render
  const bucle = () => {
    animando = requestAnimationFrame(bucle)
    controles.update()
    renderizador.render(escena, camara)
  }
  bucle()

  // Redimensionado automático
  observadorTamano = new ResizeObserver(ajustarTamano)
  observadorTamano.observe(el)
  ajustarTamano()
}

function ajustarTamano() {
  const el = contenedor.value
  if (!el || !renderizador) return
  const ancho = el.clientWidth || 1
  const alto = el.clientHeight || 1
  renderizador.setSize(ancho, alto, false)
  camara.aspect = ancho / alto
  camara.updateProjectionMatrix()
}

/**
 * Encuadra la cámara sobre lo que interesa ver: la pieza si hay alguna, o la
 * rejilla entera si está vacía. La distancia se calcula con el ángulo de visión
 * (y con el del lado más estrecho de la ventana), así que la pieza llena bien el
 * visor tanto en la disposición "lado a lado" como en la apilada.
 */
function colocarCamara(cubos) {
  const N = props.N
  const caja = new THREE.Box3()

  // Con la figura vacía nos apoyamos en la zona posible del reto, si la hay:
  // así se arranca ya encuadrado sobre donde toca construir.
  let referencia = cubos
  if (!referencia || !referencia.length) {
    referencia = []
    if (props.envolvente) {
      for (let z = 0; z < N; z++) {
        for (let y = 0; y < N; y++) {
          for (let x = 0; x < N; x++) {
            if (props.envolvente[indice(x, y, z, N)]) referencia.push({ x, y, z })
          }
        }
      }
    } else if (props.contornoSuelo) {
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          if (props.contornoSuelo[x + N * y]) referencia.push({ x, y, z: 0 })
        }
      }
    }
  }

  if (referencia && referencia.length) {
    for (const c of referencia) {
      const centro = mundoDesdeCelda(c.x, c.y, c.z, N)
      caja.expandByPoint(new THREE.Vector3(centro.x - 0.5, centro.y - 0.5, centro.z - 0.5))
      caja.expandByPoint(new THREE.Vector3(centro.x + 0.5, centro.y + 0.5, centro.z + 0.5))
    }
    caja.expandByScalar(0.9) // un poco de aire alrededor
  } else {
    caja.set(new THREE.Vector3(-N / 2, 0, -N / 2), new THREE.Vector3(N / 2, N / 4, N / 2))
  }

  const centro = caja.getCenter(new THREE.Vector3())
  const radio = Math.max(caja.getSize(new THREE.Vector3()).length() / 2, 1.2)

  const anguloVertical = (camara.fov * Math.PI) / 180
  const anguloHorizontal = 2 * Math.atan(Math.tan(anguloVertical / 2) * camara.aspect)
  const distancia = radio / Math.sin(Math.min(anguloVertical, anguloHorizontal) / 2)

  const direccion = new THREE.Vector3(0.9, 0.78, 1.15).normalize()
  camara.position.copy(centro).addScaledVector(direccion, distancia)
  controles.target.copy(centro)
  controles.update()
}

/** Rejilla del suelo y ejes de referencia (no dependen de la figura). */
function reconstruirEstatico() {
  const N = props.N
  ejesGrupo.clear()
  sueloMalla.scale.set(N, N, 1)

  const rejillaSuelo = new THREE.GridHelper(N, N, 0x3a4a68, 0x2a3448)
  ejesGrupo.add(rejillaSuelo)
}

/** Limpia un grupo liberando la memoria de sus geometrías. */
function vaciarGrupo(grupo) {
  for (const hijo of grupo.children) {
    if (hijo.geometry) hijo.geometry.dispose()
  }
  grupo.clear()
}

const geometriaCubo = new THREE.BoxGeometry(1, 1, 1)
// Se crean una sola vez (no por redibujado) para no ir dejando materiales sueltos
const geometriaContorno = new THREE.PlaneGeometry(0.94, 0.94)
const materialContorno = new THREE.MeshBasicMaterial({
  color: 0x4d8fb5, transparent: true, opacity: 0.34, side: THREE.DoubleSide,
})
let cubosAnteriores = 0
let primerDibujado = true

/** Las 12 aristas de un cubo, como pares de índices sobre sus 8 vértices. */
const ARISTAS_CUBO = [
  [0, 1], [1, 3], [3, 2], [2, 0],       // cara inferior
  [4, 5], [5, 7], [7, 6], [6, 4],       // cara superior
  [0, 4], [1, 5], [2, 6], [3, 7],       // verticales
]

/** Añade a `puntos` las 12 aristas del cubo centrado en `centro`, de medio lado `r`. */
function anadirAristasDeCubo(puntos, centro, r) {
  const v = []
  for (let j = 0; j < 8; j++) {
    v.push(new THREE.Vector3(
      centro.x + ((j & 1) ? r : -r),
      centro.y + ((j & 4) ? r : -r),
      centro.z + ((j & 2) ? r : -r),
    ))
  }
  for (const [a, b] of ARISTAS_CUBO) puntos.push(v[a], v[b])
}

function reconstruirFigura() {
  if (!escena) return
  const { rejilla, N, dirLuz, sombrasActivas } = props
  vaciarGrupo(grupoFigura)
  vaciarGrupo(grupoSombra)

  const cubos = listaCubos(rejilla, N)

  // Reencuadramos al empezar y cuando la figura cambia "de golpe" (cargar un
  // ejemplo, limpiar, un reto nuevo…). Al poner o quitar cubos de uno en uno la
  // cámara se queda quieta, que es lo que espera quien está modelando.
  if (primerDibujado || Math.abs(cubos.length - cubosAnteriores) > 1) colocarCamara(cubos)
  primerDibujado = false
  cubosAnteriores = cubos.length

  // --- HUELLA EN EL SUELO (modo reto): dónde se apoya la pieza ---
  // Es la silueta de la planta, que es una de las vistas dadas: no chiva nada,
  // sólo evita tener que adivinar en qué casillas de la rejilla va la figura.
  if (props.contornoSuelo) {
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        if (!props.contornoSuelo[x + N * y]) continue
        const malla = new THREE.Mesh(geometriaContorno, materialContorno)
        const centro = mundoDesdeCelda(x, y, 0, N)
        malla.rotation.x = -Math.PI / 2
        malla.position.set(centro.x, 0.004, centro.z)
        malla.raycast = () => {}
        grupoFigura.add(malla)
      }
    }
  }

  // --- ZONA POSIBLE (modo reto): jaulas de alambre donde cabría un cubo ---
  // Se dibuja antes que la figura para que quede por detrás visualmente.
  if (props.envolvente) {
    const puntos = []
    for (let z = 0; z < N; z++) {
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          if (!props.envolvente[indice(x, y, z, N)]) continue
          if (leer(rejilla, x, y, z, N)) continue // ya hay cubo: no hace falta la jaula
          anadirAristasDeCubo(puntos, mundoDesdeCelda(x, y, z, N), 0.5)
        }
      }
    }
    if (puntos.length) {
      const jaulas = new THREE.LineSegments(
        new THREE.BufferGeometry().setFromPoints(puntos),
        new THREE.LineBasicMaterial({ color: 0x3f6fa8, transparent: true, opacity: 0.5 })
      )
      jaulas.raycast = () => {}
      grupoFigura.add(jaulas)
    }
  }

  // --- Cubos, con SOMBRA PROPIA cara a cara ---
  const erroneas = new Set(props.celdasErroneas.map((c) => `${c.x},${c.y},${c.z}`))
  for (const c of cubos) {
    const erroneo = erroneas.has(`${c.x},${c.y},${c.z}`)
    const materiales = CARAS_CAJA.map(({ clave, normal }) => {
      const enSombra = sombrasActivas && !caraIluminada(normal, dirLuz)
      return material(clave, enSombra, erroneo)
    })
    const malla = new THREE.Mesh(geometriaCubo, materiales)
    malla.position.copy(mundoDesdeCelda(c.x, c.y, c.z, N))
    malla.userData.celda = c
    grupoFigura.add(malla)
  }

  // --- Aristas negras de cada cubo (aspecto de dibujo técnico) ---
  if (cubos.length) {
    const puntos = []
    for (const c of cubos) {
      anadirAristasDeCubo(puntos, mundoDesdeCelda(c.x, c.y, c.z, N), 0.5)
    }
    const geo = new THREE.BufferGeometry().setFromPoints(puntos)
    const lineas = new THREE.LineSegments(
      geo,
      new THREE.LineBasicMaterial({ color: 0x0b101a })
    )
    lineas.raycast = () => {} // que no estorbe a los clics
    grupoFigura.add(lineas)
  }

  // --- SOMBRA ARROJADA: sobre el suelo Y sobre las caras superiores ---
  // Se usa exactamente el mismo cálculo que la planta del lienzo 2D, así que
  // lo que se ve en 3D y lo que se dibuja en la lámina siempre coinciden.
  if (sombrasActivas && cubos.length) {
    const matSombra = new THREE.MeshBasicMaterial({
      color: 0x141c2c,
      side: THREE.DoubleSide,
    })
    for (const { nivel, poligonos } of sombraArrojadaEnPlanta(cubos, N, dirLuz)) {
      for (const poligono of poligonos) {
        const forma = new THREE.Shape()
        // Plano (x, y) del espacio → mundo de Three: wx = x - N/2 , wz = N/2 - y
        poligono.forEach(([x, y], i) => {
          const a = x - N / 2
          const b = N / 2 - y
          if (i === 0) forma.moveTo(a, b)
          else forma.lineTo(a, b)
        })
        const malla = new THREE.Mesh(new THREE.ShapeGeometry(forma), matSombra)
        malla.rotation.x = Math.PI / 2 // el plano de la forma (XY) pasa a ser horizontal (XZ)
        malla.position.y = nivel + 0.005
        malla.raycast = () => {}
        grupoSombra.add(malla)
      }
    }
  }
}

// ---------------------------------------------------------------------------
//  INTERACCIÓN: añadir y quitar cubos
// ---------------------------------------------------------------------------
function coordenadasPuntero(evento) {
  const r = renderizador.domElement.getBoundingClientRect()
  puntero.x = ((evento.clientX - r.left) / r.width) * 2 - 1
  puntero.y = -((evento.clientY - r.top) / r.height) * 2 + 1
}

function alPulsar(evento) {
  if (evento.button !== 0 && evento.button !== 2) return
  coordenadasPuntero(evento)
  raycaster.setFromCamera(puntero, camara)

  const N = props.N
  const cortesCubos = raycaster.intersectObjects(grupoFigura.children, false)

  if (cortesCubos.length) {
    const corte = cortesCubos[0]
    const celda = corte.object.userData.celda
    if (!celda) return

    if (evento.button === 2) {
      emit('quitarCubo', celda)
      return
    }
    // Clic izquierdo: la normal de la cara tocada indica hacia dónde crece.
    const n = corte.face.normal // en coords de Three: (x, y=altura, z)
    const nueva = {
      x: celda.x + Math.round(n.x),
      y: celda.y - Math.round(n.z), // -Z de Three = +Y nuestro
      z: celda.z + Math.round(n.y),
    }
    if (dentro(nueva.x, nueva.y, nueva.z, N) && !leer(props.rejilla, nueva.x, nueva.y, nueva.z, N)) {
      emit('anadirCubo', nueva)
    }
    return
  }

  // No hemos tocado ningún cubo: probamos con el suelo (para empezar de cero).
  if (evento.button !== 0) return
  const cortesSuelo = raycaster.intersectObject(sueloMalla, false)
  if (!cortesSuelo.length) return
  const p = cortesSuelo[0].point
  const celda = {
    x: Math.floor(p.x + N / 2),
    y: Math.floor(N / 2 - p.z),
    z: 0,
  }
  if (dentro(celda.x, celda.y, celda.z, N) && !leer(props.rejilla, celda.x, celda.y, celda.z, N)) {
    emit('anadirCubo', celda)
  }
}

function evitarMenu(evento) {
  evento.preventDefault()
}

// ---------------------------------------------------------------------------
//  CICLO DE VIDA
// ---------------------------------------------------------------------------
onMounted(() => {
  crearEscena()
  const lienzo = renderizador.domElement
  lienzo.addEventListener('pointerdown', alPulsar)
  lienzo.addEventListener('contextmenu', evitarMenu)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(animando)
  observadorTamano?.disconnect()
  const lienzo = renderizador?.domElement
  lienzo?.removeEventListener('pointerdown', alPulsar)
  lienzo?.removeEventListener('contextmenu', evitarMenu)
  controles?.dispose()
  renderizador?.dispose()
  if (lienzo?.parentNode) lienzo.parentNode.removeChild(lienzo)
})

// Rehacemos la figura cuando cambia cualquier dato que la afecte
watch(
  () => [props.rejilla, props.dirLuz, props.sombrasActivas, props.envolvente, props.contornoSuelo, props.celdasErroneas],
  () => reconstruirFigura()
)
watch(
  () => props.N,
  () => {
    reconstruirEstatico()
    primerDibujado = true // fuerza el reencuadre con el nuevo tamaño de rejilla
    reconstruirFigura()
  }
)

/** Reencuadra la cámara sobre la pieza (lo usa el botón "Encuadrar"). */
function encuadrar() {
  colocarCamara(listaCubos(props.rejilla, props.N))
}
defineExpose({ encuadrar })
</script>

<template>
  <div class="visor">
    <div ref="contenedor" class="lienzo3d"></div>
    <div class="pie3d">
      <p class="ayuda">
        <strong>Girar:</strong> arrastrar · <strong>Zoom:</strong> rueda ·
        <strong>Añadir cubo:</strong> clic sobre una cara ·
        <strong>Borrar cubo:</strong> clic derecho
      </p>
      <button class="btn" @click="encuadrar">Encuadrar</button>
    </div>
  </div>
</template>

<style scoped>
.visor {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.lienzo3d {
  position: relative;   /* el canvas se posiciona dentro, así nunca altera el layout */
  width: 100%;
  /* El alto sale del ancho: así el visor se adapta solo a las dos disposiciones
     (estrecho y alto cuando va al lado, ancho y contenido cuando va arriba). */
  aspect-ratio: 4 / 3;
  min-height: 380px;
  max-height: 620px;
  border-radius: 10px;
  overflow: hidden;
  border: 1px solid var(--borde);
  background: #0f1420;
  cursor: crosshair;
}
/* El tamaño en pantalla lo manda el CSS; el número de píxeles reales lo pone
   Three.js según la densidad del monitor (pantallas Retina). */
.lienzo3d :deep(canvas) {
  position: absolute;
  inset: 0;
  display: block;
  width: 100% !important;
  height: 100% !important;
}
.pie3d {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.ayuda {
  margin: 0;
  font-size: 12px;
  color: var(--tenue);
  line-height: 1.5;
}
.ayuda strong { color: var(--texto); font-weight: 600; }
</style>
