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

/**
 * Qué hace un toque: 'anadir' o 'borrar'. Existe sobre todo por las tablets, que
 * no tienen clic derecho. Con ratón se puede seguir borrando con el botón derecho
 * sin cambiar de modo.
 */
const modo = ref('anadir')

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
 * Caja de lo que se está mirando: la pieza si hay alguna; si no, la zona posible
 * o la huella del reto; y como último recurso, la rejilla entera. La usan tanto
 * el encuadre de la cámara como la colocación de los rótulos, para que siempre
 * estén de acuerdo.
 */
function cajaDeLoQueSeMira(cubos) {
  const N = props.N
  const caja = new THREE.Box3()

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

  if (!referencia.length) {
    caja.set(new THREE.Vector3(-N / 2, 0, -N / 2), new THREE.Vector3(N / 2, N / 4, N / 2))
    return caja
  }
  for (const c of referencia) {
    const centro = mundoDesdeCelda(c.x, c.y, c.z, N)
    caja.expandByPoint(new THREE.Vector3(centro.x - 0.5, centro.y - 0.5, centro.z - 0.5))
    caja.expandByPoint(new THREE.Vector3(centro.x + 0.5, centro.y + 0.5, centro.z + 0.5))
  }
  return caja
}

/** Dirección desde la que se mira, siempre la misma: de frente, a la derecha y en alto. */
const DIRECCION_CAMARA = new THREE.Vector3(0.9, 0.78, 1.15).normalize()

/**
 * Encuadra la cámara sobre lo que interesa ver: la pieza (o la rejilla, si está
 * vacía) más los cuatro rótulos de orientación.
 *
 * Se ajusta sobre los PUNTOS de verdad, no sobre la caja que los envuelve. Es
 * importante: mirando en diagonal, las esquinas de esa caja caen en zonas donde
 * no hay nada, y ajustar a ellas alejaba la cámara casi un tercio más de lo
 * necesario (se notaba mucho con la rejilla vacía de un reto).
 *
 * Se trabaja en los ejes de la PANTALLA (derecha, arriba, fondo). Para cada
 * punto, la distancia mínima que lo deja dentro del tronco de visión es
 * desvío/tangente-del-ángulo + su fondo; la mayor de todas es la buena.
 */
function colocarCamara(cajaBase) {
  const derecha = new THREE.Vector3().crossVectors(DIRECCION_CAMARA, new THREE.Vector3(0, 1, 0)).normalize()
  const arriba = new THREE.Vector3().crossVectors(derecha, DIRECCION_CAMARA).normalize()

  // Puntos a encajar: las esquinas de la caja de lo que se mira...
  const puntos = []
  for (let i = 0; i < 8; i++) {
    puntos.push(new THREE.Vector3(
      i & 1 ? cajaBase.max.x : cajaBase.min.x,
      i & 2 ? cajaBase.max.y : cajaBase.min.y,
      i & 4 ? cajaBase.max.z : cajaBase.min.z,
    ))
  }
  // ...y las de cada rótulo, que al ser carteles que miran a la cámara ocupan su
  // ancho sobre el eje "derecha" y su alto sobre el eje "arriba".
  for (const rotulo of rotulos) {
    const { ancho, alto } = rotulo.userData.medio
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        puntos.push(
          rotulo.position.clone()
            .addScaledVector(derecha, ancho * sx)
            .addScaledVector(arriba, alto * sy)
        )
      }
    }
  }

  // Recuadro que ocupan en la pantalla, para centrar en él
  let uMin = Infinity, uMax = -Infinity
  let vMin = Infinity, vMax = -Infinity
  let wMin = Infinity, wMax = -Infinity
  for (const punto of puntos) {
    const u = punto.dot(derecha), v = punto.dot(arriba), w = punto.dot(DIRECCION_CAMARA)
    uMin = Math.min(uMin, u); uMax = Math.max(uMax, u)
    vMin = Math.min(vMin, v); vMax = Math.max(vMax, v)
    wMin = Math.min(wMin, w); wMax = Math.max(wMax, w)
  }
  const u0 = (uMin + uMax) / 2, v0 = (vMin + vMax) / 2, w0 = (wMin + wMax) / 2

  // (derecha, arriba, DIRECCION_CAMARA) es una base ortonormal: el centro se
  // reconstruye combinándolos.
  const centro = new THREE.Vector3()
    .addScaledVector(derecha, u0)
    .addScaledVector(arriba, v0)
    .addScaledVector(DIRECCION_CAMARA, w0)

  const tanVertical = Math.tan((camara.fov * Math.PI) / 360)
  const tanHorizontal = tanVertical * camara.aspect

  let distancia = 1.5
  for (const punto of puntos) {
    const fondo = punto.dot(DIRECCION_CAMARA) - w0
    const aLoAncho = Math.abs(punto.dot(derecha) - u0) / tanHorizontal + fondo
    const aLoAlto = Math.abs(punto.dot(arriba) - v0) / tanVertical + fondo
    distancia = Math.max(distancia, aLoAncho, aLoAlto)
  }

  camara.position.copy(centro).addScaledVector(DIRECCION_CAMARA, distancia * 1.04)
  controles.target.copy(centro)
  controles.update()
}

// ---------------------------------------------------------------------------
//  RÓTULOS DE ORIENTACIÓN
// ---------------------------------------------------------------------------
/**
 * Palabras flotando en los cuatro lados del suelo, para saber siempre qué lado
 * es cuál por mucho que se gire la cámara. Es lo que evita armar la pieza girada
 * al leerla de las vistas: en la planta, "abajo" es el FRENTE.
 *
 * Se hacen con sprites (un trozo de lienzo 2D pegado a un plano que siempre
 * mira a la cámara), así que el texto se lee recto desde cualquier ángulo.
 */
// `posicion` recibe la caja de lo que se está mirando (la pieza, o la rejilla si
// está vacía) y devuelve dónde va el rótulo: pegado a ese lado, un poco por fuera.
const LADOS = [
  { texto: 'FRENTE', destacado: true, posicion: (c) => [c.medioX, BAJO, c.maxZ + 1.15] },
  { texto: 'ATRÁS', destacado: false, posicion: (c) => [c.medioX, BAJO, c.minZ - 1.15] },
  { texto: 'IZQUIERDA', destacado: false, posicion: (c) => [c.minX - 1.0, ALTO, c.medioZ] },
  { texto: 'DERECHA', destacado: false, posicion: (c) => [c.maxX + 1.0, ALTO, c.medioZ] },
]
// Casi a ras de suelo, para apoyarse en el plano y no montarse sobre la pieza.
// Los dos pares van a alturas distintas: si estuvieran todos igual, al mirar casi
// desde el horizonte la perspectiva los aplasta en la misma línea y se pisan.
const BAJO = 0.14
const ALTO = 0.75

let rotulos = []

function crearRotulo(texto, destacado) {
  const RESOLUCION = 4 // píxeles reales por unidad de lienzo, para que no pixele
  const fuente = '700 12px system-ui, -apple-system, sans-serif'

  const medidor = document.createElement('canvas').getContext('2d')
  medidor.font = fuente
  const ancho = Math.ceil(medidor.measureText(texto).width) + 16
  const alto = 18

  const lienzo = document.createElement('canvas')
  lienzo.width = ancho * RESOLUCION
  lienzo.height = alto * RESOLUCION
  const ctx = lienzo.getContext('2d')
  ctx.scale(RESOLUCION, RESOLUCION)
  ctx.font = fuente
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.letterSpacing = '1px' // si el navegador no lo soporta, lo ignora sin más
  // Un halo oscuro detrás para que se lea aunque quede sobre la pieza clara
  ctx.strokeStyle = 'rgba(10, 15, 26, 0.85)'
  ctx.lineWidth = 3
  ctx.strokeText(texto, ancho / 2, alto / 2)
  ctx.fillStyle = destacado ? '#ffcf94' : '#9fb8d6'
  ctx.fillText(texto, ancho / 2, alto / 2)

  const textura = new THREE.CanvasTexture(lienzo)
  textura.colorSpace = THREE.SRGBColorSpace
  // depthTest a false para que la pieza no los tape nunca: son una referencia,
  // no un objeto de la escena. El halo oscuro los mantiene legibles encima.
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: textura, transparent: true, depthWrite: false, depthTest: false,
    })
  )
  sprite.renderOrder = 10
  // Alto del cartel en unidades del mundo (una unidad = un cubo). Es lo que
  // manda el tamaño del texto en pantalla: subirlo agranda las letras.
  const altoMundo = 0.3
  const anchoMundo = (ancho / alto) * altoMundo
  sprite.scale.set(anchoMundo, altoMundo, 1)
  // Medias medidas, para que el encuadre pueda tenerlas en cuenta
  sprite.userData.medio = { ancho: anchoMundo / 2, alto: altoMundo / 2 }
  sprite.raycast = () => {}
  return sprite
}

/** Rejilla del suelo, rótulos de los lados y marca del frente. */
function reconstruirEstatico() {
  const N = props.N

  // Los sprites llevan textura propia: hay que liberarla al rehacerlos
  for (const r of rotulos) {
    r.material.map?.dispose()
    r.material.dispose()
  }
  rotulos = []
  for (const hijo of ejesGrupo.children) hijo.geometry?.dispose()
  ejesGrupo.clear()

  sueloMalla.scale.set(N, N, 1)
  ejesGrupo.add(new THREE.GridHelper(N, N, 0x3a4a68, 0x2a3448))

  // Borde del frente resaltado: es el lado de referencia (Y = 0)
  const bordeFrente = new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-N / 2, 0.01, N / 2),
      new THREE.Vector3(N / 2, 0.01, N / 2),
    ]),
    new THREE.LineBasicMaterial({ color: 0xd8a463 })
  )
  ejesGrupo.add(bordeFrente)

  for (const lado of LADOS) {
    const sprite = crearRotulo(lado.texto, lado.destacado)
    sprite.userData.lado = lado
    rotulos.push(sprite)
    ejesGrupo.add(sprite)
  }
}

/**
 * Recoloca los rótulos alrededor de lo que se está mirando. Van pegados a la
 * pieza (no a los bordes de la rejilla) para que entren siempre en el encuadre,
 * que enfoca la pieza.
 */
function colocarRotulos(caja) {
  const referencia = {
    minX: caja.min.x, maxX: caja.max.x,
    minZ: caja.min.z, maxZ: caja.max.z,
    medioX: (caja.min.x + caja.max.x) / 2,
    medioZ: (caja.min.z + caja.max.z) / 2,
  }
  for (const sprite of rotulos) {
    sprite.position.set(...sprite.userData.lado.posicion(referencia))
  }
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
  // Primero los rótulos (van pegados a la pieza y se recolocan siempre que
  // cambia) y después la cámara, que necesita saber dónde han quedado.
  const caja = cajaDeLoQueSeMira(cubos)
  colocarRotulos(caja)
  if (primerDibujado || Math.abs(cubos.length - cubosAnteriores) > 1) colocarCamara(caja)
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

/**
 * Ejecuta la acción sobre la casilla que haya bajo el puntero.
 * `borrar` a true quita el cubo tocado; a false añade uno pegado a la cara
 * tocada (o lo pone en el suelo, si no se ha tocado ninguna pieza).
 */
function actuarEn(evento, borrar) {
  coordenadasPuntero(evento)
  raycaster.setFromCamera(puntero, camara)

  const N = props.N
  const cortesCubos = raycaster.intersectObjects(grupoFigura.children, false)

  if (cortesCubos.length) {
    const corte = cortesCubos[0]
    const celda = corte.object.userData.celda
    if (!celda) return

    if (borrar) {
      emit('quitarCubo', celda)
      return
    }
    // Añadir: la normal de la cara tocada indica hacia dónde crece.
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

  // No hemos tocado ninguna pieza: probamos con el suelo (para empezar de cero).
  if (borrar) return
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

/**
 * ¿TOQUE O ARRASTRE?
 * ------------------
 * La acción se hace al SOLTAR, y sólo si el dedo (o el ratón) casi no se ha
 * movido. Antes se hacía al pulsar, y eso quería decir que arrastrar para girar
 * la cámara colocaba además un cubo. Con ratón se notaba poco; en una tablet, en
 * cambio, cada gesto de girar habría dejado cubos por el camino.
 *
 * Si aparece un segundo dedo (pellizco para acercar, giro con dos dedos) el gesto
 * se anula: eso es manejar la cámara, no construir.
 */
const MOVIMIENTO_MAXIMO = 10 // px que se pueden mover sin dejar de ser un toque
const DURACION_MAXIMA = 900  // ms; una pulsación muy larga tampoco cuenta

const punterosActivos = new Set()
let gesto = null

function alPulsar(evento) {
  if (evento.button !== 0 && evento.button !== 2) return
  punterosActivos.add(evento.pointerId)
  if (punterosActivos.size > 1) {
    if (gesto) gesto.valido = false // hay más de un dedo: es un gesto de cámara
    return
  }
  gesto = {
    id: evento.pointerId,
    x: evento.clientX,
    y: evento.clientY,
    desde: Date.now(),
    boton: evento.button,
    valido: true,
  }
}

function alMoverPuntero(evento) {
  if (!gesto || gesto.id !== evento.pointerId || !gesto.valido) return
  const recorrido = Math.hypot(evento.clientX - gesto.x, evento.clientY - gesto.y)
  if (recorrido > MOVIMIENTO_MAXIMO) gesto.valido = false
}

function alSoltar(evento) {
  punterosActivos.delete(evento.pointerId)
  if (!gesto || gesto.id !== evento.pointerId) return

  const suyo = gesto
  gesto = null
  if (!suyo.valido || Date.now() - suyo.desde > DURACION_MAXIMA) return

  // El clic derecho borra siempre (atajo de ratón); con el botón izquierdo o el
  // dedo manda el modo elegido en los botones de debajo del visor.
  const borrar = suyo.boton === 2 || modo.value === 'borrar'
  actuarEn(evento, borrar)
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
  lienzo.addEventListener('pointermove', alMoverPuntero)
  lienzo.addEventListener('pointerup', alSoltar)
  lienzo.addEventListener('pointercancel', alSoltar)
  lienzo.addEventListener('contextmenu', evitarMenu)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(animando)
  observadorTamano?.disconnect()
  const lienzo = renderizador?.domElement
  lienzo?.removeEventListener('pointerdown', alPulsar)
  lienzo?.removeEventListener('pointermove', alMoverPuntero)
  lienzo?.removeEventListener('pointerup', alSoltar)
  lienzo?.removeEventListener('pointercancel', alSoltar)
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
  const cubos = listaCubos(props.rejilla, props.N)
  const caja = cajaDeLoQueSeMira(cubos)
  colocarRotulos(caja)
  colocarCamara(caja)
}
defineExpose({ encuadrar })
</script>

<template>
  <div class="visor">
    <div ref="contenedor" class="lienzo3d" :class="modo"></div>

    <div class="barra">
      <div class="conmutador" role="group" aria-label="Qué hace un toque">
        <button
          class="opcion"
          :class="{ activo: modo === 'anadir' }"
          :aria-pressed="modo === 'anadir'"
          title="Al tocar, añade un cubo pegado a la cara tocada"
          @click="modo = 'anadir'"
        >
          ＋ Añadir
        </button>
        <button
          class="opcion borrar"
          :class="{ activo: modo === 'borrar' }"
          :aria-pressed="modo === 'borrar'"
          title="Al tocar, quita el cubo tocado"
          @click="modo = 'borrar'"
        >
          − Borrar
        </button>
      </div>
      <button class="btn" @click="encuadrar">Encuadrar</button>
    </div>

    <p class="ayuda">
      <strong>Girar:</strong> arrastrar (o dos dedos) · <strong>Zoom:</strong> rueda o pellizco ·
      <strong>{{ modo === 'anadir' ? 'Añadir' : 'Borrar' }}:</strong> tocar sin arrastrar<span
        class="soloRaton"
      > · <strong>Borrar sin cambiar de modo:</strong> clic derecho</span>
    </p>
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
}
/* El cursor dice en qué modo estás sin tener que mirar los botones */
.lienzo3d.anadir { cursor: crosshair; }
.lienzo3d.borrar { cursor: not-allowed; }
/* El tamaño en pantalla lo manda el CSS; el número de píxeles reales lo pone
   Three.js según la densidad del monitor (pantallas Retina). */
.lienzo3d :deep(canvas) {
  position: absolute;
  inset: 0;
  display: block;
  width: 100% !important;
  height: 100% !important;
}
.barra {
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
/* El atajo de clic derecho no existe en una pantalla táctil: se oculta ahí */
@media (hover: none) and (pointer: coarse) {
  .soloRaton { display: none; }
}

/* Conmutador Añadir / Borrar. Botones grandes, que se usan con el dedo. */
.conmutador {
  display: flex;
  border: 1px solid var(--borde);
  border-radius: 8px;
  overflow: hidden;
  background: #fff;
}
.opcion {
  border: 0;
  background: transparent;
  color: var(--tenue);
  font-size: 14px;
  font-weight: 600;
  padding: 9px 18px;
  cursor: pointer;
  white-space: nowrap;
  min-height: 40px; /* zona de toque cómoda en tablet */
}
.opcion + .opcion { border-left: 1px solid var(--borde); }
.opcion:hover { background: #f3f6fa; color: var(--texto); }
.opcion.activo { background: var(--acento); color: #fff; }
.opcion.borrar.activo { background: #a8392b; }
.ayuda strong { color: var(--texto); font-weight: 600; }
</style>
