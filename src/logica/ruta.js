/**
 * ============================================================================
 *  RUTAS POR HASH
 * ============================================================================
 *  La aplicación tiene dos modos y queremos que cada uno tenga su enlace, para
 *  poder compartir un reto concreto. Como se publica en GitHub Pages (sin
 *  servidor que sepa reescribir rutas), la única forma que funciona siempre es
 *  usar el HASH de la URL:
 *
 *      #/taller
 *      #/reto
 *      #/reto?nivel=medio&semilla=48213
 *
 *  Son cuarenta líneas, así que no hace falta traerse vue-router.
 */

export const MODOS = ['taller', 'reto']
export const MODO_POR_OMISION = 'taller'

/** Lee el hash actual y lo convierte en { modo, parametros }. */
export function leerRuta(hash = window.location.hash) {
  const limpio = String(hash).replace(/^#\/?/, '')
  const [camino, consulta] = limpio.split('?')
  const modo = MODOS.includes(camino) ? camino : MODO_POR_OMISION

  const parametros = {}
  if (consulta) {
    for (const [clave, valor] of new URLSearchParams(consulta)) parametros[clave] = valor
  }
  return { modo, parametros }
}

/** Construye el hash de una ruta, omitiendo los parámetros vacíos. */
export function escribirRuta(modo, parametros = {}) {
  const pares = Object.entries(parametros).filter(([, v]) => v !== undefined && v !== null && v !== '')
  if (!pares.length) return `#/${modo}`
  const consulta = new URLSearchParams(pares.map(([k, v]) => [k, String(v)])).toString()
  return `#/${modo}?${consulta}`
}

/**
 * Cambia la ruta.
 * Con `reemplazar` no se añade una entrada al historial, para no llenar el
 * botón "atrás" del navegador cada vez que se pide un reto nuevo.
 */
export function irA(modo, parametros = {}, reemplazar = false) {
  const nuevo = escribirRuta(modo, parametros)
  if (window.location.hash === nuevo) return
  if (reemplazar) {
    window.history.replaceState(null, '', nuevo)
  } else {
    window.location.hash = nuevo
  }
}

/** Enlace absoluto y compartible de una ruta. */
export function enlaceAbsoluto(modo, parametros = {}) {
  const { origin, pathname, search } = window.location
  return `${origin}${pathname}${search}${escribirRuta(modo, parametros)}`
}
