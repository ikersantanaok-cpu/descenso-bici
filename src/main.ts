import * as THREE from 'three';
import './style.css';
import { DebugPanel } from './debug/DebugPanel';
import { JumpEditor } from './debug/JumpEditor';
import { Bike, type BikeInput } from './game/Bike';
import { CameraRig } from './game/CameraRig';
import { GhostRecorder, emptyPose, poseFromBike, type Ghost, type GhostFrame } from './game/Ghost';
import { Input } from './game/Input';
import {
  cameraParams,
  fxParams,
  ghostParams,
  lightParams,
  params,
  raceParams,
  renderParams,
  reliefParams,
  terrainColorParams,
  trickParams,
} from './game/params';
import { formatTime, HoldKey, Race, type RaceEvent } from './game/Race';
import { buildResultView, checkpointText, type Diff } from './game/RunResult';
import { completedSpins, flipName, type TrickName } from './game/Tricks';
import { RunScore, airLine, landingLine, type HudLine } from './game/trickHud';
import { BikeModel } from './render/BikeModel';
import { Environment } from './render/Environment';
import { GhostModel } from './render/GhostModel';
import { RecordStore, browserStorage, trailHash, type SubmitResult } from './save/Storage';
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
    Fantasma: ghostParams,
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
/** Aterrizajes ya sumados a los puntos de la run. */
let scoredLandings = 0;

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
  scoredLandings = bike.landings;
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
const raceScoreEl = document.getElementById('race-score')!;
const raceInfoEl = document.getElementById('race-info')!;
const resultEl = document.getElementById('result')!;
raceEl.hidden = !race;

// --- Fantasma y récords (H5) ---
const ghostModel = new GhostModel();
scene.add(ghostModel.mesh);
const recorder = new GhostRecorder();
const ghostPose = emptyPose();
const ghostFrame: GhostFrame = { ...emptyPose(), sinceTeleport: Infinity };
// El hash se calcula con el JSON tal cual se cargó (antes de que el editor de saltos lo toque).
const store = race ? new RecordStore(browserStorage(), trailDef.name, trailHash(trailDef)) : null;
/** Fantasma y pasos por checkpoint del récord contra los que corre la run actual (se fijan al salir). */
let raceGhost: Ghost | null = null;
let raceSplits: number[] = [];
/** s del fantasma en pantalla (sigue al cronómetro; tras tu meta sigue solo hasta la suya). */
let ghostTime = 0;
/** La run actual: pasos por checkpoint, puntos de trucos y fantasma grabado al llegar a la meta. */
let runSplits: number[] = [];
const runScore = new RunScore();
let runGhost: Ghost | null = null;
/** El editor de saltos ha cambiado el trail: hasta recargar, las runs no guardan récords. */
let trailEdited = false;

/** Toma el récord actual como rival de la próxima run. */
function armGhost(): void {
  raceGhost = store?.records.ghost ?? null;
  raceSplits = store ? [...store.records.splits] : [];
  ghostTime = 0;
}

/** Reaparece en el último checkpoint (o en la salida), ya rodando a respawnSpeed por el camino. */
function respawn(): void {
  if (!race) return resetBike();
  const p = race.respawnPoint();
  resetBike(p, raceParams.respawnSpeed, false);
  race.respawnedAt(p.s);
  recorder.teleport(); // el fantasma saltará aquí sin interpolar
  crashTimer = 0;
}

/** Reinicia la carrera entera. Con `go`, sale ya desde la línea con startSpeed; si no, espera. */
function restartRace(go: boolean): void {
  if (!race) return resetBike();
  race.restart();
  recorder.cancel(); // la grabación a medias se tira; el fantasma guardado no se toca
  armGhost();
  resultEl.hidden = true;
  splitEl.hidden = true;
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
  armGhost();
  runSplits = [];
  runScore.reset();
  runGhost = null;
  recorder.start(poseFromBike(bike, bike.forward, bike.up, ghostPose));
}

/** Meta: guarda los récords (si toca) y pinta la pantalla de resultados. */
function showResult(): void {
  const r = race!.result!;
  const before = store!.records;
  let submit: SubmitResult | null = null;
  let warning: string | null = null;
  if (trailEdited) warning = 'Trail editado en F1: esta run no guarda récords';
  else {
    submit = store!.submit({ time: r.time, splits: runSplits, score: runScore.total, ghost: runGhost });
    warning = submit.warning;
  }
  const v = buildResultView({
    time: r.time,
    medal: r.medal,
    targets: race!.config.targetTimes,
    score: runScore.total,
    prevBestTime: submit ? submit.prevBestTime : before.bestTime,
    prevBestScore: submit ? submit.prevBestScore : before.bestScore,
    newBestTime: submit?.newBestTime ?? false,
    newBestScore: submit?.newBestScore ?? false,
    hadGhost: raceGhost !== null,
    warning,
  });
  const el = (id: string) => document.getElementById(id)!;
  el('result-time').textContent = v.time;
  el('result-time-record').hidden = !v.timeRecord;
  const ghostEl = el('result-ghost');
  ghostEl.textContent = v.ghost?.text ?? '';
  ghostEl.className = v.ghost?.kind ?? '';
  const medalEl = el('result-medal');
  medalEl.textContent = v.medal;
  medalEl.className = v.medalClass;
  el('result-score-text').textContent = v.score;
  el('result-score-record').hidden = !v.scoreRecord;
  el('result-bests').textContent = v.bests;
  el('result-targets').textContent = v.targets;
  el('result-note').textContent = v.note;
  resultEl.hidden = false;
  showRecordsInfo();
}
document.getElementById('result-again')!.addEventListener('click', (e) => {
  (e.currentTarget as HTMLElement).blur();
  restartRace(true);
});

function handleRaceEvent(e: RaceEvent): void {
  if (e.type === 'checkpoint') {
    runSplits[e.index] = e.time;
    const c = checkpointText(e.index, race!.checkpointCount, e.time, raceSplits);
    flash(c.text, 1.2);
    showSplit(c.diff);
  } else if (e.type === 'finish') showResult();
  else if (e.type === 'outOfBounds') {
    flash('¡Fuera de pista!', 0.8);
    respawn();
  }
}

function updateRaceHud(): void {
  if (!race) return;
  raceTimeEl.textContent = race.state === 'free' ? '' : formatTime(race.time);
  // Puntos de trucos de la run, junto al cronómetro (desde que sales hasta la meta).
  const showScore = race.state === 'running' || race.state === 'finished';
  raceScoreEl.hidden = !showScore;
  if (showScore) raceScoreEl.textContent = runScore.text;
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
      if (!trailEdited) notice('Trail editado: hasta recargar la página, las runs no guardan récords', 5);
      trailEdited = true;
      // Si la bici iba por el suelo, se recoloca sobre el suelo nuevo con su rumbo y velocidad.
      if (bike.grounded && !bike.crashed) resetBike({ x: bike.x, z: bike.z, yaw: bike.yaw }, bike.speed);
    },
    tryJump: (s, speed) => {
      // Probar un salto pasa a modo práctica: sin cronómetro hasta mantener R.
      race?.practice();
      recorder.cancel(); // la práctica no graba
      resultEl.hidden = true;
      splitEl.hidden = true;
      resetBike(w.trail.pose(s), speed);
    },
  });
}

// Solo en desarrollo: acceso desde la consola para depurar (no entra en el build).
if (import.meta.env.DEV) Object.assign(window, { __game: { bike, resetBike, race, store, recorder, ghostParams, params, raceParams, trickParams, cameraParams, world } });

// --- Pausa y avisos ---
const pauseEl = document.getElementById('pause')!;
const flashEl = document.getElementById('flash')!;
const trickEl = document.getElementById('trick')!;

/**
 * Texto pequeño de trucos, abajo en el centro: en el aire, el truco o el combo y los puntos del
 * salto; al aterrizar, los puntos cobrados (o perdidos) durante trickTextTime s.
 */
let trickResultTimer = 0;
function showLine(line: HudLine): void {
  trickEl.textContent = line.text;
  trickEl.className = line.kind;
  trickEl.hidden = false;
}
function showTrickResult(): void {
  const r = bike.tricks.lastResult;
  const line = r ? landingLine(r, trickParams) : null;
  if (!line) return;
  showLine(line);
  trickResultTimer = trickParams.trickTextTime;
}
function updateTrickText(dt: number): void {
  if (!bike.grounded && !bike.crashed) {
    // Trucos hechos en el salto: las poses mantenidas, y el 360 y el flip si la vuelta ya está completa.
    const spins = completedSpins(bike.airSpin, params.landCleanYaw);
    const flips = bike.airFlips;
    const flip = flipName(flips);
    const done: TrickName[] = [...bike.tricks.names, ...(spins > 0 ? (['spin'] as const) : []), ...(flip ? [flip] : [])];
    const line = airLine(done, spins, bike.tricks.score(spins, flips), trickParams, flips);
    if (line) {
      showLine(line);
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

// Diferencia con el récord al pasar un checkpoint, bajo el cronómetro (+ en rojo, - en verde).
const splitEl = document.getElementById('race-split')!;
let splitTimer = 0;
function showSplit(d: Diff | null): void {
  if (!d) return;
  splitEl.textContent = d.text;
  splitEl.className = d.kind;
  splitEl.hidden = false;
  splitTimer = ghostParams.splitShowTime;
}

// Avisos pequeños (récords descartados, almacenamiento lleno o bloqueado).
const noticeEl = document.getElementById('notice')!;
let noticeTimer = 0;
function notice(text: string, seconds = 4): void {
  noticeEl.textContent = text;
  noticeEl.hidden = false;
  noticeTimer = seconds;
}

// Sección "Récords" del panel F1: mostrar u ocultar el fantasma y borrar los récords del trail.
const recordsInfo = document.createElement('div');
recordsInfo.className = 'debug-note';
function showRecordsInfo(): void {
  if (!store) return;
  const r = store.records;
  recordsInfo.textContent =
    r.bestTime === null && r.bestScore === null
      ? `${store.trailId}: sin récords`
      : `${store.trailId}: récord ${r.bestTime !== null ? formatTime(r.bestTime) : '—'}, ` +
        `mejor puntuación ${r.bestScore ?? '—'}, fantasma ${r.ghost ? `${r.ghost.count} muestras` : 'no'}`;
}
if (store) {
  const section = panel.addSection('Récords');
  section.append(
    recordsInfo,
    panel.button('Mostrar / ocultar fantasma', () => {
      ghostParams.showGhost = ghostParams.showGhost >= 0.5 ? 0 : 1;
      panel.refresh();
    }),
    panel.button('Borrar récords de este trail', () => {
      const warning = store.clear();
      raceGhost = null;
      raceSplits = [];
      notice(warning ?? `Récords de ${store.trailId} borrados`);
      showRecordsInfo();
    }),
  );
}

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
              tabletop: input.isDown('tabletop'),
              noHander: input.isDown('noHander'),
              flip: (input.isDown('flipFront') ? 1 : 0) - (input.isDown('flipBack') ? 1 : 0),
            },
          };
      bike.step(STEP, bi);
      acc -= STEP;
      steps++;
      // Puntos de trucos de la run: cada aterrizaje en carrera suma lo que dio (0 si fue caída).
      if (bike.landings !== scoredLandings) {
        scoredLandings = bike.landings;
        if (race?.state === 'running' && bike.tricks.lastResult) runScore.add(bike.tricks.lastResult);
      }
      let events: RaceEvent[] = [];
      if (race && !bike.crashed) events = race.step(STEP, bike.x, bike.z);
      else if (race?.state === 'running') race.time += STEP; // caído, el cronómetro sigue
      // Fantasma: pose de la bici con el tiempo del cronómetro; en la meta se cierra la grabación.
      if (race && recorder.active) {
        poseFromBike(bike, bike.forward, bike.up, ghostPose);
        if (race.state === 'finished') runGhost = recorder.finish(race.time, ghostPose);
        else recorder.push(race.time, ghostPose);
      }
      for (const e of events) handleRaceEvent(e);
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

  // Fantasma al ritmo del cronómetro (en la salida espera en la línea; tras tu meta sigue hasta la suya).
  let ghostShown: GhostFrame | null = null;
  if (race && raceGhost && race.state !== 'free') {
    if (race.state === 'ready') ghostTime = 0;
    else if (race.state === 'running') ghostTime = Math.max(0, race.time - (1 - alpha) * STEP);
    else ghostTime += frameDt;
    if (ghostTime <= raceGhost.duration + 0.5) ghostShown = raceGhost.frameAt(ghostTime, ghostFrame);
  }
  ghostModel.update(ghostShown, ghostParams);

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
  if (splitTimer > 0) {
    splitTimer -= dt;
    if (splitTimer <= 0) splitEl.hidden = true;
  }
  if (noticeTimer > 0) {
    noticeTimer -= dt;
    if (noticeTimer <= 0) noticeEl.hidden = true;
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
// Récords guardados del trail (con aviso si se descartan o no se pueden guardar).
if (store) {
  const warning = store.load();
  if (warning) notice(warning, 6);
  armGhost();
  showRecordsInfo();
}
requestAnimationFrame(frame);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
