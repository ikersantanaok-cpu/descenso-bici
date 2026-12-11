import * as THREE from 'three';
import './style.css';
import { DebugPanel } from './debug/DebugPanel';
import { JumpEditor } from './debug/JumpEditor';
import { Bike, type BikeInput } from './game/Bike';
import { CameraRig } from './game/CameraRig';
import { Input } from './game/Input';
import {
  cameraParams,
  fxParams,
  lightParams,
  params,
  raceParams,
  renderParams,
  reliefParams,
  terrainColorParams,
  trickParams,
} from './game/params';
import { formatTime, HoldKey, Race, type RaceEvent } from './game/Race';
import { TRICK_LABEL } from './game/Tricks';
import { BikeModel } from './render/BikeModel';
import { Environment } from './render/Environment';
import { SpeedFx } from './render/SpeedFx';
import flowTrail from './trails/flow.json';
import testTrail from './trails/test.json';
import type { HeightField } from './world/Ground';
import { buildTrees } from './world/Props';
import { buildTerrainMesh } from './world/TerrainMesh';
import { TEST_TRACK, createTestTrack } from './world/TestTrack';
import type { TrailDef } from './world/TrailBuilder';
import { START_S, TrailWorld } from './world/TrailWorld';

// --- Render básico ---
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap; // con shadow.radius para el borde suave
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(cameraParams.fovBase, window.innerWidth / window.innerHeight, 0.1, 400);
// Cielo, sol, luz ambiente y niebla (lightParams, en vivo desde F1).
const env = new Environment(scene);

// --- Mundo: el trail Flow; ?pista=h3 el trail de prueba del H3; ?pista=pruebas la pista de física ---
const pista = new URLSearchParams(location.search).get('pista');
const useTestTrack = pista === 'pruebas';
const trailDef = (pista === 'h3' ? testTrail : flowTrail) as TrailDef;

// Pantalla de carga: se pinta antes de generar el trail (tarda un par de segundos).
const loadingEl = document.getElementById('loading')!;
loadingEl.textContent = useTestTrack ? 'Cargando la pista de pruebas…' : `Cargando ${trailDef.name}…`;
await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

/** Pista recta de pruebas para afinar la física (no es un trail). */
function buildTestTrackScene(field: HeightField): THREE.Group {
  const dirt = new THREE.Color(0x8b6a45);
  const grass = new THREE.Color(0x6a9440);
  const darkGrass = new THREE.Color(0x4f7a35);
  const group = new THREE.Group();
  group.add(
    buildTerrainMesh(field, {
      xMin: -40,
      xMax: 40,
      zMin: -30,
      zMax: TEST_TRACK.length + 40,
      cellX: 1,
      cellZ: 0.5,
      colorAt: (x, _y, z, out) => {
        const d = Math.abs(x);
        const edge = TEST_TRACK.pathHalfWidth + 0.6 * Math.sin(z * 0.7);
        if (d < edge) out.copy(dirt);
        else if (d < edge + 1.5) out.copy(dirt).lerp(grass, (d - edge) / 1.5);
        else out.copy(grass).lerp(darkGrass, Math.min(1, (d - edge) / 25));
        // un poco de variación por cara para el aspecto low poly
        const n = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
        out.offsetHSL(0, 0, (n - Math.floor(n) - 0.5) * 0.04);
      },
    }),
    buildTrees(field, {
      count: 450,
      xMin: -38,
      xMax: 38,
      zMin: -25,
      zMax: TEST_TRACK.length + 35,
      blocked: (x) => Math.abs(x) < 6,
    }),
  );
  return group;
}

let ground: HeightField;
let world: TrailWorld | null = null;
if (useTestTrack) {
  ground = createTestTrack();
  scene.add(buildTestTrackScene(ground));
} else {
  world = new TrailWorld(trailDef);
  scene.add(world.group);
  ground = world.field;
}
loadingEl.hidden = true;
const startPose = () => (world ? world.start : TEST_TRACK.start);

// --- Bici, cámara, entrada y panel ---
const bike = new Bike(ground);
const model = new BikeModel();
scene.add(model.group);
const rig = new CameraRig(camera, ground);
// Polvo de la rueda y rayas de viento (fxParams).
const fx = new SpeedFx(ground);
scene.add(fx.group);
const input = new Input();
const panel = new DebugPanel(
  {
    Física: params,
    Carrera: raceParams,
    Trucos: trickParams,
    Cámara: cameraParams,
    Render: renderParams,
    Velocidad: fxParams,
    Luz: lightParams,
    'Color del terreno': terrainColorParams,
    Relieve: reliefParams,
  },
  // Al soltar un slider de color del terreno se regenera su malla (~1 s); el relieve, el suelo entero.
  { 'Color del terreno': () => world?.buildTerrain(), Relieve: () => rebuildRelief() },
);

/** Regenera el suelo con el relieve nuevo (2-3 s) y deja la bici sobre él. */
function rebuildRelief(): void {
  if (!world) return;
  const w = world;
  loadingEl.textContent = 'Regenerando el relieve…';
  loadingEl.hidden = false;
  setTimeout(() => {
    w.build(w.def);
    loadingEl.hidden = true;
    if (!bike.crashed) resetBike({ x: bike.x, z: bike.z, yaw: bike.travelYaw }, bike.totalSpeed);
    acc = 0;
  }, 30);
}

const prev = { x: 0, y: 0, z: 0 };
const renderPos = { x: 0, y: 0, z: 0 };
let seenLandings = 0;

/**
 * Lleva la bici a la salida, o a la pose dada (con velocidad). `release` suelta todas las teclas
 * (por si alguna se quedó marcada); al reaparecer en carrera no se sueltan, para que la dirección
 * que mantienes y la R mantenida sigan contando.
 */
function resetBike(pose = startPose(), speed = 0, release = true): void {
  bike.reset(pose.x, pose.z, pose.yaw, speed);
  if (release) input.releaseAll();
  prev.x = bike.x;
  prev.y = bike.y;
  prev.z = bike.z;
  seenLandings = bike.landings;
  model.update(bike, bike.forward, bike.up, 0, bike, true);
  rig.update(0, bike, Math.sin(bike.yaw), Math.cos(bike.yaw), 0, true, true);
  fx.clear();
}
resetBike();

// --- Carrera (solo con un trail cargado) ---
const race = world
  ? new Race(
      {
        // El editor de saltos regenera el trail: se lee siempre el actual.
        get length() {
          return world!.trail.length;
        },
        project: (x, z, maxDist) => world!.trail.project(x, z, maxDist),
        pose: (s) => world!.trail.pose(s),
      },
      {
        checkpoints: trailDef.checkpoints ?? [],
        finish: trailDef.finish ?? 1,
        maxDistance: trailDef.outOfBounds?.maxDistance ?? 8,
        targetTimes: trailDef.targetTimes,
        startS: START_S,
      },
    )
  : null;
const resetKey = new HoldKey();
const raceEl = document.getElementById('race')!;
const raceTimeEl = document.getElementById('race-time')!;
const raceInfoEl = document.getElementById('race-info')!;
const resultEl = document.getElementById('result')!;
raceEl.hidden = !race;

/** Reaparece en el último checkpoint (o en la salida), ya rodando a respawnSpeed por el camino. */
function respawn(): void {
  if (!race) return resetBike();
  const p = race.respawnPoint();
  resetBike(p, raceParams.respawnSpeed, false);
  race.respawnedAt(p.s);
  crashTimer = 0;
}

/** Reinicia la carrera entera. Con `go`, sale ya desde la línea con startSpeed; si no, espera. */
function restartRace(go: boolean): void {
  if (!race) return resetBike();
  race.restart();
  resultEl.hidden = true;
  crashTimer = 0;
  resetBike(startPose(), 0, false);
  if (go) startRun();
}

/** Sale de la línea de salida: el cronómetro empieza a contar. */
function startRun(): void {
  if (!race || race.state !== 'ready') return;
  race.go();
  resetBike(startPose(), raceParams.startSpeed, false);
  race.respawnedAt(START_S);
}

const MEDAL_LABEL = { oro: 'Oro', plata: 'Plata', bronce: 'Bronce' } as const;

function showResult(): void {
  const r = race!.result!;
  document.getElementById('result-time')!.textContent = formatTime(r.time);
  const medalEl = document.getElementById('result-medal')!;
  medalEl.textContent = r.medal ? `Medalla de ${MEDAL_LABEL[r.medal].toLowerCase()}` : 'Sin medalla';
  medalEl.className = r.medal ?? '';
  const tt = race!.config.targetTimes;
  document.getElementById('result-targets')!.textContent = tt
    ? `Oro ${tt.gold} s · Plata ${tt.silver} s · Bronce ${tt.bronze} s`
    : '';
  resultEl.hidden = false;
}
document.getElementById('result-again')!.addEventListener('click', (e) => {
  (e.currentTarget as HTMLElement).blur();
  restartRace(true);
});

function handleRaceEvent(e: RaceEvent): void {
  if (e.type === 'checkpoint') flash(`Checkpoint ${e.index + 1}/${race!.checkpointCount}  ${formatTime(e.time)}`, 1.2);
  else if (e.type === 'finish') showResult();
  else if (e.type === 'outOfBounds') {
    flash('¡Fuera de pista!', 0.8);
    respawn();
  }
}

function updateRaceHud(): void {
  if (!race) return;
  raceTimeEl.textContent = race.state === 'free' ? '' : formatTime(race.time);
  const n = race.checkpointCount;
  raceInfoEl.textContent =
    race.state === 'ready'
      ? 'W o Espacio: salir'
      : race.state === 'free'
        ? 'Práctica · mantén R para volver a la carrera'
        : race.state === 'finished'
          ? 'Meta'
          : `Checkpoint ${race.checkpoint + 1}/${n}`;
}

// Editor de saltos en el panel F1 (solo con un trail cargado).
if (world) {
  const w = world;
  new JumpEditor(panel, w, trailDef, {
    rebuilt: () => {
      // Si la bici iba por el suelo, se recoloca sobre el suelo nuevo con su rumbo y velocidad.
      if (bike.grounded && !bike.crashed) resetBike({ x: bike.x, z: bike.z, yaw: bike.yaw }, bike.speed);
    },
    tryJump: (s, speed) => {
      // Probar un salto pasa a modo práctica: sin cronómetro hasta mantener R.
      race?.practice();
      resultEl.hidden = true;
      resetBike(w.trail.pose(s), speed);
    },
  });
}

// Solo en desarrollo: acceso desde la consola para depurar (no entra en el build).
if (import.meta.env.DEV) Object.assign(window, { __game: { bike, resetBike, race, params, raceParams, trickParams, cameraParams, world } });

// --- Pausa y avisos ---
const pauseEl = document.getElementById('pause')!;
const flashEl = document.getElementById('flash')!;
const trickEl = document.getElementById('trick')!;

/** Texto pequeño de trucos: en el aire, nombre y puntos del salto; al aterrizar, el resultado un momento. */
let trickResultTimer = 0;
function showTrickResult(): void {
  const r = bike.tricks.lastResult;
  if (!r || r.names.length === 0) return;
  const names = r.names.map((n) => TRICK_LABEL[n]).join(' + ');
  const how = r.zone === 'limpio' ? 'limpio' : r.zone === 'sucio' ? 'sucio, mitad' : 'caída, perdidos';
  trickEl.textContent = `${names}  +${r.points}  (${how})`;
  trickEl.hidden = false;
  trickResultTimer = 1.5;
}
function updateTrickText(dt: number): void {
  if (!bike.grounded && !bike.crashed) {
    const names = bike.tricks.names;
    if (names.length > 0) {
      trickEl.textContent = `${names.map((n) => TRICK_LABEL[n]).join(' + ')}  ${bike.tricks.jumpPoints}`;
      trickEl.hidden = false;
      trickResultTimer = 0;
      return;
    }
  }
  if (trickResultTimer > 0) {
    trickResultTimer -= dt;
    if (trickResultTimer <= 0) trickEl.hidden = true;
  } else {
    trickEl.hidden = true;
  }
}
let paused = false;

function setPaused(p: boolean): void {
  paused = p;
  pauseEl.hidden = !p;
  input.releaseAll();
  acc = 0;
}
input.onFocusLost(() => setPaused(true));
pauseEl.addEventListener('click', () => setPaused(false));

let flashTimer = 0;
function flash(text: string, seconds: number): void {
  flashEl.textContent = text;
  flashEl.hidden = false;
  flashTimer = seconds;
}

/** Tras una caída, la bici reaparece en el último checkpoint a los crashRespawnDelay s. */
let crashTimer = 0;

// --- HUD ---
const hud = document.getElementById('hud')!;
let fpsFrames = 0;
let fpsTime = 0;
let fps = 0;

/** Progreso a lo largo del trail (t de 0 a 1), o "fuera" si estás lejos del camino. */
function progress(): string {
  const p = world!.trail.project(bike.x, bike.z, 15);
  return p ? world!.trail.sToT(p.s).toFixed(3) : 'fuera';
}

function updateHud(): void {
  const t = bike.lastTakeoff;
  const l = bike.lastLanding;
  const state = bike.crashed ? 'CAÍDA' : !bike.grounded ? 'AIRE' : bike.pumping ? 'PUMP' : bike.crouching ? 'agachado' : 'suelo';
  const lines = [
    `${(bike.totalSpeed * 3.6).toFixed(0).padStart(3)} km/h   ${state}`,
    t ? `despegue: ${t.cause} a ${(t.speed * 3.6).toFixed(0)} km/h` : '',
    l
      ? `aterrizaje: ${l.airTime.toFixed(2)} s, cabeceo ${l.pitchError.toFixed(0)}°, lateral ${l.rollError.toFixed(0)}°, ` +
        `rumbo ${l.yawError.toFixed(0)}° → ` +
        (l.crash
          ? `caída (${l.crash})`
          : l.zone === 'sucio'
            ? `sucio, −${(l.speedLoss * 100).toFixed(0)} % velocidad`
            : 'limpio')
      : '',
    world ? `trail: t ${progress()}` : 'pista de pruebas',
    `${fps} fps`,
  ];
  hud.textContent = lines.join('\n');
}

// --- Bucle: física fija a 60 Hz, render interpolado ---
const STEP = 1 / 60;
let acc = 0;
let last = performance.now();

function frame(now: number): void {
  const realDt = (now - last) / 1000;
  const dt = Math.min(realDt, 0.1);
  last = now;

  if (input.consumePressed('pause')) setPaused(!paused);
  if (!paused) {
    if (!race) {
      if (input.consumePressed('reset')) resetBike();
    } else {
      // R: pulsar = último checkpoint; mantener = carrera entera. En la meta, R o Enter repiten.
      const r = resetKey.update(dt, input.isDown('reset'), input.consumePressed('reset'), raceParams.resetHoldTime);
      const confirm = input.consumePressed('confirm');
      if (race.state === 'finished') {
        if (r === 'tap' || confirm) restartRace(true);
      } else if (r === 'hold') restartRace(true);
      else if (r === 'tap' && race.state !== 'ready') respawn();
      // En la salida, la bici espera parada hasta W o Espacio.
      if (race.state === 'ready' && (input.consumePressed('forward') || input.consumePressed('jump'))) startRun();
    }
  }

  // Parada en la línea de salida: no corre la física (no se va cuesta abajo).
  const waiting = race?.state === 'ready';
  if (waiting) acc = 0;

  if (!paused && !waiting) {
    acc += dt;
    let steps = 0;
    while (acc >= STEP && steps < 6) {
      prev.x = bike.x;
      prev.y = bike.y;
      prev.z = bike.z;
      // Tras la meta la bici frena sola y no hace caso de las teclas.
      const done = race?.state === 'finished';
      const bi: BikeInput = done
        ? { steer: 0, forward: false, back: true, crouch: false, jump: false, tricks: { whip: 0, tabletop: false, noHander: false } }
        : {
            steer: input.steer,
            forward: input.isDown('forward'),
            back: input.isDown('back'),
            crouch: input.isDown('crouch'),
            jump: input.consumePressed('jump'),
            tricks: {
              whip: (input.isDown('trickRight') ? 1 : 0) - (input.isDown('trickLeft') ? 1 : 0),
              tabletop: input.isDown('trickUp'),
              noHander: input.isDown('trickDown'),
            },
          };
      bike.step(STEP, bi);
      acc -= STEP;
      steps++;
      if (race && !bike.crashed) for (const e of race.step(STEP, bike.x, bike.z)) handleRaceEvent(e);
      else if (race?.state === 'running') race.time += STEP; // caído, el cronómetro sigue
    }
    if (steps === 6) acc = 0;

    if (bike.landings !== seenLandings) {
      seenLandings = bike.landings;
      if (bike.lastLanding) {
        rig.landingImpact(bike.lastLanding.impact);
        fx.landing(bike.lastLanding.impact, bike.x, bike.y, bike.z);
      }
      showTrickResult();
    }
    if (bike.crashed && race?.state !== 'finished') {
      if (crashTimer === 0) flash('¡Caída!', 0.6);
      crashTimer += dt;
      if (crashTimer >= raceParams.crashRespawnDelay) {
        crashTimer = 0;
        respawn();
      }
    }
  }

  const alpha = paused ? 1 : acc / STEP;
  renderPos.x = prev.x + (bike.x - prev.x) * alpha;
  renderPos.y = prev.y + (bike.y - prev.y) * alpha;
  renderPos.z = prev.z + (bike.z - prev.z) * alpha;
  const frameDt = paused ? 0 : dt;
  model.update(renderPos, bike.forward, bike.up, frameDt, bike);

  // La cámara sigue la dirección de avance, no la rotación de la bici en el aire.
  const travel = bike.travelYaw;
  rig.update(frameDt, renderPos, Math.sin(travel), Math.cos(travel), bike.totalSpeed, bike.grounded && !bike.crashed);
  fx.update(frameDt, renderPos, bike, Math.sin(travel), Math.cos(travel));

  world?.updateVisibility(renderPos.x, renderPos.z, lightParams.fogFar, lightParams.terrainShadows >= 0.5);
  env.update(renderPos, camera.position);

  updateTrickText(paused ? 0 : dt);
  if (flashTimer > 0) {
    flashTimer -= dt;
    if (flashTimer <= 0) flashEl.hidden = true;
  }

  fpsFrames++;
  fpsTime += realDt;
  if (fpsTime >= 0.5) {
    fps = Math.round(fpsFrames / fpsTime);
    fpsFrames = 0;
    fpsTime = 0;
  }
  updateHud();
  updateRaceHud();

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
