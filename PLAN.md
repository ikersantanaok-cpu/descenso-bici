# Plan del juego de descenso en bici (web)

## Visión y decisiones cerradas

Juego web de descenso en bici con 3 trails cortos, estilo Descenders, para jugar con amigos y batir tu propio tiempo. El pilar: repetir un trail de 90 segundos y mejorarlo. Lo que no ayude a eso, fuera.

| Tema | Decisión |
|---|---|
| Física | Arcade propia: la bici sigue una función de altura del suelo, sin motor de física para el terreno |
| Estilo visual | Low poly |
| Controles | Solo teclado |
| Cámara | Tercera persona, detrás del piloto |
| Trails | 3 fijos, de 1 a 2 min cada uno, ambientación de bikepark clásico |
| Caídas | Reinicio instantáneo |
| Extras | Tricks con puntos, fantasma del mejor tiempo, colores personalizables |
| Audio | Solo efectos de sonido |
| Publicación | Solo para ti y amigos (GitHub Pages o Netlify) |
| Desarrollo | Claude Code programa, tú diriges y pruebas |

## Stack y estructura del proyecto

TypeScript + Vite + Three.js para gráficos. La física del suelo es propia y Rapier queda como opción para más adelante. Sin framework de UI y sin backend: el HTML/CSS normal basta para menús y HUD, y los récords van en localStorage.

| Pieza | Para qué |
|---|---|
| Vite | Servidor de desarrollo y build estático |
| Three.js | Render 3D, cámara, luces, niebla |
| Rapier | Opcional, no se usa en la v1 |
| Howler.js o WebAudio | Efectos de sonido |
| Vitest | Pruebas de la lógica (spline, puntuación, fantasma) |

Estructura de carpetas propuesta:

```
src/
  main.ts            arranque, bucle de juego
  game/
    Game.ts          estados: menú, carrera, resultados
    Input.ts         teclado → acciones
    Bike.ts          movimiento de la bici sobre la función de altura
    params.ts        todos los parámetros de física en un solo sitio
    Tricks.ts        detección y puntuación de tricks
    CameraRig.ts     cámara de seguimiento
    Run.ts           cronómetro, checkpoints por progreso, reinicio
    Ghost.ts         grabación, interpolación y reproducción del fantasma
  world/
    TrailBuilder.ts  spline + datos → perfil de altura
    Ground.ts        rejilla de altura: height(x,z) y normal
    TerrainMesh.ts   malla continua por chunks
    Props.ts         árboles, rocas, vallas, banderas
  trails/
    flow.json  jumps.json  technical.json
  tools/
    validate-trails.ts   validador de geometría
  debug/
    DebugPanel.ts    parámetros y editor de saltos en vivo
  ui/
    Menu.ts  Hud.ts  Results.ts  Customize.ts
  audio/
    Sfx.ts
  save/
    Storage.ts       récords, fantasmas, colores
public/
  sfx/
```

Añadidos en el H1: `world/profiles.ts` (piezas de perfil: loma, rollers, table), `world/TestTrack.ts` (pista de pruebas) y `render/BikeModel.ts` (modelo de la bici).

Regla de oro para Claude Code: la lógica del juego (puntos, tiempos, spline) va separada del render, así se puede probar sin abrir el navegador.

## Física arcade de la bici

La bici no usa un motor de física para el suelo. El suelo es una función de altura y la bici es un punto con velocidad que se mueve sobre él. Una sola fuente de verdad evita tirones y que se atraviese el terreno.

Cómo funciona:

- **Suelo:** `height(x, z)` sale de una rejilla fina (0,25 a 0,5 m cerca del camino). La bici consulta la altura y la normal en su posición. No hay raycast ni colisión de malla para el suelo.
- **Cuerpo:** posición, velocidad y rumbo. La rotación del modelo 3D va aparte: se inclina con la normal del suelo, suavizada (lerp) para que no tiemble en bermas y rampas.
- **Gravedad y pendiente:** la aceleración es la gravedad proyectada sobre la pendiente. Sin pedaleo, es descenso puro.
- **Despegue (decidido en el H1):** la bici deja el suelo cuando v² × curvatura supera g × cos(pendiente) en una cresta, no en cualquier cambio de pendiente. Espacio suma un impulso extra al despegar.
- **Dirección:** la tecla sube de 0 a 100 % en unos 0,15 s y el giro máximo baja al subir la velocidad. Así el teclado digital se siente casi analógico.
- **Agarre en bermas (decidido en el H4):** el peralte tuerce el rumbo hacia el interior de la curva, ω = grip · g · tan(peralte) / v. Con grip 1, a la velocidad de diseño de la berma la curva se hace sola; más rápido hay que girar algo; más despacio la cierra. Por debajo de `bermMinSpeed` se apaga hacia 0. No hay derrape lateral en la v1.
- **Pump (Shift):** si mantienes Shift mientras el suelo baja bajo la bici (la bajada de un roller), se suma un impulso extra. Fuera de los rollers, Shift solo te agacha y reduce la resistencia al aire.
- **Salto (Espacio):** sale al pulsar, sin esperar a soltar. Tiene coyote time de 0,1 s (puedes saltar justo después de salir de la rampa) y buffer de 0,1 s (si pulsas un poco antes de tocar el suelo, salta al tocarlo).
- **Aire:** trayectoria balística. W y S controlan el cabeceo y A y D el giro sobre el eje vertical.
- **Aterrizaje:** se compara la inclinación del modelo (cabeceo y lateral) con la normal local del suelo y el rumbo con la dirección de avance. En el aire la bici se inclina sola de lado hacia el peralte de donde va a caer. Limpio, sucio o caída según los umbrales `landClean*` y `landCrash*`.
- **Árboles y rocas grandes:** círculos en el plano, con comprobación por distancia. Chocar por encima de cierta velocidad es caída. Por debajo, solo te frena.
- **Rapier:** queda fuera de la v1. Si más adelante hace falta física de objetos, se añade sin tocar el suelo.

Parámetros que tienen que ser editables desde un solo archivo, porque se van a retocar cientos de veces:

| Parámetro | Qué cambia |
|---|---|
| gravityScale | Qué tan rápido se acelera en bajada |
| maxSpeed | Tope de velocidad |
| turnRate | Qué tan cerrada es la curva |
| steerRamp | Tiempo que tarda la dirección en llegar al 100 % |
| grip | Cuánto sujeta el peralte de las bermas (0 = decorativo) |
| brakeForce | Potencia del freno |
| pumpForce | Impulso del pump en bajadas |
| coyoteTime y jumpBuffer | Margen de salto antes y después del suelo |
| airControl | Cuánto giras en el aire |
| landClean* / landCrash* | Umbrales de las zonas de aterrizaje (limpio, sucio, caída) por cabeceo, lateral y rumbo |
| jumpImpulse | Fuerza del salto |

Caerse tiene tres causas: aterrizar torcido, chocar a mucha velocidad contra un árbol o una roca grande, y salirte del trail por una zona de fuera de límites.

## Controles de teclado y tricks

Solo hay teclado, así que cada tecla vale para dos cosas según estés en el suelo o en el aire. La mano izquierda maneja la bici (WASD y Shift) y hace las poses (Z y X); la derecha hace las rotaciones (flechas). C queda reservada para las poses nuevas del H12.

| Tecla | En el suelo | En el aire |
|---|---|---|
| A / D | Girar | Girar la bici sobre el eje vertical. Mantenida hasta completar una vuelta es el giro 360° |
| W | Nada (en la v1 no hay pedaleo) | Cabeceo hacia delante |
| S | Frenar | Cabeceo hacia atrás |
| Espacio | Saltar, al pulsar | Nada |
| Shift | Agacharse. En la bajada de un roller, pump | Nada |
| Flecha izquierda / derecha | Nada | Whip (la bici se tumba hacia un lado) |
| Flecha arriba | Nada | Frontflip, mantenida |
| Flecha abajo | Nada | Backflip, mantenida |
| Z | Nada | Tabletop |
| X | Nada | No-hander (soltar el manillar) |
| C | Nada (reservada) | Nada (reservada para el H12) |
| R | Reinicio instantáneo | Reinicio instantáneo |
| Esc | Pausa | Pausa |

Sin pedaleo, la única forma de ganar velocidad es la trazada, las bermas y el pump. Así no se puede dejar W pulsada toda la bajada.

Reglas de tricks:

- Un trick necesita un tiempo mínimo en el aire para contar (por ejemplo 0,4 s para un whip).
- Whip, tabletop y no-hander se deshacen solos en 0,2 s al soltar la tecla (`trickOutTime`). Hay que soltarla antes de aterrizar: si tocas el suelo con el whip o el tabletop aún pulsado y la bici torcida al 50 % del máximo o más (`trickCrashFraction`), es caída. Si ya la habías soltado y queda algo, cuenta como error lateral y de rumbo y el aterrizaje es sucio. El no-hander no afecta al aterrizaje.
- El giro 360° cuenta cuando completas una vuelta entera y aterrizas con el rumbo a menos de 35° de la dirección de avance. Con media vuelta, es caída.
- Los puntos se suman enteros si aterrizas limpio, a la mitad si es sucio (`trickDirtyFactor`) y se pierden si te caes.
- Dos tricks distintos en el mismo salto dan combo (multiplicador x1,5). Tres, x2.
- Más altura y más tiempo en el aire multiplican los puntos del trick.

| Trick | Puntos base | Riesgo |
|---|---|---|
| Whip | 100 | Bajo |
| Tabletop | 150 | Medio |
| No-hander | 120 | Bajo |
| Giro 360° | 300 | Alto, necesita mucho aire |
| Backflip | 300 | Alto, solo con Espacio |
| Frontflip | 350 | Alto, solo con Espacio |

Cuando juegues, ajusta estos números. Son un punto de partida, no un diseño final.

## Cámara

Tercera persona, detrás y algo por encima del piloto, con suavizado para que no se sienta rígida.

- **Posición:** unos 4 m detrás y 1,8 m arriba, mirando un punto por delante de la bici (no a la bici).
- **Suavizado:** la cámara sigue con retraso (lerp o resorte amortiguado), más lento en altura que en lateral.
- **FOV dinámico:** sube de 70° a 90° con la velocidad. Es el truco más barato para dar sensación de rapidez.
- **En el aire:** la cámara no rota con la bici, para que los tricks no mareen. Se orienta con la dirección de avance.
- **Colisión con terreno:** la cámara consulta `height(x, z)` para no atravesar el suelo en cuestas y bermas (decidido en el H1: sin raycast, misma fuente de verdad que la física).
- **Sacudida leve** al aterrizar fuerte y con mucha velocidad.

## Cómo se generan los trails

Cada trail es un archivo JSON con una curva y datos encima. El juego lo convierte en **una sola función de altura** (el suelo) y una malla continua que se dibuja a partir de ella. Rampas, saltos, bermas y puentes forman parte del propio camino, no son piezas pegadas encima. Así no hay costuras ni dos sistemas de suelo peleando.

Pasos del generador (TrailBuilder):

1. Leer los puntos de control y crear una spline suave (Catmull-Rom). El eje Y de cada punto define la pendiente.
2. Muestrear la spline cada 0,25 m y calcular en cada muestra la dirección, el ancho y el peralte (que sale de las bermas).
3. Sumar al perfil de altura cada obstáculo (roller, table, double, step-down) como un cambio de altura a lo largo de t. Un gap es un foso en esa misma función.
4. Aplicar el peralte de cada berma al perfil lateral. El lado alto sale solo: el exterior de la curva.
5. Rellenar una rejilla de altura: de 0,25 a 0,5 m cerca del camino y de 2 m lejos. Las celdas del camino toman su altura del perfil y en los bordes se mezclan con el terreno natural (smoothstep).
6. Dibujar una malla continua desde esa rejilla, en chunks de 64 m con vértices compartidos en los bordes.
7. Colocar props (árboles, rocas, vallas) con InstancedMesh, fuera del camino y con margen libre en las zonas de aterrizaje.
8. El puente de madera también suma altura a la función. Las tablas son solo decoración encima.
9. Pasar el validador (ver abajo).

**Saltos definidos por distancia y velocidad.** No se ajusta el ángulo a mano. Se indica la velocidad de diseño y las distancias, y el generador calcula la altura y el ángulo del labio con la fórmula del tiro parabólico:

```
R = v² · sin(2θ) / g
```

En un salto con aterrizaje a otra altura se corrige con la diferencia de nivel. Si el salto sale corto, se cambia `designSpeed` en el JSON y el ángulo se recalcula.

Formato de datos propuesto:

```json
{
  "name": "Flow",
  "difficulty": 1,
  "theme": "forest",
  "controlPoints": [[0,0,0],[0,-4,40],[15,-9,80]],
  "width": [[0,3.0],[0.5,2.6],[1,3.0]],
  "obstacles": [
    {"t": 0.12, "type": "roller", "length": 16, "height": 0.8, "count": 3},
    {"t": 0.20, "type": "berm", "length": 30, "angle": 25},
    {"t": 0.31, "type": "table", "designSpeed": 11, "gap": 4, "landingLength": 9}
  ],
  "checkpoints": [0.33, 0.66],
  "outOfBounds": {"maxDistance": 8},
  "targetTimes": {"gold": 62, "silver": 70, "bronze": 80}
}
```

Los pares de `width` son [t, ancho] y se interpolan. El `t` de cada obstáculo es donde empieza. Las bermas son un obstáculo `{t, length, angle}`: no hay tabla de peralte aparte (decidido en el H3). Los rollers van en tramos casi llanos y miden unos 16 m. Todo lo demás del trail sale de este archivo.

**Camino por tramos (decidido en el H4).** En lugar de `controlPoints`, un trail puede traer `path`: punto y rumbo de salida y una lista de tramos, rectas `{len, grade}` y curvas `{turn, radius, grade, berm}` (`turn` en grados, + a la izquierda; `grade` es la bajada, 0,1 = 10 %; `berm` es el peralte en grados). El generador integra los tramos (las curvas entran y salen con 10 m de transición de curvatura y los cambios de pendiente se reparten en 15 m) y saca de ahí los puntos de control y una berma por cada curva con `berm`. Los radios quedan escritos tal cual, así que se aplica directamente la regla radio ≈ v² / (g · tan(peralte)). Tables, doubles y rollers siguen en `obstacles` con su `t`: si se cambia el largo de un tramo, los `t` de los saltos que vienen detrás se desplazan y hay que recolocarlos (el validador avisa si un salto queda en curva). `finish` es el `t` de la meta (por defecto 1).

**Obstáculos disponibles:** roller, table, double, step-down (drop), gap, curva peraltada (berma), raíces, rock garden, puente de madera, tramo estrecho. No hay wallride en la v1. Cada trail usa un subconjunto.

**Progreso y límites:** cada frame se proyecta la posición de la bici sobre la spline para obtener su t. Un checkpoint se cuenta cuando ese t supera el suyo, así que no hay planos que se puedan saltar por ir muy abierto o muy alto. Si te alejas más de `maxDistance` del camino, cuentas como fuera de límites y reinicias.

**Validador de trails (`npm run validate-trails`):** Claude Code no ve la geometría, así que se la comprueba un script. Revisa que:

- la altura es continua, sin saltos bruscos de más de 0,3 m entre celdas vecinas, salvo escalones declarados
- el ancho mínimo es de 1,8 m y la pendiente máxima está dentro de lo previsto
- no hay props en el camino ni en los 5 m posteriores a un aterrizaje
- cada salto, simulado a su velocidad de diseño, aterriza dentro del tramo de aterrizaje
- los checkpoints están en orden y cerca del camino

## Trail 1: Flow

El trail para aprender. Ancho, amable y rápido, con bermas y saltos suaves que se pueden rodar sin miedo. Aquí el jugador entiende que la velocidad viene de las bermas y de bombear en los rollers.

| Dato | Valor |
|---|---|
| Duración objetivo | 60 a 90 s (la bici del validador, sin frenar y sin pump, tarda ~73 s hasta la meta) |
| Longitud | 834 m hasta la meta, más 40 m de frenada (`src/trails/flow.json`) |
| Desnivel | 78 m de bajada (pendiente media ~9 %, velocidad de crucero 40-50 km/h) |
| Ancho del camino | 3,5 m |
| Ambientación | Bosque de pinos, luz de tarde, niebla suave; vallas de madera por fuera de las bermas, carteles antes de saltos y bermas, arco de salida y de meta |
| Paleta | Tierra marrón, hierba verde, troncos, cielo naranja claro |
| Checkpoints | t = 0,342 (recta tras los rollers) y t = 0,693 (recta antes de la berma de 180°) |
| Medallas | Oro 70 s, plata 78 s, bronce 88 s (provisionales: ajustar cuando Iker lo juegue) |

Recorrido (lo que hay en `flow.json`; las velocidades de diseño salen de v² = g · R · tan(peralte)):

| Tramo (m) | Qué hay | Qué enseña |
|---|---|---|
| 0 a 35 | Arco de salida, drop-in de 20 m al 22 % y recta al 13 % | Acelerar y soltar la bici |
| 35 a 135 | Dos bermas suaves y largas: izquierda 45° (R 38 m, 22°) y derecha 50° (R 34 m, 24°), arcos de 30 m | Inclinar y mantener velocidad en curva |
| 135 a 216 | S de dos bermas marcadas en sentidos contrarios (75°, R 22 m, 35°), la segunda sale directa a los rollers | Encadenar bermas |
| 216 a 278 | Tres rollers de 0,8 × 16 m en un tramo al 3 % | Pump con Shift |
| 278 a 353 | Recta al 12 % y primer table (1,26 m, hueco 8,5 m) | Saltar y aterrizar |
| 353 a 435 | Berma alta de 100° (R 18 m, 40°) que sale directa a un double (1,2 m, hueco 8,5 m) | La salida de la berma da la velocidad del salto |
| 435 a 556 | Berma suave de 45° (R 40 m, 20°) y dos tables de 1,57 m seguidos (hueco 10 m) | Zona de trucos |
| 556 a 697 | Berma suave de 50° (R 36 m, 25°), recta y berma grande de 180° (R 19 m, 42°) | Frenar justo antes, soltar a la salida |
| 697 a 770 | Table de 1,2 m a la salida de la de 180° y berma suave de 40° (R 40 m, 22°) | Ritmo |
| 770 a 876 | Salto final (1,31 m) con la meta al final del aterrizaje y 40 m de frenada al 3 % | Aterrizaje limpio en la línea de meta |

Reglas de diseño de este trail:

- Ningún obstáculo mata al jugador si lo rueda despacio. Los saltos tienen siempre aterrizaje largo.
- Sin rocas ni raíces que desvíen. El único riesgo es salirse de la berma por ir demasiado rápido.
- Los tables se pueden rodar sin saltar, perdiendo un poco de tiempo. El double tiene foso, pero solo hasta el 60 % de la altura: si te quedas corto caes en él y subes la cara del aterrizaje rodando (desde 6 m/s pasa sin caída). Por debajo de ~4 m/s la bici se queda parada en la subida de cualquier labio, porque la física no deja rodar hacia atrás: toca R.
- Sin step-down en esta versión: el salto final sobre la meta hace ese papel.

## Trail 2: Jumps

El trail de aire y tricks. Una línea de saltos más grandes con estructuras de madera, pensada para ganar puntos en el aire y no solo para ir rápido.

| Dato | Valor |
|---|---|
| Duración objetivo | 75 a 90 s |
| Longitud | unos 1.000 m |
| Desnivel | unos 140 m de bajada (pendiente media ~14%) |
| Ancho del camino | 2,6 a 3,2 m |
| Ambientación | Ladera abierta de bikepark, día soleado, cielo azul, estructuras de madera |
| Paleta | Tierra clara, hierba amarillenta, madera clara, banderines de colores |
| Checkpoints | t = 0,25, t = 0,50 y t = 0,75 |
| Medallas | Oro 78 s, plata 88 s, bronce 100 s |

Recorrido por tramos:

| Tramo (t) | Qué hay | Qué enseña |
|---|---|---|
| 0,00 a 0,08 | Salida con rampa de madera y primer drop de 2 m | Aterrizar en pendiente |
| 0,08 a 0,28 | Línea de 5 tables progresivos (de 1,5 m a 2,5 m) | Ritmo de saltos y primeros tricks |
| 0,28 a 0,38 | Curva peraltada larga con salida en rampa | Cargar velocidad antes del double |
| 0,38 a 0,50 | Double de 7 m con aterrizaje largo | Primer salto que exige velocidad |
| 0,50 a 0,62 | Berma alta de madera y transferencia a otra línea | Cambiar de línea en marcha |
| 0,62 a 0,78 | Tres rollers rápidos y una berma cerrada | Recuperar velocidad |
| 0,78 a 0,92 | Step-down de 3 m y gap de 8 m sobre un hueco | Salto más grande, máximo de puntos por trick |
| 0,92 a 1,00 | Rampa final tipo kicker sobre la meta | Trick final con multiplicador |

Reglas de diseño de este trail:

- Cada salto grande tiene una **línea fácil** al lado (rodar) que cuesta 1 o 2 s extra. Así el jugador elige entre tiempo seguro y puntos. (Pendiente para el H7: con 2,6 a 3,2 m de ancho y una sola spline no cabe; habrá que ensanchar esos tramos o permitir obstáculos que ocupen solo parte del ancho.)
- Los aterrizajes son más cortos que en Flow, así quedarse corto duele.
- Dos o tres zonas de tricks marcadas visualmente con banderines, para que el jugador sepa dónde hay aire de sobra.

## Trail 3: Technical

El trail difícil. Pendiente fuerte, camino estrecho, raíces y rocas. Aquí se gana con línea y control del freno, no con velocidad pura.

| Dato | Valor |
|---|---|
| Duración objetivo | 95 a 110 s |
| Longitud | unos 850 m |
| Desnivel | unos 170 m de bajada (pendiente media ~20%) |
| Ancho del camino | de 3 m a 1,8 m en el tramo más estrecho |
| Ambientación | Alta montaña, roca gris, niebla baja, luz de atardecer |
| Paleta | Gris pizarra, verde apagado, naranja del cielo, hielo en las sombras |
| Checkpoints | t = 0,20, t = 0,45, t = 0,70 y t = 0,88 |
| Medallas | Oro 98 s, plata 110 s, bronce 125 s |

Recorrido por tramos:

| Tramo (t) | Qué hay | Qué enseña |
|---|---|---|
| 0,00 a 0,12 | Salida empinada con curva cerrada a derecha | Frenar antes de la curva |
| 0,12 a 0,30 | Raíces cruzadas y escalón de roca de 0,6 m | Las raíces frenan, no tumban |
| 0,30 a 0,45 | Tramo estrecho entre rocas (1,8 m) con curva en horquilla | Precisión, sin margen de error |
| 0,45 a 0,60 | Rock garden: rocas pequeñas que reducen velocidad y alguna grande que tumba | Elegir línea entre las rocas |
| 0,60 a 0,72 | Puente de madera estrecho con bajada brusca al final | Entrar recto y a poca velocidad |
| 0,72 a 0,85 | Drop de 2,5 m con aterrizaje corto en pendiente | Saltar con control, no con velocidad |
| 0,85 a 1,00 | Tres curvas cerradas seguidas en ladera y recta de meta | Ritmo de frenos hasta el final |

Reglas de diseño de este trail:

- Las rocas pequeñas y las raíces **ralentizan** (más rugosidad). Solo las rocas grandes y los árboles derriban. Si todo tumba, el trail se vuelve frustrante.
- Siempre hay una línea limpia, aunque sea estrecha, para que el trail se pueda dominar.
- La pendiente alta hace que la velocidad suba mucho, así que el freno es el protagonista.
- Los tricks casi no tienen sitio aquí: solo el drop y un salto corto lo permiten.

## Run: cronómetro, checkpoints, reinicio, puntos y fantasma

Una run empieza al cruzar la puerta de salida y termina al cruzar la meta. Cada trail guarda dos récords separados: **mejor tiempo** y **mejor puntuación de tricks**. Así el que quiere ir rápido y el que quiere hacer tricks no se pisan.

Estados de una run:

1. Esperando en la puerta (cuenta atrás de 3 s).
2. Corriendo: cronómetro activo, puntos sumando.
3. Caída: la bici vuelve al último checkpoint. El cronómetro no se para, así que la penalización es el tiempo que pierdes.
4. Meta: pantalla de resultados con tiempo, puntos, medalla y comparación con el fantasma.

Reinicio instantáneo:

- **R** (pulsar): volver al último checkpoint sin esperar y con una velocidad inicial baja, para que no salgas disparado.
- **R** (mantener 0,5 s): reiniciar la run entera desde la puerta.
- Todo reinicio tarda menos de 0,3 s, con un fundido muy corto. La rapidez es lo que hace que quieras volver a intentarlo.

**Checkpoints:** se cuentan por progreso. Cada frame se calcula en qué punto de la spline (t) está la bici, y un checkpoint vale cuando ese t supera el suyo. No hay planos físicos, así que no se pueden saltar por ir muy abierto o muy alto. Cada uno muestra un texto breve con la diferencia contra tu mejor tiempo (+0,4 s en rojo, -0,3 s en verde).

Puntuación:

- Los puntos vienen solo de tricks aterrizados limpios (ver tabla de tricks).
- Un combo de tricks se mantiene mientras no toques el suelo y se cobra al aterrizar.
- Caerse pierde los puntos del salto actual, no los anteriores.
- Medalla del trail: oro, plata o bronce según el tiempo objetivo del JSON.

Fantasma del mejor tiempo:

- Se graba la posición y la rotación de la bici 20 veces por segundo durante la run.
- Al reproducirlo se interpola entre muestras (lerp de posición y slerp de rotación). A 20 m/s hay una muestra cada metro, así que sin interpolar iría a tirones mientras tú juegas a 60 fps.
- Cada reaparición tras una caída se marca en la grabación como teletransporte: el fantasma salta ahí sin interpolar, con un parpadeo breve.
- Al terminar, si es tu mejor tiempo, se guarda en localStorage. Una run de 110 s son unas 2.200 muestras, menos de 100 KB.
- Se reproduce tal cual (no repitiendo teclas), así no hace falta que la física sea determinista.
- Se dibuja como una bici semitransparente de color distinto, sin colisión con el jugador.
- Un reinicio desde la puerta empieza una grabación nueva y no borra el fantasma guardado.

## Personalización, audio y menús

Personalización (solo colores):

- 4 zonas coloreables: cuadro de la bici, horquilla y ruedas, casco y ropa.
- Cada zona elige entre unos 12 colores de una paleta fija y un selector libre de color.
- Se aplica cambiando el color del material en Three.js, sin texturas nuevas, así que casi no cuesta rendimiento.
- Se guarda en localStorage y se ve en el menú en una vista giratoria de la bici.

Audio (solo efectos):

| Sonido | Cuándo suena |
|---|---|
| Rodadura sobre tierra | Siempre en el suelo, tono y volumen suben con la velocidad |
| Viento | Sube con la velocidad, más fuerte en el aire |
| Freno chirriando | Al frenar a velocidad alta |
| Aterrizaje | Golpe suave o fuerte según la caída |
| Caída | Golpe seco y raspar al derrapar |
| Madera | Al pasar por puentes y rampas de madera |
| Checkpoint y meta | Pitido corto y otro más largo |
| Cuenta atrás | Tres pitidos y uno más alto al salir |

Los audios se cargan después de la primera pulsación (los navegadores bloquean el sonido antes). Los sonidos se buscan libres de derechos (por ejemplo en freesound.org con licencia CC0) o se sintetizan con WebAudio.

Pantallas:

| Pantalla | Contenido |
|---|---|
| Menú principal | Jugar, personalizar, controles |
| Selección de trail | 3 tarjetas con dificultad, mejor tiempo, mejor puntuación y medalla |
| Personalizar | Vista giratoria de la bici y selector de colores |
| HUD en carrera | Cronómetro, velocidad, puntos del combo, diferencia con el fantasma, indicador de checkpoint |
| Pausa | Reanudar, reiniciar, salir al menú, volumen |
| Resultados | Tiempo, puntos, medalla, diferencia con el fantasma, botones de repetir o siguiente trail |

El HUD es HTML encima del canvas, sin librerías. El trail 2 y el 3 empiezan bloqueados hasta sacar al menos bronce en el anterior (opcional, se puede quitar si no mola).

## Rendimiento y publicación

**Objetivo:** 60 fps en un portátil normal con gráfica integrada, y no menos de 30 fps en el peor tramo.

| Técnica | Para qué |
|---|---|
| Low poly con colores planos | Pocas texturas y pocos polígonos |
| InstancedMesh para árboles y rocas | Miles de props en un solo draw call |
| Terreno por chunks de 64x64 m | Solo se dibujan los cercanos a la bici |
| Niebla (fog) | Esconde el pop-in y permite recortar la distancia de dibujado |
| Sombras solo de la bici y el suelo cercano | Las sombras son lo más caro |
| Paso de física fijo a 60 Hz con interpolación | Movimiento fluido aunque baje el framerate |
| Pixel ratio máximo de 1,5 | Evita renderizar a resolución 4K sin necesidad |
| Cargar el trail seleccionado, no los tres | Menos memoria |

Presupuesto aproximado por escena: menos de 150 draw calls y menos de 400.000 triángulos visibles.

Publicación:

- Build estático con `vite build`, que da una carpeta `dist/`.
- Subir a GitHub Pages (gratis, con un repositorio) o a Netlify (arrastrar la carpeta). Cualquiera de los dos da un enlace para pasar a tus amigos.
- Comprobar que la ruta `base` de Vite es la correcta en el hosting. GitHub Pages sirve el juego desde una subcarpeta y, si no se configura, no cargan los archivos. (Resuelto en el H0 con `base: './'`.)
- Probar en Chrome, Firefox y Safari. En Safari el audio y el WASM dan más problemas.

## Estado actual y siguiente paso

- H0, H1, H2 y H3: hechos (H2 y H3 validados por Iker).
- H4: hecho y validado por Iker, fusionado en `main`. Trail 1 Flow, dificultad fácil; tiempos de medalla 70 / 78 / 88 s, aún provisionales.
- Pulido visual (piezas 4, 5 y 6: luz y color, sensación de velocidad, relieve): hecho, fusionado en `main` y publicado. Al fusionarlo el despliegue falló en `npm test` porque el runner de GitHub es más lento al generar el Flow con relieve: se subió el tiempo máximo de los tests (30 s) y el test de "rejilla en menos de 3 s" admite 15 s cuando corre en CI.
- H5 (fantasma y récords): hecho y validado por Iker, fusionado en `main` y publicado. Pieza A: fantasma (`src/game/Ghost.ts`) y récords en localStorage (`src/save/Storage.ts`); pieza B: fantasma en pantalla, diferencia en checkpoints, pantalla de resultados con récords y grupo Fantasma y sección Récords en F1.
- H6 (trucos y puntos): hecho en la rama `h6-tricks` (3 piezas), pendiente de que Iker lo pruebe.
  - Pieza A, puntuación del plan: hecha. Puntos base por truco (whip 100, tabletop 150, no-hander 120, 360 300), tiempo mínimo de aire por truco, multiplicador por tiempo de aire y combos (×1,5 con 2, ×2 con 3), cobrados al aterrizar (limpio todo, sucio × trickDirtyFactor, caída pierde el salto). Sustituye a los puntos por segundo mantenido.
  - Pieza B, giro 360°: hecha. Con A/D en el aire, a los dos lados, combinable con los otros trucos. Necesita ~1,28 s de aire: en el Flow solo sale saltando con Espacio (1,72-1,80 s de aire); sin Espacio (1,0-1,1 s) no da tiempo. `airYawRate` no se ha tocado.
  - Pieza C, HUD y resultados: hecha. Abajo en el centro, en el aire, el truco o el combo ("Whip + Tabletop x1,5") y los puntos del salto; al aterrizar, los puntos cobrados en verde, a medias en amarillo (sucio) o perdidos en rojo (caída) durante `trickTextTime` s. Total de la run bajo el cronómetro ("1.250 pts"). Resultados y récord de puntos usan el total nuevo.
- Corrección del H6 (rama `h6-tricks`), tras la primera prueba de Iker:
  - Pieza A, el 360 no puntuaba: hecha. A/D pulsada al despegar ya no se bloquea hasta soltarla; empieza a girar tras `airHeldYawDelay` (0,15 s). W/S siguen bloqueadas.
  - Pieza B0, reasignación de controles: hecha. Tabletop en Z, no-hander en X, C reservada; ↑ / ↓ quedan para los flips (pieza B). Ayuda en pantalla actualizada.
  - Pieza B, frontflip y backflip: hecha. Solo salen saltando con Espacio. Parámetros en F1 (flipRate, flipLevelOff, flipLevelRate, flipAssistAngle, backflipBase, frontflipBase, flipMinAir).
  - Pieza C, hitos nuevos: hecha. Añadidos Flow v2 (antes del H7), H12 (personaje y bici) y Futuro; controles reasignables en el H9.
  - Pieza D, referencias: hecha. `REFERENCIAS.md` con notas de texto (bici de descenso, postura del piloto y poses, diseño de flow trails) para el Flow v2 y el H12; las imágenes se miraron en `referencias/tmp/` (fuera de git) y se borraron.
- Flow v2, H7 a H12: sin empezar.

Siguiente paso: que Iker pruebe el H6 en la rama `h6-tricks` (trucos y combos en los tables del Flow, un 360 saltando con Espacio, aterrizajes limpio, sucio y caída, total bajo el cronómetro y en los resultados) y ajuste en F1 el grupo Trucos. Con su visto bueno, fusionar en `main` y seguir con el H7.

## Hitos como checklist

Cada hito termina con algo que se puede jugar y probar. No se pasa al siguiente hasta que el criterio de "listo cuando" se cumple.

### H0. Preparación ✅ hecho
- [x] Repositorio con Vite + TypeScript + Three.js funcionando
- [x] `CLAUDE.md` en la raíz con las reglas del proyecto
- [x] Despliegue en GitHub Pages con GitHub Actions (tests + build + deploy en cada push a main)

Listo cuando: abres el enlace público y ves un cubo girando. Cumplido: https://ikersantanaok-cpu.github.io/descenso-bici/ carga la pista de pruebas con la bici.

### H1. Bici rodando ✅ hecho
- [x] Escena con suelo, rampa y luz
- [x] Bici como punto con velocidad sobre una función de altura, con modelo simple encima
- [x] Lectura de teclado en `Input.ts`

Listo cuando: la bici baja una rampa y reacciona a A, D y S. Cumplido, y además despegue físico en crestas y salto con Espacio, con tests.

### H2. Manejo y cámara (el hito clave) ✅ hecho
- [x] Giro suavizado, freno, pump con Shift y salto al pulsar con coyote time (y buffer de 0,1 s)
- [x] Alineación del modelo con la normal del suelo, suavizada
- [x] Control en el aire y aterrizaje en 3 zonas: limpio, sucio y caída (caída = vuelta al último checkpoint desde el H4)
- [x] Cámara de seguimiento con FOV dinámico (70° → 90°) y sacudida al aterrizar fuerte
- [x] Panel de depuración (F1) con los parámetros de física, cámara y render editables en vivo
- [x] Los rollers de Flow se pueden rodar sin despegar a velocidad normal
- [x] El juego se pausa solo al perder el foco (`blur` y `visibilitychange`) y se sueltan todas las teclas; R también las suelta

Decisión sobre los rollers (H2): se queda la regla de despegue y se cambia la forma. Un roller de coseno de altura A y longitud L despega a partir de v ≈ (L / 2π) · √(2g / A); con 0,8 m × 16 m eso son unos 12,6 m/s (45 km/h) en la cresta. Van en un tramo casi llano (3 %), donde sin pump frenan y con pump (Shift en la bajada) aceleran: en la pista de pruebas, de 37 a 42 km/h sin despegar. Entrando a 54 km/h sí despegan. **Para el JSON de Flow (H3/H4): rollers de unos 16 m, no de 6 m.**

Decisión sobre el auto-nivelado en el aire (H2): sin W/S la bici sigue la trayectoria al principio del vuelo y pasa a la pendiente del punto donde va a aterrizar (predicho siguiendo la parábola) según se acerca. Alinearla solo con la velocidad la dejaba de morro: hasta -20° de error con Espacio en el labio; ahora 0 a 2° en vuelos largos.

Ajuste tras la primera prueba (H2): las teclas W/S/A/D que ya estaban pulsadas al despegar no actúan en el aire hasta soltarlas (venir con W te ponía de morro; despegar girando te hacía girar en el aire y caer por rumbo). Además, sin A/D el rumbo se endereza solo hacia la trayectoria si va torcido menos de 45° (`airYawAutoLevel`, `airYawAssistAngle`); una media vuelta sigue siendo caída. Piloto y bici más detallados, fusionados por material (~9 draw calls).

Decisión sobre los aterrizajes (H2, cierre): al tocar suelo se miden tres errores, cabeceo (bici frente a la pendiente), lateral (frente a la inclinación del suelo hacia el lado) y rumbo (bici frente a su velocidad horizontal). Limpio hasta 30° de cabeceo, 30° lateral y 35° de rumbo. Sucio entre eso y la caída: pierdes hasta un 40 % de velocidad en proporción al error y la bici derrapa hasta alinearse con la velocidad en 0,3 s, sin reinicio. Caída solo con más de 110° de rumbo (de espaldas) o más de 70° de cabeceo o lateral. Un 90° es sucio. Sustituye a `crashAngle` (35°). El validador cuenta los aterrizajes sucios como fallo: un trail tiene que poder rodarse limpio a su velocidad de diseño.

Decisión sobre la sensación en el aire (H2, cierre): A/D en el aire controlan una velocidad de giro con rampa de entrada (`airYawRampIn`, 0,25 s), tope (`airYawRate`, 5 rad/s) y amortiguación al soltar (`airYawDamping`, 10/s). Siguen las teclas bloqueadas desde el despegue y el auto-nivelado. El piloto se encoge al despegar y se estira 0,25 s antes de tocar suelo (solo visual, sección Render del panel).

Pulido antes del H4: en el suelo la bici se inclina en cuanto pulsas A/D, en proporción a la entrada y a la velocidad (`leanFromSteer`, `leanFullSpeed`), y la rueda delantera, la horquilla y el manillar giran sobre el eje de la pipa (`frontWheelSteerAngle`). Solo visual: la física de giro no cambia. Y tocar suelo con el whip o el tabletop aún pulsado a medio hacer o más (`trickCrashFraction`, 50 %) vuelve a ser caída.

Pendiente para el H4 (visto al cerrar el H2), resuelto en la pieza 1 del H4: en el aire la bici no se inclinaba de lado, así que aterrizar en una berma muy peraltada (más de 30°) era sucio por lateral. Ahora se inclina sola hacia el peralte del punto de aterrizaje.

Listo cuando: 10 minutos jugando en una pista de pruebas se sienten bien y nadie se queja del control.

### H3. Generador de trails ✅ hecho
- [x] Spline desde JSON con ancho y peralte (bermas como obstáculo `{t, length, angle}`)
- [x] Rejilla de altura fina como única fuente de suelo, y malla por chunks dibujada desde ella
- [x] Obstáculos roller, table y berma, con saltos calculados desde distancia y velocidad
- [x] Validador `npm run validate-trails` (`src/tools/`): continuidad, ancho, pendientes, rollers, tables simulados con la Bike en 8 fases y con/sin Espacio, bermas a su velocidad de diseño y recorrido completo
- [x] Editor de saltos en vivo en el panel de depuración (F1, sección "Saltos"), con exportar a JSON y botón "Probar" que pone la bici en el labio a su designSpeed

Decisión sobre los tables (H3): `designSpeed` es la velocidad al pie del labio, sin pulsar Espacio. El labio es un arco de radio v²/(1,5·g) más 0,6 m rectos, y el canto es un arco convexo de 3 m de radio. Con un canto vivo la bici despegaba con hasta 6° menos de lo calculado, porque mide la pendiente en ±0,25 m. Con 3 m pierde de 0,6 a 2,3°, y por debajo de ~5 m/s en el canto el table se rueda sin despegar. El ángulo sale primero de la fórmula del tiro parabólico (contra el perfil real, con la diferencia de nivel) y se afina simulando la Bike, que sale 1 o 2° por encima. Se elige el ángulo más bajo que llega al punto ideal (40 % de la bajada). Si con Espacio no cabe, la zona de aterrizaje se alarga. Con huecos de 4 m a 11-12 m/s los labios salen de 0,5 a 0,65 m: para tables de 1,2 m como los del Flow hace falta más hueco (con 8 m a 12 m/s sale 1,4 m).

Decisión sobre el suelo (H3): rejilla gruesa de 2 m para todo el terreno y teselas finas de 16 × 16 m con celdas de 0,25 m donde pasa el camino. Los bordes de las teselas quedan en terreno natural, donde la fina interpola la gruesa, así que casan sin escalones. La malla va en chunks de 64 m: a 0,5 m si tienen teselas finas y a 2 m si no. En la frontera entre resoluciones el terreno es lineal entre nodos gruesos, así que no hay grietas. El trail de prueba (`src/trails/test.json`, 373 m) tarda ~1,9 s en generarse, con 32 chunks y ~276 000 triángulos de terreno. Si el Flow sale lento, en el H4 se puede quitar el color por cara o indexar la malla.

Decisión sobre el validador (H3): la velocidad de diseño de una berma es la del peralte ideal en su curva más cerrada, v² = g·R·tan(ángulo). El validador lleva la Bike por el eje a esa velocidad (frenando si se pasa) y comprueba que no se sale del ancho. En el trail de prueba las dos bermas (22°, radio ~17 m, 8,1 m/s) pasan.

Pendiente para el H4 (visto en el validador del H3):
- ~~La física de la bici no usa el peralte~~ Resuelto en la pieza 1 del H4 (ver abajo).
- En curvas muy cerradas (radio de pocos metros) con un peralte fuerte que entra en 2-3 m, el validador detecta escalones de más de 0,3 m en el exterior de la entrada. La curva de 180° del Flow necesita un radio amplio y una entrada de peralte larga.
- Un table que la bici no puede saltar a su designSpeed (por ejemplo, 30 m de hueco a 6 m/s) no se da por bueno aunque la bici aterrice en la zona rodando: tiene que despegar a menos de 1,5 m del canto.

Listo cuando: un JSON de prueba genera un trail jugable de principio a fin.

### H4. Trail 1 completo ✅ hecho (validado por Iker): Flow, dificultad fácil; medallas 70 / 78 / 88 s, provisionales
- [x] Pieza 1: bermas que sujetan (física, panel F1 y validador)
- [x] Pieza 2: tramos del trail Flow construidos (`src/trails/flow.json`, camino por tramos)
- [x] Árboles, vallas, carteles, salida y meta con InstancedMesh
- [x] Pieza 3: cronómetro, checkpoints por progreso, fuera de límites y meta con medalla (`src/game/Race.ts`)
- [x] Reinicio con R (pulsar: último checkpoint; mantener 0,5 s: carrera entera), reaparición rodando

Decisión sobre la carrera (H4, pieza 3): la bici espera parada en la línea de salida (sin física) hasta W o Espacio, y entonces sale a `startSpeed` (4 m/s) y arranca el cronómetro; no es pedaleo, es el empujón de salida, y W sigue sin acelerar en carrera. No hay cuenta atrás de 3 s todavía (llega con los menús). Al reaparecer (caída a los `crashRespawnDelay` 0,25 s, fuera de pista al instante o R) la bici sale ya rodando a `respawnSpeed` (8 m/s), orientada con el camino, en el último checkpoint o en la salida si no has pasado ninguno, con el cronómetro corriendo; las teclas que mantienes siguen contando. Mantener R `resetHoldTime` (0,5 s) reinicia la carrera y sale ya desde la línea. El tiempo de checkpoints y meta se interpola dentro del paso de física. Tras la meta la bici frena sola y sale la pantalla de resultado (tiempo, medalla y tiempos objetivo; Enter, R o el botón repiten). Probar un salto desde el editor F1 pasa a modo práctica (sin cronómetro) hasta mantener R. Para que cueste menos arrancar, los primeros 20 m del Flow bajan al 22 % (drop-in): de 4 m/s a 30 km/h en ~2,4 s, en vez de 4,5 s; el resto del perfil no cambia.

Decisión sobre las bermas (H4, pieza 1): el peralte suma al rumbo ω = grip · g · tan(θ) / v hacia el lado bajo, con θ la inclinación del suelo hacia el lado de la bici menos `bermMinBank` (2°, para que baches y bordes no tuerzan) y v como mínimo `bermMinSpeed` (5 m/s; por debajo se apaga en proporción a la velocidad). Es el giro de una curva peraltada ideal, así que con grip 1 y a la velocidad de diseño (v² = g·R·tan θ) la berma lleva la bici sola. No cambia la velocidad: una berma solo frena si te subes por la pared exterior. Fuera del camino también actúa en las laderas (empuja hacia abajo, que suele ser hacia el camino). En el aire la bici sale inclinada como el suelo del despegue y pasa a la del punto de aterrizaje (`airRollAutoLevel`, 4/s), igual que el cabeceo; el modelo se ve inclinado. El aterrizaje mide cabeceo y lateral contra la normal local (orientación del suelo en el rumbo de la bici menos la del cuerpo). En el validador, con la dirección al 50 % y entrando a 1,5× el diseño, las bermas del trail de prueba se salen por el exterior con grip 0 y pasan con grip 1 (aguantan hasta ~14 m/s); también se exige salir al menos al 95 % de la velocidad de rodar recto con la misma bajada.

Decisión sobre la pista Flow (H4, pieza 2): se describe con `path` (ver "Camino por tramos") y la berma de cada curva sale de su radio y peralte. Todas las bermas tienen una velocidad de diseño de 12 a 13 m/s, la de crucero del trail. Los saltos se definen con designSpeed 13-13,5 m/s al pie del labio (unos 12 m/s en el canto): con 12 m/s y 8 m de hueco el salto queda al límite de alcance y el generador sube el labio por encima de 1,8 m; con 13 m/s y 8,5 m sale 1,2 m. Nuevo obstáculo `double` (table con foso del 60 %). El terreno natural entre dos tramos cercanos a distinta altura (la horquilla de 180°) formaba una pared de 53°: ahora la altura natural se promedia con peso 1/(d² + 64)^1,5 y la ladera queda continua. La pista se carga por defecto; `?pista=h3` carga el trail de prueba del H3 y `?pista=pruebas` la pista de física. Generar el Flow tarda ~1,9 s en Node, así que hay una pantalla de carga sencilla. Props: 2 draw calls los árboles y 7 las vallas, carteles y arcos; en el peor punto hay 36 chunks de terreno a la vista (~535 000 triángulos antes de quitar los que quedan fuera de cámara).

El validador comprueba además (H4, pieza 2): radio mínimo de 8 m en cualquier curva; cada salto en recta (radio de más de 80 m del labio al final del aterrizaje); props fuera del camino (0,3 m del borde, 1,5 m en aterrizajes y los 5 m siguientes); checkpoints en orden, antes de la meta y fuera de obstáculos (ahí reaparece la bici); meta fuera de un salto. En bermas, la entrada a 1,5× se hace con la dirección a fondo (a 0,8× y 1× sigue al 50 %), y en el aire no toca A/D (girar en el aire rotaba la bici y ensuciaba el aterrizaje tras una curva).

Listo cuando: puedes terminar el Flow en menos de 80 s y quieres repetirlo.

### Pulido visual (rama `pulido-visual`, entre el H4 y el H5)
- [x] Pieza 4: luz y color
- [x] Pieza 5: sensación de velocidad
- [x] Pieza 6: relieve del terreno de alrededor

Decisión sobre la luz (pieza 4): `src/render/Environment.ts` lleva cielo, sol, luz ambiente y niebla, y lee `lightParams` cada frame (F1, grupo Luz). Sol más bajo (35°) y más fuerte (2,8) con luz de cielo y suelo más suave (0,9, azulada arriba y marrón abajo), así las laderas que miran al sol y las que no se distinguen. Sombras PCF con borde suave (`shadowSoftness`) en una caja de 60 m alrededor de la bici, pegada a la rejilla de texels para que no tiemblen; proyectan sombra la bici, los árboles y el relieve del terreno (`terrainShadows` lo apaga). Three r187 ya no tiene PCFSoftShadowMap, por eso PCF con radio. El cielo es una esfera con degradado de azul arriba al color del horizonte; la niebla tiene el color del horizonte, empieza a 40 m y tapa del todo a 200 m, y los chunks que quedan enteros detrás de la niebla no se dibujan (antes el corte era fijo a 215 m). Color del terreno (`src/world/terrainColor.ts`, F1 grupo "Color del terreno", que regenera la malla al soltar un slider): ruido de valor por cara con manchas de hierba clara y oscura, hierba seca, parches de tierra oscura y de piedra, y piedra en las caras de más de `stoneSlope` (30°). Sin texturas.

Decisión sobre la sensación de velocidad (pieza 5): todo crece con la velocidad hasta `fovRefSpeed` (18 m/s, 65 km/h) con una curva suave (`src/game/cameraFeel.ts`). El FOV va de `fovBase` 70° a `fovMax` 82° (antes 70-90°, se pidió que subiera solo un poco). La cámara se queda `speedLag` 0,8 m más atrás y, rodando por el suelo por encima de `speedShakeMin` (8 m/s), vibra hasta `speedShake` 2,5 cm con senos de frecuencias distintas (no aleatoria, para que no maree). Al aterrizar, además de la sacudida que ya había, la cámara se hunde `landingDip` 6 cm por cada m/s de impacto por encima de 2 m/s (máximo 0,5 m) y vuelve con un muelle sin rebote. Partículas (`src/render/SpeedFx.ts`, F1 grupo Velocidad, `particles` 0 las apaga): polvo de la rueda trasera desde 6 m/s y al aterrizar (puntos, como mucho 256) y rayas de viento quietas por delante de la bici desde 9 m/s, que al pasar parecen correr hacia atrás (líneas, como mucho 64). Dos draw calls en total.

Decisión sobre el relieve (pieza 6): todo va en el terreno natural de `TrailGround.ts` (`reliefParams`, F1 grupo Relieve, que regenera el suelo al soltar un slider, ~2-3 s). Empieza donde acaba la transición del camino (6 m más allá del borde), así que el camino, los obstáculos y las bermas no cambian: un test compara la altura en todo el ancho del camino con y sin relieve (diferencia 0). Hay cuatro capas. Talud y desmonte: a los lados del camino un lado sube y el otro baja hasta `cutAmp` (3 m), y el lado alto cambia cada `cutScale` (~140 m); se apaga a ~10 m de la transición, porque entre los dos tramos de la horquilla dos desmontes juntos hacían la ladera más empinada de lo que deja el validador. Paredes de tierra o roca de `wallHeight` (2 m, ~37° como mucho) por fuera de las bermas de `wallMinBerm` (35°) o más, empezando a 7,75 m del eje, casi donde acaba el fuera de pista (8 m). Colinas de `hillAmp` (±6 m) desde 6 m de la transición. Crestas de hasta `ridgeHeight` (22 m) en los bordes del mapa, que son el cambio de nivel que se ve a lo lejos y tapan el final del terreno. Las caras empinadas salen en piedra (color de la pieza 4). Mismos chunks y draw calls; solo cuesta al generar (2,2 s en vez de 2,0 s). `relief` 0 lo apaga todo. El validador pasa igual: solo cambia el peor escalón entre vecinos, en ladera natural de la horquilla a 23 m del camino (0,251 m en vez de 0,248 m, límite 0,3 m).

### H5. Fantasma y récords ✅ hecho (validado por Iker)
- [x] Grabación y reproducción del fantasma, con interpolación y teletransportes marcados (pieza A)
- [x] Guardado en localStorage (pieza A)
- [x] Fantasma en pantalla, diferencia en checkpoints y pantalla de resultados con medallas y récords (pieza B)

Listo cuando: compites contra tu run anterior y la diferencia en checkpoints se ve en pantalla.

Decisión sobre el fantasma (H5, pieza A): `src/game/Ghost.ts`. Se graba la pose de la bici (posición y la rotación del modelo sacada de su "adelante" y su "arriba", sin la inclinación visual ni los trucos) en cada paso de física, y se guardan muestras a tiempos fijos del cronómetro (0, 0,05, 0,10 s…) interpoladas entre los dos pasos que las rodean. Al reproducir, lerp de posición y slerp de rotación (error < 2 cm frente a la trayectoria real a 12 m/s). Cada reaparición marca su muestra como teletransporte: entre la anterior y esa no se interpola (el fantasma espera y salta) y se da el tiempo desde el salto para el parpadeo. Reiniciar la run (mantener R) empieza otra grabación sin tocar la guardada; el modo práctica no graba. Formato guardado: posiciones en cm como diferencias Int16 entre muestras (con anclas absolutas en la salida, en cada teletransporte y si una diferencia no cabe) y el cuaternión en Int16; 14 bytes por muestra en base64. Una run de 110 s son 2.201 muestras y ~40 K caracteres (~80 KB contados en UTF-16).

Decisión sobre los récords (H5, pieza A): `src/save/Storage.ts`, una clave por trail (`descenso.records.<nombre>`) con mejor tiempo, sus tiempos de checkpoint, su fantasma y, aparte, la mejor puntuación de trucos (solo el número; 0 puntos nunca es récord). Se guarda la versión del formato y un hash (FNV-1a) del JSON del trail: si no coincide al cargar, se descartan récord y fantasma y se avisa. localStorage bloqueado: los récords duran la sesión y se avisa. Lleno: se guarda sin fantasma y se avisa; si ni así cabe, dura la sesión. Datos dañados: se descartan con aviso. Nada de esto lanza excepciones al juego.

Decisión sobre la carrera contra el fantasma (H5, pieza B): al salir de la línea se toma como rival el récord guardado (fantasma y pasos por checkpoint); si en esa run lo bates, el nuevo fantasma es el rival desde la siguiente. El fantasma (`src/render/GhostModel.ts`) es la bici y el piloto en pose de reposo fusionados en una sola malla azul clara semitransparente (1 draw call, sin sombra; no lleva la inclinación ni los trucos). En la salida espera en la línea; en carrera va al tiempo del cronómetro (interpolado como la bici); tras tu meta sigue hasta la suya y desaparece; en práctica no sale. Tras un teletransporte parpadea `ghostBlinkTime` s. En cada checkpoint, bajo el cronómetro, la diferencia con el paso del récord por ese checkpoint en centésimas (`-0,32 s` en verde, `+0,40 s` en rojo) durante `splitShowTime` s. Pantalla de resultados (textos en `src/game/RunResult.ts`, con tests): tiempo, "Nuevo récord", diferencia con el fantasma, medalla, puntos de trucos de la run (cada aterrizaje en carrera suma lo que dio el salto), "Nuevo récord" de puntos, récords actuales, tiempos de medalla y avisos (primera run, almacenamiento). Si el editor de saltos cambia el trail, hasta recargar las runs no guardan récords (se avisa). F1: grupo Fantasma (`showGhost`, `ghostOpacity`, `ghostBlinkTime`, `splitShowTime`) y sección Récords con el récord actual y botones "Mostrar / ocultar fantasma" y "Borrar récords de este trail".

### H6. Tricks y puntos (hecho en la rama `h6-tricks`, pendiente de que Iker lo pruebe)

Adelantado al cerrar el H2 (versión mínima; actualizado: aterrizar con whip o tabletop pulsado a medio hacer o más es caída, `trickCrashFraction`): las flechas solo actúan en el aire. ← / → whip (la bici gira y se tumba hasta 40° y 65°), ↑ tabletop (se tumba 80°), ↓ no-hander (el piloto levanta los brazos). Es solo visual: no cambia la velocidad ni la trayectoria. Cada truco puntúa por el tiempo que se mantiene (puntos por segundo, mínimo 0,15 s), y al aterrizar se suman enteros (limpio), a la mitad (sucio) o se pierden (caída). Un texto pequeño muestra el truco y los puntos del salto. Parámetros en la sección "Trucos" del panel F1 (`trickParams`). Sin combos, sin multiplicadores por altura y sin récord de puntos todavía. (La puntuación por segundo se sustituyó en el H6 por la del plan: ver "Decisión sobre los puntos".)

Decisión sobre el whip (antes del H4): se probó un whip con la trasera girando alrededor de la rueda delantera hasta 90°, inclinación al lado contrario y giro de manillar, y se veía peor: con el piloto montado rígido sobre la bici, todo el conjunto salía despedido de lado y a 90° la bici se veía cruzada. Se deshizo (git revert) y se queda el whip anterior: bici y piloto giran juntos sobre la cadera, `whipYaw` 40° y `whipRoll` 65°, en `trickInTime`. Se añade solo un tope duro: el whip nunca pasa de whipYaw y whipRoll por mucho que se mantenga la flecha, y ninguno de los dos pasa de 90° aunque se suban en el panel, así que no puede dar la vuelta. El 360 solo se hace con A/D.

- [x] Whip, tabletop, no-hander y giro 360° (pieza B)
- [x] Regla de limpieza al aterrizar (pieza A)
- [x] Combos y multiplicadores (pieza A)
- [x] Puntos en el HUD y récord de puntos por trail (pieza C; el récord ya existía desde el H5)

Listo cuando: hacer un trick en un table de Flow es divertido y arriesgado.

Decisión sobre los puntos (H6, pieza A): `src/game/Tricks.ts`, `scoreJump`. Los puntos ya no van por segundo mantenido (whipPoints, tabletopPoints y noHanderPoints desaparecen). Un truco de flechas está "hecho" si se mantiene al menos `trickMinHold` (0,15 s) y cuenta si además el salto dura al menos su tiempo mínimo de aire (`whipMinAir` 0,4 s, `tabletopMinAir` 0,5 s, `noHanderMinAir` 0,4 s, `spinMinAir` 0). Puntos del salto = suma de bases (`whipBase` 100, `tabletopBase` 150, `noHanderBase` 120, `spinBase` 300 por vuelta) × multiplicador de aire × combo. El multiplicador de aire es 1 hasta `airBonusStart` (0,6 s) y sube `airBonusRate` (0,75) por segundo con tope `airBonusMax` (2): un table del Flow sin Espacio (~1,08 s) da ×1,36 y con Espacio (~1,75 s) ×1,86. Se usa solo el tiempo de aire porque ya crece con la altura. Combo por trucos distintos: `combo2` ×1,5 y `combo3` ×2 (3 o más); repetir el mismo truco no es combo. Se cobra al aterrizar: limpio todo, sucio × `trickDirtyFactor` (0,5), caída 0 (lo cobrado en saltos anteriores no se toca). La parte visual, los topes y la caída con el whip o el tabletop pulsado no cambian.

Decisión sobre el giro 360° (H6, pieza B): `completedSpins` y `landedSpins` en `src/game/Tricks.ts`. Se usa el giro acumulado que la Bike ya llevaba (`airSpin`, con A/D y con el auto-enderezado del rumbo); la única línea nueva en `Bike.ts` le pasa a los trucos las vueltas al cobrar el salto, sin cambiar la física. Una vuelta está completa desde 360° − `landCleanYaw` (325°) y cuenta solo si se aterriza con el rumbo a menos de `landCleanYaw` (35°) de la dirección de avance; dos vueltas desde 685° (`spinBase` por vuelta). Media vuelta es caída por rumbo (`landCrashYaw`) y una vuelta corta (rumbo de 35° a 110°) es sucio sin 360. Tiempo de aire necesario con `airYawRate` 5 rad/s y rampa de 0,25 s: pulsando nada más despegar, en 1 s se giran ~250°; lo mínimo para un 360 limpio son ~1,28 s de aire, soltando la tecla hacia 290-305° (el giro sigue unos 30° más al frenarse y el auto-enderezado del rumbo remata). En los saltos del Flow, simulados a su designSpeed: sin Espacio 1,00-1,10 s de aire, no da tiempo; con Espacio 1,72-1,80 s, sí, y se puede empezar a girar hasta 0,45-0,50 s después de despegar. Así que el 360 es posible en los 6 saltos del Flow saltando con Espacio, y no hace falta ningún parámetro nuevo. Para que el 360 saliera sin Espacio (1,0-1,1 s) habría que subir `airYawRate` a 6,25-6,5 rad/s, y aun así pulsando justo al despegar; no se ha hecho.

Decisión sobre el HUD de trucos (H6, pieza C): textos en `src/game/trickHud.ts` (con tests) y `RunScore` para el total de la run, que es lo que usan la pantalla de resultados y el récord de puntos del H5. El texto de trucos se movió de debajo del centro a abajo del todo, encima de la ayuda, para no tapar el camino; en el aire muestra los trucos hechos con el combo que llevan y los puntos que se cobrarían ahora (los que aún no llegan a su tiempo mínimo de aire salen con su nombre pero sin sumar todavía).

Corrección del 360 (H6, corrección pieza A): Iker hacía 360 y no puntuaban. Causa: la regla del H2 "teclas pulsadas al despegar no actúan hasta soltarlas" también bloqueaba A/D, así que saltando con A o D ya pulsada el giro se quedaba en 0° todo el vuelo (medido: 1,6 s de aire, 0° girados); soltando y volviendo a pulsar se perdían décimas y la rampa de 0,25 s no dejaba completar la vuelta. El auto-enderezado del rumbo no peleaba (solo actúa sin A/D y con menos de 45° de error) y el conteo (vuelta desde 325°, aterrizaje con rumbo a menos de 35°) era correcto. Arreglo: W/S siguen bloqueadas hasta soltarlas; A/D pulsada al despegar empieza a girar tras `airHeldYawDelay` (0,15 s, F1). Con A mantenida desde antes del labio y Espacio, el 360 sale limpio en todos los saltos del Flow. Riesgo: salir de una curva con A/D aún pulsada ahora gira la bici en el aire. Medido en un salto de ~1 s: soltando hasta 0,35 s tras despegar quedan como mucho 17° y el auto-enderezado lo deja limpio; a 0,4 s son ~80° (sucio), y desde ~0,6 s, caída. Lo mitigan los 0,15 s de espera, la zona limpia de 35° más el auto-enderezado hasta 45°, el sucio hasta 110° y que los saltos van en recta (el validador exige radio de más de 80 m del labio al aterrizaje). Si molesta, subir `airHeldYawDelay`.

Reasignación de controles de trucos (H6, corrección pieza B0): flechas = rotaciones, Z / X = poses. ← / → siguen siendo el whip; ↑ y ↓ pasan a frontflip y backflip (pieza B); el tabletop pasa de ↑ a Z y el no-hander de ↓ a X, con los mismos topes, puntos y reglas de aterrizaje (caída si se tocan suelo con el tabletop pulsado a medio hacer o más). C queda reservada, sin función (el juego ni la captura). Z, X y C no hacen nada en el suelo y no tocan A/D en el aire. W/S siguen siendo el cabeceo normal y mantienen la regla de "pulsadas al despegar, no cuentan hasta soltarlas". Se usa `event.code`, así que van por posición física en cualquier distribución.

Decisión sobre los flips (H6, corrección pieza B): ↑ mantenida = frontflip (morro abajo) y ↓ = backflip (morro arriba), a `flipRate` (4,5 rad/s, solo durante el flip; W/S siguen a `airPitchRate` y no cuentan). Con más de `flipLevelOff` (30°) dados con ↑/↓ hay flip en curso y el auto-nivelado normal se apaga; al soltar, la bici se endereza hacia el aterrizaje a `flipLevelRate` (6/s, como mucho a flipRate), solo si le faltan menos de `flipAssistAngle` (60°): media vuelta no se arregla sola y es caída. La vuelta se mide contra la pendiente de aterrizaje (un labio que sube y un aterrizaje que baja hacen el backflip más corto que el frontflip) y cuenta desde 360° − `landCleanPitch` (330°) aterrizando con el cabeceo dentro del limpio, y solo si se han dado al menos 180° con la tecla en ese sentido. Un solo flip por salto; combina con whip, tabletop, no-hander y 360. Puntos: `backflipBase` 300 y `frontflipBase` 350 por vuelta, `flipMinAir` 0,8 s. Aire necesario (medido): en llano 1,30 s; en los 6 saltos del Flow con Espacio (1,72-1,80 s) salen los dos (soltando el backflip entre 275 y 390° y el frontflip desde 325°); sin Espacio (1,00-1,10 s) ninguno: haría falta flipRate 5,25 para el backflip y 6,75 para el frontflip.

### Flow v2. Rediseño del Flow (pendiente, sin empezar; va antes del H7)

Iker encuentra el Flow actual muy recto, básico y aburrido. Se rehace el JSON con la misma dificultad (fácil).

- [ ] Más curvas y más desnivel
- [ ] Más variedad de bermas (radios, peraltes, curvas enlazadas) y de saltos (tamaños, tipos, secuencias)
- [ ] Más cosas por segundo: menos rectas vacías entre obstáculos
- [ ] Misma dificultad que ahora: el validador pasa a la velocidad de diseño y todo se puede rodar limpio sin Espacio
- [ ] Al cambiar el JSON los récords guardados se descartan solos por el hash (H5); con el trail nuevo se fijan los tiempos de medalla definitivos

Listo cuando: Iker lo rueda y no lo encuentra recto ni aburrido, y quiere repetirlo.

### H7. Trail 2: Jumps
- [ ] Tramos de madera, double, gap y berma de madera
- [ ] Líneas fáciles junto a los saltos grandes
- [ ] Banderines de zonas de tricks

Listo cuando: se puede terminar en menos de 90 s y se puede decidir entre arriesgar o rodar.

### H8. Trail 3: Technical
- [ ] Rugosidad de raíces y rocas
- [ ] Rock garden, puente y tramo estrecho
- [ ] Drop de 2,5 m

Listo cuando: es claramente más difícil que el 2 y siempre se puede ver una línea limpia.

### H9. Menús y personalización
- [ ] Menú principal y selección de trail
- [ ] Pantalla de personalizar colores con vista giratoria
- [ ] Pausa y controles
- [ ] Controles reasignables

Listo cuando: alguien que no sabe nada del juego puede empezar sin preguntarte.

### H10. Audio
- [ ] Sonidos de rodadura, viento, frenos, aterrizajes y caídas
- [ ] Checkpoint, meta y cuenta atrás
- [ ] Control de volumen

Listo cuando: con los ojos cerrados se nota si vas rápido o te has caído.

### H11. Pulido y publicación
- [ ] Optimización hasta 60 fps en un portátil normal
- [ ] Prueba en Chrome, Firefox y Safari
- [ ] Partida de prueba con 3 amigos y lista de lo que molesta
- [ ] Versión final publicada con enlace

Listo cuando: tus amigos lo juegan sin que tengas que estar delante.

### H12. Personaje y bici (pendiente, sin empezar)
- [ ] Modelo de bici de downhill reconocible: horquilla de doble corona, amortiguador trasero, ruedas grandes con neumáticos gordos
- [ ] Pedaleo y piernas animados
- [ ] Suspensión visual (la horquilla y el amortiguador se comprimen al aterrizar y en los baches)
- [ ] Manos que siguen el manillar al girar
- [ ] Caída con físicas (ragdoll)
- [ ] Poses nuevas en la tecla C (reservada desde la corrección del H6)

Listo cuando: la bici se reconoce como una de descenso a simple vista y el piloto se mueve con ella.

### Futuro (sin hito asignado)
- [ ] Rodeo y trucos avanzados
- [ ] Controles reasignables: van en el H9
- Nota: el 360° y los flips solo salen saltando con Espacio (sin Espacio no hay aire suficiente en el Flow). Tenerlo en cuenta al diseñar los saltos del Flow v2 y del H7.

## Riesgos, pruebas y cosas por decidir

El mayor riesgo es que el manejo de la bici no se sienta bien. Todo lo demás se arregla con tiempo, eso no.

| Riesgo | Por qué pasa | Plan B |
|---|---|---|
| El manejo se siente raro o flotante | Afinar física lleva días y cada cambio mueve otras cosas | Panel de depuración con parámetros en vivo desde H2, y no pasar de hito hasta que guste |
| La bici atraviesa el suelo o se queda atascada | Dos sistemas de suelo a la vez (física y raycast) y uniones entre piezas | Una sola función de altura como fuente de verdad, sin mallas pegadas encima |
| Bajan los fps | Muchos árboles, sombras y chunks | Presupuesto de draw calls, instancing, menos sombras y niebla más cercana |
| Los tricks con solo teclado son incómodos | Pocas teclas y manos ocupadas | Probar el mapa de controles en H6 y simplificar a 2 o 3 tricks si hace falta |
| El fantasma se desincroniza | Si se reproduce con teclas y la física no es determinista | Grabar posiciones, no teclas (ya decidido) |
| Los trails salen aburridos o injustos | Diseñar en números no deja ver el resultado | Visualizar la spline y los obstáculos en modo depuración, y probar cada tramo por separado |
| Claude Code se desvía del diseño | Contexto largo y muchos cambios | `CLAUDE.md` con reglas fijas y un hito cada vez, con commit al terminar |
| Claude Code genera geometría mal (huecos, rampas flotando, árboles en aterrizajes) | No ve el resultado en 3D, solo el código | Script validate-trails tras cada cambio y capturas de pantalla de cada tramo para revisarlas |

Cómo probarlo:

- Pruebas automáticas (Vitest) para la spline, la puntuación de tricks, el formato del fantasma y el guardado.
- Validador de trails y capturas de pantalla de cada tramo tras cada cambio de geometría.
- Una pista de pruebas plana con rampas de distintos tamaños para afinar la física.
- Modo depuración con atajo (por ejemplo F1) que muestra spline, checkpoints, fps y velocidad.
- Tras cada hito, una partida completa antes de seguir.

Cosas por decidir (aún abiertas):

- [ ] Nombre del juego
- [ ] Si los trails 2 y 3 empiezan bloqueados o abiertos desde el principio
- [ ] Si la bici y el piloto son un modelo propio o piezas simples de cubos y cilindros (recomendado: simples al principio)
- [ ] Si se añade un modo de práctica sin cronómetro
- [ ] Si merece la pena añadir mando más adelante
