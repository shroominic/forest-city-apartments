import * as THREE from 'three';
import { mistUniforms, MIST_PARS } from './boundary.js';

const loadData = (url) => {
  const t = new THREE.TextureLoader().load(url);
  t.colorSpace = THREE.NoColorSpace;
  t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
  return t;
};

export function buildWater(data) {
  const wide = data.meta.wide.rect, core = data.meta.core.rect;
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.3, 0.8, 0.2).normalize() },
    uSunColor: { value: new THREE.Color(1, 0.95, 0.85) },
    uHorizon: { value: new THREE.Color(0.75, 0.85, 0.95) },
    uZenith: { value: new THREE.Color(0.25, 0.5, 0.85) },
    uDeep: { value: new THREE.Color(0x3fbfe0) },
    uShallow: { value: new THREE.Color(0x8ef0dc) },
    uFogColor: { value: new THREE.Color(0.75, 0.85, 0.95) },
    uFogDensity: { value: 0.00006 },
    uNight: { value: 0 },
    tSdfWide: { value: loadData('data/sdf_wide.png') },
    tSdfCore: { value: loadData('data/sdf_core.png') },
    uWide: { value: new THREE.Vector4(...wide) },
    uCore: { value: new THREE.Vector4(...core) },
    uWaterRange: { value: data.meta.sdf.waterRange },
  };
  Object.assign(uniforms, mistUniforms); // shared objects: createBoundary() drives them
  const mat = new THREE.ShaderMaterial({
    uniforms,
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
      uniform float uTime, uFogDensity, uWaterRange, uNight;
      uniform vec3 uSunDir, uSunColor, uHorizon, uZenith, uDeep, uShallow, uFogColor;
      uniform sampler2D tSdfWide, tSdfCore;
      uniform vec4 uWide, uCore;
      ${MIST_PARS}
      vec2 hash2(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return -1.0 + 2.0 * fract(sin(p) * 43758.5453123); }
      float gnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(dot(hash2(i), f), dot(hash2(i + vec2(1, 0)), f - vec2(1, 0)), u.x),
                   mix(dot(hash2(i + vec2(0, 1)), f - vec2(0, 1)), dot(hash2(i + vec2(1, 1)), f - vec2(1, 1)), u.x), u.y);
      }
      float waves(vec2 p, float t) {
        float h = 0.0;
        h += gnoise(p * 0.045 + vec2(t * 0.35, t * 0.12)) * 1.0;
        h += gnoise(p * 0.11 + vec2(-t * 0.42, t * 0.3)) * 0.5;
        h += gnoise(p * 0.31 + vec2(t * 0.6, -t * 0.55)) * 0.22;
        h += gnoise(p * 0.83 + vec2(-t * 0.9, -t * 0.4)) * 0.09;
        return h;
      }
      float shoreDist(vec2 en) {
        vec2 uvC = (en - uCore.xy) / (uCore.zw - uCore.xy);
        vec2 uvW = (en - uWide.xy) / (uWide.zw - uWide.xy);
        if (uvW.x < 0.0 || uvW.x > 1.0 || uvW.y < 0.0 || uvW.y > 1.0) return uWaterRange;
        float d = texture2D(tSdfWide, vec2(uvW.x, uvW.y)).r;
        vec2 e = min(uvC, 1.0 - uvC);
        if (min(e.x, e.y) > 0.0) d = mix(d, texture2D(tSdfCore, vec2(uvC.x, uvC.y)).r, smoothstep(0.0, 0.03, min(e.x, e.y)));
        return d * uWaterRange;
      }
      void main() {
        float mist = bndMask(vWorld);
        // fully hidden water: skip the waves (most far pixels)
        if (mist >= 0.999) { gl_FragColor = vec4(bndColor(cameraPosition, normalize(vWorld - cameraPosition)), 1.0); return; }
        vec2 en = vec2(vWorld.x, -vWorld.z);
        vec3 V = normalize(cameraPosition - vWorld);
        float dist = length(cameraPosition - vWorld);
        float t = uTime;
        // normal from wave height gradient, flattened with distance to avoid shimmer
        float e = 0.6 + dist * 0.0025;
        float h0 = waves(en, t), hx = waves(en + vec2(e, 0.0), t), hy = waves(en + vec2(0.0, e), t);
        float amp = 0.55 / (1.0 + dist * 0.0006);
        vec3 N = normalize(vec3(-(hx - h0) / e * amp * 3.0, 1.0, (hy - h0) / e * amp * 3.0));

        float sd = shoreDist(en);
        float shallow = exp(-sd / 55.0);
        vec3 body = mix(uDeep, uShallow, shallow * 0.85 + 0.05);
        body = mix(body, vec3(0.16, 0.8, 0.66), exp(-sd / 34.0) * 0.45);                 // lagoon green-blue
        body = mix(body, uShallow * 1.05 + vec3(0.07, 0.06, 0.02), exp(-sd / 9.0) * 0.5);

        float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
        vec3 R = reflect(-V, N);
        vec3 sky = mix(uHorizon, uZenith, pow(clamp(R.y, 0.0, 1.0), 0.55));
        float spec = pow(max(dot(R, uSunDir), 0.0), 520.0) * 6.0 + pow(max(dot(R, uSunDir), 0.0), 60.0) * 0.25;
        float day = 1.0 - uNight;
        // 1.75: the scene exposure is low, so the daylight sea is lifted to stay light and clear
        vec3 col = mix(body * (0.07 + 1.68 * day * day), sky, fres * 0.6) + uSunColor * spec * step(0.0, uSunDir.y);

        // shoreline foam
        // a thin broken surf line only: wide foam made narrow canals look like white ribbons
        float fo = smoothstep(4.0, 0.6, sd + gnoise(en * 0.12 + t * 0.3) * 1.6) * smoothstep(-0.45, 0.2, gnoise(en * 0.03 + 11.0));
        col = mix(col, vec3(1.05, 1.08, 1.04) * (0.14 + 0.86 * day * day), fo * 0.5);

        float fog = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        col = mix(col, uFogColor, fog);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        if (mist > 0.0) gl_FragColor.rgb = bndApply(gl_FragColor.rgb, vWorld, mist);
      }`,
  });
  const geo = new THREE.PlaneGeometry(160000, 160000, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'water';
  mesh.renderOrder = -1;
  return { mesh, uniforms };
}
