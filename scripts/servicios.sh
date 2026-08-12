#!/usr/bin/env bash
#
# ============================================================================
#  GESTOR DE SERVICIOS · Sistema de Monge
# ============================================================================
#
#  Levanta, detiene, reinicia y consulta el estado de los servidores del
#  proyecto sin dejar una terminal ocupada.
#
#  SERVICIOS
#    dev      servidor de desarrollo de Vite (recarga en caliente)  → :5173
#    preview  servidor de la versión ya compilada (dist/)           → :4173
#
#  Ejecuta `./scripts/servicios.sh ayuda` para ver todas las opciones.
#
#  NOTA DE IMPLEMENTACIÓN: el proceso que acaba escuchando en el puerto no
#  siempre es el que lanzamos (Node puede re-ejecutarse a sí mismo). Por eso el
#  gestor toma como referencia EL PUERTO: guarda el PID en .run/, pero si ese
#  PID ya no vale pregunta con `lsof` quién ocupa el puerto y se queda con ese,
#  siempre que sea un Vite de este mismo proyecto.
#
set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIR_EJEC="$RAIZ/.run"                  # PIDs y logs (ignorado por git)
PUERTO_DEV="${PUERTO_DEV:-5173}"
PUERTO_PREVIEW="${PUERTO_PREVIEW:-4173}"
ESPERA_ARRANQUE=60                     # intentos de ~0,5 s esperando a que responda
ESPERA_PARADA=20                       # intentos de ~0,5 s esperando a que cierre

# --- Colores (se desactivan solos si la salida no es una terminal) ----------
if [ -t 1 ]; then
  ROJO=$'\033[31m'; VERDE=$'\033[32m'; AMBAR=$'\033[33m'
  AZUL=$'\033[34m'; GRIS=$'\033[90m'; NEGRITA=$'\033[1m'; FIN=$'\033[0m'
else
  ROJO=''; VERDE=''; AMBAR=''; AZUL=''; GRIS=''; NEGRITA=''; FIN=''
fi

info()  { printf '%s\n' "$*"; }
ok()    { printf '%s✓%s %s\n' "$VERDE" "$FIN" "$*"; }
aviso() { printf '%s!%s %s\n' "$AMBAR" "$FIN" "$*"; }
error() { printf '%s✗%s %s\n' "$ROJO" "$FIN" "$*" >&2; }

# ---------------------------------------------------------------------------
#  Datos de cada servicio
# ---------------------------------------------------------------------------
servicio_valido() { [ "$1" = 'dev' ] || [ "$1" = 'preview' ]; }

puerto_de() {
  case "$1" in
    dev) printf '%s' "$PUERTO_DEV" ;;
    preview) printf '%s' "$PUERTO_PREVIEW" ;;
  esac
}

descripcion_de() {
  case "$1" in
    dev) printf 'servidor de desarrollo (Vite)' ;;
    preview) printf 'servidor de la compilación (dist/)' ;;
  esac
}

fichero_pid() { printf '%s/%s.pid' "$DIR_EJEC" "$1"; }
fichero_log() { printf '%s/%s.log' "$DIR_EJEC" "$1"; }

# ---------------------------------------------------------------------------
#  Utilidades de proceso
# ---------------------------------------------------------------------------

# PID que está escuchando en un puerto (vacío si no hay nadie).
pid_en_puerto() {
  command -v lsof >/dev/null 2>&1 || return 1
  lsof -nP -iTCP:"$1" -sTCP:LISTEN -t 2>/dev/null | head -n 1
}

# ¿Ese proceso es un Vite lanzado desde ESTA carpeta? Sirve para no adoptar
# (ni matar) un servidor de otro proyecto que casualmente use el mismo puerto.
es_vite_del_proyecto() {
  local pid="$1" comando
  [ -n "$pid" ] || return 1
  comando="$(ps -o command= -p "$pid" 2>/dev/null || true)"
  case "$comando" in
    *"$RAIZ"*vite*) return 0 ;;
    *) return 1 ;;
  esac
}

# Comprobación de salud. Se usa 'localhost' y no 127.0.0.1 porque Vite escucha
# por omisión en el nombre, que en macOS se resuelve a IPv6 (::1).
responde_http() {
  curl -sf -o /dev/null --max-time 2 "http://localhost:$1/" 2>/dev/null
}

# PID real del servicio, o nada si está parado.
# Primero mira el fichero .pid; si está obsoleto, reconcilia con el puerto.
pid_servicio() {
  local servicio="$1" fichero puerto pid
  fichero="$(fichero_pid "$servicio")"
  puerto="$(puerto_de "$servicio")"

  if [ -f "$fichero" ]; then
    pid="$(cat "$fichero" 2>/dev/null || true)"
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
      printf '%s' "$pid"
      return 0
    fi
  fi

  pid="$(pid_en_puerto "$puerto" || true)"
  if [ -n "$pid" ] && es_vite_del_proyecto "$pid"; then
    mkdir -p "$DIR_EJEC"
    printf '%s' "$pid" > "$fichero"
    printf '%s' "$pid"
    return 0
  fi

  rm -f "$fichero"
  return 1
}

tiempo_activo() {
  ps -o etime= -p "$1" 2>/dev/null | tr -d ' ' || true
}

asegurar_dependencias() {
  if [ ! -d "$RAIZ/node_modules" ]; then
    aviso 'Falta node_modules; instalando dependencias…'
    (cd "$RAIZ" && npm install)
  fi
}

# ---------------------------------------------------------------------------
#  Acciones
# ---------------------------------------------------------------------------
iniciar() {
  local servicio="${1:-dev}" puerto pid log ajeno
  servicio_valido "$servicio" || { error "Servicio desconocido: $servicio (usa dev o preview)"; return 1; }

  puerto="$(puerto_de "$servicio")"
  log="$(fichero_log "$servicio")"

  if pid="$(pid_servicio "$servicio")"; then
    aviso "'$servicio' ya estaba en marcha (PID $pid) → http://localhost:$puerto/"
    return 0
  fi

  # Puerto ocupado por algo que no es nuestro
  ajeno="$(pid_en_puerto "$puerto" || true)"
  if [ -n "$ajeno" ]; then
    local variable
    variable="PUERTO_$(printf '%s' "$servicio" | tr '[:lower:]' '[:upper:]')"
    error "El puerto $puerto está ocupado por otro proceso (PID $ajeno)."
    info "  Libéralo o usa otro puerto:  $variable=5200 $0 iniciar $servicio"
    return 1
  fi

  asegurar_dependencias
  mkdir -p "$DIR_EJEC"

  # El 'preview' necesita que exista una compilación
  if [ "$servicio" = 'preview' ] && [ ! -f "$RAIZ/dist/index.html" ]; then
    aviso 'No hay compilación todavía; ejecutando npm run build…'
    compilar
  fi

  info "${AZUL}▸${FIN} Arrancando '$servicio' ($(descripcion_de "$servicio")) en el puerto ${puerto}…"

  # Se lanza el binario de Vite directamente (no 'npm run') para no dejar de por
  # medio un proceso de npm que complique la parada.
  local binario="$RAIZ/node_modules/.bin/vite"
  local argumentos
  if [ "$servicio" = 'preview' ]; then
    argumentos=(preview --port "$puerto" --strictPort)
  else
    argumentos=(--port "$puerto" --strictPort)
  fi

  # Arranque en segundo plano, con dos cuidados que no son evidentes:
  #
  #  1. `exec` dentro de la subshell: sin él, la subshell se quedaría esperando
  #     al servidor y $! apuntaría a ella y no al proceso de verdad.
  #  2. Las tres entradas/salidas estándar se desconectan (stdin a /dev/null,
  #     stdout y stderr al log). Si el servidor heredase la salida de quien
  #     llamó al script, esa terminal (o la tubería de `npm start`) se quedaría
  #     bloqueada esperando a que el servidor terminase algún día.
  : > "$log"
  (
    cd "$RAIZ" || exit 1
    exec nohup "$binario" "${argumentos[@]}" </dev/null >>"$log" 2>&1
  ) &
  echo $! > "$(fichero_pid "$servicio")"

  # Se espera a que conteste de verdad por HTTP, no sólo a que exista el PID.
  local intento=0
  while [ "$intento" -lt "$ESPERA_ARRANQUE" ]; do
    if responde_http "$puerto"; then
      pid="$(pid_servicio "$servicio" || true)"   # reconcilia con el PID real
      ok "'$servicio' listo → ${NEGRITA}http://localhost:$puerto/${FIN}  (PID ${pid:-?})"
      info "  ${GRIS}log: $log${FIN}"
      return 0
    fi
    sleep 0.5
    intento=$((intento + 1))
  done

  error "'$servicio' no respondió a tiempo. Últimas líneas del log:"
  tail -n 15 "$log" >&2 || true
  parar "$servicio" >/dev/null 2>&1 || true
  return 1
}

parar() {
  local objetivo="${1:-todos}"

  if [ "$objetivo" = 'todos' ]; then
    local alguno=1
    for servicio in dev preview; do
      if pid_servicio "$servicio" >/dev/null 2>&1; then parar "$servicio"; alguno=0; fi
    done
    [ "$alguno" -eq 0 ] || info "${GRIS}No había ningún servicio en marcha.${FIN}"
    return 0
  fi

  servicio_valido "$objetivo" || { error "Servicio desconocido: $objetivo"; return 1; }

  local pid puerto
  puerto="$(puerto_de "$objetivo")"

  if ! pid="$(pid_servicio "$objetivo")"; then
    info "${GRIS}'$objetivo' no estaba en marcha.${FIN}"
    rm -f "$(fichero_pid "$objetivo")"
    return 0
  fi

  info "${AZUL}▸${FIN} Deteniendo '$objetivo' (PID $pid)…"
  matar_pid "$pid"

  # Node se re-ejecuta a sí mismo, así que lo habitual es que quede un proceso
  # hijo agarrado al puerto. Se cierra también (es lo normal, no un error).
  local resto intentos=0
  while resto="$(pid_en_puerto "$puerto" || true)"; do
    [ -n "$resto" ] || break
    es_vite_del_proyecto "$resto" || break
    [ "$intentos" -lt 3 ] || break
    info "  ${GRIS}cerrando también el proceso hijo ${resto}…${FIN}"
    matar_pid "$resto"
    intentos=$((intentos + 1))
  done

  rm -f "$(fichero_pid "$objetivo")"
  ok "'$objetivo' detenido."
}

# Cierra un proceso por las buenas (SIGTERM) y, si se resiste, a la fuerza.
matar_pid() {
  local pid="$1" intento=0
  kill "$pid" 2>/dev/null || true
  while kill -0 "$pid" 2>/dev/null && [ "$intento" -lt "$ESPERA_PARADA" ]; do
    sleep 0.5
    intento=$((intento + 1))
  done
  if kill -0 "$pid" 2>/dev/null; then
    aviso "El PID $pid no cerraba por las buenas; forzando (SIGKILL)."
    kill -9 "$pid" 2>/dev/null || true
    sleep 0.5
  fi
}

reiniciar() {
  local servicio="${1:-dev}"
  servicio_valido "$servicio" || { error "Servicio desconocido: $servicio"; return 1; }
  parar "$servicio"
  iniciar "$servicio"
}

estado() {
  # El color se imprime aparte del relleno para que las columnas cuadren
  # tanto en la terminal como al redirigir la salida a un fichero.
  fila() {
    printf '%-9s %s%-11s%s %-8s %-10s %s\n' "$1" "$2" "$3" "$FIN" "$4" "$5" "$6"
  }

  printf '%s%-9s %-11s %-8s %-10s %s%s\n' "$NEGRITA" 'SERVICIO' 'ESTADO' 'PID' 'ACTIVO' 'URL' "$FIN"
  printf '%s%s%s\n' "$GRIS" '──────────────────────────────────────────────────────────' "$FIN"

  local encendidos=0
  for servicio in dev preview; do
    local puerto pid activo url ajeno
    puerto="$(puerto_de "$servicio")"
    url="http://localhost:$puerto/"

    if pid="$(pid_servicio "$servicio")"; then
      encendidos=$((encendidos + 1))
      activo="$(tiempo_activo "$pid")"
      if responde_http "$puerto"; then
        fila "$servicio" "$VERDE" 'en marcha' "$pid" "${activo:--}" "$url"
      else
        fila "$servicio" "$AMBAR" 'arrancando' "$pid" "${activo:--}" "$url"
      fi
    else
      ajeno="$(pid_en_puerto "$puerto" || true)"
      if [ -n "$ajeno" ]; then
        # Alguien ajeno al proyecto ocupa el puerto
        fila "$servicio" "$ROJO" 'ocupado' "$ajeno" '-' "${GRIS}puerto en uso por otro proceso${FIN}"
      else
        fila "$servicio" "$GRIS" 'parado' '-' '-' "${GRIS}$url${FIN}"
      fi
    fi
  done

  printf '\n'
  if [ -f "$RAIZ/dist/index.html" ]; then
    ok "Compilación disponible en dist/ ($(du -sh "$RAIZ/dist" 2>/dev/null | cut -f1 | tr -d ' '))"
  else
    info "${GRIS}Sin compilar (ejecuta: $0 compilar)${FIN}"
  fi
  [ "$encendidos" -gt 0 ] || info "${GRIS}Arranca con: $0 iniciar dev${FIN}"
}

logs() {
  local servicio='dev' seguir=0 arg
  for arg in "$@"; do
    case "$arg" in
      -s|--seguir|-f) seguir=1 ;;
      dev|preview) servicio="$arg" ;;
      *) error "Argumento no reconocido: $arg"; return 1 ;;
    esac
  done

  local log
  log="$(fichero_log "$servicio")"
  [ -f "$log" ] || { aviso "Todavía no hay log de '$servicio'."; return 0; }

  if [ "$seguir" -eq 1 ]; then
    info "${GRIS}Siguiendo $log (Ctrl+C para salir)${FIN}"
    tail -n 40 -f "$log"
  else
    tail -n 60 "$log"
  fi
}

compilar() {
  asegurar_dependencias
  info "${AZUL}▸${FIN} Compilando para producción…"
  (cd "$RAIZ" && npm run build)
  ok 'Compilado en dist/'
}

limpiar() {
  parar todos
  rm -rf "$RAIZ/dist" "$RAIZ/node_modules/.vite" "$DIR_EJEC"
  ok 'Borrados dist/, la caché de Vite y los ficheros de ejecución.'
}

ayuda() {
  cat <<AYUDA
${NEGRITA}Gestor de servicios · Sistema de Monge${FIN}

  ${NEGRITA}$0 <acción> [servicio]${FIN}

${NEGRITA}Acciones${FIN}
  iniciar [dev|preview]      Levanta el servidor (por omisión: dev)
  parar [dev|preview|todos]  Lo detiene (por omisión: todos)
  reiniciar [dev|preview]    Parar + iniciar
  estado                     Qué está en marcha, con PID, tiempo y URL
  logs [dev|preview] [-s]    Últimas líneas del log; -s para seguirlo en vivo
  compilar                   npm run build (genera dist/)
  limpiar                    Para todo y borra dist/, caché y .run/

${NEGRITA}Servicios${FIN}
  dev       $(descripcion_de dev) → puerto $PUERTO_DEV
  preview   $(descripcion_de preview) → puerto $PUERTO_PREVIEW

${NEGRITA}Atajos equivalentes con npm${FIN}
  npm start · npm stop · npm restart · npm run status · npm run logs

${NEGRITA}Ejemplos${FIN}
  $0 iniciar                 # arranca el servidor de desarrollo
  $0 estado
  $0 logs dev -s
  PUERTO_DEV=3000 $0 reiniciar dev
AYUDA
}

# ---------------------------------------------------------------------------
#  Punto de entrada
# ---------------------------------------------------------------------------
accion="${1:-ayuda}"
shift || true

case "$accion" in
  iniciar|start|arrancar|levantar) iniciar "$@" ;;
  parar|stop|detener)              parar "$@" ;;
  reiniciar|restart)               reiniciar "$@" ;;
  estado|status)                   estado ;;
  logs|log)                        logs "$@" ;;
  compilar|build)                  compilar ;;
  limpiar|clean)                   limpiar ;;
  ayuda|help|-h|--help)            ayuda ;;
  *) error "Acción desconocida: $accion"; printf '\n'; ayuda; exit 1 ;;
esac
