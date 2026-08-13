/**
 * ============================================================================
 *  PROGRESO DEL MODO RETO
 * ============================================================================
 *  Guarda cuántos retos se han resuelto, la racha y el mejor tiempo de cada
 *  nivel en el `localStorage` del navegador. No hay servidor ni cuentas: los
 *  datos se quedan en el equipo de quien practica, y si no hay localStorage
 *  disponible (modo privado, permisos) la aplicación sigue funcionando igual,
 *  sólo que sin recordar nada.
 */

const CLAVE = 'monge.progreso.v1'

function vacio() {
  return { resueltos: 0, rendiciones: 0, racha: 0, mejorRacha: 0, porNivel: {} }
}

export function leerProgreso() {
  try {
    const bruto = window.localStorage.getItem(CLAVE)
    if (!bruto) return vacio()
    return { ...vacio(), ...JSON.parse(bruto) }
  } catch {
    return vacio()
  }
}

function guardar(progreso) {
  try {
    window.localStorage.setItem(CLAVE, JSON.stringify(progreso))
  } catch {
    /* sin almacenamiento: seguimos sin recordar, no es un error que deba molestar */
  }
  return progreso
}

function deNivel(progreso, idNivel) {
  return progreso.porNivel[idNivel] ?? { resueltos: 0, mejorTiempo: null }
}

/**
 * Apunta un reto resuelto.
 * `segundos` puede venir a null si el nivel no lleva cronómetro.
 */
export function apuntarAcierto(idNivel, segundos) {
  const progreso = leerProgreso()
  const nivel = deNivel(progreso, idNivel)

  nivel.resueltos += 1
  if (segundos != null && (nivel.mejorTiempo == null || segundos < nivel.mejorTiempo)) {
    nivel.mejorTiempo = segundos
  }

  progreso.porNivel[idNivel] = nivel
  progreso.resueltos += 1
  progreso.racha += 1
  progreso.mejorRacha = Math.max(progreso.mejorRacha, progreso.racha)
  return guardar(progreso)
}

/** Rendirse rompe la racha (pero no cuenta como fallo de nada más). */
export function apuntarRendicion() {
  const progreso = leerProgreso()
  progreso.rendiciones += 1
  progreso.racha = 0
  return guardar(progreso)
}

export function borrarProgreso() {
  return guardar(vacio())
}

/** mm:ss a partir de segundos. */
export function formatearTiempo(segundos) {
  if (segundos == null) return '—'
  const m = Math.floor(segundos / 60)
  const s = Math.floor(segundos % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}
