/**
 * ============================================================================
 *  SOMBRAS · Método de Monge
 * ============================================================================
 *
 *  DOS TIPOS DE SOMBRA
 *  -------------------
 *  1) SOMBRA PROPIA: las caras del propio cuerpo que NO reciben luz.
 *     Una cara está iluminada si su vector normal "mira hacia el foco":
 *          normal · dirLuz > 0   →  iluminada
 *          normal · dirLuz < 0   →  en sombra propia
 *
 *  2) SOMBRA ARROJADA: la que el cuerpo proyecta al interponerse en el paso de
 *     la luz. Se resuelve SOBRE LA PLANTA, que es donde de verdad se posa:
 *     sobre el suelo, y sobre las caras superiores de la propia pieza cuando
 *     hay algo más alto que las tapa.
 *
 *  EN LAS DEMÁS VISTAS NO SE DIBUJA SOMBRA, sino los RAYOS DE LUZ a 45º que
 *  van de la pieza a su línea de tierra. Son las líneas guía con las que luego
 *  se tiran las referencias para construir la sombra de la planta.
 *
 *  CONVENIO DE LA DIRECCIÓN DE LUZ
 *  -------------------------------
 *  `vector` es el vector que apunta HACIA EL FOCO (es el que se usa en el
 *  producto escalar). La luz VIAJA en sentido contrario: propagacion = -vector.
 *  Como el foco siempre está en alto, la luz siempre baja: propagacion[Z] = -1.
 */

import { mapearPunto } from './vistas.js'

// El nombre indica de dónde viene la luz y, entre paréntesis, hacia dónde se va
// la sombra DENTRO DEL CUADRO DE LA PLANTA (que se dibuja con el fondo arriba y
// el frente abajo). Así se elige de un vistazo comparando con la lámina.
export const DIRECCIONES_LUZ = [
  { id: 'SIT', nombre: 'Superior · Izquierda · Detrás  (planta: derecha y abajo)', vector: [-1, 1, 1] },
  { id: 'SDT', nombre: 'Superior · Derecha · Detrás  (planta: izquierda y abajo)', vector: [1, 1, 1] },
  { id: 'SID', nombre: 'Superior · Izquierda · Delante  (planta: derecha y arriba)', vector: [-1, -1, 1] },
  { id: 'SDD', nombre: 'Superior · Derecha · Delante  (planta: izquierda y arriba)', vector: [1, -1, 1] },
]

/** Normales de las 6 caras de un cubo, en nuestro sistema de ejes. */
export const NORMALES_CARA = {
  derecha: [1, 0, 0],
  izquierda: [-1, 0, 0],
  detras: [0, 1, 0],
  delante: [0, -1, 0],
  arriba: [0, 0, 1],
  abajo: [0, 0, -1],
}

export function productoEscalar(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

/** Dirección en la que VIAJA la luz (contraria a la que apunta al foco). */
export function propagacion(dirLuz) {
  return [-dirLuz[0], -dirLuz[1], -dirLuz[2]]
}

/** ¿Esta cara recibe luz? (normal · dirLuz > 0) */
export function caraIluminada(normal, dirLuz) {
  return productoEscalar(normal, dirLuz) > 0
}

/**
 * SOMBRA PROPIA EN UNA VISTA 2D.
 *
 * En una vista ortogonal, todas las caras que dan al observador tienen la MISMA
 * normal (la contraria al eje de profundidad). Así que, o toda la silueta está
 * iluminada, o toda está en sombra propia.
 *
 * Ejemplo con la luz del examen (foco arriba-izquierda-detrás): en el ALZADO
 * vemos las caras "delante" (normal 0,-1,0) → producto escalar con (-1,1,1)
 * = -1 → SOMBRA PROPIA. En la POSTERIOR vemos las de "detrás" → +1 → iluminadas.
 */
export function siluetaEnSombraPropia(vista, dirLuz) {
  const [eje, signo] = vista.w
  const normal = [0, 0, 0]
  normal[eje] = -signo // la cara que mira al observador
  return !caraIluminada(normal, dirLuz)
}

// ===========================================================================
//  UTILIDADES DE POLÍGONOS
// ===========================================================================

/** Envolvente convexa 2D (algoritmo de la cadena monótona de Andrew). */
function envolventeConvexa(puntos) {
  const p = puntos
    .slice()
    .sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]))
    .filter((punto, i, arr) => i === 0 || punto[0] !== arr[i - 1][0] || punto[1] !== arr[i - 1][1])
  if (p.length < 3) return p

  const cruz = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const inferior = []
  for (const punto of p) {
    while (inferior.length >= 2 && cruz(inferior[inferior.length - 2], inferior[inferior.length - 1], punto) <= 0) inferior.pop()
    inferior.push(punto)
  }
  const superior = []
  for (let i = p.length - 1; i >= 0; i--) {
    const punto = p[i]
    while (superior.length >= 2 && cruz(superior[superior.length - 2], superior[superior.length - 1], punto) <= 0) superior.pop()
    superior.push(punto)
  }
  inferior.pop()
  superior.pop()
  return inferior.concat(superior)
}

/**
 * Recorta un polígono convexo al rectángulo [xMin,xMax] × [yMin,yMax]
 * (algoritmo de Sutherland–Hodgman, un lado cada vez).
 */
function recortarARectangulo(poligono, xMin, yMin, xMax, yMax) {
  const bordes = [
    { k: 0, minimo: false, limite: xMax },
    { k: 0, minimo: true, limite: xMin },
    { k: 1, minimo: false, limite: yMax },
    { k: 1, minimo: true, limite: yMin },
  ]
  let actual = poligono
  for (const { k, minimo, limite } of bordes) {
    if (actual.length < 3) return []
    const dentro = (p) => (minimo ? p[k] >= limite - 1e-9 : p[k] <= limite + 1e-9)
    const salida = []
    for (let i = 0; i < actual.length; i++) {
      const a = actual[i]
      const b = actual[(i + 1) % actual.length]
      const aDentro = dentro(a)
      const bDentro = dentro(b)
      if (aDentro) salida.push(a)
      if (aDentro !== bDentro) {
        const t = (limite - a[k]) / (b[k] - a[k])
        salida.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])])
      }
    }
    actual = salida
  }
  return actual.length >= 3 ? actual : []
}

/** Caja envolvente 2D de un polígono: [xMin, yMin, xMax, yMax]. */
function cajaDe(poligono) {
  let xMin = Infinity, yMin = Infinity, xMax = -Infinity, yMax = -Infinity
  for (const [x, y] of poligono) {
    if (x < xMin) xMin = x
    if (y < yMin) yMin = y
    if (x > xMax) xMax = x
    if (y > yMax) yMax = y
  }
  return [xMin, yMin, xMax, yMax]
}

// ===========================================================================
//  SOMBRA ARROJADA (se resuelve en la PLANTA)
// ===========================================================================

/**
 * Sombra que un cubo proyecta sobre el plano horizontal z = nivel.
 * Se proyectan sus 8 vértices y se toma la envolvente convexa: como la luz es
 * oblicua, sale un hexágono (no un cuadrado).
 */
function hexagonoDeSombra(cubo, prop, nivel) {
  const puntos = []
  for (let dz = 0; dz <= 1; dz++) {
    for (let dy = 0; dy <= 1; dy++) {
      for (let dx = 0; dx <= 1; dx++) {
        const z = cubo.z + dz
        const t = z - nivel                       // prop[2] = -1 → t = altura sobre el plano
        puntos.push([
          cubo.x + dx + prop[0] * t,
          cubo.y + dy + prop[1] * t,
        ])
      }
    }
  }
  return envolventeConvexa(puntos)
}

/**
 * SOMBRA ARROJADA REAL, la que se ve mirando desde arriba (PLANTA).
 * ---------------------------------------------------------------------------
 * La clave es que la sombra no cae siempre al suelo: cae sobre LA PRIMERA
 * SUPERFICIE QUE ENCUENTRA. Si sobre una losa hay un cubo suelto, su sombra se
 * posa en la CARA SUPERIOR de la losa, no en el suelo de debajo.
 *
 * Cómo se resuelve, aprovechando que todo está en una rejilla:
 *   1. Mapa de alturas: para cada casilla del plano se anota a qué altura está
 *      su superficie superior (0 si esa columna está vacía → es el suelo).
 *   2. Las casillas se agrupan por NIVEL (todas las que comparten altura).
 *   3. Para cada nivel se proyectan sobre él SÓLO los cubos que están a esa
 *      altura o por encima, y el resultado se recorta a las casillas de ese
 *      nivel.
 *
 * De ahí salen solas las dos reglas del examen:
 *   · Una cara horizontal NUNCA se ensombrece a sí misma, porque los cubos que
 *     la forman quedan por debajo del nivel y no entran como emisores.
 *   · Un cubo SÍ arroja sombra sobre las caras superiores de los demás.
 *
 * Devuelve una lista de { nivel, poligonos }, con los polígonos en puntos
 * [x, y, z] del espacio (z = nivel), listos tanto para el lienzo 2D como para
 * el visor 3D.
 */
export function sombraArrojadaEnPlanta(cubos, N, dirLuz) {
  if (!cubos.length) return []
  const prop = propagacion(dirLuz)

  // 1. Mapa de alturas de la superficie vista desde arriba
  const altura = new Int32Array(N * N) // 0 = suelo
  for (const c of cubos) {
    const i = c.x + N * c.y
    if (c.z + 1 > altura[i]) altura[i] = c.z + 1
  }

  // 2. Casillas agrupadas por nivel
  const porNivel = new Map()
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const nivel = altura[x + N * y]
      if (!porNivel.has(nivel)) porNivel.set(nivel, [])
      porNivel.get(nivel).push([x, y])
    }
  }

  // 3. Proyección por niveles
  const resultado = []
  for (const [nivel, casillas] of porNivel) {
    // Sólo puede hacer sombra sobre este plano lo que esté a su altura o encima
    const emisores = cubos.filter((c) => c.z >= nivel)
    if (!emisores.length) continue

    const hexagonos = []
    for (const cubo of emisores) {
      const h = hexagonoDeSombra(cubo, prop, nivel)
      if (h.length >= 3) hexagonos.push({ puntos: h, caja: cajaDe(h) })
    }

    const poligonos = []
    for (const [x, y] of casillas) {
      for (const { puntos, caja } of hexagonos) {
        // Descarte rápido por caja envolvente antes de recortar de verdad
        if (caja[2] <= x || caja[0] >= x + 1 || caja[3] <= y || caja[1] >= y + 1) continue
        const trozo = recortarARectangulo(puntos, x, y, x + 1, y + 1)
        if (trozo.length >= 3) poligonos.push(trozo.map(([px, py]) => [px, py, nivel]))
      }
    }
    if (poligonos.length) resultado.push({ nivel, poligonos })
  }
  return resultado
}

/** Pasa los polígonos de sombra a las coordenadas (U, V) de una vista. */
export function sombraEnCoordenadasDeVista(sombra, N, vista) {
  const salida = []
  for (const { poligonos } of sombra) {
    for (const poligono of poligonos) {
      salida.push(poligono.map((p) => [mapearPunto(p, vista.u, N), mapearPunto(p, vista.v, N)]))
    }
  }
  return salida
}

// ===========================================================================
//  RAYOS DE LUZ (líneas guía de las vistas que no son la planta)
// ===========================================================================

/**
 * Puntos de la silueta desde los que sale un rayo: las ESQUINAS del contorno.
 * Un punto de la retícula es esquina cuando, de las cuatro casillas que lo
 * rodean, el patrón de llenas/vacías hace que el contorno gire ahí.
 */
function esquinasDeSilueta(lleno, N) {
  const ocupa = (u, v) => (lleno.has(`${u},${v}`) ? 1 : 0)
  const esquinas = []
  for (let v = 0; v <= N; v++) {
    for (let u = 0; u <= N; u++) {
      const a = ocupa(u - 1, v - 1)
      const b = ocupa(u, v - 1)
      const c = ocupa(u - 1, v)
      const d = ocupa(u, v)
      const cuantas = a + b + c + d
      const esquina = cuantas === 1 || cuantas === 3 || (cuantas === 2 && ((a && d) || (b && c)))
      if (esquina) esquinas.push([u, v])
    }
  }
  return esquinas
}

/**
 * RAYOS DE LUZ A 45º de una vista que no es la planta.
 * ---------------------------------------------------------------------------
 * Salen de las esquinas de la silueta y bajan hasta la LÍNEA DE TIERRA de esa
 * vista (que es justo donde está el suelo, z = 0). El punto en el que cada rayo
 * toca la LT es el que después se lleva con una referencia hasta la planta:
 *
 *   · Alzado y posterior dan la coordenada X de la sombra  → referencia VERTICAL
 *   · Los dos perfiles dan la coordenada Y de la sombra    → referencia HORIZONTAL
 *
 * Los tramos que caerían por dentro de la pieza no se dibujan, para no ensuciar.
 *
 * Devuelve { segmentos: [{x1,y1,x2,y2}], impactos: [[u,v]] } en coordenadas
 * de la vista.
 */
export function rayosDeLuz(silueta, N, vista, dirLuz) {
  const vacio = { segmentos: [], impactos: [] }
  if (!silueta.length) return vacio

  const prop = propagacion(dirLuz)
  // Dirección del rayo en el papel: ±1 en cada eje, o sea 45º exactos.
  const du = vista.u[1] > 0 ? prop[vista.u[0]] : -prop[vista.u[0]]
  const dv = vista.v[1] > 0 ? prop[vista.v[0]] : -prop[vista.v[0]]

  // ¿Sobre qué eje del papel está la altura? Ahí es donde cae la LT (z = 0).
  let ejeSuelo, valorSuelo
  if (vista.u[0] === 2) {
    ejeSuelo = 'u'
    valorSuelo = vista.u[1] > 0 ? 0 : N
  } else if (vista.v[0] === 2) {
    ejeSuelo = 'v'
    valorSuelo = vista.v[1] > 0 ? 0 : N
  } else {
    return vacio // es la planta: aquí la altura no se ve, no hay rayos que dibujar
  }

  const lleno = new Set(silueta.map((c) => `${c.u},${c.v}`))
  const dentroDeLaPieza = (u, v) => lleno.has(`${Math.floor(u)},${Math.floor(v)}`)

  const segmentos = []
  const impactos = []
  const PASO = 0.5

  for (const [u0, v0] of esquinasDeSilueta(lleno, N)) {
    const hastaLaLT = ejeSuelo === 'u' ? (valorSuelo - u0) / du : (valorSuelo - v0) / dv
    if (hastaLaLT <= 1e-9) continue // esa esquina ya está en la LT

    // El rayo tampoco puede salirse del cuadro del diedro: si se sale antes de
    // llegar a la LT, se corta ahí (y entonces no deja punto de referencia).
    const salidaU = du > 0 ? N - u0 : u0
    const salidaV = dv > 0 ? N - v0 : v0
    const recorrido = Math.min(hastaLaLT, salidaU, salidaV)
    if (recorrido <= 1e-9) continue
    const llegaALaLT = recorrido >= hastaLaLT - 1e-9

    // Se recorre el rayo y se guardan sólo los tramos que van por fuera de la pieza
    let inicio = null
    for (let s = 0; s < recorrido - 1e-9; s += PASO) {
      const fin = Math.min(s + PASO, recorrido)
      const medio = (s + fin) / 2
      const fuera = !dentroDeLaPieza(u0 + du * medio, v0 + dv * medio)
      if (fuera && inicio === null) inicio = s
      if (!fuera && inicio !== null) {
        segmentos.push({ x1: u0 + du * inicio, y1: v0 + dv * inicio, x2: u0 + du * s, y2: v0 + dv * s })
        inicio = null
      }
    }
    // Si el último tramo llega hasta la LT, ahí está el punto de referencia
    if (inicio !== null) {
      segmentos.push({
        x1: u0 + du * inicio, y1: v0 + dv * inicio,
        x2: u0 + du * recorrido, y2: v0 + dv * recorrido,
      })
      if (llegaALaLT) impactos.push([u0 + du * recorrido, v0 + dv * recorrido])
    }
  }

  return { segmentos, impactos }
}
