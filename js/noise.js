/* INFINITE — ruido de valor determinista, RNG y texturas de planetas. */
(function (INF) {
  'use strict';

  function hash2(a, b, seed) {
    let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(seed | 0, 1013904223)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h & 0xffff) / 65535;
  }

  function vnoise(x, y, seed, period) {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    let fx = x - x0, fy = y - y0;
    let ix = x0, jx = x0 + 1;
    if (period) { ix = ((ix % period) + period) % period; jx = ((jx % period) + period) % period; }
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, y0, seed), b = hash2(jx, y0, seed);
    const c = hash2(ix, y0 + 1, seed), d = hash2(jx, y0 + 1, seed);
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  }

  /** fbm normalizado a 0..1 */
  function fbm(x, y, seed, oct, period) {
    let tot = 0, amp = 0.5, f = 1;
    for (let o = 0; o < oct; o++) {
      tot += amp * vnoise(x * f, y * f, seed + o * 17, period ? period * f : 0);
      amp *= 0.5; f *= 2;
    }
    return tot / (1 - Math.pow(0.5, oct));
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** Textura equirectangular (periodica en longitud) para un planeta. */
  function makeTexture(kind, seed) {
    const th = 96, tw = 192;
    const tex = new Float32Array(th * tw);
    for (let j = 0; j < th; j++) {
      const lat = -1 + (2 * j) / (th - 1);
      for (let i = 0; i < tw; i++) {
        const u = i / tw;
        let v;
        if (kind === 'gas') {
          const w = fbm(u * 6, lat * 2.0, seed, 4, 6);
          v = 0.5 + 0.5 * Math.sin(lat * 11.0 + w * 5.0) * 0.8 + (w - 0.5) * 0.4;
        } else {
          v = fbm(u * 13, lat * 3.2, seed, 5, 13);
          v = (v - 0.2) * 1.4;
        }
        tex[j * tw + i] = v < 0 ? 0 : v > 1 ? 1 : v;
      }
    }
    return { data: tex, th, tw };
  }

  INF.noise = { hash2, vnoise, fbm, mulberry32, makeTexture };
})(window.INF = window.INF || {});
