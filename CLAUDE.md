# Juego de descenso en bici (web)

Juego 3D de descenso en bici, estilo Descenders, jugable en el navegador.
3 trails fijos de 1 a 2 minutos. Solo teclado. Para jugar con amigos.

## Stack
- TypeScript + Vite + Three.js
- Sin Rapier en la v1, sin framework de UI, sin backend. Récords en localStorage.

## Decisiones cerradas (no cambiar sin preguntar)
- Física arcade propia. El suelo es una función de altura height(x,z) guardada en una rejilla fina (0,25 a 0,5 m cerca del camino). La bici es un punto con velocidad. No hay raycast ni colisión de malla para el suelo.
- El suelo es la única fuente de verdad. Rampas, saltos, bermas y puentes forman parte del perfil de altura del camino. Nada de mallas pegadas encima.
- Despegue físico: la bici deja el suelo cuando v² × curvatura > g × cos(pendiente) en una cresta (curvatura positiva), no en cualquier cambio de pendiente. Espacio suma un impulso extra al despegar.
- La cámara tampoco usa raycast: consulta height(x,z) para no atravesar el suelo.
- Los saltos se definen con velocidad de diseño y distancias. El generador calcula el ángulo del labio.
- Salto al pulsar Espacio, con coyote time y buffer de 0,1 s. Shift = agacharse y pump en bajadas de rollers. No hay pedaleo: W no acelera.
- En el aire, A/D giran la bici. El giro 360 cuenta al completar una vuelta y aterrizar con el rumbo a menos de 35°.
- La dirección se suaviza (de 0 a 100 % en unos 0,15 s) y el giro máximo baja con la velocidad.
- Estilo low poly con colores planos.
- Cámara en tercera persona detrás del piloto, con FOV dinámico.
- Caída = reinicio instantáneo al último checkpoint (R). Mantener R = reiniciar la run.
- Checkpoints por progreso a lo largo de la spline, sin planos físicos.
- Tricks: whip, tabletop, no-hander y giro 360. Solo puntúan si aterrizas limpio.
- Dos récords por trail: mejor tiempo y mejor puntuación.
- Fantasma: se graba posición y rotación a 20 Hz, se interpola al reproducir y los teletransportes se marcan.
- Personalización: solo colores. Solo efectos de sonido.

## Reglas de código
- La lógica (spline, altura, puntuación, fantasma, guardado) va separada del render y tiene tests con Vitest. `src/game/Bike.ts` no importa Three.js.
- Todos los parámetros de física en `src/game/params.ts`, editables en vivo desde un panel de depuración.
- Los trails se definen en JSON en `src/trails/`. Nada de coordenadas escritas a mano en el código (la pista de pruebas de `src/world/TestTrack.ts` es solo para afinar la física).
- Tras cada cambio de geometría: ejecutar `npm run validate-trails` y revisar una captura de pantalla del tramo.
- Props repetidos con InstancedMesh. Presupuesto: menos de 150 draw calls.
- Paso de física fijo a 60 Hz con interpolación.
- Convención de ejes: Y arriba. Rumbo `yaw` → dirección (sin yaw, cos yaw); yaw = 0 mira a +Z. D gira a la derecha en pantalla (yaw baja).

## Cómo trabajar
- Un hito cada vez, siguiendo PLAN.md. No empezar el siguiente sin que se cumpla "listo cuando".
- Al terminar un hito: ejecutar tests, comprobar que `vite build` funciona y hacer commit.
- Si hay que cambiar una decisión cerrada, parar y preguntar.
- Explicar los cambios en español y en pocas frases.
- En desarrollo, `window.__game` da acceso a la bici desde la consola para depurar.

## Comandos
- `npm run dev`: servidor de desarrollo
- `npm run build`: build de producción en dist/
- `npm test`: tests con Vitest
- `npm run validate-trails`: validador de geometría de los trails (llega en el H3)
