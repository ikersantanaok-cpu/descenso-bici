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
- **Agarre:** un grip alto se siente "sobre raíles", uno bajo deja derrapar. Frenar baja el grip trasero.
- **Pump (Shift):** si mantienes Shift mientras el suelo baja bajo la bici (la bajada de un roller), se suma un impulso extra. Fuera de los rollers, Shift solo te agacha y reduce la resistencia al aire.
- **Salto (Espacio):** sale al pulsar, sin esperar a soltar. Tiene coyote time de 0,1 s (puedes saltar justo después de salir de la rampa) y buffer de 0,1 s (si pulsas un poco antes de tocar el suelo, salta al tocarlo).
- **Aire:** trayectoria balística. W y S controlan el cabeceo y A y D el giro sobre el eje vertical.
- **Aterrizaje:** se compara la inclinación del modelo con la normal del suelo y el rumbo con la dirección de avance. Dentro de unos 35° aterrizas bien. Si no, caída.
- **Árboles y rocas grandes:** círculos en el plano, con comprobación por distancia. Chocar por encima de cierta velocidad es caída. Por debajo, solo te frena.
- **Rapier:** queda fuera de la v1. Si más adelante hace falta física de objetos, se añade sin tocar el suelo.

Parámetros que tienen que ser editables desde un solo archivo, porque se van a retocar cientos de veces:

| Parámetro | Qué cambia |
|---|---|
| gravityScale | Qué tan rápido se acelera en bajada |
| maxSpeed | Tope de velocidad |
| turnRate | Qué tan cerrada es la curva |
| steerRamp | Tiempo que tarda la dirección en llegar al 100 % |
| grip | Agarre lateral |
| brakeForce | Potencia del freno |
| pumpForce | Impulso del pump en bajadas |
| coyoteTime y jumpBuffer | Margen de salto antes y después del suelo |
| airControl | Cuánto giras en el aire |
| landClean* / landCrash* | Umbrales de las zonas de aterrizaje (limpio, sucio, caída) por cabeceo, lateral y rumbo |
| jumpImpulse | Fuerza del salto |

Caerse tiene tres causas: aterrizar torcido, chocar a mucha velocidad contra un árbol o una roca grande, y salirte del trail por una zona de fuera de límites.

## Controles de teclado y tricks

Solo hay teclado, así que cada tecla vale para dos cosas según estés en el suelo o en el aire. La mano izquierda maneja la bici (WASD y Shift) y la derecha hace los tricks (flechas).

| Tecla | En el suelo | En el aire |
|---|---|---|
| A / D | Girar | Girar la bici sobre el eje vertical. Mantenida hasta completar una vuelta es el giro 360° |
| W | Nada (en la v1 no hay pedaleo) | Cabeceo hacia delante |
| S | Frenar | Cabeceo hacia atrás |
| Espacio | Saltar, al pulsar | Nada |
| Shift | Agacharse. En la bajada de un roller, pump | Nada |
| Flecha izquierda / derecha | Nada | Whip (la trasera se abre en arco alrededor de la rueda delantera, hasta 90°) |
| Flecha arriba | Nada | Tabletop |
| Flecha abajo | Nada | No-hander (soltar el manillar) |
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
| Duración objetivo | 60 a 70 s |
| Longitud | unos 700 m |
| Desnivel | unos 90 m de bajada (pendiente media ~13%) |
| Ancho del camino | 3,0 a 3,5 m |
| Ambientación | Bosque de pinos, luz de tarde, niebla suave |
| Paleta | Tierra marrón, hierba verde, troncos, cielo naranja claro |
| Checkpoints | t = 0,33 y t = 0,66 |
| Medallas | Oro 62 s, plata 70 s, bronce 80 s |

Recorrido por tramos:

| Tramo (t) | Qué hay | Qué enseña |
|---|---|---|
| 0,00 a 0,08 | Puerta de salida y recta corta en bajada | Acelerar y soltar la bici |
| 0,08 a 0,30 | Cuatro bermas amplias en S, alternando izquierda y derecha | Inclinar y mantener velocidad en curva |
| 0,30 a 0,42 | Tres rollers seguidos (0,8 m de alto) | Pump con Shift: ganar velocidad sin pedalear |
| 0,42 a 0,55 | Primer table pequeño (1,2 m) con aterrizaje largo | Saltar con espacio y aterrizar |
| 0,55 a 0,70 | Curva peraltada de 180° con berma grande | Frenar justo antes, soltar a la salida |
| 0,70 a 0,85 | Dos tables seguidos (1,5 m) | Zona de tricks fácil (whip y tabletop) |
| 0,85 a 1,00 | Step-down de 1,5 m y salto final sobre la meta | Aterrizaje limpio en la línea de meta |

Reglas de diseño de este trail:

- Ningún obstáculo mata al jugador si lo rueda despacio. Los saltos tienen siempre aterrizaje largo.
- Sin rocas ni raíces que desvíen. El único riesgo es salirse de la berma por ir demasiado rápido.
- Los tables se pueden rodar sin saltar, perdiendo un poco de tiempo.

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

- H0 y H1: hechos.
- H2: implementado (aterrizajes en 3 zonas, giro en el aire suavizado, pose del piloto, inclinación y dirección visual en el suelo), pendiente de que Iker lo juegue 10 min.
- H3: implementado, pendiente de validación de Iker.
- H6: solo los trucos básicos adelantados (whip, tabletop, no-hander, con choque si aterrizas con whip o tabletop pulsado). El whip se rehízo: la trasera gira alrededor de la rueda delantera hasta un tope (90°), la bici se inclina al lado contrario y el manillar gira hacia el whip; puntúa por el ángulo máximo.
- H4, H5 y H7 a H11: sin empezar.

Siguiente paso: que Iker juegue la pista de pruebas y el trail de prueba, pruebe el whip nuevo, afine en F1 lo que no le guste y dé por cerrados el H2 y el H3. Hasta entonces no se empieza el H4.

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

### H2. Manejo y cámara (el hito clave) — implementado, pendiente de que Iker lo juegue 10 min
- [x] Giro suavizado, freno, pump con Shift y salto al pulsar con coyote time (y buffer de 0,1 s)
- [x] Alineación del modelo con la normal del suelo, suavizada
- [x] Control en el aire y aterrizaje en 3 zonas: limpio, sucio y caída (caída = vuelta a la salida hasta que haya checkpoints en el H4)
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

Pendiente para el H4 (visto al cerrar el H2): en el aire la bici no se inclina de lado, así que aterrizar en una berma muy peraltada (más de 30°) es sucio por lateral. Si el Flow tiene saltos que caen en bermas, habrá que nivelar también la inclinación lateral antes de tocar suelo.

Listo cuando: 10 minutos jugando en una pista de pruebas se sienten bien y nadie se queja del control.

### H3. Generador de trails — implementado, pendiente de validación de Iker
- [x] Spline desde JSON con ancho y peralte (bermas como obstáculo `{t, length, angle}`)
- [x] Rejilla de altura fina como única fuente de suelo, y malla por chunks dibujada desde ella
- [x] Obstáculos roller, table y berma, con saltos calculados desde distancia y velocidad
- [x] Validador `npm run validate-trails` (`src/tools/`): continuidad, ancho, pendientes, rollers, tables simulados con la Bike en 8 fases y con/sin Espacio, bermas a su velocidad de diseño y recorrido completo
- [x] Editor de saltos en vivo en el panel de depuración (F1, sección "Saltos"), con exportar a JSON y botón "Probar" que pone la bici en el labio a su designSpeed

Decisión sobre los tables (H3): `designSpeed` es la velocidad al pie del labio, sin pulsar Espacio. El labio es un arco de radio v²/(1,5·g) más 0,6 m rectos, y el canto es un arco convexo de 3 m de radio. Con un canto vivo la bici despegaba con hasta 6° menos de lo calculado, porque mide la pendiente en ±0,25 m. Con 3 m pierde de 0,6 a 2,3°, y por debajo de ~5 m/s en el canto el table se rueda sin despegar. El ángulo sale primero de la fórmula del tiro parabólico (contra el perfil real, con la diferencia de nivel) y se afina simulando la Bike, que sale 1 o 2° por encima. Se elige el ángulo más bajo que llega al punto ideal (40 % de la bajada). Si con Espacio no cabe, la zona de aterrizaje se alarga. Con huecos de 4 m a 11-12 m/s los labios salen de 0,5 a 0,65 m: para tables de 1,2 m como los del Flow hace falta más hueco (con 8 m a 12 m/s sale 1,4 m).

Decisión sobre el suelo (H3): rejilla gruesa de 2 m para todo el terreno y teselas finas de 16 × 16 m con celdas de 0,25 m donde pasa el camino. Los bordes de las teselas quedan en terreno natural, donde la fina interpola la gruesa, así que casan sin escalones. La malla va en chunks de 64 m: a 0,5 m si tienen teselas finas y a 2 m si no. En la frontera entre resoluciones el terreno es lineal entre nodos gruesos, así que no hay grietas. El trail de prueba (`src/trails/test.json`, 373 m) tarda ~1,9 s en generarse, con 32 chunks y ~276 000 triángulos de terreno. Si el Flow sale lento, en el H4 se puede quitar el color por cara o indexar la malla.

Decisión sobre el validador (H3): la velocidad de diseño de una berma es la del peralte ideal en su curva más cerrada, v² = g·R·tan(ángulo). El validador lleva la Bike por el eje a esa velocidad (frenando si se pasa) y comprueba que no se sale del ancho. En el trail de prueba las dos bermas (22°, radio ~17 m, 8,1 m/s) pasan.

Pendiente para el H4 (visto en el validador del H3):
- La física de la bici no usa el peralte: la berma solo inclina el suelo. El check de bermas mide si el giro máximo de la bici a la velocidad de diseño basta para el radio. Una berma de 60° en radio 10 m pide ~12 m/s, y a esa velocidad la bici gira en ~13 m: se sale. Para que las bermas "sujeten" y den velocidad, como dice el diseño del Flow, hará falta que el peralte cuente en el giro.
- En curvas muy cerradas (radio de pocos metros) con un peralte fuerte que entra en 2-3 m, el validador detecta escalones de más de 0,3 m en el exterior de la entrada. La curva de 180° del Flow necesita un radio amplio y una entrada de peralte larga.
- Un table que la bici no puede saltar a su designSpeed (por ejemplo, 30 m de hueco a 6 m/s) no se da por bueno aunque la bici aterrice en la zona rodando: tiene que despegar a menos de 1,5 m del canto.

Listo cuando: un JSON de prueba genera un trail jugable de principio a fin.

### H4. Trail 1 completo — sin empezar
- [ ] Tramos del trail Flow construidos
- [ ] Árboles y props con InstancedMesh
- [ ] Cronómetro, checkpoints por progreso, fuera de límites y meta
- [ ] Reinicio con R

Listo cuando: puedes terminar el Flow en menos de 80 s y quieres repetirlo.

### H5. Fantasma y récords
- [ ] Grabación y reproducción del fantasma, con interpolación y teletransportes marcados
- [ ] Guardado en localStorage
- [ ] Pantalla de resultados con medallas

Listo cuando: compites contra tu run anterior y la diferencia en checkpoints se ve en pantalla.

### H6. Tricks y puntos — trucos básicos (whip, tabletop, no-hander) adelantados; faltan 360, puntuación final e integración con récords

Adelantado al cerrar el H2 (versión mínima; actualizado: aterrizar con whip o tabletop pulsado a medio hacer o más es caída, `trickCrashFraction`): las flechas solo actúan en el aire. ← / → whip, ↑ tabletop (se tumba 80°), ↓ no-hander (el piloto levanta los brazos). Es solo visual: no cambia la velocidad ni la trayectoria. El tabletop y el no-hander puntúan por el tiempo que se mantienen (puntos por segundo, mínimo 0,15 s); el whip, por el ángulo máximo alcanzado, y al aterrizar se suman enteros (limpio), a la mitad (sucio) o se pierden (caída). Un texto pequeño muestra el truco y los puntos del salto. Parámetros en la sección "Trucos" del panel F1 (`trickParams`). Sin combos, sin multiplicadores por altura y sin récord de puntos todavía.

Decisión sobre el whip (rehecho antes del H4): con el whip mantenido de más la bici parecía dar una vuelta. El ángulo no se acumulaba (se quedaba en 40° y 65°); el problema era el pivote: bici y piloto giraban juntos sobre el centro, a la altura de la cadera, y se inclinaban hacia el mismo lado del giro, así que todo el conjunto parecía rodar sobre sí mismo. Ahora la trasera se abre en arco alrededor de un eje vertical que pasa por la rueda delantera (que se queda en la línea de vuelo), hasta `whipMaxYaw` (90°, nunca más de 120° aunque se suba en el panel), con una subida suave en `whipRiseTime` (0,6 s). La bici se inclina `whipRoll` (50°) hacia el lado contrario del giro, sobre su eje largo a 0,55 m del suelo, y el manillar gira `whipBarAngle` (20°) hacia el lado del whip. Al soltar vuelve a 0 en `trickOutTime`. Puntos: `whipPoints` por un whip a tope, en proporción al ángulo máximo alcanzado. Mantenerlo hasta el suelo sigue siendo caída.

- [ ] Whip, tabletop, no-hander y giro 360°
- [ ] Regla de limpieza al aterrizar
- [ ] Combos y multiplicadores
- [ ] Puntos en el HUD y récord de puntos por trail

Listo cuando: hacer un trick en un table de Flow es divertido y arriesgado.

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
