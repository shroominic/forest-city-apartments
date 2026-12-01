import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { buildGround } from './ground.js';
import { buildWater } from './water.js';
import { buildBuildings } from './buildings.js';
import { loadLandmarks } from './landmarks/index.js';
import { apply as baliStyle } from './looks/bali.js'; // the visual style of the site
import { buildRoads } from './roads.js';
import { buildTrees } from './trees.js';
import { loadTerrain } from './terrain.js';
import { buildPins } from './extras.js';
import { initPitch, PLACES } from './pitch.js';
import { initLanguage, t } from './i18n.js';
initLanguage();

// the map-edge module (clouds + camera limits) is picked up when the file exists
const createBoundary = Object.values(import.meta.glob('./boundary.js', { eager: true }))[0]?.createBoundary;
// dev only: unpublished style drafts in looks/drafts, a local folder that may not exist
const draftLooks = import.meta.env.DEV ? import.meta.glob('./looks/drafts/index.js') : {};

// ------------------------------------------------------------------ join popup
const JOIN = {
  // Receives POST {"email": "..."} and answers {"ok": true} when saved. Live: worker/index.js (Cloudflare D1).
  // The Vite dev server has its own stand-in (saves to private/waitlist.csv).
  ENDPOINT: import.meta.env.VITE_JOIN_ENDPOINT || '/api/join',
  // only https:// links are used
  WHATSAPP_URL: 'https://chat.whatsapp.com/BXG3ZaZTRQzKMv8Tze10Bc',
};

const $ = (s) => document.querySelector(s);
const COARSE = window.matchMedia('(pointer: coarse)').matches;
const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// island points that the first view keeps on screen: [east, north, height]
const HERO_POINTS = [[-420, -520, 0], [650, -150, 0], [560, -480, 90], [-560, 80, 40]];
const progress = (p) => { $('#loading .bar i').style.width = p + '%'; };
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
function showError(e) {
  console.error(e);
  const el = $('#loadingText');
  el.hidden = false;
  el.textContent = t('The 3D view could not load on this device. Please reload the page.');
  $('#loading .bar').hidden = true;
}

// ------------------------------------------------------------------ pitch: move the map to a place
let pitchUI = null;
let viewBefore = null; // where the camera was before the first place popup opened
function leavePlace() {
  clearSelection();
  if (!viewBefore) return;
  stopAuto();
  flyTo(viewBefore, REDUCED ? 0.01 : 1.6);
  viewBefore = null;
}
/** Looks at the place's pin or building from the south-west; on wide screens it stays left of the side panel. */
function focusPlace(data, id) {
  const place = PLACES[id];
  if (!place) return;
  let at = (data.pins || []).find((p) => p.kind === place.pin)?.p, height = 40;
  const label = place.at || place.match;
  const found = data.buildings.filter((b) => b.label === label);
  if (!at && found.length) {
    let e = 0, n = 0, k = 0;
    for (const b of found) for (let i = 0; i < b.r[0].length; i += 2) { e += b.r[0][i]; n += b.r[0][i + 1]; k++; }
    at = [e / k, n / k];
  }
  if (!at) return;
  if (found.length) height = Math.min(90, Math.max(...found.map((b) => b.h)) * 0.6);
  if (place.look != null) height = place.look; // e.g. an entrance on the ground floor
  if (place.shift) at = [at[0] + place.shift[0], at[1] + place.shift[1]];
  const target = new THREE.Vector3(at[0], height, -at[1]);
  const phone = window.innerWidth <= 700;
  const offset = phone ? new THREE.Vector3(-130, 540, 340) : new THREE.Vector3(-230, 250, 420);
  // phone: the panel covers the lower part, so look at a point in front of the place and it shows at the top
  if (phone) target.add(new THREE.Vector3(-0.36, 0, 0.93).multiplyScalar(195));
  else target.add(new THREE.Vector3(0.88, 0, 0.48).multiplyScalar(130));    // camera right: keep clear of the panel
  // remember the view to return to; during a camera move that is where the move was going
  if (!viewBefore) viewBefore = tween ? { pos: tween.p1.toArray(), tgt: tween.t1v.toArray() } : { pos: camera.position.toArray(), tgt: controls.target.toArray() };
  stopAuto();
  flyTo({ pos: target.clone().add(offset).toArray(), tgt: target.toArray() }, REDUCED ? 0.01 : 1.8);
}

// ------------------------------------------------------------------ join popup (email first, social links; no tracking)
function initJoin() {
  const dialog = $('#join'), form = $('#joinForm'), input = $('#joinEmail');
  const status = form.querySelector('.join-status'), button = form.querySelector('button[type="submit"]');
  const say = (text, kind = '') => { status.textContent = t(text); status.dataset.kind = kind; };
  for (const a of dialog.querySelectorAll('.join-links a')) {
    const url = JOIN[a.dataset.link];
    if (/^https:\/\//.test(url || '')) { a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; continue; }
    a.classList.add('soon');
    a.setAttribute('aria-disabled', 'true');
    const small = document.createElement('small'); small.textContent = t('soon'); a.append(small);
  }
  $('#joinOpen').addEventListener('click', () => { say(''); dialog.showModal(); });
  dialog.querySelector('.join-x').addEventListener('click', () => dialog.close());
  // a click on the dimmed area outside the box closes it
  dialog.addEventListener('click', (e) => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = input.value.trim();
    if (!email || !input.checkValidity() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { say('Enter a valid email address.', 'bad'); input.focus(); return; }
    button.disabled = true;
    say('Sending…');
    try {
      const r = await fetch(JOIN.ENDPOINT, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) });
      if (r.status === 429) { say('Too many tries. Please wait a minute.', 'bad'); return; }
      // success only when the endpoint itself says it saved the address
      if (!r.ok || (await r.json()).ok !== true) throw new Error('HTTP ' + r.status);
      form.reset();
      say('You are on the list.', 'good');
    } catch (err) {
      console.warn(err);
      say('That did not work. Please try again.', 'bad');
    } finally { button.disabled = false; }
  });
}
initJoin();

// ------------------------------------------------------------------ renderer / scene
let renderer;
try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false }); }
catch (e) { showError(e); throw e; }
renderer.setPixelRatio(Math.min(window.devicePixelRatio, COARSE ? 1.75 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.5;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
$('#app').appendChild(renderer.domElement);

const labelRenderer = new CSS2DRenderer({ element: $('#labels') });
labelRenderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xbcd3e6, 0.00006);
const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 2, 140000);
camera.position.set(-2600, 1700, 3300);

const controls = new MapControls(camera, renderer.domElement);
controls.target.set(-200, 0, -100);
controls.enableDamping = true; controls.dampingFactor = 0.08;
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
sun.shadow.mapSize.setScalar(COARSE ? 2048 : 4096);
sun.shadow.bias = -0.0003;
scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight(0xcfe4ff, 0x5a6048, 0.9);
scene.add(hemi);

const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene();
let envRT = null, envTimer = 0;
function refreshEnv() {
  clearTimeout(envTimer);
  envTimer = setTimeout(() => {
    const s2 = new Sky(); s2.scale.setScalar(450000);
    for (const k of Object.keys(skyU)) { const v = skyU[k].value; if (v && v.isVector3) s2.material.uniforms[k].value.copy(v); else s2.material.uniforms[k].value = v; }
    envScene.clear(); envScene.add(s2);
    const prevExp = renderer.toneMappingExposure;
    const rt = pmrem.fromScene(envScene, 0, 1, 500000);
    renderer.toneMappingExposure = prevExp;
    if (envRT) envRT.dispose();
    envRT = rt; scene.environment = rt.texture;
    scene.environmentIntensity = state.night > 0.5 ? 0.3 : 0.22;
  }, 120);
}

// the visual style (src/looks) may add per-frame work or take over rendering
const look = { frame: [], render: null, resize: [] };
const state = { time: 15.5, night: 0, sunDir: new THREE.Vector3() };
let water, buildings, roads, ground, trees, boundary, pins;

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

function updateShadow() {
  const d = camera.position.distanceTo(controls.target);
  const R = THREE.MathUtils.clamp(d * 0.75, 260, 2600);
  const cam = sun.shadow.camera;
  if (Math.abs(cam.right - R) > R * 0.08) {
    cam.left = -R; cam.right = R; cam.top = R; cam.bottom = -R; cam.near = 200; cam.far = 14000;
    cam.updateProjectionMatrix();
    sun.shadow.normalBias = R / 900;
  }
  sun.target.position.copy(controls.target);
  sun.position.copy(controls.target).addScaledVector(state.lightDir || state.sunDir, 7000);
}

// ------------------------------------------------------------------ camera moves
let tween = null;
function flyTo(p, dur = 2.4) {
  tween = { t0: performance.now(), dur: dur * 1000, p0: camera.position.clone(), t0v: controls.target.clone(), p1: new THREE.Vector3(...p.pos), t1v: new THREE.Vector3(...p.tgt) };
}
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// ------------------------------------------------------------------ hover and selection
const GENERIC = { residential: 'Residential building', industrial: 'Industrial building', commercial: 'Commercial building', hotel: 'Hotel', civic: 'Community building', roof: 'Shelter' };
// school names in the map data are not shown on the page
const HIDDEN_NAME = /school|sekolah|campus|academy/i;
const nameOf = (b) => [b.label, b.n].find((s) => s && !HIDDEN_NAME.test(s)) || GENERIC[b.k] || 'Building';

const card = $('#card');
const pointer = { x: 0, y: 0, inside: false, dirty: false, down: 0 };
const sel = { hover: null, pinned: null, shown: null, anchor: new THREE.Vector3() };
const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();

function pickAt(x, y) {
  if (!buildings || !buildings.mesh.visible) return null;
  ndc.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = buildings.pick(ray.ray);
  // nothing that the mist hides can be selected
  return hit && boundary?.isVisible && !boundary.isVisible(hit.point) ? null : hit;
}

/** Highlight and card follow the hovered building, or else the pinned one. */
function showSelection() {
  const b = sel.hover || sel.pinned;
  if (buildings) buildings.select(b);
  if (b !== sel.shown) {
    sel.shown = b;
    card.hidden = !b;
    if (b) {
      const whole = buildings.complexName(b); // a complex of several blocks is one building to the visitor
      card.querySelector('strong').textContent = t(whole || nameOf(b));
      card.querySelector('span').textContent = !whole && b.blk != null && b.blk !== '' ? t('Block ' + b.blk) : '';
    }
  }
  placeCard();
}

const _a = new THREE.Vector3();
function placeCard() {
  if (card.hidden) return;
  let x, y, above;
  if (sel.hover && sel.hover !== sel.pinned) { x = pointer.x; y = pointer.y; above = false; }
  else {
    // pinned: the card stands above the roof (it does not cover the building) and follows the camera
    _a.copy(sel.anchor).project(camera);
    if (_a.z > 1 || Math.abs(_a.x) > 1 || Math.abs(_a.y) > 1) { card.style.visibility = 'hidden'; return; }
    x = ((_a.x + 1) / 2) * window.innerWidth; y = ((1 - _a.y) / 2) * window.innerHeight; above = true;
  }
  card.style.visibility = '';
  const w = card.offsetWidth, h = card.offsetHeight, W = window.innerWidth, H = window.innerHeight;
  let cx = above ? x - w / 2 : x + 16, cy = above ? y - h - 14 : y + 16;
  if (!above && cx + w > W - 8) cx = x - w - 16;
  if (!above && cy + h > H - 8) cy = y - h - 16;
  card.style.transform = `translate(${Math.round(THREE.MathUtils.clamp(cx, 8, W - w - 8))}px, ${Math.round(THREE.MathUtils.clamp(cy, 8, H - h - 8))}px)`;
}

function pin(hit, touch) {
  sel.pinned = hit ? hit.b : null;
  if (hit) sel.anchor.set(hit.point.x, buildings.topOf(hit.b), hit.point.z);
  if (touch) sel.hover = null;
  showSelection();
}
function clearSelection() { sel.hover = null; pin(null, false); }

const lastCam = new THREE.Matrix4();
/** At most one raycast per frame, only when the pointer or the camera moved. */
function updateHover() {
  const moved = !lastCam.equals(camera.matrixWorld);
  if (moved) lastCam.copy(camera.matrixWorld);
  if (pointer.inside && !pointer.down && (pointer.dirty || moved)) {
    pointer.dirty = false;
    camera.updateMatrixWorld();
    const hit = pickAt(pointer.x, pointer.y);
    sel.hover = hit ? hit.b : null;
    renderer.domElement.classList.toggle('over', !!hit);
    showSelection();
  } else if (moved) placeCard();
}

function initPointer() {
  const el = renderer.domElement;
  const touches = new Map(); // pointerId -> start position
  let tap = null;
  const endHover = () => { pointer.inside = false; sel.hover = null; el.classList.remove('over'); showSelection(); };
  el.addEventListener('pointerdown', (e) => {
    stopAuto();
    $('#credits details').open = false;
    touches.set(e.pointerId, true);
    pointer.down = touches.size;
    el.classList.add('drag');
    // a tap or click: one finger (or the main button), short, and nearly no movement
    tap = touches.size === 1 && e.button === 0 ? { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId } : null;
  });
  el.addEventListener('pointermove', (e) => {
    if (tap && e.pointerId === tap.id && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > (e.pointerType === 'touch' ? 10 : 5)) tap = null;
    if (e.pointerType === 'touch') return;
    pointer.x = e.clientX; pointer.y = e.clientY; pointer.inside = true; pointer.dirty = true;
  });
  const release = (e) => {
    if (!touches.delete(e.pointerId)) return;
    pointer.down = touches.size;
    if (!touches.size) el.classList.remove('drag');
  };
  // window, not canvas: a drag may end outside the canvas
  window.addEventListener('pointerup', (e) => {
    release(e);
    if (tap && e.pointerId === tap.id && performance.now() - tap.t < 700) {
      const touch = e.pointerType === 'touch';
      if (!touch) { pointer.x = e.clientX; pointer.y = e.clientY; }
      const hit = pickAt(e.clientX, e.clientY);
      pin(hit, touch);
      const id = hit && pitchUI?.placeByLabel((hit.part || hit.b).label); // the part under the finger
      if (id) pitchUI.openPlace(id);
    }
    tap = null;
    pointer.dirty = true;
  });
  window.addEventListener('pointercancel', (e) => { release(e); tap = null; });
  el.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') endHover(); });
  el.addEventListener('wheel', () => { stopAuto(); }, { passive: true });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') clearSelection(); });
}

// ------------------------------------------------------------------ the first view
/**
 * Camera position that shows the main island and all four pins on this screen shape. A landscape screen looks
 * from the south-south-east. A tall phone screen looks due north from the sea (the narrowest framing of the
 * pins) and more from above, so the island fills more of the height.
 */
function heroView(data) {
  const portrait = camera.aspect < 0.85;
  const az = THREE.MathUtils.degToRad(portrait ? -4 : 14); // from due south, towards east
  const el = THREE.MathUtils.degToRad(portrait ? 44 : 25);
  const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  // points that must be in view: the pins, or fixed island points until the data has them
  const pts = (data.pins || []).filter((p) => p.p).map((p) => new THREE.Vector3(p.p[0], (p.h || 20) + 10, -p.p[1]));
  for (const [e, n, y] of HERO_POINTS) pts.push(new THREE.Vector3(e, y, -n));
  // wide screens also keep the west tower lobe in view; on a tall phone that would make the island too small
  if (!portrait) for (const [e, n, y] of [[-1680, 330, 130], [-1480, -300, 130]]) pts.push(new THREE.Vector3(e, y, -n));
  const box = new THREE.Box3().setFromPoints(pts);
  const target = box.getCenter(new THREE.Vector3()); target.y = 20;
  // smallest distance at which every point lands inside the free part of the screen (brand above, buttons below),
  // then slide the target along the ground so the island sits in the middle of that free part
  const cam = camera.clone();
  // short screens (phones on their side) need more room above for the pins and below for the buttons
  const short = window.innerHeight < 480;
  const maxX = portrait ? 0.9 : 0.86, top = short ? 0.36 : 0.66, bottom = portrait ? -0.44 : short ? -0.48 : -0.62;
  const ahead = new THREE.Vector3(-dir.x, 0, -dir.z).normalize();
  const extent = (d) => {
    cam.position.copy(target).addScaledVector(dir, d); cam.lookAt(target); cam.updateMatrixWorld();
    let x = 0, lo = Infinity, hi = -Infinity;
    for (const p of pts) { _a.copy(p).project(cam); x = Math.max(x, _a.z < 1 ? Math.abs(_a.x) : 9); lo = Math.min(lo, _a.y); hi = Math.max(hi, _a.y); }
    return { x, lo, hi };
  };
  let dist = 3000;
  for (let round = 0; round < 4; round++) {
    let near = 300, far = 9000;
    for (let i = 0; i < 22; i++) {
      const mid = (near + far) / 2, e = extent(mid);
      if (e.x <= maxX && e.hi - e.lo <= top - bottom) far = mid; else near = mid;
    }
    dist = far;
    const e = extent(dist);
    // a ground step of one metre moves the picture by about this much in screen units
    const perMetre = Math.sin(el) / (dist * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    target.addScaledVector(ahead, ((e.hi + e.lo) / 2 - (top + bottom) / 2) / perMetre);
  }
  const pos = target.clone().addScaledVector(dir, dist);
  return { pos: pos.toArray(), tgt: target.toArray() };
}

/** Gentle arrival: start a little higher, farther and turned, then settle on the first view. */
function intro(view) {
  camera.position.fromArray(view.pos); controls.target.fromArray(view.tgt);
  if (!REDUCED) {
    const off = camera.position.clone().sub(controls.target);
    off.multiplyScalar(1.4).applyAxisAngle(THREE.Object3D.DEFAULT_UP, THREE.MathUtils.degToRad(22));
    camera.position.copy(controls.target).add(off);
    flyTo(view, 5.5);
    tween.ease = (t) => 1 - Math.pow(1 - t, 3);
  }
  controls.update();
  boundary?.clampCamera();
}
function stopAuto() { tween = null; } // a touch, click or wheel ends a running camera move

// ------------------------------------------------------------------ boot
async function boot() {
  progress(12);
  const data = await (await fetch('data/scene.json')).json();
  await loadTerrain(data.meta.terrain);
  progress(30); await nextFrame();
  ground = buildGround(data, renderer); scene.add(ground.group);
  progress(45); await nextFrame();
  water = buildWater(data); scene.add(water.mesh);
  progress(55); await nextFrame();
  const landmarks = await loadLandmarks(data);
  buildings = buildBuildings(data, landmarks); scene.add(buildings.mesh, buildings.highlight);
  progress(70); await nextFrame();
  roads = buildRoads(data); scene.add(roads.mesh, roads.decks, roads.lampPoints); if (roads.rails) scene.add(roads.rails);
  progress(82); await nextFrame();
  trees = await buildTrees(undefined, undefined, landmarks.clear); scene.add(trees);
  for (const o of landmarks.objects) scene.add(o); // gardens of the landmark models
  pins = buildPins(data, (kind) => pitchUI.openPlace(pitchUI.placeByPin(kind))); scene.add(pins.group);
  pitchUI = initPitch({ openJoin: () => $('#joinOpen').click(), focus: (id) => focusPlace(data, id), blur: leavePlace });
  $('#whyOpen').addEventListener('click', () => pitchUI.openPitch());
  progress(94); await nextFrame();
  boundary = createBoundary?.({ scene, camera, controls, data });
  initPointer();
  setTime(state.time);
  const hooks = { frame: (f) => look.frame.push(f), render: (f) => { look.render = f; }, resize: (f) => look.resize.push(f) };
  const styleContext = { renderer, scene, camera, controls, sun, hemi, sky, skyU, refreshEnv, state, setTime, data, ground, water, buildings, roads, trees, pins, boundary, hooks };
  // dev only: ?look=<name> shows a style draft instead (?look=plain: no style)
  const draft = import.meta.env.DEV ? new URLSearchParams(location.search).get('look') : null;
  if (!draft || draft === 'bali') await baliStyle(styleContext);
  else if (import.meta.env.DEV && draft !== 'plain') {
    const load = Object.values(draftLooks)[0];
    if (load) await (await load()).applyLook(styleContext);
    else console.error('[look] no style drafts in this copy:', draft);
  }
  intro(heroView(data));
  progress(100);
  $('#loading').classList.add('done');
  setTimeout(() => $('#mapnote')?.classList.add('gone'), 5000); // OpenStreetMap: visible at least 5 s
  // dev only: handles for screenshot and test scripts
  if (import.meta.env.DEV) window.fc = { landmarks: landmarks.info, scene, camera, controls, renderer, data, ground, buildings, roads, trees, water, boundary, setTime, flyTo, heroView, state, sel, pickAt, nameOf, stopAuto, THREE };
}

// ------------------------------------------------------------------ loop
const timer = new THREE.Timer();
timer.connect(document); // no time jump after the tab was hidden
function render() {
  timer.update();
  const dt = Math.min(timer.getDelta(), 0.1);
  if (tween) {
    const k = Math.min(1, (performance.now() - tween.t0) / tween.dur), e = (tween.ease || ease)(k);
    camera.position.lerpVectors(tween.p0, tween.p1, e);
    controls.target.lerpVectors(tween.t0v, tween.t1v, e);
    if (k >= 1) tween = null;
  }
  controls.update();
  boundary?.clampCamera();
  const d = camera.position.distanceTo(controls.target);
  camera.near = THREE.MathUtils.clamp(Math.min(d, camera.position.y) * 0.02, 0.5, 60);
  camera.far = 140000;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  scene.fog.density = THREE.MathUtils.clamp(0.000075 - camera.position.y * 0.000000012, 0.000022, 0.000075);
  boundary?.update(dt, { night: state.night, fogColor: scene.fog.color, sunDir: state.sunDir });
  if (water) { water.uniforms.uTime.value += dt; water.uniforms.uFogDensity.value = scene.fog.density; }
  updateShadow();
  if (buildings) updateHover();
  if (trees) trees.userData.update(camera.position);
  for (const f of look.frame) f(dt);
  if (look.render) look.render(dt); else renderer.render(scene, camera);
  pins?.update(camera, window.innerWidth, window.innerHeight);
  labelRenderer.render(scene, camera);
}
renderer.setAnimationLoop(render);
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight); labelRenderer.setSize(window.innerWidth, window.innerHeight);
  for (const f of look.resize) f(window.innerWidth, window.innerHeight);
});
boot().catch(showError);
