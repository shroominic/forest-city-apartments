// Shared local frame: X = east, Y = up, Z = -north, metres. The origin is 1.3360 N 103.5930 E
// (110574 m per degree of latitude, 111289.7 m per degree of longitude; see scripts/build_scene.py).
export const GROUND_Y = 2.2; // reclaimed platform level above mean sea level

// deterministic hash -> [0,1)
export function hash1(n) {
  let x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}
export function strHash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967296;
}

// mulberry32 PRNG
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
