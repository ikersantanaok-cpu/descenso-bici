import * as THREE from 'three';
import './style.css';
import { Bike, type BikeInput } from './game/Bike';
import { CameraRig } from './game/CameraRig';
import { Input } from './game/Input';
import { cameraParams } from './game/params';
import { BikeModel } from './render/BikeModel';
import { buildTrees } from './world/Props';
import { buildTerrainMesh } from './world/TerrainMesh';
import { TEST_TRACK, createTestTrack } from './world/TestTrack';

// --- Render básico ---
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const SKY = 0xf1c99a; // cielo de tarde
const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 45, 170);

const camera = new THREE.PerspectiveCamera(cameraParams.fov, window.innerWidth / window.innerHeight, 0.1, 400);

scene.add(new THREE.HemisphereLight(0xffe2bd, 0x4b5a32, 1.1));
const sun = new THREE.DirectionalLight(0xffd29a, 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
const sc = sun.shadow.camera;
sc.left = -12;
sc.right = 12;
sc.top = 12;
sc.bottom = -12;
sc.near = 1;
sc.far = 120;
scene.add(sun, sun.target);
const SUN_OFFSET = new THREE.Vector3(-25, 45, -20);

// --- Mundo de prueba ---
const ground = createTestTrack();

const dirt = new THREE.Color(0x8b6a45);
const grass = new THREE.Color(0x6a9440);
const darkGrass = new THREE.Color(0x4f7a35);
scene.add(
  buildTerrainMesh(ground, {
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
);
scene.add(
  buildTrees(ground, {
    count: 450,
    xMin: -38,
    xMax: 38,
    zMin: -25,
    zMax: TEST_TRACK.length + 35,
    clearance: 6,
  }),
);

// --- Bici ---
const bike = new Bike(ground);
const model = new BikeModel();
scene.add(model.group);
const rig = new CameraRig(camera, ground);
const input = new Input();

const start = TEST_TRACK.start;
const prev = { x: 0, y: 0, z: 0 };
const renderPos = { x: 0, y: 0, z: 0 };

function resetBike(): void {
  bike.reset(start.x, start.z, start.yaw);
  prev.x = bike.x;
  prev.y = bike.y;
  prev.z = bike.z;
  rig.update(0, bike, Math.sin(bike.yaw), Math.cos(bike.yaw), true);
}
resetBike();

// Solo en desarrollo: acceso desde la consola para depurar (no entra en el build).
if (import.meta.env.DEV) Object.assign(window, { __game: { bike, resetBike } });

// --- HUD ---
const hud = document.getElementById('hud')!;
let fpsFrames = 0;
let fpsTime = 0;
let fps = 0;

function updateHud(): void {
  const t = bike.lastTakeoff;
  const lines = [
    `${(bike.totalSpeed * 3.6).toFixed(0).padStart(3)} km/h   ${bike.grounded ? 'suelo' : 'AIRE'}`,
    t ? `último despegue: ${t.cause} a ${(t.speed * 3.6).toFixed(0)} km/h, ${bike.lastAirTime.toFixed(2)} s en el aire` : '',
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

  if (input.consumePressed('reset')) resetBike();

  acc += dt;
  let steps = 0;
  while (acc >= STEP && steps < 6) {
    prev.x = bike.x;
    prev.y = bike.y;
    prev.z = bike.z;
    const bi: BikeInput = {
      steer: input.steer,
      brake: input.isDown('brake'),
      jump: input.consumePressed('jump'),
    };
    bike.step(STEP, bi);
    acc -= STEP;
    steps++;
  }
  if (steps === 6) acc = 0;

  const alpha = acc / STEP;
  renderPos.x = prev.x + (bike.x - prev.x) * alpha;
  renderPos.y = prev.y + (bike.y - prev.y) * alpha;
  renderPos.z = prev.z + (bike.z - prev.z) * alpha;
  model.update(renderPos, bike.forward, bike.up);

  const hx = bike.forward.x;
  const hz = bike.forward.z;
  const hl = Math.hypot(hx, hz) || 1;
  rig.update(dt, renderPos, hx / hl, hz / hl);

  sun.position.set(renderPos.x + SUN_OFFSET.x, renderPos.y + SUN_OFFSET.y, renderPos.z + SUN_OFFSET.z);
  sun.target.position.set(renderPos.x, renderPos.y, renderPos.z);

  fpsFrames++;
  fpsTime += realDt;
  if (fpsTime >= 0.5) {
    fps = Math.round(fpsFrames / fpsTime);
    fpsFrames = 0;
    fpsTime = 0;
  }
  updateHud();

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
