/**
 * Todos los parámetros de física, cámara y render en un solo sitio.
 * Se editan en vivo con el panel de depuración (F1). Cuando unos valores te gusten,
 * pulsa "Copiar valores" en el panel y pégalos aquí.
 */
export const params = {
  // Mundo
  gravity: 9.81, // m/s²
  gravityScale: 1.0, // qué tan rápido se acelera en bajada

  // Velocidad sobre el suelo
  maxSpeed: 22, // m/s, tope de velocidad
  rollingResistance: 0.15, // m/s², freno constante de la rodadura
  airDrag: 0.004, // 1/m, deceleración = airDrag · v²
  brakeForce: 7, // m/s², potencia del freno (S en el suelo)

  // Dirección
  turnRate: 1.9, // rad/s, giro máximo a baja velocidad (qué tan cerrada es la curva)
  turnSpeedFalloff: 0.07, // cuánto baja el giro máximo al subir la velocidad
  turnMinSpeed: 1.5, // m/s, por debajo el giro se reduce (no se gira parado)
  steerRamp: 0.15, // s que tarda la dirección en ir de 0 a 100 %

  // Bermas: el peralte del suelo empuja la bici hacia dentro de la curva (giro extra de g·tan(peralte)/v).
  grip: 1, // cuánto sujeta el peralte: 1 = a su velocidad ideal la berma te lleva sola; 0 = no cuenta
  bermMinSpeed: 5, // m/s: por debajo el empuje de la berma se apaga poco a poco (parado no gira)
  bermMinBank: 2, // grados de inclinación lateral del suelo que se ignoran (baches, bordes)

  // Agacharse y pump (Shift)
  crouchDragFactor: 0.7, // agachado, la resistencia del aire se multiplica por esto
  pumpForce: 1.0, // empuje extra del pump: veces la gravedad que ya empuja en la bajada del roller
  pumpWindow: 8, // m a cada lado para medir la pendiente media del trail (la "tendencia")

  // Despegue y salto
  curvatureSampleStep: 0.25, // m, paso para medir pendiente y curvatura del suelo
  jumpImpulse: 3.2, // m/s que suma Espacio al despegar, en la dirección de la normal
  coyoteTime: 0.1, // s tras despegar de una cresta en los que Espacio aún cuenta como salto
  jumpBuffer: 0.1, // s antes de aterrizar en los que Espacio queda guardado para saltar al tocar

  // Aire y aterrizaje
  airControl: 1, // multiplica el cabeceo y el giro en el aire
  airPitchRate: 2.5, // rad/s de cabeceo con W/S
  airYawRate: 5, // rad/s, velocidad máxima de giro con A/D (un 360° en ~1,4 s)
  airYawRampIn: 0.25, // s que tarda el giro en el aire en ir de 0 a la velocidad máxima
  airYawDamping: 10, // 1/s, frenada del giro al soltar A/D (10 → casi parado en 0,3 s)
  airHeldYawDelay: 0.15, // s: A/D pulsada ya al despegar empieza a girar la bici tras este tiempo (W/S no, hasta soltarlas)
  airAutoLevel: 1.5, // 1/s, sin W/S la bici se alinea sola con la trayectoria
  airYawAutoLevel: 2, // 1/s, sin A/D el rumbo se endereza solo hacia la trayectoria
  airYawAssistAngle: 45, // grados: solo se endereza solo si va torcido menos que esto
  airRollAutoLevel: 4, // 1/s, en el aire la bici se inclina de lado hacia el peralte de donde va a caer

  // Flips (↑ frontflip, ↓ backflip). W/S siguen con airPitchRate; esto es solo durante el flip.
  flipRate: 4.5, // rad/s de cabeceo con ↑ / ↓ mantenida
  flipLevelOff: 30, // grados de cabeceo dados con ↑ / ↓ desde los que hay "flip en curso" y el auto-nivelado normal se apaga
  flipLevelRate: 6, // 1/s: al soltar ↑ / ↓ con un flip en curso, la bici se endereza hacia el aterrizaje a este ritmo
  flipAssistAngle: 60, // grados: con un flip en curso solo se endereza sola si le falta menos que esto (media vuelta no se arregla)

  // Zonas de aterrizaje (grados). Hasta "Clean" es limpio; entre "Clean" y "Crash", sucio
  // (pierdes velocidad y te deslizas, sin reinicio); por encima de "Crash", caída.
  landCleanPitch: 30, // cabeceo respecto a la pendiente
  landCleanRoll: 30, // inclinación lateral respecto al suelo
  landCleanYaw: 35, // rumbo de la bici respecto a su velocidad horizontal
  landCrashPitch: 70,
  landCrashRoll: 70,
  landCrashYaw: 110, // más que esto es aterrizar de espaldas
  landDirtySpeedLoss: 0.4, // fracción de velocidad perdida en un sucio justo al borde de la caída
  landRealignTime: 0.3, // s que tarda la bici en alinearse con la velocidad tras un sucio (derrape)
};

export type BikeParams = typeof params;

/** Trucos con las flechas (versión mínima adelantada del H6). Los ángulos son solo visuales. */
export const trickParams = {
  whipRoll: 65, // grados que se tumba la bici en el whip (← / →), tope duro 90
  whipYaw: 40, // grados que gira la bici sobre su eje vertical en el whip, tope duro 90
  tabletopRoll: 80, // grados que se tumba la bici en el tabletop (Z)
  trickInTime: 0.25, // s para llegar al truco completo
  trickOutTime: 0.2, // s para volver a 0 al soltar la tecla
  trickMinHold: 0.15, // s mínimos con la tecla pulsada para que el truco cuente
  // Puntos (H6). Puntos del salto = suma de base × multiplicador de aire × combo; se cobran al aterrizar.
  whipBase: 100, // puntos base del whip (← / →)
  tabletopBase: 150, // puntos base del tabletop (Z)
  noHanderBase: 120, // puntos base del no-hander (X)
  spinBase: 300, // puntos base del giro 360° (A/D en el aire), por cada vuelta completa
  whipMinAir: 0.4, // s mínimos de aire del salto para que el whip cuente
  tabletopMinAir: 0.5, // s mínimos de aire para el tabletop
  noHanderMinAir: 0.4, // s mínimos de aire para el no-hander
  spinMinAir: 0, // s mínimos de aire para el 360 (ya necesita ~1,3 s para dar la vuelta)
  backflipBase: 300, // puntos base del backflip (↓), por cada vuelta completa
  frontflipBase: 350, // puntos base del frontflip (↑), por cada vuelta completa
  flipMinAir: 0.8, // s mínimos de aire para que un flip cuente
  airBonusStart: 0.6, // s de aire a partir de los que los puntos se multiplican
  airBonusRate: 0.75, // cuánto sube el multiplicador por cada s de aire por encima de airBonusStart
  airBonusMax: 2, // tope del multiplicador por aire
  combo2: 1.5, // multiplicador con 2 trucos distintos en el mismo salto
  combo3: 2, // multiplicador con 3 o más
  trickTextTime: 1.5, // s que se ve el aviso de puntos cobrados o perdidos al aterrizar
  trickDirtyFactor: 0.5, // parte de los puntos que se queda en un aterrizaje sucio
  trickCrashFraction: 0.5, // whip o tabletop aún pulsado al tocar suelo y torcido más que esto del máximo: caída
};

export type TrickParams = typeof trickParams;

export const cameraParams = {
  distance: 4, // m detrás de la bici
  height: 1.8, // m por encima
  lookAhead: 6, // m por delante de la bici a los que mira
  lookHeight: 1, // m de altura del punto al que mira
  followLateral: 9, // rapidez del seguimiento en horizontal (1/s)
  followVertical: 5, // rapidez del seguimiento en altura (1/s), más lento
  groundClearance: 0.5, // m mínimos por encima del suelo
  // Sensación de velocidad: todo crece con la velocidad hasta fovRefSpeed.
  fovBase: 70, // grados, parado
  fovMax: 82, // grados, a fovRefSpeed o más
  fovRefSpeed: 18, // m/s (65 km/h) de referencia: a esta velocidad el FOV, el retraso y la vibración son máximos
  fovRate: 3, // 1/s, suavizado del FOV
  speedLag: 0.8, // m que la cámara se queda más atrás a fovRefSpeed (se nota que tira de ti)
  speedShake: 0.025, // m de vibración de la cámara a fovRefSpeed rodando por el suelo (0 = nada)
  speedShakeMin: 8, // m/s a partir de los que empieza la vibración
  shakeImpactMin: 5, // m/s de impacto a partir de los que la cámara se sacude al aterrizar
  shakePerImpact: 0.03, // m de sacudida por cada m/s de impacto por encima del mínimo
  shakeDecay: 9, // 1/s, rapidez con la que se apaga la sacudida
  landingDip: 0.06, // m que baja la cámara al aterrizar por cada m/s de impacto por encima de landingDipMin
  landingDipMin: 2, // m/s de impacto a partir de los que la cámara se hunde
  landingDipMax: 0.5, // m como mucho de hundimiento
  landingDipStiffness: 9, // 1/s, rapidez con la que la cámara vuelve tras el golpe
};

/** Partículas de velocidad: polvo de la rueda trasera y rayas de viento. */
export const fxParams = {
  particles: 1, // 1 = polvo y viento encendidos; 0 = apagados
  dustRate: 90, // partículas de polvo por segundo a fovRefSpeed rodando por el suelo
  dustMinSpeed: 6, // m/s a partir de los que la rueda levanta polvo
  dustLife: 0.8, // s que dura una partícula de polvo
  landingDust: 4, // partículas de polvo por cada m/s de impacto al aterrizar
  windRate: 40, // rayas de viento por segundo a fovRefSpeed
  windMinSpeed: 9, // m/s a partir de los que aparecen las rayas de viento
  windOpacity: 0.35, // opacidad máxima de las rayas de viento
  windLength: 0.08, // s de recorrido que mide cada raya (más largo = más velocidad aparente)
};

export const renderParams = {
  modelAlignRate: 14, // 1/s, suavizado de la inclinación del modelo con el suelo
  crouchDepth: 0.18, // m que baja el piloto al agacharse
  // Dirección en el suelo (solo visual)
  leanFromSteer: 22, // grados que se inclina la bici con A/D a fondo
  leanFullSpeed: 5, // m/s desde los que la inclinación es completa (parada no se inclina)
  frontWheelSteerAngle: 25, // grados máximos de giro de la rueda delantera y el manillar
  frontSteerRate: 14, // 1/s, suavizado del giro de la rueda delantera
  // Pose del piloto en el aire (solo visual)
  airTuckDepth: 0.22, // m que se encoge el piloto tras despegar
  airExtendHeight: 0.06, // m que se estira antes de aterrizar
  airExtendLead: 0.25, // s antes de tocar suelo en los que empieza a estirarse
  airPoseRate: 9, // 1/s, rapidez del cambio de pose
  noHanderArmAngle: 95, // grados que levanta los brazos en el no-hander (X)
};

/** Carrera: salida, reaparición y tecla R. */
export const raceParams = {
  startSpeed: 4, // m/s con los que sale la bici de la línea de salida (W o Espacio, o mantener R)
  respawnSpeed: 8, // m/s con los que sale rodando al reaparecer en un checkpoint (caída, fuera de pista o R)
  crashRespawnDelay: 0.25, // s que se ve la caída antes de reaparecer
  resetHoldTime: 0.5, // s que hay que mantener R para reiniciar la carrera entera
};

export type RaceParams = typeof raceParams;

/** Luz, cielo y niebla (se aplican en vivo cada frame). */
export const lightParams = {
  sunIntensity: 2.8, // fuerza del sol (luz directa, la que marca las caras)
  sunElevation: 35, // grados del sol sobre el horizonte (bajo = sombras largas y relieve marcado)
  sunAzimuth: 230, // grados de dónde viene el sol (0 = desde +Z, 90 = desde +X)
  hemiIntensity: 0.9, // luz de cielo (azulada desde arriba) y de suelo (marrón desde abajo)
  shadowSoftness: 3, // radio del suavizado del borde de las sombras
  shadowSize: 60, // m de lado de la zona con sombras alrededor de la bici
  terrainShadows: 1, // 1 = el relieve del terreno proyecta sombra; 0 = apagado (más rápido)
  skyTopHue: 212, // color del cielo arriba (tono en grados, saturación y luz de 0 a 1)
  skyTopSat: 0.5,
  skyTopLight: 0.66,
  horizonHue: 32, // color del horizonte; la niebla usa el mismo, así el terreno lejano se funde con el cielo
  horizonSat: 0.75,
  horizonLight: 0.8,
  skyCurve: 0.55, // exponente del degradado: más bajo = el azul baja más hacia el horizonte
  fogNear: 40, // m desde los que empieza la niebla
  fogFar: 200, // m en los que la niebla tapa del todo (los chunks más lejanos ni se dibujan)
};

/** Color del terreno: ruido por cara, sin texturas. Al soltar un slider se regenera la malla (~1 s). */
export const terrainColorParams = {
  colorVariation: 1, // 0 = colores lisos como antes; 1 = manchas y variación completas
  patchScale: 28, // m de tamaño típico de las manchas
  dryGrass: 0.35, // cuánta hierba seca (amarillenta) hay
  dirtPatches: 0.22, // cuántos parches de tierra oscura hay fuera del camino
  stonePatches: 0.12, // cuántos parches de piedra hay en zonas llanas
  stoneSlope: 30, // grados de pendiente a partir de los que el terreno se ve de piedra o tierra desnuda
  faceJitter: 0.05, // variación de luz entre caras vecinas (aspecto low poly)
};

/**
 * Relieve del terreno de alrededor (no toca el camino ni sus obstáculos). Al soltar un slider se
 * regenera el suelo entero (~2-3 s).
 */
export const reliefParams = {
  relief: 1, // 0 = terreno de antes, sin el relieve nuevo; 1 = completo
  hillAmp: 6, // m de las colinas suaves del entorno (arriba y abajo)
  hillScale: 90, // m de tamaño típico de las colinas
  ridgeHeight: 22, // m de las crestas de los bordes del mapa (el cambio de nivel que se ve a lo lejos)
  cutAmp: 3, // m del talud y el desmonte: un lado del camino sube (tallado en la ladera) y el otro baja
  cutScale: 140, // m a lo largo del camino en los que el lado alto cambia de lado
  wallHeight: 2, // m de la pared de tierra o roca baja por fuera de las bermas muy peraltadas
  wallMinBerm: 35, // grados de peralte desde los que una berma lleva pared por fuera
};

/** Fantasma del mejor tiempo (H5). */
export const ghostParams = {
  showGhost: 1, // 1 = se ve el fantasma; 0 = oculto (también con el botón de la sección Récords)
  ghostOpacity: 0.35, // opacidad del fantasma (0 = invisible, 1 = opaco)
  ghostBlinkTime: 0.5, // s que parpadea el fantasma tras un teletransporte (cuando reapareció tras una caída)
  splitShowTime: 2.5, // s que se ve la diferencia con el récord al pasar un checkpoint
};

export type GhostParams = typeof ghostParams;
