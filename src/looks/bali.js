// "Bali": a real-world tropical holiday look. Warm late-afternoon sun, layered jungle greens, cream sand with a wet
// edge, a lagoon that goes from pale aqua to turquoise to deep sapphire, surf, cumulus clouds, terracotta roofs.
// Everything is code: no downloaded textures or models. Phones get a cheaper path (fewer plants, no grade pass).
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { mistUniforms, MIST_PARS } from '../boundary.js';
import { ISLAND_RECT } from '../ground.js';
import { GROUND_Y, rng } from '../geo.js';
import { hAt } from '../terrain.js';

const SUN_AZ = 238, SUN_EL = 30; // degrees: late afternoon from the west-south-west
const raw = (hex) => new THREE.Color().setHex(hex, THREE.LinearSRGBColorSpace); // a display (sRGB) value, unchanged

export function apply(ctx) {
  const LOW = ctx.quality.low;
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const shared = {
    uTime: ctx.water.uniforms.uTime,
    uCloudTex: mistUniforms.uBndTex,
    uSway: { value: REDUCED ? 0 : 1 },
  };
  lighting(ctx, LOW);
  sea(ctx, LOW);
  clouds(ctx, LOW);
  land(ctx, shared);
  roofs(ctx, shared);
  let updateTrees, garden;
  let gardenRequested = false;
  otherSurfaces(ctx, shared);
  const grade = LOW ? null : gradePass(ctx);
  css();

  const { scene, camera, hooks, water } = ctx;
  hooks.frame(() => {
    // main.js and boundary.js reset these every frame
    const haze = THREE.MathUtils.clamp(0.000125 - camera.position.y * 0.000000035, 0.000048, 0.000125);
    scene.fog.density = haze;
    water.uniforms.uFogDensity.value = haze;
    scene.environmentIntensity = 0.3;
    const m = mistUniforms;
    m.uBndZenith.value.setHex(0x2f78c9, THREE.LinearSRGBColorSpace);
    m.uBndHorizon.value.setHex(0xe6e4d8, THREE.LinearSRGBColorSpace);
    m.uBndLit.value.setHex(0xfff0dc, THREE.LinearSRGBColorSpace);
    m.uBndShade.value.setHex(0xa6c2e0, THREE.LinearSRGBColorSpace);
    m.uBndGap.value.setHex(0x3a7fb0, THREE.LinearSRGBColorSpace);
    m.uBndSunCol.value.setHex(0xffd9a0, THREE.LinearSRGBColorSpace);
    updateTrees?.(camera.position);
    garden?.update(camera.position);
  });
  if (grade) {
    hooks.render(grade.render);
    hooks.resize(grade.resize);
  }
  return {
    addTrees(trees) {
      updateTrees = restyleTrees({ trees }, shared, LOW);
    },
    requestGarden() {
      if (LOW || gardenRequested) return;
      gardenRequested = true;
      ctx.background(() => planting(ctx, shared, false).then(result => {
        garden = result;
        ctx.renderer.shadowMap.needsUpdate = true;
        ctx.invalidate();
      }));
    },
  };
}

// ------------------------------------------------------------------ light
function lighting({ renderer, scene, sun, hemi, skyU, state, setTime, refreshEnv }, LOW) {
  setTime(16.6);
  const el = THREE.MathUtils.degToRad(SUN_EL), az = THREE.MathUtils.degToRad(SUN_AZ);
  const dir = new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az));
  state.sunDir.copy(dir);
  state.lightDir = dir.clone();
  skyU.sunPosition.value.copy(dir);
  skyU.turbidity.value = 4; skyU.rayleigh.value = 1.8;
  sun.color.set(0xffcc8e);
  sun.intensity = 5.0;
  sun.shadow.intensity = 0.82;
  sun.shadow.radius = LOW ? 1.5 : 2.5;
  hemi.color.set(0xaed4ff);          // blue sky fill: cool shadows against the warm sun
  hemi.groundColor.set(0x8c7c46);    // warm bounce from sand and leaves
  hemi.intensity = 0.64;
  renderer.toneMappingExposure = 0.53;
  scene.fog.color.setHex(0xb6d3e6);
  refreshEnv();
}

// ------------------------------------------------------------------ sea: our own water shader, colours in display space
function sea({ water }, LOW) {
  const u = water.uniforms;
  const uniforms = {
    uTime: u.uTime, uFogDensity: u.uFogDensity, uSunDir: mistUniforms.uBndSun,
    tSdfWide: u.tSdfWide, tSdfCore: u.tSdfCore, uWide: u.uWide, uCore: u.uCore, uWaterRange: u.uWaterRange,
  };
  Object.assign(uniforms, mistUniforms);
  water.mesh.material = new THREE.ShaderMaterial({
    uniforms,
    defines: LOW ? {} : { FINE: 1 },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vWorld;
      uniform float uTime, uFogDensity, uWaterRange;
      uniform vec3 uSunDir;
      uniform sampler2D tSdfWide, tSdfCore;
      uniform vec4 uWide, uCore;
      ${MIST_PARS}
      float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      #ifdef FINE
      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
      }
      float waves(vec2 p, float t) {
        return vnoise(p * 0.045 + vec2(t * 0.30, t * 0.11)) * 1.0
             + vnoise(p * 0.11 + vec2(-t * 0.37, t * 0.26)) * 0.5
             + vnoise(p * 0.31 + vec2(t * 0.52, -t * 0.47)) * 0.2;
      }
      #endif
      float shoreDist(vec2 en) {
        vec2 uvC = (en - uCore.xy) / (uCore.zw - uCore.xy);
        vec2 uvW = (en - uWide.xy) / (uWide.zw - uWide.xy);
        if (uvW.x < 0.0 || uvW.x > 1.0 || uvW.y < 0.0 || uvW.y > 1.0) return uWaterRange;
        vec2 e = min(uvC, 1.0 - uvC);
        float margin = min(e.x, e.y);
        if (margin >= 0.03) return texture2D(tSdfCore, uvC).r * uWaterRange;
        float d = texture2D(tSdfWide, uvW).r;
        if (margin > 0.0) d = mix(d, texture2D(tSdfCore, uvC).r, smoothstep(0.0, 0.03, margin));
        return d * uWaterRange;
      }
      float stepTo(float a, float b, float x) { return clamp((x - a) / (b - a), 0.0, 1.0); }
      // pale aqua at the sand, turquoise shelf, then the drop to deep sapphire
      vec3 lagoon(float d) {
        vec3 c = vec3(0.84, 0.90, 0.76);
        c = mix(c, vec3(0.62, 0.90, 0.80), stepTo(4.0, 13.0, d));
        c = mix(c, vec3(0.31, 0.82, 0.77), stepTo(13.0, 30.0, d));
        c = mix(c, vec3(0.05, 0.69, 0.72), stepTo(30.0, 60.0, d));
        c = mix(c, vec3(0.00, 0.52, 0.66), stepTo(56.0, 84.0, d));
        c = mix(c, vec3(0.01, 0.33, 0.55), stepTo(84.0, 122.0, d));
        c = mix(c, vec3(0.025, 0.21, 0.43), stepTo(122.0, 190.0, d));
        c = mix(c, vec3(0.035, 0.16, 0.36), stepTo(190.0, 310.0, d));
        return c;
      }
      void main() {
        float mist = bndMask(vWorld);
        if (mist >= 0.999) { gl_FragColor = vec4(bndColor(cameraPosition, normalize(vWorld - cameraPosition)), 1.0); return; }
        vec2 en = vec2(vWorld.x, -vWorld.z);
        vec3 toCam = cameraPosition - vWorld;
        float dist = length(toCam);
        vec3 V = toCam / dist;
        float t = uTime;

        float sd = shoreDist(en);
        // warp the distance so the shelf edge is irregular, like a real reef flat
        vec3 coast = texture2D(uBndTex, en / 700.0).rgb;
        vec3 detail = texture2D(uBndTex, en / 190.0).rgb;
        float n1 = coast.r, n2 = detail.g;
        float d = sd + (n1 - 0.5) * 120.0 * smoothstep(8.0, 80.0, sd) + (n2 - 0.5) * 44.0 * smoothstep(5.0, 40.0, sd);
        vec3 col = lagoon(d);

        // reef flats and sand bars on the shelf: broad soft shapes with a ragged edge
        #ifdef FINE
          float rf = texture2D(uBndTex, en / 760.0 + 0.31).g * 0.6 + texture2D(uBndTex, en / 260.0 + 0.67).r * 0.4;
          float rfine = texture2D(uBndTex, en / 83.0).b;
          float coral = texture2D(uBndTex, en / 27.0 + 0.19).b;
        #else
          // Different channels of the shoreline samples also describe the reef.
          float rf = mix(coast.g, detail.r, 0.4), rfine = detail.b, coral = coast.b;
        #endif
        float shelf = smoothstep(16.0, 36.0, d) * (1.0 - smoothstep(105.0, 175.0, d));
        float reef = smoothstep(0.53, 0.61, rf + (rfine - 0.5) * 0.22 + (coral - 0.5) * 0.12) * shelf;
        reef *= 0.78 + 0.4 * smoothstep(0.25, 0.75, coral);
        col = mix(col, mix(vec3(0.02, 0.37, 0.40), vec3(0.12, 0.43, 0.37), smoothstep(0.35, 0.7, rfine)), reef * 0.55);
        float bar = smoothstep(0.42, 0.49, rf) * (1.0 - smoothstep(0.49, 0.55, rf)) * shelf;
        col = mix(col, vec3(0.52, 0.86, 0.76), bar * 0.3);
        // slow colour patches in the open sea, so it is not a flat sheet
        float open = smoothstep(150.0, 300.0, d);
        float cloud = texture2D(uBndTex, (en + vec2(t * 7.0, t * 2.5)) / 1900.0).r;
        #ifdef FINE
          float openPatch = texture2D(uBndTex, en / 2100.0 + vec2(t * 0.0008, 0.0)).r;
        #else
          float openPatch = coast.r;
        #endif
        col *= 1.0 + (openPatch - 0.5) * 0.34 * open;

        #ifdef FINE
          float near = 1.0 - smoothstep(350.0, 1500.0, dist);
          // light nets on the sandy bottom
          if (near > 0.0 && d < 60.0) {
            vec2 q = en / 3.8 + vec2(vnoise(en / 7.0 + t * 0.2), vnoise(en / 8.0 - t * 0.17)) * 1.1;
            float a = vnoise(q + vec2(t * 0.32, t * 0.19)), b = vnoise(q * 1.31 - vec2(t * 0.27, -t * 0.23));
            float ca = pow(clamp(1.0 - abs(a - b) * 2.4, 0.0, 1.0), 7.0);
            col += vec3(0.45, 0.5, 0.36) * ca * 0.17 * near * exp(-d / 26.0);
          }
        #endif

        // waves: flattened with distance to avoid shimmer
        float amp = 0.95 / (1.0 + dist * 0.0011);
        #ifdef FINE
          float e = 0.7 + dist * 0.003;
          float h0 = waves(en, t), hx = waves(en + vec2(e, 0.0), t), hy = waves(en + vec2(0.0, e), t);
          vec2 slope = vec2(h0 - hx, hy - h0) * (2.6 / e);
        #else
          // Mip-filtered ripples use a single lookup for both slope components.
          vec2 slope = (texture2D(uBndTex, en / 78.0 + vec2(t * 0.012, -t * 0.008)).rg - 0.5) * 0.65;
        #endif
        vec3 N = normalize(vec3(slope.x * amp, 1.0, slope.y * amp));
        col *= 1.0 + clamp((dot(N, uSunDir) - uSunDir.y) * 0.75, -0.16, 0.2);

        float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0);
        vec3 R = reflect(-V, N);
        vec3 skyc = mix(vec3(0.74, 0.86, 0.90), vec3(0.20, 0.47, 0.80), clamp(R.y * 3.2, 0.0, 1.0));
        col = mix(col, skyc, clamp(fres * 0.62, 0.0, 0.5));
        float rs = max(dot(R, uSunDir), 0.0);
        col += vec3(1.0, 0.84, 0.58) * (pow(rs, 380.0) * 1.3 + pow(rs, 46.0) * 0.16);

        // cloud shadows drifting over the water
        float cs = smoothstep(0.56, 0.80, cloud);
        col *= 1.0 - cs * vec3(0.24, 0.18, 0.12);

        // surf: a lace of foam at the sand, and thin rolling lines only where the water is open (not in canals)
        if (sd < 50.0) {
          #ifdef FINE
            float openW = max(max(shoreDist(en + vec2(120.0, 0.0)), shoreDist(en - vec2(120.0, 0.0))), max(shoreDist(en + vec2(0.0, 120.0)), shoreDist(en - vec2(0.0, 120.0))));
            float surfy = smoothstep(55.0, 108.0, openW);
            float wob = texture2D(uBndTex, en / 63.0 + vec2(t * 0.006, 0.0)).g;
            float lace = vnoise(en * 0.7 + vec2(t * 0.7, -t * 0.5));
            float breathe = sin(t * 0.8 + wob * 9.0) * 1.3;
            float edge = smoothstep(9.0 + breathe, 4.6, sd + (wob - 0.5) * 6.0) * (0.55 + 0.45 * lace);
            float aaFade = 1.0 - smoothstep(2.0, 7.0, fwidth(sd));
            float ph = sd * 0.33 + t * 0.95 + texture2D(uBndTex, en / 420.0).r * 7.0 + wob * 1.2;
            float line = pow(max(sin(ph), 0.0), 9.0) * smoothstep(36.0, 14.0, sd) * smoothstep(7.0, 11.0, sd);
            line *= smoothstep(0.30, 0.62, texture2D(uBndTex, en / 230.0 + vec2(0.0, t * 0.003)).r) * (0.65 + 0.35 * lace) * aaFade;
            float foam = clamp(edge * (0.45 + 0.55 * surfy) + line * surfy * 1.2, 0.0, 1.0);
          #else
            // A narrow broken wash preserves the waterline through beaches and canals.
            float wash = sd + (detail.r - 0.5) * 5.0 + sin(t * 0.8 + coast.g * 8.0);
            float foam = (1.0 - smoothstep(2.0, 6.5, wash)) * mix(0.22, 0.62, detail.b);
          #endif
          col = mix(col, vec3(1.0, 0.99, 0.95), foam * 0.88);
        }

        float haze = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist * 0.42);
        col = mix(col, vec3(0.70, 0.81, 0.86), haze);
        col += (h21(gl_FragCoord.xy) - 0.5) / 255.0;
        gl_FragColor = vec4(col, 1.0);
        if (mist > 0.0) gl_FragColor.rgb = bndApply(gl_FragColor.rgb, vWorld, mist);
      }`,
  });
}

// ------------------------------------------------------------------ puffy cumulus in the sky dome (above the horizon only,
// so the mist on far geometry still matches the dome exactly)
function clouds({ boundary }, LOW) {
  const dome = boundary?.objects?.dome;
  if (!dome) return;
  const rand = rng(8);
  // [azimuth, elevation of the flat base, half width, height] in radians
  const puffs = [];
  const N = LOW ? 11 : 16;
  for (let i = 0; i < N; i++) {
    const az = ((i + rand() * 0.7) / N) * Math.PI * 2 - Math.PI;
    const big = i % 3 === 0 ? 1.5 : 0.6 + rand() * 0.6;
    const base = i % 3 === 0 ? 0.065 + rand() * 0.03 : 0.09 + rand() * 0.17;
    puffs.push(new THREE.Vector4(az, base, 0.11 * big + rand() * 0.04, 0.062 * big + rand() * 0.015));
  }
  const mat = dome.material;
  mat.uniforms = { ...mistUniforms, uPuffs: { value: puffs } };
  mat.fragmentShader = /* glsl */ `
    precision highp float;
    varying vec3 vRay;
    uniform vec4 uPuffs[${N}];
    ${MIST_PARS}
    void main() {
      vec3 rd = normalize(vRay);
      vec3 col = bndColor(cameraPosition, rd);
      float el = rd.y / max(length(rd.xz), 1e-3);
      if (el > 0.04 && el < 0.45) {
        float az = atan(rd.z, rd.x);
        float sunAz = atan(uBndSun.z, uBndSun.x);
        vec2 uv = vec2(az * 0.15915494, el * 0.2);
        float drift = uBndParam.y * 0.0006;
        // billows: broad, middle and fine
        float w1 = textureLod(uBndTex, uv * vec2(7.0, 11.0), 0.0).g;
        float w2 = textureLod(uBndTex, uv * vec2(19.0, 31.0) + 0.37, 0.0).g;
        float w3 = textureLod(uBndTex, uv * vec2(53.0, 83.0) + 0.71, 0.0).b;
        float billow = (w1 - 0.42) * 0.95 + (w2 - 0.42) * 0.55 + (w3 - 0.5) * 0.22;
        for (int i = 0; i < ${N}; i++) {
          vec4 c = uPuffs[i];
          float dx = mod(az - c.x - drift + 9.42477796, 6.28318531) - 3.14159265;
          vec2 q = vec2(dx / c.z, (el - c.y) / c.w);
          if (abs(q.x) > 1.5 || q.y > 1.9 || q.y < -0.6) continue;
          // tall in the middle, low at the ends, flat underneath
          float body = 1.0 - length(vec2(q.x * 0.92, max(q.y, 0.0) * (0.85 + q.x * q.x * 0.5)));
          float d = body + billow * 1.05;
          float a = smoothstep(0.02, 0.34, d) * smoothstep(-0.32 + billow * 0.3, 0.10, q.y);
          if (a <= 0.0) continue;
          float side = sign(mod(sunAz - az + 9.42477796, 6.28318531) - 3.14159265);
          float lit = clamp(0.30 + q.y * 0.75 + q.x * side * 0.22 + (w2 - 0.42) * 1.1 + (1.0 - smoothstep(0.0, 0.5, d)) * 0.25, 0.0, 1.0);
          vec3 cc = mix(vec3(0.70, 0.77, 0.89), vec3(1.0, 0.965, 0.91), lit);
          cc = mix(cc, uBndHorizon, (1.0 - smoothstep(0.04, 0.2, el)) * 0.35);
          col = mix(col, cc, a * 0.95);
        }
      }
      gl_FragColor = vec4(col, 1.0);
    }`;
  mat.needsUpdate = true;
}

// ------------------------------------------------------------------ shared material patch (runs after boundary's own patch)
function patch(mat, name, shared, fn, { cloud = true } = {}) {
  const prev = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey();
  mat.onBeforeCompile = function (sh, renderer) {
    prev.call(this, sh, renderer);
    Object.assign(sh.uniforms, shared);
    fn?.(sh);
    if (cloud) {
      // drifting cloud shadows: the same field as on the water
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vCloudEN;')
        .replace('#include <project_vertex>', `#include <project_vertex>
          {
            vec4 cw = vec4(transformed, 1.0);
            #ifdef USE_INSTANCING
              cw = instanceMatrix * cw;
            #endif
            cw = modelMatrix * cw;
            vCloudEN = vec2(cw.x, -cw.z);
          }`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vCloudEN;\nuniform sampler2D uCloudTex;\nuniform float uTime;')
        .replace('#include <opaque_fragment>', `
          {
            float cs = smoothstep(0.56, 0.80, texture2D(uCloudTex, (vCloudEN + vec2(uTime * 7.0, uTime * 2.5)) / 1900.0).r);
            outgoingLight *= 1.0 - cs * vec3(0.30, 0.24, 0.17);
          }
          #include <opaque_fragment>`);
    }
  };
  mat.customProgramCacheKey = () => key + '|bali-' + name;
  mat.needsUpdate = true;
}

const NOISE_GLSL = /* glsl */ `
float bHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float bNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(bHash(i), bHash(i + vec2(1, 0)), f.x), mix(bHash(i + vec2(0, 1)), bHash(i + vec2(1, 1)), f.x), f.y); }
`;

// ------------------------------------------------------------------ ground: lush greens, cream sand with a wet edge
function land({ ground, water }, shared) {
  const wu = water.uniforms;
  const extra = { ...shared, tSdfG: wu.tSdfCore, uSdfRect: wu.uCore };
  patch(ground.land.material, 'land', extra, (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tSdfG;\nuniform vec4 uSdfRect;\n' + NOISE_GLSL)
      .replace('diffuseColor.rgb *= gcol * uTint * (1.0 + grain * uGrain);', /* glsl */ `
        vec3 tc = gcol * vec3(0.70, 0.69, 0.62);
        float gl = dot(gcol, vec3(0.3, 0.6, 0.1));
        float isG = smoothstep(0.012, 0.07, gcol.g - max(gcol.r, gcol.b));
        float isS = smoothstep(0.50, 0.72, gcol.r) * smoothstep(0.36, 0.55, gcol.g) * smoothstep(0.06, 0.2, gcol.r - gcol.b) * (1.0 - isG);

        // many greens: deep jungle, emerald, young lime and a little olive
        float g1 = bNoise(vEN / 120.0), g2 = bNoise(vEN / 37.0 + 17.0), g3 = bNoise(vEN / 11.0 + 5.0);
        vec3 leafC = mix(vec3(0.016, 0.062, 0.018), vec3(0.048, 0.150, 0.028), smoothstep(0.25, 0.75, g1 * 0.5 + g2 * 0.5));
        leafC = mix(leafC, vec3(0.135, 0.225, 0.036), smoothstep(0.58, 0.86, g2 * 0.55 + g3 * 0.45) * 0.85);
        leafC = mix(leafC, vec3(0.175, 0.165, 0.052), smoothstep(0.66, 0.9, bNoise(vEN / 61.0 + 41.0)) * 0.55);
        // leafy relief, lit from the sun side
        float rel = bNoise(vEN / 4.2) - bNoise((vEN + vec2(-1.6, -1.1)) / 4.2);
        leafC *= 1.0 + rel * 0.75 * clamp(1.7 - px / 2.2, 0.0, 1.0);
        leafC *= clamp(0.45 + gl / 0.26 * 0.55, 0.6, 1.35);
        tc = mix(tc, leafC, isG);

        // paving and bare ground a little warmer
        tc *= mix(vec3(1.0), vec3(1.08, 1.0, 0.89), (1.0 - isG) * (1.0 - isS) * smoothstep(0.18, 0.4, gl));

        // sand: bright cream, wind ripples, and darker wet sand by the water
        vec2 suv = (vEN - uSdfRect.xy) / (uSdfRect.zw - uSdfRect.xy);
        float inland = 80.0;
        if (suv.x > 0.0 && suv.x < 1.0 && suv.y > 0.0 && suv.y < 1.0) inland = texture2D(tSdfG, suv).g * 80.0;
        vec3 sand = mix(vec3(0.90, 0.70, 0.43), vec3(0.99, 0.82, 0.56), bNoise(vEN / 23.0));
        float rip = sin(dot(vEN, vec2(0.83, 0.56)) * 2.4 + bNoise(vEN / 5.0) * 6.0) * clamp(1.0 - px * 1.4, 0.0, 1.0);
        sand *= 1.0 + rip * 0.045 + (bHash(floor(vEN * 2.2)) - 0.5) * 0.12 * clamp(1.0 - px * 2.0, 0.0, 1.0);
        float wet = 1.0 - smoothstep(4.0, 10.0, inland + (bNoise(vEN / 9.0) - 0.5) * 5.0);
        sand = mix(sand, vec3(0.56, 0.37, 0.18), wet * 0.8);
        float tide = 1.0 - smoothstep(0.3, 1.3, abs(inland - 11.0 + (bNoise(vEN / 14.0) - 0.5) * 6.0));
        sand *= 1.0 - tide * 0.16 * smoothstep(0.35, 0.75, bNoise(vEN / 2.1));
        tc = mix(tc, sand, isS);

        diffuseColor.rgb *= tc * (1.0 + grain * uGrain * mix(0.8, 0.12, isS));`);
  });

  // the sloped shore: dry cream on top, a band of wet sand, a moving lace of foam at the waterline
  const shore = ground.group.children.find((o) => o.name === 'shore');
  if (shore) {
    patch(shore.material, 'shore', shared, (sh) => {
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + NOISE_GLSL)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          if (vColor.r > 0.095 && vColor.r > vColor.b * 0.55) {
            float y = vBndW.y;
            float j = (bNoise(vBndW.xz / 6.0) - 0.5) * 0.5;
            vec3 s = mix(vec3(0.50, 0.33, 0.16), vec3(0.95, 0.77, 0.50), smoothstep(0.75, 1.85, y + j));
            s = mix(vec3(0.42, 0.50, 0.34), s, smoothstep(-0.4, 0.2, y));
            float lap = 0.22 + 0.17 * sin(uTime * 0.8 + bNoise(vBndW.xz / 19.0) * 9.0);
            float foam = (1.0 - smoothstep(0.08, 0.26, abs(y - lap - j * 0.4))) * (0.4 + 0.6 * bNoise(vBndW.xz / 1.3 + uTime * 0.4));
            diffuseColor.rgb = mix(s, vec3(1.0), foam);
            totalEmissiveRadiance += diffuseColor.rgb * 0.16;
          } else {
            diffuseColor.rgb *= vec3(0.75, 1.05, 0.7);
          }`);
    });
  }
  for (const o of ground.group.children) {
    if (o.name === 'wetland') { o.material.color.setHex(0x2f6b45); patch(o.material, 'wet', shared); }
    if (o.name === 'piers') { o.material.color.setHex(0xb08e68); patch(o.material, 'pier', shared); }
  }
}

// ------------------------------------------------------------------ buildings: terracotta and timber warmth (shader only)
function roofs({ buildings }, shared) {
  patch(buildings.mesh.material, 'roofs', shared, (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <metalnessmap_fragment>', /* glsl */ `#include <metalnessmap_fragment>
      {
        float seed = vMeta.x, kind = vMeta.y, roof = vMeta.z;
        bool house = abs(kind - 2.0) < 0.5 && roof > 0.5 && roof < 2.5;
        // villa stair boxes use the villa roof colours with kind 5 (solar panels are darker still and stay)
        bool box = abs(kind - 5.0) < 0.5 && abs(roof - 1.0) < 0.5 && vColor.r > 0.06 && vColor.r < 0.26;
        if (house || box) {
          float pick = fract(seed * 7.31);
          vec3 tile = pick < 0.45 ? vec3(0.50, 0.145, 0.055) : pick < 0.72 ? vec3(0.37, 0.105, 0.05) : pick < 0.9 ? vec3(0.62, 0.25, 0.085) : vec3(0.34, 0.22, 0.09);
          float row = fract(vFUv.y / 0.55), fw = fwidth(vFUv.y / 0.55);
          float rib = mix(1.0, 0.76 + 0.34 * smoothstep(0.0, 0.5, row), clamp(1.2 - fw * 2.0, 0.0, 1.0));
          diffuseColor.rgb = tile * rib * (0.88 + 0.24 * fcNoise(vFUv * 0.8));
        } else if (kind < 8.5) {
          bool greenery = diffuseColor.g > diffuseColor.r * 1.45 && diffuseColor.g > diffuseColor.b * 1.35;
          if (greenery) {
            diffuseColor.rgb *= vec3(0.82, 0.88, 0.72);     // deeper planting
          } else if (fcWin < 0.5 && diffuseColor.b < diffuseColor.r * 1.3) {
            diffuseColor.rgb *= vec3(1.09, 0.99, 0.84);       // warm lime-washed walls
          } else if (fcWin >= 0.5) {
            diffuseColor.rgb *= vec3(0.85, 1.08, 1.10);       // glass picks up the lagoon
          }
        }
      }`);
  });
}

// ------------------------------------------------------------------ plant geometry
function paint(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const n = g.getAttribute('position').count;
  const c = new Float32Array(n * 3), col = new THREE.Color(color);
  for (let i = 0; i < n; i++) c.set([col.r, col.g, col.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.deleteAttribute('uv');
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  return g;
}

/** A lumpy leaf mass: dark underneath, sunny on top. detail 0 = 20 triangles, 1 = 80. */
function lobe(radius, squash, x, y, z, base, top, seed, detail = 1, rough = 0.46) {
  const rand = rng(seed);
  let g = new THREE.IcosahedronGeometry(radius, detail);
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  g = mergeVertices(g);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const k = 1 - rough / 2 + rand() * rough;
    pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k * squash, pos.getZ(i) * k);
  }
  g.computeVertexNormals();
  const col = new Float32Array(pos.count * 3), a = new THREE.Color(base), b = new THREE.Color(top), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.clamp(pos.getY(i) / (radius * squash) * 0.62 + 0.48 + (rand() - 0.5) * 0.5, 0, 1);
    c.copy(a).lerp(b, t);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.translate(x, y, z);
  return g.toNonIndexed();
}

const trunkGeo = (h, r0, r1, color, sides = 5) => paint(new THREE.CylinderGeometry(r0, r1, h, sides, 1, true).translate(0, h / 2, 0), color);

function broadleafGeo() {
  // seven uneven masses: a ragged crown instead of one round ball
  return mergeGeometries([
    trunkGeo(3.2, 0.16, 0.3, 0x5a4430),
    lobe(2.3, 0.66, 0, 4.4, 0, 0x132c10, 0x497426, 3, 1, 0.72),
    lobe(1.7, 0.7, 2.0, 3.7, 0.6, 0x102a0f, 0x3a6624, 5, 0, 0.8),
    lobe(1.6, 0.7, -1.8, 3.9, -1.0, 0x173110, 0x5e8228, 8, 0, 0.8),
    lobe(1.3, 0.72, -0.2, 5.7, 0.8, 0x264716, 0x7a9832, 13, 0, 0.85),
    lobe(1.2, 0.72, -0.9, 3.3, 1.8, 0x143010, 0x4c7628, 14, 0, 0.8),
    lobe(1.1, 0.72, 1.0, 5.1, -1.3, 0x1d3a13, 0x66892a, 15, 0, 0.8),
    lobe(0.9, 0.75, 2.3, 5.0, -0.2, 0x214016, 0x6f8f2c, 16, 0, 0.8),
  ]);
}

function palmGeo(height, leafLen, { fronds = 12, seg = 5, nuts = true, seed = 41 } = {}) {
  const trunk = new THREE.CylinderGeometry(0.14, 0.27, height, 6, 4, true).translate(0, height / 2, 0);
  const tp = trunk.getAttribute('position');
  const lean = 1.5;
  for (let i = 0; i < tp.count; i++) tp.setX(i, tp.getX(i) + Math.pow(tp.getY(i) / height, 2) * lean);
  trunk.computeVertexNormals();
  const parts = [paint(trunk, 0x8a7254)];
  const rand = rng(seed);
  const greens = [0x2b581c, 0x446f22, 0x627f2a, 0x335f20];
  for (let i = 0; i < fronds; i++) {
    const a = (i / fronds) * Math.PI * 2 + rand() * 0.45;
    const young = i % 3 === 0;
    const L = leafLen * (young ? 0.72 : 0.9 + rand() * 0.3);
    const lift = young ? 1.9 + rand() * 0.6 : 0.8 + rand() * 0.8;
    const drop = young ? 1.2 : 2.4 + rand() * 1.1;
    const pts = [], idx = [];
    for (let k = 0; k <= seg; k++) {
      const t = k / seg;
      const x = L * t, y = lift * Math.sin(t * Math.PI * 0.72) - drop * t * t * t;
      const w = 0.78 * Math.sin(Math.PI * Math.min(0.97, t * 0.9 + 0.07)) * (k % 2 ? 1 : 0.55); // ragged leaflets
      const fold = 0.12 + 0.28 * t;
      pts.push(x, y - fold, -w, x, y + 0.05, 0, x, y - fold, w);
      if (k < seg) { const q = k * 3; idx.push(q, q + 3, q + 1, q + 1, q + 3, q + 4, q + 1, q + 4, q + 2, q + 2, q + 4, q + 5); }
    }
    const leaf = new THREE.BufferGeometry();
    leaf.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    leaf.setIndex(idx);
    leaf.computeVertexNormals();
    leaf.rotateY(a); leaf.translate(lean, height, 0);
    parts.push(paint(leaf, young ? 0x748f2e : greens[i % greens.length]));
  }
  if (nuts) {
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1;
      parts.push(paint(new THREE.OctahedronGeometry(0.34, 0).translate(lean + Math.cos(a) * 0.34, height - 0.45, Math.sin(a) * 0.34), 0xa88a2c));
    }
  }
  return mergeGeometries(parts);
}

// far palm: a star of single-triangle fronds and a thin trunk
function palmFar(height, leafLen, color = 0x365f20) {
  const pos = [], col = [];
  const c = new THREE.Color(color), c2 = new THREE.Color(0x5e8029), tr = new THREE.Color(0x7a6448);
  const tri = (a, b, d, k) => { pos.push(...a, ...b, ...d); for (let i = 0; i < 3; i++) col.push(k.r, k.g, k.b); };
  const top = [1.0, height + 0.8, 0];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2, tip = [1.0 + Math.cos(a) * leafLen, height - 0.7, Math.sin(a) * leafLen];
    const side = (s) => [1.0 + Math.cos(a + s) * leafLen * 0.55, height + 0.35, Math.sin(a + s) * leafLen * 0.55];
    tri(top, side(0.34), tip, i % 2 ? c : c2);
    tri(top, tip, side(-0.34), i % 2 ? c : c2);
  }
  tri([-0.3, 0, 0], [0.3, 0, 0], [1.0, height, 0], tr);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  // leaves lit as if they face the sky
  const n = g.getAttribute('normal');
  for (let i = 0; i < n.count; i++) n.setXYZ(i, n.getX(i) * 0.25, 1, n.getZ(i) * 0.25);
  return g;
}

function leafMaterial(shared, { flat = false, double = false, glow = 0.07, sway = true, grain = 0.7, key }) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, flatShading: flat, side: double ? THREE.DoubleSide : THREE.FrontSide });
  patch(mat, 'leaf-' + key, shared, (sh) => {
    if (sway) {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uSway, uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
          {
            float ph = instanceMatrix[3][0] * 0.071 + instanceMatrix[3][2] * 0.093;
            float k = max(transformed.y - 4.0, 0.0) * 0.022 * uSway;
            transformed.x += sin(uTime * 1.3 + ph) * k;
            transformed.z += cos(uTime * 1.05 + ph * 1.3) * k * 0.7;
          }
          #endif`);
    }
    if (grain) {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vLeafP;')
        .replace('#include <fog_vertex>', `#include <fog_vertex>
          {
            vec4 lp = vec4(transformed, 1.0);
            #ifdef USE_INSTANCING
              lp = instanceMatrix * lp;
            #endif
            vLeafP = lp.xyz;
          }`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vLeafP;\n' + NOISE_GLSL.replace(/bHash/g, 'lHash').replace(/bNoise/g, 'lNoise'))
        .replace('#include <color_fragment>', `#include <color_fragment>
          {
            vec2 lq = vLeafP.xz + vec2(0.71, -0.63) * vLeafP.y;
            float lpx = max(fwidth(lq.x), fwidth(lq.y));
            float g = (lNoise(lq * 1.9) - 0.5) * clamp(1.5 - lpx * 1.9, 0.0, 1.0) + (lNoise(lq * 0.62 + 7.0) - 0.5) * clamp(1.5 - lpx * 0.62, 0.0, 1.0);
            diffuseColor.rgb *= 1.0 + g * ${grain.toFixed(2)};
          }`);
    }
    // a little light through the leaves keeps the shade green, not black
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += diffuseColor.rgb * vec3(${(glow * 1.15).toFixed(3)}, ${glow.toFixed(3)}, ${(glow * 0.45).toFixed(3)});`);
  });
  return mat;
}

// shadows from a cheap stand-in shape: it writes nothing on screen, only into the shadow map
const shadowOnly = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
function shadowProxy(of, geometry) {
  const p = new THREE.InstancedMesh(geometry, shadowOnly, of.count);
  p.instanceMatrix = of.instanceMatrix;
  p.boundingSphere = of.boundingSphere.clone();
  p.castShadow = true;
  p.userData.noMist = true;
  of.castShadow = false;
  return p;
}

// ------------------------------------------------------------------ the existing trees: denser crowns, bigger palms
function restyleTrees({ trees }, shared, LOW) {
  const soft = leafMaterial(shared, { key: 'broad' });
  const frond = leafMaterial(shared, { key: 'palm', double: true, flat: true, glow: 0.11 });
  const farSoft = leafMaterial(shared, { key: 'far', sway: false });
  const farPalm = leafMaterial(shared, { key: 'farpalm', sway: false, double: true, glow: 0.09 });
  const broad = broadleafGeo();
  const palm = palmGeo(10.5, 5.0, LOW ? { fronds: 10, seg: 4, nuts: false } : {});
  const oil = palmGeo(3.6, 4.8, { fronds: 10, seg: 4, nuts: false, seed: 7 });
  const farBroad = LOW
    ? paint(new THREE.OctahedronGeometry(3.4, 0).scale(1, 0.72, 1).translate(0, 4.2, 0), 0x2f6a1c)
    : mergeGeometries([lobe(3.5, 0.7, 0, 4.1, 0, 0x142f10, 0x4a7227, 61, 0)]);
  const farP = palmFar(10.5, 4.9);
  const crownShadow = lobe(3.1, 0.7, 0, 4.2, 0, 0, 0, 99, 0, 0.7);
  const proxies = [];
  const mangrove = mergeGeometries([lobe(2.8, 0.7, 0, 1.5, 0, 0x0f3420, 0x35703a, 21, LOW ? 0 : 1), lobe(2.0, 0.7, 2.0, 1.0, 0.9, 0x0d2e1c, 0x2f6834, 22, 0)]);
  const rand = rng(515);
  const tints = [[1, 1, 1], [0.7, 0.86, 0.95], [1.28, 1.12, 0.75], [0.9, 1.12, 0.85], [1.45, 1.18, 0.68], [0.62, 0.78, 0.75], [1.1, 1.05, 1.0]];
  const col = new THREE.Color();
  for (const cell of trees.userData.cells) {
    const type = cell.hi.userData.treeType;
    if (type === 0) { cell.hi.geometry = broad; cell.hi.material = soft; cell.low.geometry = farBroad; cell.low.material = farSoft; }
    else if (type === 1) { cell.hi.geometry = palm; cell.hi.material = frond; cell.low.geometry = farP; cell.low.material = farPalm; }
    else if (type === 2) { cell.hi.geometry = mangrove; cell.hi.material = soft; cell.low.material = farSoft; }
    else { cell.hi.geometry = oil; cell.hi.material = frond; cell.low.material = farSoft; }
    for (let i = 0; i < cell.n; i++) {
      const t = tints[(rand() * tints.length) | 0], v = 0.82 + rand() * 0.38;
      cell.hi.setColorAt(i, col.setRGB(t[0] * v, t[1] * v, t[2] * v));
    }
    cell.hi.instanceColor.needsUpdate = true;
    cell.hi.computeBoundingSphere();
    cell.low.boundingSphere = cell.hi.boundingSphere.clone();
    if (type < 2 && !LOW) {
      const proxy = shadowProxy(cell.hi, type === 0 ? crownShadow : farP);
      trees.add(proxy);
      proxies.push({ cell, proxy });
    } else cell.hi.castShadow = false;
  }
  // our own near distance: the richer crowns only close to the camera (main.js sets 650 m just before this)
  const near = LOW ? 240 : 460;
  const previous = new THREE.Vector3(Infinity, Infinity, Infinity);
  return (camPos) => {
    if (camPos.distanceToSquared(previous) < 4 * 4) return;
    previous.copy(camPos);
    for (const cell of trees.userData.cells) {
      const d = Math.max(0, camPos.distanceTo(cell.c) - cell.r);
      const close = d < near;
      cell.hi.visible = close;
      cell.low.visible = !close && d < (LOW ? 9500 : 11000);
      if (!close) {
        const fraction = d < 2000 ? 1 : d < 5000 ? .55 : LOW ? .12 : .22;
        cell.low.count = Math.max(1, Math.ceil(cell.n * fraction));
      }
    }
    for (const { cell, proxy } of proxies) proxy.visible = Math.max(0, camPos.distanceTo(cell.c) - cell.r) < 700;
  };
}

// ------------------------------------------------------------------ where new planting may go
const loadImage = (url) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = url; });

function pixels(w, h, draw) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true });
  draw(g);
  return { d: g.getImageData(0, 0, w, h).data, w, h };
}

/** Samples the land mask (SDF), the painted ground and a keep-out drawing of buildings, roads and pitches. */
async function siteSampler(ctx) {
  const { data, ground, buildings, scene } = ctx;
  // flat, low parts of the building mesh (podiums, decks, paving, pools of the hand-made models)
  const flats = [];
  {
    const pos = buildings.mesh.geometry.getAttribute('position').array, idx = buildings.mesh.geometry.getIndex().array;
    const [x0, y0, x1, y1] = ISLAND_RECT;
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
      if (Math.min(pos[a + 1], pos[b + 1], pos[c + 1]) > GROUND_Y + 9) continue;
      if (pos[a] < x0 || pos[a] > x1 || -pos[a + 2] < y0 || -pos[a + 2] > y1) continue;
      const area = Math.abs((pos[b] - pos[a]) * (pos[c + 2] - pos[a + 2]) - (pos[c] - pos[a]) * (pos[b + 2] - pos[a + 2])) / 2;
      if (area > 1.5) flats.push(pos[a], -pos[a + 2], pos[b], -pos[b + 2], pos[c], -pos[c + 2]);
    }
  }
  // and whatever those models plant themselves (their instanced meshes sit directly in the scene)
  const planted = [];
  const m4 = new THREE.Matrix4();
  for (const o of scene.children) {
    if (!o.isInstancedMesh) continue;
    for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); planted.push(m4.elements[12], -m4.elements[14]); }
  }
  const core = data.meta.core.rect, wide = data.meta.wide.rect;
  const sdfImg = await loadImage('data/sdf_core.png');
  const sdf = pixels(sdfImg.width, sdfImg.height, (g) => g.drawImage(sdfImg, 0, 0));
  const REGION = [-3100, -1700, 2300, 2900];

  const layer = (rect, mpp, src, srcRect) => {
    const w = Math.round((rect[2] - rect[0]) / mpp), h = Math.round((rect[3] - rect[1]) / mpp);
    const paintImg = pixels(w, h, (g) => {
      const kx = src.width / (srcRect[2] - srcRect[0]), ky = src.height / (srcRect[3] - srcRect[1]);
      g.drawImage(src, (rect[0] - srcRect[0]) * kx, (srcRect[3] - rect[3]) * ky, (rect[2] - rect[0]) * kx, (rect[3] - rect[1]) * ky, 0, 0, w, h);
    });
    const tx = (e) => (e - rect[0]) / mpp, ty = (n) => (rect[3] - n) / mpp;
    const keep = (buildingPad, roadPad) => pixels(w, h, (g) => {
      g.fillStyle = g.strokeStyle = '#fff';
      g.lineJoin = g.lineCap = 'round';
      const ring = (r) => { g.moveTo(tx(r[0]), ty(r[1])); for (let i = 2; i < r.length; i += 2) g.lineTo(tx(r[i]), ty(r[i + 1])); g.closePath(); };
      for (const b of data.buildings) {
        g.beginPath(); ring(b.r[0]); g.fill();
        if (buildingPad) { g.lineWidth = (buildingPad * 2) / mpp; g.stroke(); }
      }
      for (let i = 0; i < flats.length; i += 6) {
        g.beginPath();
        g.moveTo(tx(flats[i]), ty(flats[i + 1])); g.lineTo(tx(flats[i + 2]), ty(flats[i + 3])); g.lineTo(tx(flats[i + 4]), ty(flats[i + 5]));
        g.closePath(); g.fill();
        if (buildingPad > 3) { g.lineWidth = 4 / mpp; g.stroke(); }
      }
      for (let i = 0; i < planted.length; i += 2) {
        g.beginPath(); g.arc(tx(planted[i]), ty(planted[i + 1]), (buildingPad > 3 ? 5 : 2) / mpp, 0, Math.PI * 2); g.fill();
      }
      for (const a of data.areas) {
        if (!['pitch', 'pool', 'parking', 'marina', 'pier', 'golf', 'bridgearea'].includes(a.k)) continue;
        g.beginPath(); for (const r of a.r) ring(r); g.fill('evenodd');
      }
      for (const rd of data.roads) {
        if (rd.t) continue;
        g.beginPath(); g.moveTo(tx(rd.p[0]), ty(rd.p[1]));
        for (let i = 2; i < rd.p.length; i += 2) g.lineTo(tx(rd.p[i]), ty(rd.p[i + 1]));
        g.lineWidth = (rd.w + roadPad * 2) / mpp; g.stroke();
      }
    });
    return { rect, mpp, paintImg, wideKeep: keep(7, 4), tightKeep: keep(1.5, 1.2) };
  };
  const island = layer(ISLAND_RECT, 2, ground.textures.vector.core.image, ISLAND_RECT);
  const main = layer(REGION, 4, ground.textures.vector.wide.image, wide);

  const at = (img, rect, e, n) => {
    const x = Math.floor(((e - rect[0]) / (rect[2] - rect[0])) * img.w), y = Math.floor(((rect[3] - n) / (rect[3] - rect[1])) * img.h);
    if (x < 0 || y < 0 || x >= img.w || y >= img.h) return -1;
    return (y * img.w + x) * 4;
  };
  const layerAt = (e, n) => (e > ISLAND_RECT[0] && e < ISLAND_RECT[2] && n > ISLAND_RECT[1] && n < ISLAND_RECT[3] ? island : main);
  const api = {
    isLand: (e, n) => { const i = at(sdf, core, e, n); return i >= 0 && sdf.d[i + 2] > 127; },
    inland: (e, n) => { const i = at(sdf, core, e, n); return i < 0 ? 80 : (sdf.d[i + 1] / 255) * 80; },
    offshore: (e, n) => { const i = at(sdf, core, e, n); return i < 0 ? 320 : (sdf.d[i] / 255) * 320; },
    color: (e, n) => { const L = layerAt(e, n), i = at(L.paintImg, L.rect, e, n); return i < 0 ? null : [L.paintImg.d[i], L.paintImg.d[i + 1], L.paintImg.d[i + 2]]; },
    green: (e, n) => { const c = api.color(e, n); return !!c && c[1] > c[0] * 1.1 && c[1] > c[2] * 1.2; },
    sandy: (e, n) => { const c = api.color(e, n); return !!c && c[0] > 215 && c[1] > 190 && c[0] - c[2] > 45; },
    blocked: (e, n, tight) => { const L = layerAt(e, n), img = tight ? L.tightKeep : L.wideKeep, i = at(img, L.rect, e, n); return i >= 0 && img.d[i] > 100; },
    free: (e, n, r, tight = false) => {
      for (const [dx, dy] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) {
        const x = e + dx, y = n + dy;
        if (!api.isLand(x, y) || !api.green(x, y) || api.blocked(x, y, tight)) return false;
      }
      return true;
    },
    region: REGION,
  };
  return api;
}

// smooth value noise for clumping
function clump(x, y, seed = 0) {
  const h = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453; return s - Math.floor(s); };
  const i = Math.floor(x), j = Math.floor(y);
  let fx = x - i, fy = y - j;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  return (h(i, j) * (1 - fx) + h(i + 1, j) * fx) * (1 - fy) + (h(i, j + 1) * (1 - fx) + h(i + 1, j + 1) * fx) * fy;
}

/** Instanced items in grid cells, with a near and a far geometry. items: {e, n, y, sx, sy, rot, color} */
function scatter(group, cells, items, { hi, lo, hiMat, loMat, shadow = false, chunk = 450, near = 600, far = 7000 }) {
  const buckets = new Map();
  for (const it of items) {
    const k = Math.floor(it.e / chunk) + ':' + Math.floor(it.n / chunk);
    let b = buckets.get(k);
    if (!b) buckets.set(k, (b = []));
    b.push(it);
  }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const rand = rng(items.length + 5);
  for (const b of buckets.values()) {
    for (let i = b.length - 1; i > 0; i--) { const j = (rand() * (i + 1)) | 0; [b[i], b[j]] = [b[j], b[i]]; }
    const a = new THREE.InstancedMesh(hi || lo, hiMat || loMat, b.length);
    b.forEach((it, i) => {
      p.set(it.e, it.y, -it.n);
      q.setFromAxisAngle(up, it.rot);
      s.set(it.sx, it.sy, it.sx);
      a.setMatrixAt(i, m.compose(p, q, s));
      a.setColorAt(i, it.color);
    });
    a.computeBoundingSphere();
    a.castShadow = false;
    a.receiveShadow = false;
    group.add(a);
    let cast = null;
    if (shadow) group.add((cast = shadowProxy(a, shadow)));
    let z = null;
    if (hi && lo) {
      z = new THREE.InstancedMesh(lo, loMat, b.length);
      z.instanceMatrix = a.instanceMatrix; z.instanceColor = a.instanceColor;
      z.boundingSphere = a.boundingSphere.clone();
      z.visible = false;
      group.add(z);
    }
    cells.push({ a, z, cast, n: b.length, c: a.boundingSphere.center.clone(), r: a.boundingSphere.radius, near, far });
  }
}

// ------------------------------------------------------------------ extra planting, parasols and boats
async function planting(ctx, shared, LOW) {
  const { scene, data } = ctx;
  const site = await siteSampler(ctx);
  const group = new THREE.Group();
  group.name = 'bali-garden';
  const cells = [];
  const rand = rng(2024);
  const col = (r, g, b) => new THREE.Color(r, g, b);
  const heightAt = (e, n) => GROUND_Y - 0.15 + hAt(e, n);
  const TINT = [[1, 1, 1], [0.66, 0.84, 0.95], [1.3, 1.12, 0.74], [0.85, 1.1, 0.8], [1.55, 1.2, 0.64], [0.55, 0.72, 0.72], [1.15, 1.0, 0.9]];
  const leafTint = (patchNoise) => {
    // neighbours share a tone, so the canopy reads as groups of species
    const t = TINT[Math.floor(patchNoise * 997 + rand() * 2.4) % TINT.length], v = 0.8 + rand() * 0.4;
    return col(t[0] * v, t[1] * v, t[2] * v);
  };
  const soft = leafMaterial(shared, { key: 'jungle' });
  const far = leafMaterial(shared, { key: 'jungle-far', sway: false });
  const frond = leafMaterial(shared, { key: 'xpalm', double: true, flat: true, glow: 0.11 });
  const farPalm = leafMaterial(shared, { key: 'xfarpalm', double: true, sway: false, glow: 0.09 });

  // ---- jungle canopy on open green land of the island
  const canopyHi = mergeGeometries([
    lobe(3.4, 0.82, 0, 2.9, 0, 0x0e240e, 0x3d6a24, 71),
    lobe(2.4, 0.9, 2.5, 2.2, 1.0, 0x0b200d, 0x315c22, 72, 0),
    lobe(2.2, 0.95, -1.9, 2.4, -1.7, 0x142c10, 0x557a28, 73, 0),
    lobe(1.7, 0.9, -0.4, 5.0, 0.7, 0x234214, 0x728e2e, 74, 0),
  ]);
  const canopyLo = lobe(4.2, 0.74, 0, 2.7, 0, 0x0e260e, 0x47702a, 75, 0, 0.55);
  const jungle = [];
  const [ix0, iy0, ix1, iy1] = ISLAND_RECT;
  const step = LOW ? 13 : 7.4;
  for (let n = iy0; n < iy1; n += step) {
    for (let e = ix0; e < ix1; e += step) {
      const x = e + (rand() - 0.5) * step, y = n + (rand() - 0.5) * step;
      const k = clump(x / 95, y / 95, 3) * 0.72 + clump(x / 31, y / 31, 9) * 0.28;
      if (k < 0.46 || !site.free(x, y, 4.5) || site.inland(x, y) < 22) continue;
      const big = 0.55 + (k - 0.46) * 1.35 + rand() * 0.45;
      jungle.push({ e: x, n: y, y: heightAt(x, y) - 0.4, sx: big, sy: big * (0.8 + rand() * 0.55), rot: rand() * 6.28, color: leafTint(clump(x / 44, y / 44, 17)) });
    }
  }
  scatter(group, cells, jungle, { hi: LOW ? null : canopyHi, lo: canopyLo, hiMat: soft, loMat: far, shadow: !LOW && canopyLo, near: 420 });

  // ---- mainland forest (far away: one cheap shape)
  const forest = [];
  const [rx0, ry0, rx1, ry1] = site.region;
  const fstep = LOW ? 30 : 16;
  for (let n = ry0; n < ry1; n += fstep) {
    for (let e = rx0; e < rx1; e += fstep) {
      if (e > ix0 && e < ix1 && n > iy0 && n < iy1) continue;
      const x = e + (rand() - 0.5) * fstep, y = n + (rand() - 0.5) * fstep;
      if (Math.hypot(x + 450, y - 220) > 2750) continue;
      const k = clump(x / 190, y / 190, 5) * 0.7 + clump(x / 60, y / 60, 11) * 0.3;
      if (k < 0.43 || !site.free(x, y, 6)) continue;
      const big = 1.0 + (k - 0.43) * 2.0 + rand() * 0.6;
      forest.push({ e: x, n: y, y: heightAt(x, y) - 0.8, sx: big, sy: big * (0.6 + rand() * 0.35), rot: rand() * 6.28, color: leafTint(clump(x / 90, y / 90, 23)) });
    }
  }
  scatter(group, cells, forest, { lo: canopyLo, loMat: far, chunk: 900, far: 12000 });

  // ---- palms: leaning towards the sea behind the beaches, and tall ones above the jungle
  const palm = palmGeo(11, 5.2, LOW ? { fronds: 9, seg: 4, nuts: false, seed: 5 } : { seed: 5 });
  const palmLo = palmFar(11, 5.1);
  const palms = [];
  const pstep = LOW ? 15 : 8.5;
  for (let n = iy0; n < iy1; n += pstep) {
    for (let e = ix0; e < ix1; e += pstep) {
      const x = e + (rand() - 0.5) * pstep, y = n + (rand() - 0.5) * pstep;
      const dl = site.inland(x, y);
      if (!site.isLand(x, y) || site.blocked(x, y, false)) continue;
      if (site.sandy(x, y)) {
        // a few lean out over the sand
        if (dl > 15 && dl < 30 && rand() < 0.05) {
          const sx = site.inland(x + 8, y) - site.inland(x - 8, y), sy = site.inland(x, y + 8) - site.inland(x, y - 8);
          palms.push({ e: x, n: y, y: heightAt(x, y), sx: 0.8, sy: 0.72 + rand() * 0.3, rot: Math.atan2(sy, -sx) + (rand() - 0.5) * 0.6, color: col(1.1, 1.0, 0.85) });
        }
        continue;
      }
      const coast = dl > 12 && dl < 42 && clump(x / 55, y / 55, 31) > 0.38;
      const emergent = dl >= 42 && rand() < 0.05 && site.free(x, y, 3);
      if (!coast && !emergent) continue;
      if (coast && !site.green(x, y)) continue;
      // local +x is the lean direction: turn it to where the water is
      const gx = site.inland(x + 8, y) - site.inland(x - 8, y), gy = site.inland(x, y + 8) - site.inland(x, y - 8);
      const rot = coast && (gx || gy) ? Math.atan2(gy, -gx) + (rand() - 0.5) * 0.9 : rand() * 6.28;
      const sc = (emergent ? 1.0 : 0.72) + rand() * 0.42;
      const v = 0.85 + rand() * 0.35;
      palms.push({ e: x, n: y, y: heightAt(x, y), sx: sc, sy: sc * (0.85 + rand() * 0.45), rot, color: col(v * (0.9 + rand() * 0.35), v, v * 0.85) });
    }
  }
  scatter(group, cells, palms, { hi: palm, lo: palmLo, hiMat: frond, loMat: farPalm, shadow: !LOW && palmLo, near: 520 });

  const under = [];
  for (const q of palms) {
    for (let i = 0; i < (LOW ? 1 : 2); i++) {
      if (rand() > 0.6) continue;
      const x = q.e + (rand() - 0.5) * 11, y = q.n + (rand() - 0.5) * 11;
      if (!site.free(x, y, 1.6, true) || site.inland(x, y) < 14 || clump(x / 23, y / 23, 37) < 0.42) continue;
      const sc = 0.26 + rand() * 0.28;
      under.push({ e: x, n: y, y: heightAt(x, y) - 0.5, sx: sc, sy: sc * (0.8 + rand() * 0.6), rot: rand() * 6.28, color: leafTint(clump(x / 19, y / 19, 53)) });
    }
  }
  scatter(group, cells, under, { lo: canopyLo, loMat: far, far: 2600 });

  // ---- flowers: bougainvillea along gardens and paths, frangipani and flame trees
  const bushGeo = mergeGeometries([
    lobe(1.1, 0.62, 0, 0.7, 0, 0x555555, 0xffffff, 81, LOW ? 0 : 1, 1.0),
    lobe(0.8, 0.65, 1.2, 0.5, 0.4, 0x4a4a4a, 0xf2f2f2, 82, 0, 1.0),
    lobe(0.7, 0.65, -1.0, 0.45, -0.8, 0x505050, 0xffffff, 83, 0, 1.0),
  ]);
  const bushMat = leafMaterial(shared, { key: 'flower', sway: false, glow: 0.1, grain: 0.9 });
  const BLOOM = [[0.55, 0.016, 0.18], [0.68, 0.05, 0.27], [0.34, 0.018, 0.28], [0.72, 0.15, 0.03], [0.58, 0.025, 0.06]];
  const flowers = [];
  const addBloom = (x, y, sc) => {
    const c = BLOOM[Math.floor(clump(x / 26, y / 26, 47) * 53) % BLOOM.length], v = 0.85 + rand() * 0.3;
    flowers.push({ e: x, n: y, y: heightAt(x, y), sx: sc, sy: sc * (0.8 + rand() * 0.5), rot: rand() * 6.28, color: col(c[0] * v, c[1] * v, c[2] * v) });
  };
  const tryBloom = (x, y, sc) => {
    if (!site.isLand(x, y) || site.blocked(x, y, true) || site.sandy(x, y) || site.inland(x, y) < 14) return;
    const c = site.color(x, y);
    if (c && Math.max(c[0], c[1], c[2]) > 110) addBloom(x, y, sc); // not on asphalt
  };
  for (const b of data.buildings) {
    const r = b.r[0];
    if (r[0] < ix0 || r[0] > ix1 || r[1] < iy0 || r[1] > iy1) continue;
    if (b.h >= 40 && rand() < 0.6) continue;
    let cx = 0, cy = 0;
    for (let i = 0; i < r.length; i += 2) { cx += r[i]; cy += r[i + 1]; }
    cx /= r.length / 2; cy /= r.length / 2;
    const villa = b.st === 'villa';
    const tries = villa ? 5 : Math.min(60, r.length);
    for (let i = 0; i < tries; i++) {
      if (rand() > (LOW ? 0.3 : 0.75)) continue;
      const k = ((rand() * r.length) / 2 | 0) * 2;
      const dx = r[k] - cx, dy = r[k + 1] - cy, L = Math.hypot(dx, dy) || 1, off = 2.2 + rand() * 5;
      tryBloom(r[k] + (dx / L) * off + (rand() - 0.5) * 3, r[k + 1] + (dy / L) * off + (rand() - 0.5) * 3, villa ? 0.5 + rand() * 0.4 : 0.6 + rand() * 0.5);
    }
  }
  for (const rd of data.roads) {
    for (let i = 0; i < rd.p.length - 2; i += 2) {
      const ax = rd.p[i], ay = rd.p[i + 1], bx = rd.p[i + 2], by = rd.p[i + 3];
      if (ax < -900 || ax > 800 || ay < -560 || ay > 120 || rd.b) continue; // the resort quarter
      const L = Math.hypot(bx - ax, by - ay) || 1;
      for (let d = 0; d < L; d += LOW ? 16 : 7) {
        if (rand() > 0.4) continue;
        const t = d / L, side = rand() < 0.5 ? -1 : 1, off = rd.w / 2 + 2.6 + rand() * 1.5;
        tryBloom(ax + (bx - ax) * t - ((by - ay) / L) * off * side, ay + (by - ay) * t + ((bx - ax) / L) * off * side, 0.55 + rand() * 0.45);
      }
    }
  }
  scatter(group, cells, flowers, { lo: bushGeo, loMat: bushMat, far: 2600 });

  const frangiGeo = (() => {
    const parts = [trunkGeo(2.4, 0.16, 0.3, 0x8a7a66), lobe(2.5, 0.62, 0, 3.4, 0, 0x1d4a14, 0x5e962a, 91, LOW ? 0 : 1)];
    const r = rng(92);
    for (let i = 0; i < (LOW ? 12 : 30); i++) {
      const a = r() * 6.28, rr = Math.sqrt(r()) * 2.3, y = 3.4 + Math.sqrt(Math.max(0, 1 - (rr / 2.5) ** 2)) * 1.5;
      parts.push(paint(new THREE.OctahedronGeometry(0.3 + r() * 0.18, 0).scale(1, 0.6, 1).translate(Math.cos(a) * rr, y, Math.sin(a) * rr), i % 3 ? 0xfffbe8 : 0xffd23c));
    }
    return mergeGeometries(parts);
  })();
  const flameGeo = mergeGeometries([
    trunkGeo(3.6, 0.2, 0.36, 0x5a4430),
    lobe(3.4, 0.45, 0, 4.7, 0, 0x7a1c06, 0xff5a14, 95, LOW ? 0 : 1, 0.6),
    lobe(2.3, 0.45, 2.2, 4.0, 0.8, 0x2c5a14, 0xe83c0c, 96, 0, 0.6),
    lobe(2.1, 0.45, -2.0, 4.3, -1.0, 0x8a2408, 0xff7a18, 97, 0, 0.6),
  ]);
  const frangi = [], flame = [];
  for (let i = 0; i < (LOW ? 4000 : 14000); i++) {
    const x = -950 + rand() * 1900, y = -620 + rand() * 1100;
    const isFlame = rand() < 0.1;
    if (clump(x / 48, y / 48, 57) < (isFlame ? 0.6 : 0.56) || !site.free(x, y, 2.6, true) || site.inland(x, y) < 16) continue;
    const sc = 0.75 + rand() * 0.5;
    (isFlame ? flame : frangi).push({ e: x, n: y, y: heightAt(x, y), sx: sc, sy: sc, rot: rand() * 6.28, color: col(1, 1, 1) });
  }
  scatter(group, cells, frangi.slice(0, LOW ? 250 : 900), { lo: frangiGeo, loMat: bushMat, shadow: !LOW && lobe(2.4, 0.6, 0, 3.4, 0, 0, 0, 98, 0), far: 2600 });
  scatter(group, cells, flame.slice(0, LOW ? 50 : 150), { lo: flameGeo, loMat: bushMat, shadow: !LOW && lobe(3.4, 0.45, 0, 4.6, 0, 0, 0, 97, 0), far: 5000 });

  // ---- parasols and day beds on the resort beach
  const white = 0xffffff;
  const parasolGeo = mergeGeometries([
    paint(new THREE.CylinderGeometry(0.07, 0.07, 2.4, 4, 1, true).translate(0, 1.2, 0), 0x9a8a70),
    paint(new THREE.ConeGeometry(1.9, 0.75, 8, 1, true).translate(0, 2.6, 0), white),
    paint(new THREE.BoxGeometry(0.75, 0.3, 2.0).translate(1.25, 0.35, 0.5), 0xf4ead8),
    paint(new THREE.BoxGeometry(0.75, 0.3, 2.0).translate(-1.25, 0.35, 0.5), 0xf4ead8),
  ]);
  const parasolMat = leafMaterial(shared, { key: 'parasol', sway: false, double: true, flat: true, glow: 0.08 });
  const CLOTH = [col(0.95, 0.9, 0.78), col(0.95, 0.9, 0.78), col(0.72, 0.17, 0.05), col(0.95, 0.46, 0.04), col(0.03, 0.34, 0.36)];
  const parasols = [];
  for (let y = -520; y < 60; y += 8) {
    for (let x = -760; x < 720; x += 8) {
      const px = x + (rand() - 0.5) * 3.5, py = y + (rand() - 0.5) * 3.5;
      const dl = site.inland(px, py);
      if (!site.isLand(px, py) || dl < 8 || dl > 17 || !site.sandy(px, py) || clump(px / 70, py / 70, 67) < 0.46) continue;
      const gx = site.inland(px + 8, py) - site.inland(px - 8, py), gy = site.inland(px, py + 8) - site.inland(px, py - 8);
      parasols.push({ e: px, n: py, y: heightAt(px, py) + 0.1, sx: 1.15, sy: 1.15, rot: Math.atan2(-gx, -gy), color: CLOTH[Math.floor(clump(px / 40, py / 40, 71) * 31) % CLOTH.length] });
    }
  }
  scatter(group, cells, parasols, { lo: parasolGeo, loMat: parasolMat, shadow: !LOW && parasolGeo, far: 1800 });

  // ---- jukung outrigger boats resting in the lagoon
  const hull = new THREE.CylinderGeometry(0.75, 0.75, 7.6, 6, 4);
  hull.rotateZ(Math.PI / 2);
  const hp = hull.getAttribute('position');
  for (let i = 0; i < hp.count; i++) {
    const t = Math.abs(hp.getX(i)) / 3.8;
    const k = 1 - t * t * 0.85;
    hp.setXYZ(i, hp.getX(i), hp.getY(i) * k * 0.65 + t * t * 0.55, hp.getZ(i) * k);
  }
  hull.computeVertexNormals();
  const arm = (x) => paint(new THREE.BoxGeometry(0.16, 0.14, 5.0).translate(x, 0.65, 0), 0xd8c8a8);
  const float = (z) => paint(new THREE.BoxGeometry(5.6, 0.26, 0.3).translate(0, 0.22, z), 0xf2eee2);
  const boatGeo = mergeGeometries([
    paint(hull.translate(0, 0.45, 0), white),
    paint(new THREE.BoxGeometry(3.4, 0.12, 0.8).translate(0, 0.98, 0), 0x9a7850),
    arm(1.4), arm(-1.4), float(2.5), float(-2.5),
  ]);
  const boatMat = leafMaterial(shared, { key: 'boat', sway: false, flat: true, glow: 0.1 });
  boatMat.side = THREE.DoubleSide;
  const PAINTS = [col(0.92, 0.9, 0.84), col(0.92, 0.9, 0.84), col(0.08, 0.2, 0.42), col(0.92, 0.9, 0.84), col(0.46, 0.09, 0.05)];
  const boats = [];
  for (let i = 0; i < 6000 && boats.length < 34; i++) {
    const x = -1500 + rand() * 2500, y = -900 + rand() * 900;
    const off = site.offshore(x, y);
    if (site.isLand(x, y) || off < 18 || off > 62 || boats.some((b) => Math.hypot(b.e - x, b.n - y) < (rand() < 0.6 ? 14 : 90))) continue;
    const gx = site.offshore(x + 8, y) - site.offshore(x - 8, y), gy = site.offshore(x, y + 8) - site.offshore(x, y - 8);
    boats.push({ e: x, n: y, y: -0.15, sx: 1.05, sy: 1.05, rot: Math.atan2(gx, -gy) + (rand() - 0.5) * 0.5, color: PAINTS[(rand() * PAINTS.length) | 0] });
  }
  scatter(group, cells, boats, { lo: boatGeo, loMat: boatMat, far: 5000 });

  scene.add(group);
  console.log(`[look] bali: jungle ${jungle.length}, forest ${forest.length}, palms ${palms.length}, shrubs ${under.length}, flowers ${flowers.length}, frangipani ${frangi.length}, parasols ${parasols.length}, boats ${boats.length}`);

  return {
    update(camPos) {
      for (const cell of cells) {
        const d = Math.max(0, camPos.distanceTo(cell.c) - cell.r);
        const visible = d < cell.far;
        if (cell.cast) cell.cast.visible = d < 700;
        if (cell.z) {
          const near = d < cell.near;
          cell.a.visible = near;
          cell.z.visible = !near && visible;
          cell.z.count = d < 2800 ? cell.n : Math.ceil(cell.n * 0.7);
        } else cell.a.visible = visible;
      }
    },
  };
}

// ------------------------------------------------------------------ roads and bridges: only the cloud shadows and warmth
function otherSurfaces({ roads, scene }, shared) {
  const own = new Set();
  for (const o of scene.children) if (o.isInstancedMesh && !own.has(o.material)) { own.add(o.material); patch(o.material, 'lm-garden', shared); }
  roads.decks.material.color.setHex(0xcbbfa8);
  patch(roads.decks.material, 'deck', shared);
  patch(roads.mesh.material, 'road', shared, (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\ndiffuseColor.rgb *= vec3(1.1, 1.01, 0.9);');
  });
}

// ------------------------------------------------------------------ desktop only: soft glow and a gentle colour grade.
// The scene is drawn to the screen as usual (the mist colours depend on that), then copied and graded.
function gradePass({ renderer, scene, camera }) {
  const size = new THREE.Vector2();
  let frameTex = null;
  const small = () => new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
  const rtA = small(), rtB = small();
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const quadScene = new THREE.Scene();
  quadScene.add(quad);
  const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'precision highp float; varying vec2 vUv;\n' + fragmentShader,
  });
  const bright = pass(/* glsl */ `
    uniform sampler2D tIn; uniform vec2 uPx;
    void main() {
      vec3 c = (texture2D(tIn, vUv + uPx * vec2(-1, -1)).rgb + texture2D(tIn, vUv + uPx * vec2(1, -1)).rgb
              + texture2D(tIn, vUv + uPx * vec2(-1, 1)).rgb + texture2D(tIn, vUv + uPx * vec2(1, 1)).rgb) * 0.25;
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      gl_FragColor = vec4(c * smoothstep(0.66, 0.98, l), 1.0);
    }`, { tIn: { value: null }, uPx: { value: new THREE.Vector2() } });
  const blur = pass(/* glsl */ `
    uniform sampler2D tIn; uniform vec2 uStep;
    void main() {
      vec3 c = texture2D(tIn, vUv).rgb * 0.227;
      c += (texture2D(tIn, vUv + uStep * 1.385).rgb + texture2D(tIn, vUv - uStep * 1.385).rgb) * 0.316;
      c += (texture2D(tIn, vUv + uStep * 3.231).rgb + texture2D(tIn, vUv - uStep * 3.231).rgb) * 0.070;
      gl_FragColor = vec4(c, 1.0);
    }`, { tIn: { value: null }, uStep: { value: new THREE.Vector2() } });
  const grade = pass(/* glsl */ `
    uniform sampler2D tIn, tGlow; uniform vec2 uPx;
    void main() {
      vec3 c = texture2D(tIn, vUv).rgb;
      // a touch of local contrast keeps leaves and facades crisp
      vec3 around = (texture2D(tIn, vUv + vec2(uPx.x, 0.0)).rgb + texture2D(tIn, vUv - vec2(uPx.x, 0.0)).rgb
                   + texture2D(tIn, vUv + vec2(0.0, uPx.y)).rgb + texture2D(tIn, vUv - vec2(0.0, uPx.y)).rgb) * 0.25;
      c = clamp(c + (c - around) * 0.08, 0.0, 1.0);
      vec3 glow = texture2D(tGlow, vUv).rgb;
      c = 1.0 - (1.0 - c) * (1.0 - glow * vec3(0.24, 0.19, 0.13));
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.14);                       // soft S-curve
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c += vec3(-0.006, 0.004, 0.020) * (1.0 - smoothstep(0.0, 0.55, l)); // cool, clear shade
      c *= mix(vec3(1.0), vec3(1.05, 1.0, 0.925), smoothstep(0.45, 0.95, l)); // warm light
      float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
      c = mix(vec3(l), c, 0.97 + 0.06 * (1.0 - sat));                    // keep colours natural
      vec2 q = vUv - 0.5;
      c *= 1.0 - 0.20 * smoothstep(0.35, 0.85, length(q * vec2(1.0, 0.9)));
      c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
      gl_FragColor = vec4(c, 1.0);
    }`, { tIn: { value: null }, tGlow: { value: null }, uPx: { value: new THREE.Vector2() } });

  function resize() {
    renderer.getDrawingBufferSize(size);
    frameTex?.dispose();
    frameTex = new THREE.FramebufferTexture(size.x, size.y);
    frameTex.minFilter = frameTex.magFilter = THREE.LinearFilter;
    const w = Math.max(4, size.x >> 2), h = Math.max(4, size.y >> 2);
    rtA.setSize(w, h); rtB.setSize(w, h);
  }
  resize();
  const draw = (mat, target) => { quad.material = mat; renderer.setRenderTarget(target); renderer.render(quadScene, quadCam); };
  return {
    resize,
    render() {
      const now = renderer.getDrawingBufferSize(new THREE.Vector2());
      if (!now.equals(size)) resize();
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      renderer.copyFramebufferToTexture(frameTex);
      bright.uniforms.tIn.value = frameTex; bright.uniforms.uPx.value.set(1 / size.x, 1 / size.y);
      draw(bright, rtA);
      for (const k of [1, 2.2]) {
        blur.uniforms.tIn.value = rtA.texture; blur.uniforms.uStep.value.set(k / rtA.width, 0);
        draw(blur, rtB);
        blur.uniforms.tIn.value = rtB.texture; blur.uniforms.uStep.value.set(0, k / rtA.height);
        draw(blur, rtA);
      }
      grade.uniforms.tIn.value = frameTex; grade.uniforms.tGlow.value = rtA.texture;
      grade.uniforms.uPx.value.set(1 / size.x, 1 / size.y);
      draw(grade, null);
    },
  };
}

// ------------------------------------------------------------------ page chrome: no white wash over the deep sea
function css() {
  const s = document.createElement('style');
  s.textContent = `
    #dock { background: linear-gradient(transparent, rgba(4, 34, 62, 0.38)); }
    #mapnote { color: #eef8f8; text-shadow: 0 0 4px rgba(0, 30, 50, 0.9); }
    .cta:not(.primary) { background: rgba(255, 255, 255, 0.93); }
  `;
  document.head.append(s);
}
