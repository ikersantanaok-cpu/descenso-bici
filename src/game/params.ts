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
  airAutoLevel: 1.5, // 1/s, sin W/S la bici se alinea sola con la trayectoria
  airYawAutoLevel: 2, // 1/s, sin A/D el rumbo se endereza solo hacia la trayectoria
  airYawAssistAngle: 45, // grados: solo se endereza solo si va torcido menos que esto
  airRollAutoLevel: 4, // 1/s, en el aire la bici se inclina de lado hacia el peralte de donde va a caer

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
  tabletopRoll: 80, // grados que se tumba la bici en el tabletop (↑)
  trickInTime: 0.25, // s para llegar al truco completo
  trickOutTime: 0.2, // s para volver a 0 al soltar la tecla
  trickMinHold: 0.15, // s mínimos con la tecla pulsada para que el truco cuente
  whipPoints: 150, // puntos por segundo mantenido
  tabletopPoints: 200,
  noHanderPoints: 150,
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
  fovMin: 70, // grados, parado o despacio
  fovMax: 90, // grados, a toda velocidad
  fovSpeedMin: 5, // m/s a partir de los que el FOV empieza a subir
  fovSpeedMax: 20, // m/s en los que llega a fovMax
  fovRate: 3, // 1/s, suavizado del FOV
  shakeImpactMin: 5, // m/s de impacto a partir de los que la cámara se sacude
  shakePerImpact: 0.03, // m de sacudida por cada m/s de impacto por encima del mínimo
  shakeDecay: 9, // 1/s, rapidez con la que se apaga la sacudida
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
  noHanderArmAngle: 95, // grados que levanta los brazos en el no-hander (↓)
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
