/**
 * ============================================================================
 *  PROYECCIONES ORTOGONALES · Las 5 vistas del Sistema de Monge
 * ============================================================================
 *
 *  CÓMO DEFINIMOS UNA VISTA
 *  ------------------------
 *  Cada vista es simplemente "mirar la figura desde un sitio". La describimos
 *  con 3 direcciones (eje + signo), donde eje: 0=X, 1=Y, 2=Z:
 *
 *      u  →  qué eje del espacio se dibuja hacia la DERECHA del papel
 *      v  →  qué eje del espacio se dibuja hacia ABAJO del papel
 *      w  →  qué eje del espacio se aleja del observador (PROFUNDIDAD)
 *
 *  Ejemplo, ALZADO (miramos de frente, hacia +Y):
 *      u = X positivo   (la derecha de la figura es la derecha del papel)
 *      v = Z negativo   (bajar en el papel = bajar en altura)
 *      w = Y positivo   (lo que está más atrás, más lejos del observador)
 *
 *  DISPOSICIÓN EN EL PAPEL (la del examen, sistema europeo)
 *  ---------------------------------------------------------
 *  Se despliega la "caja" de planos ALREDEDOR DE LA PLANTA, que se queda
 *  quieta en el centro. Cada uno de los otros cuatro planos gira sobre su
 *  línea de tierra (LT) hasta tumbarse sobre el papel:
 *
 *                        ┌──────────────┐
 *                        │    ALZADO    │   el fondo gira hacia ARRIBA
 *          ┌─────────────┼──────────────┼─────────────┐
 *          │   PERFIL    │    PLANTA    │   PERFIL    │
 *          │   DERECHO   │  (de arriba) │  IZQUIERDO  │
 *          └─────────────┼──────────────┼─────────────┘
 *                        │  POSTERIOR   │   el frente gira hacia ABAJO
 *                        └──────────────┘
 *
 *  CONSECUENCIA IMPORTANTE (y nada evidente): al girar, cada vista arrastra
 *  sus ejes. Por eso, para que las LÍNEAS DE REFERENCIA salgan rectas:
 *
 *    · Alzado, planta y posterior comparten el eje X en horizontal
 *      → las referencias entre ellas son VERTICALES.
 *    · Los perfiles comparten con la planta el eje Y en vertical
 *      → las referencias entre planta y perfiles son HORIZONTALES.
 *    · En los perfiles la ALTURA (Z) queda en horizontal, creciendo hacia
 *      afuera (alejándose de su LT). Y en la posterior la altura crece hacia
 *      ABAJO, porque ese plano ha girado del revés.
 */

import { leer } from './geometria.js'

export const VISTAS = [
  {
    id: 'alzado',
    nombre: 'ALZADO',
    subtitulo: 'visto de FRENTE',
    fila: 0, columna: 1,          // posición en la rejilla 3×3 del lienzo
    u: [0, +1],                    // derecha del papel = +X  (igual que la planta)
    v: [2, -1],                    // abajo del papel   = -Z  (la LT queda abajo)
    w: [1, +1],                    // profundidad       = +Y (se aleja hacia atrás)
  },
  {
    id: 'perfilDerecho',
    nombre: 'PERFIL DERECHO',
    subtitulo: 'visto desde su DERECHA',
    fila: 1, columna: 0,
    u: [2, -1],                    // derecha del papel = -Z: la altura crece hacia la
                                   //   IZQUIERDA, alejándose de su LT (que está a la derecha)
    v: [1, -1],                    // abajo del papel = -Y, EL MISMO QUE LA PLANTA
    w: [0, -1],                    // profundidad = -X (el observador está en +X)
  },
  {
    id: 'planta',
    nombre: 'PLANTA',
    subtitulo: 'vista desde ARRIBA · referencia central',
    fila: 1, columna: 1,
    u: [0, +1],                    // derecha del papel = +X
    v: [1, -1],                    // abajo del papel   = -Y  (delante abajo, detrás arriba)
    w: [2, -1],                    // profundidad = -Z (miramos hacia abajo)
  },
  {
    id: 'perfilIzquierdo',
    nombre: 'PERFIL IZQUIERDO',
    subtitulo: 'visto desde su IZQUIERDA',
    fila: 1, columna: 2,
    u: [2, +1],                    // derecha del papel = +Z: la altura crece hacia la
                                   //   DERECHA, alejándose de su LT (que está a la izquierda)
    v: [1, -1],                    // abajo del papel = -Y, EL MISMO QUE LA PLANTA
    w: [0, +1],                    // profundidad = +X (el observador está en -X)
  },
  {
    id: 'posterior',
    nombre: 'POSTERIOR',
    subtitulo: 'visto desde ATRÁS',
    fila: 2, columna: 1,
    u: [0, +1],                    // derecha del papel = +X, IGUAL que alzado y planta
    v: [2, +1],                    // abajo del papel = +Z: la altura crece hacia ABAJO,
                                   //   porque este plano ha girado del revés (su LT queda arriba)
    w: [1, -1],                    // profundidad = -Y (el observador está detrás)
  },
]

/**
 * Convierte una COORDENADA DE CELDA (entero 0..N-1) al índice de esa vista.
 * Si el eje va con signo negativo hay que "dar la vuelta": N-1-c.
 */
export function mapearCelda(celda, direccion, N) {
  const [eje, signo] = direccion
  return signo > 0 ? celda[eje] : N - 1 - celda[eje]
}

/**
 * Convierte un PUNTO CONTINUO del espacio (por ejemplo la esquina de un cubo,
 * o un punto de sombra que cae entre celdas) a la coordenada de la vista.
 * Con signo negativo se refleja respecto al ancho total de la rejilla: N - p.
 */
export function mapearPunto(punto, direccion, N) {
  const [eje, signo] = direccion
  return signo > 0 ? punto[eje] : N - punto[eje]
}

/**
 * Reordena la matriz 3D según la vista.
 * Devuelve un array plano T con índice = u + N*(v + N*d), donde:
 *    u = columna en el papel, v = fila en el papel, d = profundidad
 *    (d = 0 es lo MÁS CERCANO al observador)
 */
export function matrizDeVista(rejilla, N, vista) {
  const T = new Uint8Array(N * N * N)
  for (let z = 0; z < N; z++) {
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        if (!leer(rejilla, x, y, z, N)) continue
        const celda = [x, y, z]
        const u = mapearCelda(celda, vista.u, N)
        const v = mapearCelda(celda, vista.v, N)
        const d = mapearCelda(celda, vista.w, N)
        T[u + N * (v + N * d)] = 1
      }
    }
  }
  return T
}

/**
 * ============================================================================
 *  SILUETA Y ARISTAS: ¿QUÉ LÍNEAS SE VEN Y CUÁLES QUEDAN OCULTAS?
 * ============================================================================
 *
 *  IDEA CLAVE (algoritmo de "pintura de caras"):
 *  Al proyectar cubos alineados con los ejes, TODA línea que se dibuja es la
 *  proyección de una cara paralela a la dirección de mirada (una cara "de
 *  canto"). Esas caras aparecen exactamente en las fronteras entre dos celdas
 *  vecinas del papel: hay cara "de canto" a profundidad d si una de las dos
 *  celdas vecinas está llena y la otra vacía (un XOR).
 *
 *  Entonces, para cada frontera entre dos celdas vecinas A y B del papel:
 *    1. Buscamos la profundidad d0 del PRIMER muro (el más cercano).
 *    2. Si no hay ninguno → no se dibuja nada ahí.
 *    3. Si delante de d0 no hay materia que lo tape → ARISTA VISTA (continua).
 *       Basta comprobar que la profundidad del primer cubo de A o de B es d0.
 *    4. Si hay materia delante → ARISTA OCULTA (discontinua).
 */
export function calcularAristas(T, N) {
  const SIN_MATERIA = N + 1 // centinela: "no hay ningún cubo en esta columna"

  const ocupada = (u, v, d) => {
    if (u < 0 || v < 0 || u >= N || v >= N) return 0
    return T[u + N * (v + N * d)]
  }

  // frente[u][v] = profundidad del cubo más cercano al observador en esa celda
  const frente = new Array(N * N).fill(SIN_MATERIA)
  for (let v = 0; v < N; v++) {
    for (let u = 0; u < N; u++) {
      for (let d = 0; d < N; d++) {
        if (ocupada(u, v, d)) { frente[u + N * v] = d; break }
      }
    }
  }
  const profundidadFrente = (u, v) => {
    if (u < 0 || v < 0 || u >= N || v >= N) return SIN_MATERIA
    return frente[u + N * v]
  }

  /**
   * Estado de la frontera entre la celda A y la celda B del papel:
   *   'vista'  → arista con línea continua
   *   'oculta' → arista con línea discontinua
   *   null     → ahí no hay ninguna arista
   */
  const estadoFrontera = (ua, va, ub, vb) => {
    let d0 = -1
    for (let d = 0; d < N; d++) {
      if (ocupada(ua, va, d) !== ocupada(ub, vb, d)) { d0 = d; break }
    }
    if (d0 < 0) return null
    const tapada = Math.min(profundidadFrente(ua, va), profundidadFrente(ub, vb)) < d0
    return tapada ? 'oculta' : 'vista'
  }

  // Vamos acumulando segmentos y, de paso, uniendo los que son consecutivos
  // y del mismo tipo (así los trazos discontinuos salen bonitos y continuos).
  const segmentos = []
  const volcar = (tramo) => { if (tramo) segmentos.push(tramo) }

  // --- Fronteras VERTICALES: línea en x = u+1, entre la columna u y la u+1 ---
  for (let u = -1; u < N; u++) {
    let tramo = null
    for (let v = 0; v < N; v++) {
      const estado = estadoFrontera(u, v, u + 1, v)
      if (!estado) { volcar(tramo); tramo = null; continue }
      if (tramo && tramo.tipo === estado) {
        tramo.y2 = v + 1
      } else {
        volcar(tramo)
        tramo = { x1: u + 1, y1: v, x2: u + 1, y2: v + 1, tipo: estado }
      }
    }
    volcar(tramo)
  }

  // --- Fronteras HORIZONTALES: línea en y = v+1, entre la fila v y la v+1 ---
  for (let v = -1; v < N; v++) {
    let tramo = null
    for (let u = 0; u < N; u++) {
      const estado = estadoFrontera(u, v, u, v + 1)
      if (!estado) { volcar(tramo); tramo = null; continue }
      if (tramo && tramo.tipo === estado) {
        tramo.x2 = u + 1
      } else {
        volcar(tramo)
        tramo = { x1: u, y1: v + 1, x2: u + 1, y2: v + 1, tipo: estado }
      }
    }
    volcar(tramo)
  }

  // Silueta: celdas del papel que tienen al menos un cubo detrás (para rellenar)
  const silueta = []
  for (let v = 0; v < N; v++) {
    for (let u = 0; u < N; u++) {
      if (frente[u + N * v] !== SIN_MATERIA) silueta.push({ u, v })
    }
  }

  return { segmentos, silueta }
}
