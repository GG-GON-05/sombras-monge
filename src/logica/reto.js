/**
 * ============================================================================
 *  MOTOR DEL MODO RETO
 * ============================================================================
 *  Aquí vive todo el ejercicio "al revés": la aplicación genera una figura,
 *  enseña sólo sus vistas, y hay que reconstruirla.
 *
 *  ---------------------------------------------------------------------------
 *  LO PRIMERO, PORQUE CONDICIONA TODO LO DEMÁS: LAS VISTAS NO SIEMPRE TIENEN
 *  UNA ÚNICA SOLUCIÓN
 *  ---------------------------------------------------------------------------
 *  Un cubo 2×2×2 macizo (8 cubos) y cuatro cubos colocados "en diagonal" dan
 *  exactamente las mismas TRES SILUETAS. Si corrigiéramos comparando cubo a
 *  cubo, rechazaríamos respuestas que son perfectamente válidas.
 *
 *  Por eso aquí se corrige POR VISTAS, no por cubos: la respuesta es correcta
 *  si las vistas que genera la figura del alumno son idénticas a las de la
 *  figura propuesta. Es el criterio honesto (el enunciado real es "dibuja una
 *  figura que cumpla estas vistas") y además reutiliza tal cual el motor de
 *  proyecciones que ya teníamos.
 *
 *  Dos detalles que importan:
 *   · Nuestras vistas llevan ARISTAS OCULTAS, no sólo siluetas, y eso distingue
 *     un montón de casos que las siluetas por sí solas confunden (en el ejemplo
 *     de arriba, la diagonal enseña líneas internas y el macizo no).
 *   · Si un nivel sólo muestra 3 vistas, la corrección compara SÓLO esas 3.
 *     Comparar las 5 rechazaría respuestas coherentes con lo que se ha visto.
 *
 *  ---------------------------------------------------------------------------
 *  LA ENVOLVENTE MÁXIMA
 *  ---------------------------------------------------------------------------
 *  Es la intersección de las tres siluetas extruidas:
 *
 *      permitido(x,y,z) = siluetaPlanta(x,y) ∧ siluetaAlzado(x,z) ∧ siluetaPerfil(y,z)
 *
 *  Tiene dos propiedades muy útiles:
 *   1. TODA solución válida está contenida en ella. Un cubo puesto fuera es un
 *      error demostrable, así que se puede avisar al instante.
 *   2. Ella misma es una solución válida (tiene las mismas siluetas) y es la
 *      más grande de todas. Si generamos figuras que coinciden con su propia
 *      envolvente, la respuesta "natural" del alumno es siempre correcta.
 */

import {
  cajaEnvolvente,
  indice,
  listaCubos,
  mismasCeldas,
  rejillaAnclada,
  rejillaDesdeCubos,
  rejillaVacia,
} from './geometria.js'
import { VISTAS, calcularAristas, matrizDeVista } from './vistas.js'

const TODAS_LAS_VISTAS = ['alzado', 'perfilDerecho', 'planta', 'perfilIzquierdo', 'posterior']

// ===========================================================================
//  AZAR REPRODUCIBLE
// ===========================================================================

/**
 * Generador de números aleatorios con semilla (mulberry32).
 * Hace falta uno propio porque `Math.random()` no se puede sembrar, y queremos
 * que un mismo número de reto dé SIEMPRE la misma figura: así se puede
 * compartir un reto por enlace y resolverlo cada uno por su lado.
 */
export function generadorAleatorio(semilla) {
  let a = semilla >>> 0
  return function siguiente() {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Semilla nueva al azar, en un rango corto para que se pueda dictar de viva voz. */
export function semillaAlAzar() {
  return 1 + Math.floor(Math.random() * 99999)
}

// ===========================================================================
//  ENVOLVENTE MÁXIMA
// ===========================================================================

/** Las tres siluetas de la figura: planta (x,y), alzado (x,z) y perfil (y,z). */
function siluetas(rejilla, N) {
  const planta = new Uint8Array(N * N)
  const alzado = new Uint8Array(N * N)
  const perfil = new Uint8Array(N * N)
  for (let z = 0; z < N; z++) {
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        if (!rejilla[indice(x, y, z, N)]) continue
        planta[x + N * y] = 1
        alzado[x + N * z] = 1
        perfil[y + N * z] = 1
      }
    }
  }
  return { planta, alzado, perfil }
}

/**
 * Envolvente máxima: todas las casillas que PODRÍAN estar llenas sin cambiar
 * las siluetas. Es la solución más grande posible y contiene a todas las demás.
 */
export function envolventeMaxima(rejilla, N) {
  const { planta, alzado, perfil } = siluetas(rejilla, N)
  const envolvente = rejillaVacia(N)
  for (let z = 0; z < N; z++) {
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        if (planta[x + N * y] && alzado[x + N * z] && perfil[y + N * z]) {
          envolvente[indice(x, y, z, N)] = true
        }
      }
    }
  }
  return envolvente
}

/** Cubos del alumno que están FUERA de la envolvente: errores seguros. */
export function cubosImposibles(rejillaAlumno, envolvente, N) {
  return listaCubos(rejillaAlumno, N).filter((c) => !envolvente[indice(c.x, c.y, c.z, N)])
}

// ===========================================================================
//  COMPARACIÓN DE VISTAS
// ===========================================================================

/**
 * "Firma" de una vista: un texto que representa exactamente lo que se dibuja
 * (silueta + aristas con su tipo). Dos figuras dan la misma firma si y sólo si
 * su dibujo en esa vista es idéntico.
 */
export function firmaDeVista(rejilla, N, vista) {
  const T = matrizDeVista(rejilla, N, vista)
  const { segmentos, silueta } = calcularAristas(T, N)
  const sil = silueta.map((c) => `${c.u}.${c.v}`).sort().join(' ')
  const seg = segmentos
    .map((s) => `${s.tipo[0]}${s.x1}.${s.y1}.${s.x2}.${s.y2}`)
    .sort()
    .join(' ')
  return `${sil}|${seg}`
}

function vistaPorId(id) {
  return VISTAS.find((v) => v.id === id)
}

/** Ids de las vistas en las que las dos figuras NO dibujan lo mismo. */
export function vistasQueNoCuadran(rejillaA, rejillaB, N, idsVistas = TODAS_LAS_VISTAS) {
  const fallan = []
  for (const id of idsVistas) {
    const vista = vistaPorId(id)
    if (!vista) continue
    if (firmaDeVista(rejillaA, N, vista) !== firmaDeVista(rejillaB, N, vista)) fallan.push(id)
  }
  return fallan
}

/**
 * Corrige la respuesta del alumno.
 *
 * Devuelve:
 *   estado: 'vacio' | 'correcto' | 'correcto-distinta' | 'desplazada' | 'incorrecto'
 *   vistasQueFallan: ids de las vistas que no cuadran
 *   imposibles: cubos colocados fuera de la envolvente (errores seguros)
 *
 * 'correcto-distinta' es cuando la figura NO es la que propuso la aplicación
 * pero cumple igualmente las vistas dadas: es una respuesta válida, y además
 * enseña justo la lección de que las vistas pueden ser ambiguas.
 *
 * 'desplazada' es la forma correcta pero colocada en otro sitio de la rejilla.
 * Se detecta comparando las dos figuras ancladas a la misma esquina. Merece
 * mensaje propio: construyendo a ciegas en 3D es un despiste de colocación, no
 * un error de lectura de vistas.
 */
export function corregir(rejillaAlumno, rejillaObjetivo, N, idsVistas = TODAS_LAS_VISTAS) {
  const cubosAlumno = listaCubos(rejillaAlumno, N)
  if (!cubosAlumno.length) {
    return { estado: 'vacio', vistasQueFallan: [], imposibles: [] }
  }

  const envolvente = envolventeMaxima(rejillaObjetivo, N)
  const imposibles = cubosImposibles(rejillaAlumno, envolvente, N)
  const vistasQueFallan = vistasQueNoCuadran(rejillaAlumno, rejillaObjetivo, N, idsVistas)

  if (!vistasQueFallan.length) {
    const identica = mismasCeldas(rejillaAlumno, rejillaObjetivo, N)
    return {
      estado: identica ? 'correcto' : 'correcto-distinta',
      vistasQueFallan: [],
      imposibles,
    }
  }

  const anclaAlumno = rejillaAnclada(rejillaAlumno, N)
  const anclaObjetivo = rejillaAnclada(rejillaObjetivo, N)
  if (!vistasQueNoCuadran(anclaAlumno, anclaObjetivo, N, idsVistas).length) {
    return { estado: 'desplazada', vistasQueFallan, imposibles }
  }

  return { estado: 'incorrecto', vistasQueFallan, imposibles }
}

// ===========================================================================
//  NIVELES
// ===========================================================================

/**
 * Cada nivel mueve varias palancas a la vez. De más suave a más dura:
 * número de cubos, voladizos, cuántas vistas se dan, si se dice el número de
 * cubos, si se pueden ver tus propias vistas mientras construyes, si la figura
 * coincide con su envolvente (solución limpia) y si hay cronómetro.
 */
export const NIVELES = [
  {
    id: 'facil',
    nombre: 'Fácil',
    descripcion: 'Las 5 vistas, pieza pequeña sin voladizos y con solución limpia.',
    N: 5,
    cubos: [4, 6],
    caja: 3,
    voladizos: false,
    vistas: TODAS_LAS_VISTAS,
    mostrarContador: true,
    comparacionEnVivo: true,
    exigirEnvolvente: true,
    exigirOcultas: false,
    cronometro: false,
  },
  {
    id: 'medio',
    nombre: 'Medio',
    descripcion: 'Las 5 vistas, más cubos y con aristas ocultas que hay que interpretar.',
    N: 6,
    cubos: [6, 10],
    caja: 4,
    voladizos: false,
    vistas: TODAS_LAS_VISTAS,
    mostrarContador: true,
    comparacionEnVivo: false,
    exigirEnvolvente: false,
    exigirOcultas: true,
    cronometro: false,
  },
  {
    id: 'dificil',
    nombre: 'Difícil',
    descripcion: 'Sólo alzado, planta y perfil izquierdo. Con voladizos y a contrarreloj.',
    N: 6,
    cubos: [9, 15],
    caja: 4,
    voladizos: true,
    vistas: ['alzado', 'planta', 'perfilIzquierdo'],
    mostrarContador: false,
    comparacionEnVivo: false,
    exigirEnvolvente: false,
    exigirOcultas: true,
    cronometro: true,
  },
]

export function nivelPorId(id) {
  return NIVELES.find((n) => n.id === id) ?? NIVELES[0]
}

// ===========================================================================
//  GENERACIÓN DE FIGURAS
// ===========================================================================

/**
 * Hace crecer una figura al azar: se empieza con un cubo en el suelo y se van
 * pegando vecinos por las caras. Así la pieza sale siempre de una sola pieza
 * (conexa) y apoyada, que es como son las del examen.
 *
 * Con `voladizos: false` todo cubo por encima del suelo necesita otro justo
 * debajo. Salen figuras describibles por alturas, sin salientes: mucho más
 * fáciles de leer y de montar.
 */
function crecerFigura(rnd, nivel) {
  const lado = Math.min(nivel.caja, nivel.N)
  const [min, max] = nivel.cubos
  const objetivo = min + Math.floor(rnd() * (max - min + 1))

  const clave = (x, y, z) => `${x},${y},${z}`
  const cubos = new Map()
  const x0 = Math.floor(rnd() * lado)
  const y0 = Math.floor(rnd() * lado)
  cubos.set(clave(x0, y0, 0), { x: x0, y: y0, z: 0 })

  const DIRECCIONES = [
    [1, 0, 0], [-1, 0, 0],
    [0, 1, 0], [0, -1, 0],
    [0, 0, 1], [0, 0, -1],
  ]

  let intentos = 0
  while (cubos.size < objetivo && intentos < objetivo * 80) {
    intentos++
    const lista = [...cubos.values()]
    const base = lista[Math.floor(rnd() * lista.length)]
    const d = DIRECCIONES[Math.floor(rnd() * DIRECCIONES.length)]
    const x = base.x + d[0]
    const y = base.y + d[1]
    const z = base.z + d[2]
    if (x < 0 || y < 0 || z < 0 || x >= lado || y >= lado || z >= lado) continue
    if (cubos.has(clave(x, y, z))) continue
    if (!nivel.voladizos && z > 0 && !cubos.has(clave(x, y, z - 1))) continue
    cubos.set(clave(x, y, z), { x, y, z })
  }
  return [...cubos.values()]
}

/**
 * Coloca la figura en un sitio AL AZAR de la rejilla (siempre apoyada en el suelo).
 *
 * En el modo taller las figuras se anclan al fondo a la izquierda, porque así la
 * sombra tiene toda la rejilla libre por delante. Aquí no hay sombras que valgan,
 * así que repartirlas da variedad y además obliga a leer en las vistas DÓNDE está
 * la pieza, que también es parte del ejercicio.
 *
 * El azar sale del generador con semilla, así que el reto sigue siendo
 * reproducible: el mismo número da la misma figura en el mismo sitio.
 */
function colocarAlAzar(cubos, N, rnd) {
  if (!cubos.length) return []

  let minX = Infinity, minY = Infinity, minZ = Infinity
  let maxX = -Infinity, maxY = -Infinity
  for (const c of cubos) {
    if (c.x < minX) minX = c.x
    if (c.y < minY) minY = c.y
    if (c.z < minZ) minZ = c.z
    if (c.x > maxX) maxX = c.x
    if (c.y > maxY) maxY = c.y
  }

  const holguraX = Math.max(0, N - (maxX - minX + 1))
  const holguraY = Math.max(0, N - (maxY - minY + 1))
  const dx = Math.floor(rnd() * (holguraX + 1)) - minX
  const dy = Math.floor(rnd() * (holguraY + 1)) - minY

  // La altura no se sortea: la pieza se apoya en el suelo, como en el examen
  return cubos.map((c) => ({ x: c.x + dx, y: c.y + dy, z: c.z - minZ }))
}

/** ¿Alguna de las vistas dadas tiene aristas ocultas? Es lo que hace interesante el reto. */
function tieneAristasOcultas(rejilla, N, idsVistas) {
  for (const id of idsVistas) {
    const vista = vistaPorId(id)
    if (!vista) continue
    const { segmentos } = calcularAristas(matrizDeVista(rejilla, N, vista), N)
    if (segmentos.some((s) => s.tipo === 'oculta')) return true
  }
  return false
}

/**
 * Filtros de calidad. Los "duros" descartan figuras que no valen como ejercicio;
 * los "blandos" (sólo con `estricto`) buscan que además sea un reto bonito.
 */
function pasaFiltros(rejilla, N, nivel, estricto) {
  const cubos = listaCubos(rejilla, N)
  if (cubos.length < nivel.cubos[0]) return false

  const caja = cajaEnvolvente(rejilla, N)
  if (!caja) return false
  const tamano = [0, 1, 2].map((eje) => caja.max[eje] - caja.min[eje] + 1)
  if (Math.min(...tamano) < 2) return false        // que sea de verdad tridimensional
  if (Math.max(...tamano) > nivel.caja) return false

  if (!estricto) return true

  // Un prisma macizo da vistas triviales (tres rectángulos): no es un ejercicio
  if (cubos.length === tamano[0] * tamano[1] * tamano[2]) return false
  if (nivel.exigirEnvolvente && !mismasCeldas(rejilla, envolventeMaxima(rejilla, N), N)) return false
  if (nivel.exigirOcultas && !tieneAristasOcultas(rejilla, N, nivel.vistas)) return false
  return true
}

/**
 * Genera el reto de una semilla y un nivel. Reproducible: la misma pareja
 * (semilla, nivel) da siempre exactamente la misma figura.
 *
 * Si tras muchos intentos no sale ninguna figura que cumpla los filtros bonitos,
 * se relajan para que la generación nunca se quede colgada.
 */
export function generarReto(semilla, idNivel) {
  const nivel = nivelPorId(idNivel)
  const rnd = generadorAleatorio(semilla)
  const N = nivel.N
  let ultima = null

  for (let intento = 0; intento < 600; intento++) {
    const cubos = colocarAlAzar(crecerFigura(rnd, nivel), N, rnd)
    const rejilla = rejillaDesdeCubos(cubos, N)
    const estricto = intento < 400
    if (pasaFiltros(rejilla, N, nivel, estricto)) return armarReto(rejilla, N, nivel, semilla)
    if (pasaFiltros(rejilla, N, nivel, false)) ultima = rejilla
  }
  // Red de seguridad: algo válido, aunque no cumpla los filtros de belleza
  return armarReto(ultima ?? rejillaDesdeCubos([{ x: 0, y: N - 1, z: 0 }], N), N, nivel, semilla)
}

function armarReto(rejilla, N, nivel, semilla) {
  return {
    nivel,
    semilla,
    N,
    rejilla,
    numCubos: listaCubos(rejilla, N).length,
    envolvente: envolventeMaxima(rejilla, N),
  }
}
