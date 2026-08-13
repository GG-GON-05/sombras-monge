# Sistema de Monge · Vistas y Sombras

Aplicación web educativa para practicar **proyecciones ortogonales** y **sombras**
(propias y arrojadas) sobre figuras hechas con cubos unitarios. Tiene dos modos,
cada uno con su enlace propio:

### 🔨 Taller — `#/taller`

El ejercicio directo: construyes y ves qué sale.

- Modelas la pieza en 3D haciendo clic sobre las caras de los cubos.
- La app genera automáticamente las **5 vistas** colocadas como en el examen.
- Al pulsar **Resolver sombras**, superpone las sombras en todas las vistas a la vez.

### 🎯 Reto — `#/reto`

El ejercicio al revés: la app genera una figura, te enseña **sólo sus vistas**, y
tú tienes que reconstruirla en 3D.

- Tres niveles, que mueven a la vez el número de cubos, si hay voladizos,
  cuántas vistas se dan (5 o sólo 3), si se dice el número de cubos, si puedes ir
  comparando tus propias vistas y si hay cronómetro.
- Cada reto tiene un número: **el mismo número da siempre la misma figura, en el
  mismo sitio**, así que se puede compartir por enlace y resolverlo cada uno por
  su lado.
- La figura cae en un **sitio cualquiera de la rejilla** (apoyada en el suelo,
  eso sí). Aquí no hay sombras que colocar, así que repartirlas da variedad y
  además obliga a leer en las vistas *dónde* está la pieza, que también es parte
  del ejercicio. Si aciertas la forma pero la pones en otro sitio, se te dice con
  un mensaje propio en vez de un «incorrecto» a secas.
- Marcador con retos resueltos, racha y mejor tiempo (guardado en el navegador).

**Pistas, graduadas y todas apagadas al empezar.** Cuidado con esto, porque es
fácil equivocarse: medido sobre 300 retos por nivel, la *zona posible* (la
envolvente máxima) coincide con la figura en el **100 %** de los fáciles, el 77 %
de los medios y el 28 % de los difíciles, y en el resto el 90-96 % de sus casillas
son figura. O sea que enseñarla es prácticamente dar la solución. De menos a más:

1. **Huella en el suelo** — pinta en el visor la silueta de la planta. No revela
   nada, porque la planta es una de las vistas dadas: sólo ahorra el trabajo de
   situar la pieza en la casilla correcta.
2. **Dame una vista más** — revela una de las vistas que el nivel esconde. Es la
   pista mejor calibrada: no dice nada de la solución, sólo da más enunciado. La
   corrección pasa a usar también esa vista.
3. **Zona posible** — la envolvente entera, avisando de lo que es.

## Instalación

```bash
npm install      # dependencias (Vue 3, Vite, Three.js)
```

## Gestión de servicios

Hay un gestor que levanta los servidores en segundo plano, sin dejar la terminal
ocupada, y que sabe pararlos, reiniciarlos y decirte qué está corriendo:

```bash
npm start            # levanta el servidor de desarrollo → http://localhost:5173
npm run status       # qué hay en marcha, con PID, tiempo activo y URL
npm run logs         # últimas líneas del log
npm restart          # reinicia
npm stop             # detiene todo
```

O directamente, con más opciones:

```bash
./scripts/servicios.sh iniciar [dev|preview]      # levantar
./scripts/servicios.sh parar [dev|preview|todos]  # detener
./scripts/servicios.sh reiniciar [dev|preview]
./scripts/servicios.sh estado
./scripts/servicios.sh logs dev -s                # -s = seguir el log en vivo
./scripts/servicios.sh compilar                   # genera dist/
./scripts/servicios.sh limpiar                    # para todo y borra dist/, caché y .run/
./scripts/servicios.sh ayuda
```

Servicios disponibles:

| Servicio | Qué es | Puerto |
| --- | --- | --- |
| `dev` | servidor de desarrollo de Vite, con recarga en caliente | 5173 |
| `preview` | sirve la versión ya compilada de `dist/` (compila sola si hace falta) | 4173 |

Los puertos se cambian con variables de entorno:

```bash
PUERTO_DEV=3000 ./scripts/servicios.sh reiniciar dev
PUERTO_PREVIEW=4000 ./scripts/servicios.sh iniciar preview
```

Los PID y los logs se guardan en `.run/` (ignorada por git). Si el puerto está
ocupado por un programa ajeno al proyecto, el gestor avisa en lugar de matarlo.

## Comandos sueltos de Vite

Si prefieres tener el servidor en primer plano:

```bash
npm run dev      # servidor de desarrollo (Ctrl+C para salir)
npm run build    # genera la carpeta dist/ lista para publicar
npm run preview  # ver la versión compilada en local
```

## Publicar en GitHub Pages

`vite.config.js` ya usa `base: './'`, así que el `dist/` funciona en cualquier
subcarpeta. Hay dos caminos:

1. **Automático**: el flujo de `.github/workflows/deploy.yml` compila y publica en
   cada `push` a `main`. Sólo hay que activar *Settings → Pages → Source: GitHub Actions*.
2. **Manual**: `npm run build` y subir el contenido de `dist/` a la rama `gh-pages`.

## Cómo se maneja

| Acción | Ratón | Tablet |
| --- | --- | --- |
| Girar la vista 3D | arrastrar | arrastrar un dedo |
| Zoom | rueda | pellizcar |
| Recentrar la cámara | botón *Encuadrar* | botón *Encuadrar* |
| Añadir un cubo | clic sobre una cara (nace pegado a ella) | modo **＋ Añadir** y tocar |
| Quitar un cubo | clic derecho sobre él | modo **− Borrar** y tocar |
| Empezar de cero | *Limpiar todo* y luego clic sobre el suelo | ídem, tocando |
| Ver las sombras | botón *Resolver sombras* | ídem |
| Guardar la lámina | botón *Descargar PNG* | ídem |

**También funciona con el dedo.** Debajo del visor hay dos botones, **＋ Añadir**
y **− Borrar**, que deciden qué hace un toque; hacen falta en tablet, porque ahí
no hay clic derecho. Con ratón se puede seguir borrando con el botón derecho sin
cambiar de modo, y el atajo se deja de anunciar en pantallas táctiles.

La acción se ejecuta **al soltar, y sólo si no has arrastrado**. Si no, girar la
cámara iría dejando cubos por el camino: con ratón se notaba poco, pero con el
dedo cada giro habría construido algo. Un segundo dedo (pellizco, giro con dos
dedos) anula el gesto, porque eso es manejar la cámara y no construir.

La barra de configuración de arriba va por bloques: **Figura** (elegir y cargar
ejemplos, limpiar), **Rejilla** (de 3×3×3 a 10×10×10), **Luz** (las cuatro
diagonales, indicando hacia dónde tira la sombra en la planta), **Sombras**
(resolverlas, aristas ocultas) y **Lámina** (*Lado a lado* o *3D arriba*, que
pone el visor arriba y la lámina debajo a todo el ancho, y descargar el PNG).

Las figuras de ejemplo se montan siempre en la esquina del **fondo a la
izquierda** (arriba a la izquierda en la planta), que es la que deja libre toda
la rejilla por delante para que la sombra se vea entera. Al cambiar el tamaño de
la rejilla la pieza se queda donde está respecto a ese fondo.

## Disposición de las vistas

```
                 ALZADO  (de frente)
 PERFIL DERECHO  PLANTA  PERFIL IZQUIERDO
                POSTERIOR (de atrás)
```

Es el **sistema europeo (primer diedro)**, desplegando la caja de planos
**alrededor de la planta**, que se queda quieta en el centro. Cada uno de los
otros cuatro planos gira sobre su **línea de tierra** (las cuatro líneas finas
que cruzan la lámina) hasta tumbarse sobre el papel.

Al girar, cada vista **arrastra sus ejes**. Eso es lo que hace que las líneas de
referencia salgan rectas y se pueda «tirar líneas» de una vista a otra:

| Vista | Eje horizontal | Eje vertical | Dónde cae su LT |
| --- | --- | --- | --- |
| Alzado | X | altura Z, hacia arriba | abajo |
| Planta | X | profundidad Y (frente abajo) | — es la central |
| Perfil derecho | altura Z, hacia la **izquierda** | profundidad Y | a su derecha |
| Perfil izquierdo | altura Z, hacia la **derecha** | profundidad Y | a su izquierda |
| Posterior | X | altura Z, hacia **abajo** | arriba |

- Alzado, planta y posterior comparten el eje X en horizontal → las referencias
  entre ellas son **verticales**.
- Los dos perfiles comparten con la planta el eje Y en vertical → las
  referencias entre planta y perfiles son **horizontales**.
- En los perfiles la altura queda **tumbada**, creciendo hacia afuera; y en la
  posterior la altura crece hacia abajo, porque ese plano ha girado del revés.

Todas las vistas comparten escala y origen, así que las correspondencias son
exactas.

En cada vista:

- **línea continua negra** → arista vista
- **línea discontinua gris** → arista oculta
- **relleno azulado** → sombra propia (las caras que se ven no reciben luz)
- **trama de 45°** → sombra arrojada (sólo en la planta)
- **líneas naranjas a 45°** → rayos de luz (sólo fuera de la planta)
- **líneas finas que cruzan toda la lámina** → las cuatro LT

## Cómo se resuelve la sombra arrojada

La sombra se calcula **una sola vez y en la planta**, que es donde de verdad se
posa. Y no se posa siempre en el suelo: cae sobre **la primera superficie que
encuentra**.

Para resolverlo se anota, casilla a casilla, a qué altura está su superficie
superior; se agrupan las casillas por nivel; y sobre cada nivel se proyectan
sólo los cubos que están a esa altura o por encima. De ahí salen solas las dos
reglas del examen:

- Una cara horizontal **nunca se ensombrece a sí misma**: los cubos que la
  forman quedan por debajo de su nivel y no cuentan como emisores.
- Un cubo **sí** arroja sombra sobre las caras superiores de los demás: si sobre
  una losa hay un cubo suelto, su sombra se dibuja encima de la losa.

En las otras cuatro vistas no se dibuja sombra, porque ahí quedaría flotando.
Se dibujan los **rayos de luz a 45°** que van desde las esquinas de la pieza
hasta su línea de tierra, con un punto donde la tocan. Ese punto es el que se
lleva con una referencia hasta la planta:

- alzado y posterior dan la coordenada **X** de la sombra → referencia vertical
- los dos perfiles dan la coordenada **Y** → referencia horizontal

Los tramos de rayo que caerían por dentro de la pieza no se dibujan, y ninguno
se sale del marco del diedro.

## Ejes y dirección de la luz

```
X → crece hacia la derecha
Y → crece hacia atrás   (Y = 0 es la cara delantera)
Z → crece hacia arriba  (Z = 0 es el suelo)
```

El vector de luz del selector apunta **hacia el foco**; la luz viaja en sentido
contrario.

Por omisión está puesta la del examen: **Superior · Izquierda · Detrás**,
vector `(-1, 1, 1)`. La luz viaja entonces hacia `(+1, -1, -1)`, es decir hacia
la derecha, hacia el frente y hacia abajo; en la planta la sombra sale **hacia la
derecha y hacia abajo**.

El selector **Luz** ofrece las cuatro diagonales, y cada opción indica entre
paréntesis hacia dónde manda la sombra en la planta, para poder compararlo de un
vistazo con la lámina.

## Cómo se corrige el modo reto

Aquí hay una trampa que condiciona todo el diseño: **las vistas no siempre tienen
una única solución**. Un cubo 2×2×2 macizo (8 cubos) y cuatro cubos colocados «en
diagonal» dan exactamente las **mismas tres siluetas**. Corrigiendo cubo a cubo se
rechazarían respuestas perfectamente válidas.

Por eso se corrige **por vistas, no por cubos**: la respuesta es correcta si las
vistas que genera tu figura son idénticas a las de la propuesta. Es el criterio
honesto (el enunciado real es «dibuja una figura que cumpla estas vistas») y
reutiliza tal cual el motor de proyecciones del modo taller. Detalles que importan:

- Nuestras vistas llevan **aristas ocultas**, no sólo siluetas, y eso distingue
  muchísimos casos que las siluetas por sí solas confunden.
- Si un nivel sólo da 3 vistas, se comparan **sólo esas 3**: comparar las 5
  rechazaría respuestas coherentes con lo que se ha visto.
- Si aciertas con una figura **distinta** de la propuesta, cuenta como acierto y se
  te avisa. Midiendo por fuerza bruta sobre 450 retos generados (enumerando todas
  las soluciones posibles dentro de la envolvente), eso pasa en **0 %** de los
  fáciles, **0,7 %** de los medios y en torno al **10 %** de los difíciles — que es justo donde
  cabe esperarlo, porque son los que dan sólo 3 vistas.
- Si la forma es correcta pero está colocada en otro sitio de la rejilla, se dice
  con un mensaje propio en vez de un «incorrecto» a secas.

### La envolvente máxima

```
permitido(x,y,z) = siluetaPlanta(x,y) ∧ siluetaAlzado(x,z) ∧ siluetaPerfil(y,z)
```

La intersección de las tres siluetas extruidas tiene dos propiedades que dan mucho
juego: **toda** solución válida está contenida en ella (así que un cubo puesto
fuera es un error demostrable, y se marca en rojo al momento), y ella misma es
siempre una solución válida y la más grande. Los retos fáciles se generan
coincidiendo con su propia envolvente, de modo que la respuesta natural es correcta.

## Estructura del código

```
src/
├─ App.vue                   armazón: cabecera, pestañas y ruta por hash
├─ modos/
│  ├─ ModoTaller.vue         construir y ver vistas y sombras
│  └─ ModoReto.vue           reconstruir la figura a partir de sus vistas
├─ componentes/
│  ├─ PanelControles.vue     barra de configuración del taller
│  ├─ Visor3D.vue            escena de Three.js e interacción con el ratón
│  └─ LienzoVistas.vue       las 5 vistas dibujadas en Canvas 2D
└─ logica/
   ├─ geometria.js           rejilla de cubos, ejemplos, caja envolvente
   ├─ vistas.js              definición de las vistas y cálculo de aristas
   ├─ sombras.js             sombra propia y sombra arrojada
   ├─ reto.js                generador con semilla, envolvente y corrección
   ├─ progreso.js            marcador en localStorage
   └─ ruta.js                rutas por hash (#/taller, #/reto?…)
```

Todo el código está comentado en español. Los ficheros de `src/logica/` son
JavaScript puro (sin Vue ni Three.js), así que se pueden leer y probar por
separado para entender la geometría.
