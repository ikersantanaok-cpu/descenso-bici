/**
 * Todos los parámetros de física y cámara en un solo sitio.
 * Se van a retocar cientos de veces: desde el H2 se editarán en vivo en el panel de depuración.
 */
export const params = {
  // Mundo
  gravity: 9.81, // m/s²
  gravityScale: 1.0, // qué tan rápido se acelera en bajada

  // Velocidad sobre el suelo
  maxSpeed: 22, // m/s, tope de velocidad
  rollingResistance: 0.15, // m/s², freno constante de la rodadura
  airDrag: 0.004, // 1/m, deceleración = airDrag · v²
  brakeForce: 7, // m/s², potencia del freno

  // Dirección
  turnRate: 1.9, // rad/s, giro máximo a baja velocidad (qué tan cerrada es la curva)
  turnSpeedFalloff: 0.07, // cuánto baja el giro máximo al subir la velocidad
  turnMinSpeed: 1.5, // m/s, por debajo el giro se reduce (no se gira parado)
  steerRamp: 0.15, // s que tarda la dirección en ir de 0 a 100 %

  // Despegue y salto
  curvatureSampleStep: 0.25, // m, paso para medir pendiente y curvatura del suelo
  jumpImpulse: 3.2, // m/s que suma Espacio al despegar, en la dirección de la normal

  // Se usan a partir del H2
  grip: 1,
  pumpForce: 3,
  coyoteTime: 0.1,
  jumpBuffer: 0.1,
  airControl: 1,
  crashAngle: 35, // grados
};

export type BikeParams = typeof params;

export const cameraParams = {
  distance: 4, // m detrás de la bici
  height: 1.8, // m por encima
  lookAhead: 6, // m por delante de la bici a los que mira
  lookHeight: 1, // m de altura del punto al que mira
  followLateral: 9, // rapidez del seguimiento en horizontal (1/s)
  followVertical: 5, // rapidez del seguimiento en altura (1/s), más lento
  groundClearance: 0.5, // m mínimos por encima del suelo
  fov: 70,
};
