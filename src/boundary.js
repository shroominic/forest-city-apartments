// Map boundary: the main island sits in a clearing inside a sea of clouds, so the viewer never sees
// where the data ends.
//
// How it works
//  1. One analytic "outside world" function, bndColor(camera, viewRay): sky gradient, two rows of
//     cloud banks on the horizon and a drifting sea of clouds below it. No raymarching.
//  2. A sky dome draws that function wherever there is no geometry.
//  3. Every scene material (and the water shader) blends to the SAME function by the horizontal
//     distance of the fragment from the island centre. At full mist a fragment is pixel-identical to
//     the dome, so land, water or buildings beyond `outer` cannot be seen from any camera position.
//  4. One instanced draw of soft cloud puffs around the ring gives volume and parallax.
//  5. Camera limits keep the view on the island.
//
// All colours here are display (sRGB) values and are applied after tone mapping, so they do not
// depend on the renderer exposure.
import * as THREE from 'three';

// north: > 1 pulls the mist closer on the mainland side (1 = a plain circle)
const DEFAULTS = { cx: -500, cn: 200, clear: 2000, outer: 3200, north: 1.3 };

// ------------------------------------------------------------------ noise texture (tileable)
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function periodicNoise(seed) {
  const r = mulberry(seed);
  const G = new Float32Array(256 * 2);
  for (let i = 0; i < 256; i++) { const a = r() * Math.PI * 2; G[i * 2] = Math.cos(a); G[i * 2 + 1] = Math.sin(a); }
  const P = new Uint8Array(256);
  for (let i = 0; i < 256; i++) P[i] = i;
  for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; [P[i], P[j]] = [P[j], P[i]]; }
  const dot = (ix, iy, per, dx, dy) => { const g = P[(P[ix % per] + (iy % per)) & 255]; return G[g * 2] * dx + G[g * 2 + 1] * dy; };
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  // x, y in [0, per); result about -0.7..0.7
  return (x, y, per) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fade(fx), v = fade(fy);
    const a = dot(ix, iy, per, fx, fy), b = dot(ix + 1, iy, per, fx - 1, fy);
    const c = dot(ix, iy + 1, per, fx, fy - 1), d = dot(ix + 1, iy + 1, per, fx - 1, fy - 1);
    return a + (b - a) * u + (c + (d - c) * u - a - (b - a) * u) * v;
  };
}

// R: soft-billow fbm, G: second billow fbm, B: fine fbm. All stretched to 0..1.
function makeNoiseTexture(size = 256) {
  const chans = [
    { n: periodicNoise(11), base: 4, oct: 5, billow: 0.45 },
    { n: periodicNoise(23), base: 5, oct: 4, billow: 0.65 },
    { n: periodicNoise(37), base: 12, oct: 4, billow: 0.0 },
  ];
  const data = new Uint8Array(size * size * 4).fill(255);
  const buf = new Float32Array(size * size);
  chans.forEach((c, k) => {
    let lo = Infinity, hi = -Infinity;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let sum = 0, amp = 1, f = c.base;
      for (let o = 0; o < c.oct; o++) {
        const v = c.n((x / size) * f, (y / size) * f, f);
        sum += amp * (v * (1 - c.billow) + (Math.abs(v) * 2 - 0.45) * c.billow);
        amp *= 0.52; f *= 2;
      }
      buf[y * size + x] = sum;
      if (sum < lo) lo = sum;
      if (sum > hi) hi = sum;
    }
    for (let i = 0; i < buf.length; i++) data[i * 4 + k] = Math.round(((buf[i] - lo) / (hi - lo)) * 255);
  });
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

// ------------------------------------------------------------------ shared uniforms + GLSL
const raw = (hex) => new THREE.Color().setHex(hex, THREE.LinearSRGBColorSpace); // keep display values as they are

/** Shared by every patched material. Off (x = 0) until createBoundary() runs. */
export const mistUniforms = {
  uBndTex: { value: makeNoiseTexture() },
  uBndRing: { value: new THREE.Vector4(DEFAULTS.cx, -DEFAULTS.cn, DEFAULTS.clear, DEFAULTS.outer) }, // cx, cz, clear, outer
  uBndParam: { value: new THREE.Vector4(0, 0, 0.0008, 1) }, // on, time s, pixel angle, sun strength
  uBndZenith: { value: raw(0x5b92d0) },
  uBndHorizon: { value: raw(0xd0e0ee) },
  uBndLit: { value: raw(0xf5f8fb) },
  uBndShade: { value: raw(0xbacde0) },
  uBndGap: { value: raw(0x93b0cb) },
  uBndSunCol: { value: raw(0xfff0d0) },
  uBndSun: { value: new THREE.Vector3(0.3, 0.8, 0.2).normalize() },
  uBndNorth: { value: DEFAULTS.north },
};

// ring coordinate: 0 at `clear`, 1 at `outer`; at 0.85 and beyond everything is fully hidden
const RING_GLSL = /* glsl */ `
float bndU(vec2 xz) {
  vec2 q = xz - uBndRing.xy;
  if (q.y < 0.0) q.y *= uBndNorth; // -z is north
  return (length(q) - uBndRing.z) / (uBndRing.w - uBndRing.z);
}
`;

/** Fragment-shader declarations. Needs `cameraPosition` (three declares it). */
export const MIST_PARS = /* glsl */ `
uniform sampler2D uBndTex;
uniform vec4 uBndRing, uBndParam;
uniform vec3 uBndZenith, uBndHorizon, uBndLit, uBndShade, uBndGap, uBndSunCol, uBndSun;
uniform float uBndNorth;
${RING_GLSL}
// explicit LOD: the same pixel gives the same value in the dome and in any material
vec4 bndTex(vec2 p, float period, float foot) {
  return textureLod(uBndTex, p / period, max(0.0, log2(foot * 256.0 / period)));
}

// 0 inside the clearing, 1 (fully hidden) before the outer radius
float bndMask(vec3 wp) {
  if (uBndParam.x < 0.5) return 0.0;
  float u = bndU(wp.xz);
  if (u <= -0.2) return 0.0;
  if (u >= 0.85) return 1.0;
  float far = distance(wp, cameraPosition);
  // almost level views squeeze the ring into a few pixels: start a soft haze a little earlier there
  float level = 1.0 - smoothstep(0.015, 0.13, abs(wp.y - cameraPosition.y) / max(far, 1.0));
  float haze = smoothstep(-0.2, 0.55, u) * level;
  if (u <= 0.0) return haze;
  float foot = far * uBndParam.z;
  float t = uBndParam.y;
  float n = bndTex(wp.xz + vec2(t * 9.0, t * 3.0), 2300.0, foot).r * 0.66
          + bndTex(wp.xz + vec2(-t * 5.0, t * 8.0), 710.0, foot).g * 0.34;
  float wisps = smoothstep(0.0, 0.62, u + (n - 0.5) * 1.7 - 0.05) * smoothstep(0.0, 0.16, u);
  float m = mix(wisps, smoothstep(0.02, 0.8, u), 0.3);
  return max(max(m, haze), smoothstep(0.55, 0.85, u));
}

vec3 bndBank(vec3 col, float az, float el, float freq, float row, float base, float amp, float haze) {
  float n = textureLod(uBndTex, vec2(az * freq + uBndParam.y * 0.0004, row), 1.0).r;
  float d = textureLod(uBndTex, vec2(az * freq * 7.0 - uBndParam.y * 0.001, el * 6.0 + row), 1.0).g;
  float top = base + amp * smoothstep(0.25, 0.8, n) + (d - 0.45) * 0.028;
  float body = (1.0 - smoothstep(top - 0.012, top + 0.006, el)) * smoothstep(-0.055, 0.004, el);
  float rim = smoothstep(top - 0.045, top, el) * (0.55 + 0.45 * d);
  vec3 c = mix(mix(uBndShade, uBndHorizon, 0.35), uBndLit, rim);
  return mix(col, mix(c, uBndHorizon, haze), body);
}

// everything that is not the island: sky above, horizon cloud banks, sea of clouds below
vec3 bndColor(vec3 ro, vec3 rd) {
  float t = uBndParam.y;
  vec3 col = mix(uBndHorizon, uBndZenith, pow(smoothstep(0.0, 0.55, max(rd.y, 0.0)), 0.65));
  float sd = max(dot(rd, uBndSun), 0.0);
  vec3 glow = uBndSunCol * (pow(sd, 6.0) * 0.12 + pow(sd, 90.0) * 0.25 + pow(sd, 1600.0) * 0.8) * uBndParam.w;
  col += glow;
  if (rd.y < 0.0) {
    float down = -rd.y;
    float dist = (max(ro.y, 0.0) + 220.0) / max(down, 0.006);
    vec2 p = ro.xz + rd.xz * dist;
    float foot = dist * uBndParam.z / sqrt(max(down, 0.04));
    vec2 w = vec2(t * 11.0, t * 4.0);
    vec2 s = normalize(uBndSun.xz + vec2(1e-4)) * 110.0;
    float a = bndTex(p + w, 4200.0, foot).r;
    float b = bndTex(p - w * 0.6, 1300.0, foot).g;
    float h = a * 0.62 + b * 0.38;
    float h2 = bndTex(p + w + s, 4200.0, foot).r * 0.62 + bndTex(p - w * 0.6 + s, 1300.0, foot).g * 0.38;
    float lit = clamp(0.52 + (h - h2) * 2.6 + (h - 0.5) * 0.9, 0.0, 1.0);
    vec3 sea = mix(uBndGap, mix(uBndShade, uBndLit, lit), smoothstep(0.17, 0.57, h));
    sea = mix(sea, uBndHorizon, smoothstep(3000.0, 24000.0, dist));
    col = mix(uBndHorizon + glow, sea, smoothstep(0.0, 0.08, down));
  }
  float el = rd.y / max(length(rd.xz), 1e-3);
  if (el > -0.055 && el < 0.17) {
    float az = atan(rd.z, rd.x) * 0.15915494;
    col = bndBank(col, az, el, 3.0, 0.21, 0.010, 0.095, 0.52);
    col = bndBank(col, az, el, 5.0, 0.67, -0.006, 0.048, 0.16);
  }
  // dither against banding
  col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  return col;
}

// blend a finished (display space) colour into the mist; m comes from bndMask()
vec3 bndApply(vec3 col, vec3 wp, float m) {
  vec3 sea = bndColor(cameraPosition, normalize(wp - cameraPosition));
  return mix(col, mix(sea, uBndLit, 0.4 * (1.0 - m)), m);
}
`;

// ------------------------------------------------------------------ patch built-in materials
const patched = new WeakSet();

function patchMaterial(mat) {
  if (patched.has(mat)) return;
  patched.add(mat);
  if (mat.isShaderMaterial) return; // water includes the mist itself; other custom shaders stay as they are
  const compile = mat.onBeforeCompile;
  // the default key is the source of onBeforeCompile: read it before replacing the hook
  const key = mat.customProgramCacheKey();
  mat.onBeforeCompile = function (sh, renderer) {
    compile.call(this, sh, renderer);
    if (!sh.vertexShader.includes('#include <project_vertex>') || !sh.fragmentShader.includes('#include <fog_fragment>')) return;
    Object.assign(sh.uniforms, mistUniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBndW;\nuniform vec4 uBndRing, uBndParam;\nuniform float uBndNorth;\n' + RING_GLSL)
      .replace('#include <project_vertex>', `#include <project_vertex>
        {
          vec4 bndW = vec4(transformed, 1.0);
          #ifdef USE_BATCHING
            bndW = batchingMatrix * bndW;
          #endif
          #ifdef USE_INSTANCING
            bndW = instanceMatrix * bndW;
          #endif
          vBndW = (modelMatrix * bndW).xyz;
          // fully hidden geometry goes to the far plane: it must not cut silhouettes into the cloud puffs
          if (uBndParam.x > 0.5 && bndU(vBndW.xz) >= 0.85) gl_Position.z = gl_Position.w * 0.999999;
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBndW;\n' + MIST_PARS)
      .replace('#include <fog_fragment>', `#include <fog_fragment>
        {
          float bm = bndMask(vBndW);
          if (bm > 0.0) {
            #ifdef OPAQUE
              gl_FragColor.rgb = bndApply(gl_FragColor.rgb, vBndW, bm);
            #else
              gl_FragColor.a *= 1.0 - bm; // transparent or additive: what is behind is already misted
            #endif
          }
        }`);
  };
  mat.customProgramCacheKey = () => key + '|bnd2';
  mat.needsUpdate = true;
}

function patchScene(scene) {
  scene.traverse((o) => {
    if (o.isSky) { o.material.visible = false; return; } // the dome replaces it (main.js still toggles o.visible)
    const m = o.material;
    if (!m || o.userData.noMist) return;
    if (Array.isArray(m)) m.forEach(patchMaterial);
    else patchMaterial(m);
  });
}

// ------------------------------------------------------------------ sky dome (one triangle, only empty pixels)
function makeDome() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: mistUniforms,
    vertexShader: /* glsl */ `
      varying vec3 vRay;
      void main() {
        vec4 v = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0);
        vRay = transpose(mat3(viewMatrix)) * (v.xyz / v.w);
        gl_Position = vec4(position.xy, 1.0, 1.0); // on the far plane
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vRay;
      ${MIST_PARS}
      void main() { gl_FragColor = vec4(bndColor(cameraPosition, normalize(vRay)), 1.0); }`,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'boundary-sky';
  mesh.frustumCulled = false;
  mesh.renderOrder = 1000; // after the opaque scene, so only background pixels are shaded
  mesh.raycast = () => {};
  const size = new THREE.Vector2();
  mesh.onBeforeRender = (renderer, scene, camera) => {
    renderer.getDrawingBufferSize(size);
    mistUniforms.uBndParam.value.z = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / Math.max(1, size.y);
  };
  return mesh;
}

// ------------------------------------------------------------------ cloud puffs
// atlas of 4 puffs: R = density, G = light (1 = sunlit top)
function makePuffAtlas() {
  const W = 256, H = 128;
  const data = new Uint8Array(W * 2 * H * 2 * 4);
  const noise = periodicNoise(91);
  const rand = mulberry(7);
  for (let v = 0; v < 4; v++) {
    const blobs = [];
    for (let i = 0; i < 26; i++) {
      const x = 0.5 + (rand() - 0.5) * 0.66;
      const edge = 1 - Math.abs(x - 0.5) / 0.36; // tall in the middle, flat at the ends
      const r = 0.07 + rand() * 0.09 * (0.4 + edge);
      blobs.push([x, 0.30 + rand() * 0.34 * edge, r]);
    }
    for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
      const x = px / (W - 1), y = py / (H - 1); // y = 0 is the bottom
      const n = noise(x * 16 + v * 3, y * 8, 64) + 0.5 * noise(x * 32, y * 16 + v * 5, 64) + 0.25 * noise(x * 64 + v, y * 32, 64);
      const wx = x + n * 0.035, wy = y + n * 0.07;
      let clear = 1, light = 0, wsum = 1e-6;
      for (const [bx, by, r] of blobs) {
        const dx = (wx - bx) / r, dy = ((wy - by) * 0.5) / r; // atlas cells are 2:1
        const q = dx * dx + dy * dy;
        if (q >= 1) continue;
        const a = (1 - q) * (1 - q);
        clear *= 1 - a * 0.85;
        light += a * THREE.MathUtils.clamp(0.5 + dy * 0.75 - dx * 0.2, 0, 1);
        wsum += a;
      }
      let dens = THREE.MathUtils.clamp((1 - clear) * (1 + n * 0.7), 0, 1);
      // fade to nothing before the cell border
      dens *= THREE.MathUtils.smoothstep(y, 0.04, 0.36) * (1 - THREE.MathUtils.smoothstep(y, 0.82, 0.98)) *
        THREE.MathUtils.smoothstep(x, 0.02, 0.2) * (1 - THREE.MathUtils.smoothstep(x, 0.8, 0.98));
      const l = THREE.MathUtils.clamp((light / wsum) * 0.7 + (y - 0.25) * 0.75 + n * 0.2, 0, 1);
      const o = (((v >> 1) * H + py) * W * 2 + (v & 1) * W + px) * 4;
      data[o] = Math.round(dens * 255);
      data[o + 1] = Math.round(l * 255);
      data[o + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, W * 2, H * 2, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

function makePuffs(b, density) {
  const rand = mulberry(1234);
  const band = b.outer - b.clear;
  // [count, radius from, radius to, width from, width to, height from, height to, alpha]
  const rings = [
    [64, b.clear + band * 0.55, b.clear + band * 0.95, 520, 820, 150, 210, 0.78],
    [56, b.outer * 1.04, b.outer * 1.32, 850, 1350, 240, 390, 0.88],
    [36, b.outer * 1.55, b.outer * 2.25, 1700, 2700, 420, 700, 0.8],
  ];
  const place = [], shape = [];
  const lerp = THREE.MathUtils.lerp;
  for (const [n0, r0, r1, w0, w1, h0, h1, alpha] of rings) {
    const n = Math.round(n0 * density);
    for (let i = 0; i < n; i++) {
      const a = ((i + rand() * 0.8) / n) * Math.PI * 2;
      const s = rand();
      const h = lerp(h0, h1, s);
      place.push(a, lerp(r0, r1, rand()), h * (0.2 + rand() * 0.14), alpha * (0.75 + rand() * 0.25));
      shape.push(lerp(w0, w1, s) / Math.sqrt(density), h, Math.floor(rand() * 4), rand() < 0.5 ? -1 : 1);
    }
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('aPlace', new THREE.InstancedBufferAttribute(new Float32Array(place), 4));
  g.setAttribute('aShape', new THREE.InstancedBufferAttribute(new Float32Array(shape), 4));
  g.instanceCount = place.length / 4;
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...mistUniforms, uPuff: { value: makePuffAtlas() } },
    vertexShader: /* glsl */ `
      attribute vec4 aPlace, aShape; // angle, radius, height of centre, alpha | width, height, variant, flip
      uniform vec4 uBndRing, uBndParam;
      uniform float uBndNorth;
      varying vec2 vUv;
      varying float vAlpha, vDist, vHeight;
      void main() {
        float ang = aPlace.x + uBndParam.y * 0.0016 * (aPlace.y < uBndRing.w ? 1.0 : 0.6);
        vec2 dir = vec2(cos(ang), sin(ang));
        vec2 q = dir * aPlace.y;
        if (q.y < 0.0) q.y /= uBndNorth;
        vec3 c = vec3(uBndRing.x + q.x, aPlace.z, uBndRing.y + q.y);
        // puffs between the camera and the island get thinner and lower, so they never hide it
        vec2 toCam = cameraPosition.xz - uBndRing.xy;
        if (toCam.y < 0.0) toCam.y *= uBndNorth;
        float camR = length(toCam);
        float flatDist = distance(cameraPosition.xz, c.xz);
        float nearSide = smoothstep(0.15, 0.85, dot(dir, toCam / max(camR, 1.0))) * smoothstep(0.55, 0.95, camR / aPlace.y);
        float elev = atan(max(0.0, cameraPosition.y - c.y), max(1.0, flatDist));
        float block = nearSide * (1.0 - smoothstep(0.35, 0.8, elev));
        // seen from above, a puff is rounder and turned, so the ring does not look like stripes
        float above = smoothstep(0.35, 1.15, elev);
        vec2 size = vec2(aShape.x * (1.0 - 0.15 * above), mix(aShape.y * (1.0 - 0.45 * block), aShape.x * 0.7, above));
        float roll = (fract(aPlace.x * 7.13) - 0.5) * 3.0 * above;
        vec2 corner = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * (position.xy * size);
        vec4 mv = viewMatrix * vec4(c, 1.0);
        mv.xy += corner;
        gl_Position = projectionMatrix * mv;
        // world height of this corner: alpha reaches 0 at sea level, so water never cuts a puff with a line
        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vHeight = (c.y + camRight.y * corner.x + camUp.y * corner.y - 1.0) / min(c.y, 32.0);
        vec2 uv = position.xy + 0.5;
        if (aShape.w < 0.0) uv.x = 1.0 - uv.x;
        vUv = (uv + vec2(mod(aShape.z, 2.0), floor(aShape.z / 2.0))) * 0.5;
        vDist = distance(cameraPosition, c);
        vAlpha = aPlace.w * (1.0 - 0.8 * block) * smoothstep(aShape.x * 0.55, aShape.x * 1.6, vDist) * uBndParam.x;
        if (vAlpha < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // cull
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D uPuff;
      uniform vec3 uBndHorizon, uBndLit, uBndShade;
      varying vec2 vUv;
      varying float vAlpha, vDist, vHeight;
      void main() {
        vec2 s = texture2D(uPuff, vUv).rg;
        float a = s.r * vAlpha * smoothstep(0.0, 1.0, vHeight);
        if (a < 0.004) discard;
        vec3 col = mix(uBndShade, uBndLit * 1.02, smoothstep(0.1, 0.85, s.g));
        col = mix(col, uBndHorizon, smoothstep(2500.0, 18000.0, vDist) * 0.7);
        gl_FragColor = vec4(col, a);
      }`,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'boundary-puffs';
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.raycast = () => {};
  return mesh;
}

// ------------------------------------------------------------------ palette
const PAL = {
  day: { zenith: raw(0x5b92d0), horizon: raw(0xd0e0ee), lit: raw(0xf5f8fb), shade: raw(0xbacde0), gap: raw(0x93b0cb), sun: raw(0xfff0d0) },
  dusk: { zenith: raw(0x59679c), horizon: raw(0xeebb9e), lit: raw(0xffdfc9), shade: raw(0xb597ab), gap: raw(0x84799b), sun: raw(0xffa860) },
  night: { zenith: raw(0x081022), horizon: raw(0x1f3050), lit: raw(0x344870), shade: raw(0x1b2a47), gap: raw(0x101c33), sun: raw(0x000000) },
};

// ------------------------------------------------------------------ public API
export function createBoundary({ scene, camera, controls, data, low = false }) {
  const b = { ...DEFAULTS, ...(data?.meta?.boundary || {}) };
  const band = Math.max(200, b.outer - b.clear);
  const cx = b.cx, cz = -b.cn;
  mistUniforms.uBndRing.value.set(cx, cz, b.clear, b.clear + band);
  mistUniforms.uBndNorth.value = b.north;
  // distance from the ring centre, with the north side stretched like in the shaders
  const ringDist = (x, z) => Math.hypot(x - cx, z < cz ? (z - cz) * b.north : z - cz);
  mistUniforms.uBndParam.value.x = 1;

  const small = Math.min(window.innerWidth, window.innerHeight) < 600;
  const dome = makeDome();
  const puffs = makePuffs({ ...b, outer: b.clear + band }, low ? 0.32 : small ? 0.65 : 1);
  scene.add(dome, puffs);
  patchScene(scene);

  // ---- camera limits
  const targetRadius = b.clear * 0.82;
  const minDist = 25, minCamY = 6, maxTargetY = 150;
  // about 3.4 km x 2 km of island has to fit; tall phone screens need to go further back
  const fitDistance = () => {
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    return Math.max(1700 / (t * camera.aspect), 1100 / t);
  };
  const maxDistance = () => THREE.MathUtils.clamp(fitDistance() * 1.1, 5600, 10500);
  // near: almost level views between the towers; far: always look down a little (8 degrees or more)
  const maxPolar = (d) => Math.PI * THREE.MathUtils.lerp(0.485, 0.455, THREE.MathUtils.smoothstep(d, 1500, 4500));

  controls.minDistance = minDist;
  controls.maxDistance = maxDistance();
  controls.minPolarAngle = 0;

  const off = new THREE.Vector3(), sph = new THREE.Spherical();
  function clampCamera() {
    const t = controls.target, p = camera.position;
    let changed = false;
    // pan area: move target and camera together, so the view does not turn or jitter
    const dx = t.x - cx, dz = t.z - cz, r = ringDist(t.x, t.z);
    if (r > targetRadius + 0.01) {
      const k = 1 - targetRadius / r;
      t.x -= dx * k; t.z -= dz * k; p.x -= dx * k; p.z -= dz * k;
      changed = true;
    }
    const ty = THREE.MathUtils.clamp(t.y, 0, maxTargetY);
    if (ty !== t.y) { p.y += ty - t.y; t.y = ty; changed = true; }
    // distance and tilt
    const maxD = maxDistance();
    off.subVectors(p, t);
    sph.setFromVector3(off);
    const d = THREE.MathUtils.clamp(sph.radius, minDist, maxD);
    const phiMax = maxPolar(d);
    if (Math.abs(d - sph.radius) > 0.01 || sph.phi > phiMax + 1e-5) {
      sph.radius = d;
      sph.phi = Math.min(sph.phi, phiMax);
      p.setFromSpherical(sph).add(t);
      changed = true;
    }
    if (p.y < minCamY) { p.y = minCamY; changed = true; }
    controls.maxDistance = maxD;
    controls.maxPolarAngle = phiMax;
    if (changed) { camera.lookAt(t); camera.updateMatrixWorld(); }
  }

  // ---- per frame
  const fogS = new THREE.Color();
  let frame = 0, time = 0;
  function update(dt = 0, { night = 0, fogColor, sunDir } = {}) {
    time += dt; // no wrap: a wrap would make the clouds jump
    mistUniforms.uBndParam.value.y = time;
    const el = sunDir ? THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(sunDir.y, -1, 1))) : 60;
    const dusk = Math.max(0, 1 - Math.abs(el - 4) / 18) * (1 - night * 0.6); // same idea as main.js
    for (const [key, name] of [['zenith', 'uBndZenith'], ['horizon', 'uBndHorizon'], ['lit', 'uBndLit'], ['shade', 'uBndShade'], ['gap', 'uBndGap'], ['sun', 'uBndSunCol']]) {
      mistUniforms[name].value.copy(PAL.day[key]).lerp(PAL.dusk[key], Math.min(1, dusk * 1.1)).lerp(PAL.night[key], night);
    }
    if (fogColor) {
      // pull the horizon towards the scene haze, so near haze and far mist agree
      fogS.copy(fogColor).convertLinearToSRGB();
      mistUniforms.uBndHorizon.value.lerp(fogS, 0.25 * (1 - night * 0.6));
    }
    if (sunDir) mistUniforms.uBndSun.value.copy(sunDir).normalize();
    mistUniforms.uBndParam.value.w = (1 - night) * THREE.MathUtils.smoothstep(el, -3, 4);
    if (frame++ % 30 === 0) patchScene(scene); // pick up objects added later
  }

  update(0);

  return {
    update,
    clampCamera,
    /** false for points the mist hides: use it to skip hover and tags there. Takes a three.js position. */
    isVisible: (v) => ringDist(v.x, v.z) < b.clear + band * 0.25,
    /** camera pose that fits the whole island on the current screen shape */
    overview() {
      const d = THREE.MathUtils.clamp(fitDistance(), 4200, maxDistance());
      const target = new THREE.Vector3(-420, 0, -180);
      const dir = new THREE.Vector3(-0.55, 0.5, 0.74).normalize();
      return { pos: target.clone().addScaledVector(dir, d).toArray(), tgt: target.toArray() };
    },
    limits: { targetRadius, minDistance: minDist, get maxDistance() { return maxDistance(); }, ring: { ...b } },
    objects: { dome, puffs },
  };
}
