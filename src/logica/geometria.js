/**
 * ============================================================================
 *  GEOMETRÍA BÁSICA · Sistema de coordenadas y rejilla de cubos (voxels)
 * ============================================================================
 *
 *  SISTEMA DE EJES QUE USAMOS EN TODA LA APLICACIÓN
 *  ------------------------------------------------
 *      X  →  ANCHO      crece hacia la DERECHA
 *      Y  →  PROFUNDIDAD crece hacia ATRÁS (Y=0 es la cara de delante)
 *      Z  →  ALTURA     crece hacia ARRIBA (Z=0 es el suelo)
 *
 *  Una figura es una matriz booleana N×N×N: cada celda ocupada es un cubo
 *  unitario que ocupa el volumen [x, x+1] × [y, y+1] × [z, z+1].
 *
 *  Guardamos la matriz "aplanada" en un array de 1 dimensión por rapidez:
 *      índice = x + N*(y + N*z)
 */

/** Tamaños de rejilla permitidos. El tope es 10×10×10 (1000 casillas). */
export const TAMANOS_REJILLA = [3, 4, 5, 6, 7, 8, 9, 10]

/** A partir de este tamaño avisamos de que puede ir algo más lento. */
export const REJILLA_PESADA = 9

/** Convierte coordenadas (x,y,z) al índice del array plano. */
export function indice(x, y, z, N) {
  return x + N * (y + N * z)
}

/** ¿La celda está dentro de la rejilla? */
export function dentro(x, y, z, N) {
  return x >= 0 && y >= 0 && z >= 0 && x < N && y < N && z < N
}

/** Crea una rejilla vacía (todo a false). */
export function rejillaVacia(N) {
  return new Array(N * N * N).fill(false)
}

/** Lee una celda de la rejilla (devuelve false si está fuera de límites). */
export function leer(rejilla, x, y, z, N) {
  if (!dentro(x, y, z, N)) return false
  return rejilla[indice(x, y, z, N)]
}

/**
 * Devuelve la lista de cubos ocupados como objetos {x, y, z}.
 * Es la forma cómoda de recorrer la figura para dibujar o calcular sombras.
 */
export function listaCubos(rejilla, N) {
  const cubos = []
  for (let z = 0; z < N; z++) {
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        if (rejilla[indice(x, y, z, N)]) cubos.push({ x, y, z })
      }
    }
  }
  return cubos
}

/**
 * Caja envolvente (bounding box) de la figura, en coordenadas de CELDA.
 * `min` es la celda mínima ocupada y `max` la máxima. Si no hay cubos,
 * devuelve null.
 */
export function cajaEnvolvente(rejilla, N) {
  let minX = Infinity, minY = Infinity, minZ = Infinity
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity
  let hay = false
  for (let z = 0; z < N; z++) {
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        if (!rejilla[indice(x, y, z, N)]) continue
        hay = true
        if (x < minX) minX = x
        if (y < minY) minY = y
        if (z < minZ) minZ = z
        if (x > maxX) maxX = x
        if (y > maxY) maxY = y
        if (z > maxZ) maxZ = z
      }
    }
  }
  if (!hay) return null
  return { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] }
}

/**
 * ============================================================================
 *  FIGURAS DE EJEMPLO
 * ============================================================================
 *  Cada función recibe N y devuelve la lista de cubos que hay que encender.
 */
export const EJEMPLOS = [
  {
    id: 'L',
    nombre: 'Pieza en L',
    // Base de 3×1×1 + bloque de 2×2×1 encima → en PLANTA se ve una L.
    cubos: () => [
      // Base: fila de 3 cubos en X (y=0, z=0)
      { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 2, y: 0, z: 0 },
      // Brazo hacia atrás que completa la L en planta
      { x: 0, y: 1, z: 0 }, { x: 0, y: 2, z: 0 },
      // Bloque de 2×2×1 apoyado encima (escalón en el alzado)
      { x: 0, y: 0, z: 1 }, { x: 1, y: 0, z: 1 },
      { x: 0, y: 1, z: 1 }, { x: 1, y: 1, z: 1 },
    ],
  },
  {
    id: 'escalera',
    nombre: 'Escalera',
    cubos: () => {
      const c = []
      for (let paso = 0; paso < 3; paso++) {
        for (let z = 0; z <= paso; z++) {
          for (let y = 0; y < 2; y++) {
            c.push({ x: 2 - paso, y, z })
          }
        }
      }
      return c
    },
  },
  {
    id: 'hueco',
    nombre: 'Bloque con hueco',
    // Un prisma 3×3×2 al que le quitamos el cubo central superior:
    // sirve para comprobar el dibujo de aristas OCULTAS (discontinuas).
    cubos: () => {
      const c = []
      for (let z = 0; z < 2; z++) {
        for (let y = 0; y < 3; y++) {
          for (let x = 0; x < 3; x++) {
            const esHueco = x === 1 && y === 1 && z === 1
            if (!esHueco) c.push({ x, y, z })
          }
        }
      }
      // Un cubo suelto en alto para que arroje sombra sobre el resto
      c.push({ x: 0, y: 0, z: 3 })
      return c
    },
  },
]

/**
 * Coloca una lista de cubos en la ESQUINA IZQUIERDA DEL FONDO, apoyada en el suelo.
 *
 * ¿Por qué ahí? Porque mirando la pieza desde arriba (la planta) esa esquina es
 * la de "arriba a la izquierda", y con la luz que traemos por omisión la sombra
 * se va hacia la derecha y hacia delante. Así queda toda la rejilla libre por
 * delante para que la sombra se vea entera.
 */
export function anclarCubos(cubos, N) {
  if (!cubos.length) return []
  let minX = Infinity, maxY = -Infinity, minZ = Infinity
  for (const c of cubos) {
    if (c.x < minX) minX = c.x
    if (c.y > maxY) maxY = c.y
    if (c.z < minZ) minZ = c.z
  }
  const dx = -minX              // pegada a la izquierda
  const dy = N - 1 - maxY       // pegada al fondo
  const dz = -minZ              // apoyada en el suelo
  return cubos.map((c) => ({ x: c.x + dx, y: c.y + dy, z: c.z + dz }))
}

/** Construye una rejilla a partir de una lista de cubos, ignorando los que no quepan. */
export function rejillaDesdeCubos(cubos, N) {
  const rejilla = rejillaVacia(N)
  for (const { x, y, z } of cubos) {
    if (dentro(x, y, z, N)) rejilla[indice(x, y, z, N)] = true
  }
  return rejilla
}

/** Construye una rejilla a partir de un ejemplo, descartando lo que no quepa. */
export function rejillaDesdeEjemplo(ejemplo, N) {
  return rejillaDesdeCubos(anclarCubos(ejemplo.cubos(), N), N)
}

/** ¿Dos rejillas del mismo tamaño tienen exactamente las mismas casillas llenas? */
export function mismasCeldas(a, b, N) {
  const total = N * N * N
  for (let i = 0; i < total; i++) {
    if (Boolean(a[i]) !== Boolean(b[i])) return false
  }
  return true
}

/** Deja la figura anclada en la esquina izquierda-fondo-suelo dentro de la rejilla. */
export function rejillaAnclada(rejilla, N) {
  return rejillaDesdeCubos(anclarCubos(listaCubos(rejilla, N), N), N)
}
