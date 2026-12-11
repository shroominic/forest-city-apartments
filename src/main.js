import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { buildGround, loadGroundMaps } from './ground.js';
import { buildWater } from './water.js';
import { buildBuildings } from './buildings.js';
import { loadLandmarks } from './landmarks/index.js';
import { apply as baliStyle } from './looks/bali.js'; // the visual style of the site
import { buildRoads } from './roads.js';
import { createFrameLoop, renderRatio } from './map-performance.js';
import { attributes, canvas, context, quality } from './map-context.js';
import lowTerrain from './assets/terrain-low.json';
import { loadTerrain } from './terrain.js';
import { createBoundary } from './boundary.js';
import { createExplorer } from './apartments/explorer.js';

const $ = (s) => document.querySelector(s);
const viewport = $('#viewport');
const lowTerrainUrl = new URL('./assets/terrain-low.bin', import.meta.url).href;
const lowTreesUrl = new URL('./assets/trees-low.bin', import.meta.url).href;
let pixelScale = 1;
function resizeBuffer(scale = pixelScale) {
  pixelScale = scale;
  const width = viewport.clientWidth, height = viewport.clientHeight;
  if (!width || !height) return;
  renderer.setDrawingBufferSize(width, height, renderRatio(quality, width, height, window.devicePixelRatio, scale));
}
const frames = createFrameLoop(render, quality, resizeBuffer);
const invalidate = frames.invalidate;
let abandoned = false;
function background(task) {
  const run = () => {
    if (abandoned) return;
    if (document.hidden) {
      document.addEventListener('visibilitychange', run, { once: true });
      return;
    }
    Promise.resolve().then(task).catch(error => console.warn('Optional map details could not load.', error));
  };
  if (window.requestIdleCallback) window.requestIdleCallback(run, { timeout: 1600 });
  else setTimeout(run, 80);
}

const progress = (p) => { $('#loading .bar i').style.width = p + '%'; };
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
// The entry module already opened this context when it checked device support.
const renderer = new THREE.WebGLRenderer({ ...attributes, canvas, context });
resizeBuffer();
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.5;
renderer.shadowMap.enabled = !quality.low;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.type = THREE.PCFShadowMap;
$('#app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xbcd3e6, 0.00006);
const camera = new THREE.PerspectiveCamera(42, viewport.clientWidth / viewport.clientHeight, 2, 140000);
camera.position.set(-2600, 1700, 3300);

const controls = new MapControls(camera, renderer.domElement);
controls.target.set(-200, 0, -100);
controls.enableDamping = false;
controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
controls.mouseButtons.RIGHT = THREE.MOUSE.PAN;
controls.touches.ONE = THREE.TOUCH.ROTATE;
controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;
controls.maxPolarAngle = Math.PI * 0.492;
controls.minDistance = 25; controls.maxDistance = 26000;
controls.zoomToCursor = true;
controls.update();

// ------------------------------------------------------------------ sky + light
const sky = new Sky();
sky.scale.setScalar(450000);
scene.add(sky);
const skyU = sky.material.uniforms;
skyU.turbidity.value = 5; skyU.rayleigh.value = 1.4; skyU.mieCoefficient.value = 0.004; skyU.mieDirectionalG.value = 0.8;

const sun = new THREE.DirectionalLight(0xffffff, 3);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(2048);
sun.shadow.bias = -0.0003;
scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight(0xcfe4ff, 0x5a6048, 0.9);
scene.add(hemi);

let pmrem;
const envScene = new THREE.Scene();
let envRT = null, envTimer = 0;
function refreshEnv() {
  if (quality.low) return;
  clearTimeout(envTimer);
  envTimer = setTimeout(() => background(() => {
    pmrem ??= new THREE.PMREMGenerator(renderer);
    const s2 = new Sky(); s2.scale.setScalar(450000);
    for (const k of Object.keys(skyU)) { const v = skyU[k].value; if (v && v.isVector3) s2.material.uniforms[k].value.copy(v); else s2.material.uniforms[k].value = v; }
    envScene.clear(); envScene.add(s2);
    const prevExp = renderer.toneMappingExposure;
    const rt = pmrem.fromScene(envScene, 0, 1, 500000);
    renderer.toneMappingExposure = prevExp;
    envScene.clear();
    s2.geometry.dispose();
    s2.material.dispose();
    if (envRT) envRT.dispose();
    envRT = rt; scene.environment = rt.texture;
    scene.environmentIntensity = state.night > 0.5 ? 0.3 : 0.22;
    invalidate();
  }), 120);
}

// the visual style (src/looks) may add per-frame work or take over rendering
const look = { frame: [], render: null, resize: [] };
const state = { time: 15.5, night: 0, sunDir: new THREE.Vector3() };
let water, buildings, roads, ground, boundary, explorer, style;

const C = (h) => new THREE.Color(h);
const FOG_DAY = C(0xa9c6df), FOG_DUSK = C(0xe6ad84), FOG_NIGHT = C(0x16253d);
const SUN_DAY = C(0xffedd0), SUN_DUSK = C(0xff9a55);
function setTime(h) {
  state.time = h;
  // near the equator: sunrise about 07:00, sunset about 19:10 local time
  const el = Math.sin(((h - 7) / 12.2) * Math.PI) * 80; // degrees
  const az = 90 + ((h - 7) / 12.2) * 180; // E -> S -> W
  const er = THREE.MathUtils.degToRad(el), ar = THREE.MathUtils.degToRad(az);
  const dir = new THREE.Vector3(Math.cos(er) * Math.sin(ar), Math.sin(er), -Math.cos(er) * Math.cos(ar));
  state.sunDir.copy(dir);
  const night = THREE.MathUtils.smoothstep(-el, -4, 14); // 0 day .. 1 night
  const dusk = Math.max(0, 1 - Math.abs(el - 4) / 16) * (1 - night * 0.6);
  state.night = night;
  skyU.sunPosition.value.copy(dir);
  skyU.rayleigh.value = 1.3 + dusk * 1.6;
  const lightDir = night > 0.6 ? new THREE.Vector3(-0.35, 0.72, 0.42).normalize() : dir.clone().setY(Math.max(dir.y, 0.06)).normalize();
  state.lightDir = lightDir;
  sun.color.copy(SUN_DAY).lerp(SUN_DUSK, dusk);
  if (night > 0.6) sun.color.set(0x8fa8ff);
  sun.intensity = night > 0.6 ? 0.5 : THREE.MathUtils.lerp(3.5, 1.7, dusk) * (1 - night);
  hemi.intensity = THREE.MathUtils.lerp(0.3, 0.62, night);
  hemi.color.set(0xcfe4ff).lerp(C(0x5a74ad), night);
  hemi.groundColor.set(0x5a6048).lerp(C(0x2a3140), night);
  // the analytic sky goes black right after sunset: use a blue-hour / night colour instead
  sky.visible = night < 0.35;
  scene.background = sky.visible ? null : C(0x3b5580).lerp(C(0x0b1526), THREE.MathUtils.smoothstep(night, 0.35, 1));
  const fog = FOG_DAY.clone().lerp(FOG_DUSK, dusk * 0.8).lerp(FOG_NIGHT, night);
  if (night >= 0.35) fog.copy(scene.background || C(0x3b5580).lerp(C(0x0b1526), THREE.MathUtils.smoothstep(night, 0.35, 1)));
  scene.fog.color.copy(fog);
  renderer.toneMappingExposure = THREE.MathUtils.lerp(0.45, 0.95, night);
  if (water) {
    const u = water.uniforms;
    u.uSunDir.value.copy(dir); u.uNight.value = night;
    u.uSunColor.value.copy(sun.color).multiplyScalar(night > 0.6 ? 0.15 : 1);
    u.uFogColor.value.copy(fog);
    u.uHorizon.value.copy(fog).lerp(C(0xffffff), 0.12 * (1 - night));
    u.uZenith.value.copy(C(0x2f6fc0)).lerp(C(0x4a4a78), dusk * 0.6).lerp(C(0x02050c), night);
    u.uFogDensity.value = scene.fog.density;
  }
  if (buildings) buildings.uniforms.uNight.value = night;
  if (roads) { roads.lampMat.opacity = night; roads.lampPoints.visible = night > 0.02; }
  refreshEnv();
}

let shadowTarget = new THREE.Vector3(Infinity, Infinity, Infinity);
let shadowDistance = 0, shadowFocus, shadowRevision = 0, previousRevision = -1;
function updateShadow() {
  if (!renderer.shadowMap.enabled) return;
  const d = camera.position.distanceTo(controls.target);
  const R = THREE.MathUtils.clamp(d * 0.75, 260, 2600);
  const focus = document.querySelector('#info-card[data-interior]')?.dataset.unitId;
  if (previousRevision === shadowRevision && focus === shadowFocus &&
      Math.abs(R - shadowDistance) < R * .08 && shadowTarget.distanceToSquared(controls.target) < (R * .035) ** 2) return;
  shadowTarget.copy(controls.target);
  shadowDistance = R;
  shadowFocus = focus;
  previousRevision = shadowRevision;
  renderer.shadowMap.needsUpdate = true;
  const cam = sun.shadow.camera;
  if (Math.abs(cam.right - R) > R * 0.08) {
    cam.left = -R; cam.right = R; cam.top = R; cam.bottom = -R; cam.near = 200; cam.far = 14000;
    cam.updateProjectionMatrix();
    sun.shadow.normalBias = R / 900;
  }
  sun.target.position.copy(controls.target);
  sun.position.copy(controls.target).addScaledVector(state.lightDir || state.sunDir, 7000);
}

// ------------------------------------------------------------------ boot
async function boot() {
  progress(12);
  const response = await fetch('data/scene.json');
  if (!response.ok) throw new Error('Island data could not load (' + response.status + ')');
  const data = await response.json();
  const [maps, landmarks] = await Promise.all([
    loadGroundMaps(renderer),
    loadTerrain(quality.low ? { ...data.meta.terrain, ...lowTerrain } : data.meta.terrain,
      quality.low ? lowTerrainUrl : undefined).then(() => loadLandmarks(data, quality)),
  ]);
  progress(35); await nextFrame();
  ground = buildGround(data, maps, quality); scene.add(ground.group);
  water = buildWater(data); scene.add(water.mesh);
  progress(52); await nextFrame();
  buildings = buildBuildings(data, landmarks, quality); scene.add(buildings.mesh, buildings.highlight);
  progress(72); await nextFrame();
  roads = buildRoads(data); scene.add(roads.mesh, roads.decks, roads.lampPoints); if (roads.rails) scene.add(roads.rails);
  for (const object of landmarks.objects) scene.add(object);
  boundary = createBoundary({ scene, camera, controls, data, low: quality.low });
  const hooks = { frame: (f) => look.frame.push(f), render: (f) => { look.render = f; }, resize: (f) => look.resize.push(f) };
  style = baliStyle({ renderer, scene, camera, controls, sun, hemi, sky, skyU, refreshEnv, state, setTime,
    data, ground, water, buildings, roads, boundary, hooks, quality, background, invalidate });
  explorer = createExplorer({ data, scene, camera, controls, canvas: renderer.domElement, buildings, boundary, overview: boundary.overview, invalidate });
  explorer.resetView();
  boundary.clampCamera();
  await explorer.openLinkedHome();
  progress(100);
  $('#loading').hidden = true;
  if (import.meta.env.DEV) window.fc = { data, scene, buildings, camera, controls, explorer, THREE };
  invalidate();
  // Show the interactive island before loading foliage; a deep link can open
  // a building even while trees are still on the network.
  requestAnimationFrame(() => background(async () => {
    const { buildTrees } = await import('./trees.js');
    const trees = await buildTrees(quality.low ? lowTreesUrl : undefined, undefined, landmarks.clear);
    style.addTrees(trees);
    scene.add(trees);
    shadowRevision++;
    invalidate();
  }));
}

// ------------------------------------------------------------------ loop
let lastCameraChange = -Infinity;
function render(dt) {
  if (abandoned || !explorer) return;
  explorer.stepCamera();
  controls.update();
  if (!explorer.isFocused()) boundary.clampCamera();
  const d = camera.position.distanceTo(controls.target);
  camera.near = THREE.MathUtils.clamp(Math.min(d, camera.position.y) * 0.02, 0.15, 60);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  explorer.update();
  scene.fog.density = THREE.MathUtils.clamp(0.000075 - camera.position.y * 0.000000012, 0.000022, 0.000075);
  boundary?.update(dt, { night: state.night, fogColor: scene.fog.color, sunDir: state.sunDir });
  if (water) { water.uniforms.uTime.value += dt; water.uniforms.uFogDensity.value = scene.fog.density; }
  updateShadow();
  buildings.update(camera, controls.target);
  if (d < 700 && !quality.low) {
    ground.requestDetail(invalidate);
    if (!explorer.isAnimating() && !document.querySelector('#info-card[data-interior]')) style.requestGarden();
  }
  for (const f of look.frame) f(dt);
  if (look.render && pixelScale >= .85) look.render(dt); else renderer.render(scene, camera);
  return explorer.isAnimating() || performance.now() - lastCameraChange < 90;
}
controls.addEventListener('change', () => {
  lastCameraChange = performance.now();
  invalidate();
});
THREE.DefaultLoadingManager.onLoad = invalidate;
renderer.domElement.addEventListener('webglcontextrestored', () => {
  shadowRevision++;
  invalidate();
});
const viewportObserver = new ResizeObserver(() => {
  const width = viewport.clientWidth, height = viewport.clientHeight;
  if (!width || !height) return;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  resizeBuffer();
  invalidate();
  for (const resize of look.resize) resize(width, height);
});
viewportObserver.observe(viewport);

export async function startIsland() {
  try {
    await boot();
  } catch (error) {
    abandoned = true;
    viewportObserver.disconnect();
    controls.dispose();
    clearTimeout(envTimer);
    renderer.dispose();
    throw error;
  }
}
