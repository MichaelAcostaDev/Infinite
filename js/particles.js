/* INFINITE — sistema de partículas: estrellas ASCII en profundidad, campo de puntos ondulante,
 * destellos y título formado por caracteres.
 * Las posiciones viven en typed arrays; no se crean objetos por frame.
 */
(function (INF) {
  'use strict';
  const { CFG, noise } = INF;
  const { CI, NL } = CFG;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  const GLYPH_BY_B = [CI['.'], CI[':'], CI['+'], CI['*']];

  function create(sc, seed) {
    const rng = noise.mulberry32(seed);
    const n = clamp(Math.round(sc.W * sc.H / 3600), 380, 1300);
    const P = {
      n, W: sc.W, H: sc.H,
      x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n),
      vx: new Float32Array(n), vy: new Float32Array(n),
      b: new Float32Array(n), ph: new Float32Array(n), sp: new Float32Array(n), rnd: new Float32Array(n),
      ox: new Float32Array(n), oy: new Float32Array(n), vox: new Float32Array(n), voy: new Float32Array(n),
      g: new Uint8Array(n),
    };
    const gauss = () => Math.sqrt(-2 * Math.log(rng() + 1e-9)) * Math.cos(6.2832 * rng());
    for (let i = 0; i < n; i++) {
      P.x[i] = rng() * sc.W; P.y[i] = rng() * sc.H;
      P.z[i] = Math.pow(rng(), 1.5);
      const b = clamp(Math.exp(-1.45 + 0.7 * gauss()), 0.10, 1);
      P.b[i] = b;
      P.g[i] = b > 0.78 ? 3 : b > 0.55 ? 2 : b > 0.34 ? 1 : 0;
      const a = rng() * 6.2832, sp = 2 + rng() * 5;
      P.vx[i] = Math.cos(a) * sp * 0.35 + 1.2; P.vy[i] = Math.sin(a) * sp * 0.25 - 0.5;
      P.ph[i] = rng() * 6.2832; P.sp[i] = 0.3 + rng() * 1.0; P.rnd[i] = rng();
    }
    return P;
  }

  function update(P, dt, t, S) {
    const { W, H } = P;
    const ptr = S.ptr, R = 140, R2 = R * R;
    const live = !S.reduced;
    for (let i = 0; i < P.n; i++) {
      const k = 0.35 + P.z[i] * 1.1;
      if (live) {
        P.x[i] += P.vx[i] * dt * k; P.y[i] += P.vy[i] * dt * k;
        if (P.x[i] < -20) P.x[i] += W + 40; else if (P.x[i] > W + 20) P.x[i] -= W + 40;
        if (P.y[i] < -20) P.y[i] += H + 40; else if (P.y[i] > H + 20) P.y[i] -= H + 40;
        // perturbación del cursor: repulsión con resorte
        if (ptr.strength > 0.01) {
          const dx = P.x[i] + P.ox[i] - ptr.x, dy = P.y[i] + P.oy[i] - ptr.y, d2 = dx * dx + dy * dy;
          if (d2 < R2 && d2 > 1) {
            const d = Math.sqrt(d2), f = (1 - d / R) * (1 - d / R) * ptr.strength * (0.5 + P.z[i]);
            P.vox[i] += dx / d * f * 520 * dt; P.voy[i] += dy / d * f * 520 * dt;
          }
        }
        P.vox[i] += (-P.ox[i] * 5.0 - P.vox[i] * 3.2) * dt;
        P.voy[i] += (-P.oy[i] * 5.0 - P.voy[i] * 3.2) * dt;
        P.ox[i] += P.vox[i] * dt; P.oy[i] += P.voy[i] * dt;
      }
    }
  }

  /** Estrellas ASCII. layer: 0 = fondo (z<0.55), 1 = primer plano. */
  function draw(R, ctx, P, S, sc, t, layer, offX, offY) {
    const lo = layer === 0 ? 0 : 0.55, hi = layer === 0 ? 0.55 : 1.01;
    const master = S.master.fade, reveal = S.sky.stars;
    if (reveal <= 0.001 || master <= 0.001) return;
    const { cw, ch, ox, oy, C, R: RR } = sc;
    const sway = S.cam.breath * 4;
    for (let i = 0; i < P.n; i++) {
      const z = P.z[i];
      if (z < lo || z >= hi) continue;
      const par = 0.35 + z * 1.7;
      const wave = Math.sin(P.y[i] * 0.006 + t * 0.15 + P.rnd[i] * 6.28) * 3.2 * (0.4 + z);
      const x = P.x[i] + P.ox[i] + offX * par + wave + sway * par;
      const y = P.y[i] + P.oy[i] + offY * par + Math.cos(P.x[i] * 0.005 - t * 0.12 + P.ph[i]) * 2.4 * (0.4 + z);
      if (x < -10 || y < -10 || x > sc.W + 10 || y > sc.H + 10) continue;
      let a = clamp(reveal * 1.7 - P.rnd[i] * 0.7, 0, 1);
      if (a <= 0) continue;
      // las estrellas lejanas quedan detrás de planetas y arquitectura
      if (layer === 0) {
        const cc = ((x - ox) / cw) | 0, rr = ((y - oy) / ch) | 0;
        if (cc >= 0 && rr >= 0 && cc < C && rr < RR) { const k = rr * C + cc; if (sc.stairMask[k] || sc.occupied[k]) continue; }
      }
      const tw = 0.74 + 0.26 * Math.sin(t * P.sp[i] + P.ph[i]);
      let v = P.b[i] * tw * a * master;
      let g = P.g[i];
      R.glyph(GLYPH_BY_B[g], v, x - cw / 2, y - ch / 2);
    }
  }

  /** Campo de puntos ondulante (banda diagonal) — onda que recorre la composición. */
  const bucketX = [new Float32Array(9000), new Float32Array(9000), new Float32Array(9000), new Float32Array(9000)];
  const bucketY = [new Float32Array(9000), new Float32Array(9000), new Float32Array(9000), new Float32Array(9000)];
  const bucketN = [0, 0, 0, 0];
  function drawField(ctx, sc, S, t, offX, offY) {
    const f = S.sky.field * S.master.fade;
    if (f <= 0.003) return;
    const sp = Math.max(15, Math.round(sc.H / 44 * INF.quality.fieldStep));
    const cols = Math.ceil(sc.W / sp) + 2, rows = Math.ceil(sc.H / sp) + 2;
    bucketN[0] = bucketN[1] = bucketN[2] = bucketN[3] = 0;
    const ptr = S.ptr, R2 = 150 * 150;
    const du = sc.door.u * sc.Hp + sc.Wp / 2 + sc.ox, dv = sc.Hp / 2 - sc.door.v * sc.Hp + sc.oy;
    for (let j = -1; j < rows; j++) {
      for (let i = -1; i < cols; i++) {
        const bx = i * sp, by = j * sp;
        const nx = (bx / sc.W - 0.5) * sc.W / sc.H, ny = 0.5 - by / sc.H;
        const dist = ny + 0.55 * nx - 0.12;
        const band = Math.exp(-(dist / 0.26) * (dist / 0.26));
        const door = Math.exp(-Math.hypot(bx - du, by - dv) / (sc.H * 0.35));
        const w = 0.5 + 0.5 * Math.sin(i * 0.21 + j * 0.13 - t * 0.55 + Math.sin(j * 0.07 + t * 0.2) * 1.4);
        let x = bx + Math.sin(j * 0.33 + t * 0.42 + i * 0.09) * (3.0 + 2.2 * w) + offX * 0.3;
        let y = by + Math.cos(i * 0.27 - t * 0.37 + j * 0.11) * (2.6 + 2.0 * w) + offY * 0.3;
        let a = (0.05 + 0.30 * band + 0.25 * door) * (0.25 + 0.75 * w);
        if (ptr.strength > 0.01) {
          const dx = x - ptr.x, dy = y - ptr.y, d2 = dx * dx + dy * dy;
          if (d2 < R2) { const d = Math.sqrt(d2) + 1e-3, k = (1 - d / 150); x += dx / d * k * k * 16 * ptr.strength; y += dy / d * k * k * 16 * ptr.strength; a += k * 0.35 * ptr.strength; }
        }
        a *= f;
        if (a < 0.03) continue;
        const b = a < 0.10 ? 0 : a < 0.18 ? 1 : a < 0.28 ? 2 : 3;
        const n = bucketN[b]++;
        if (n < 9000) { bucketX[b][n] = x; bucketY[b][n] = y; }
      }
    }
    const alphas = [0.16, 0.30, 0.48, 0.72], sizes = [1, 1.2, 1.5, 1.8];
    for (let b = 0; b < 4; b++) {
      const n = Math.min(bucketN[b], 9000);
      if (!n) continue;
      ctx.fillStyle = 'rgba(255,255,255,' + alphas[b].toFixed(2) + ')';
      ctx.beginPath();
      const s = sizes[b];
      for (let k = 0; k < n; k++) ctx.rect(bucketX[b][k], bucketY[b][k], s, s);
      ctx.fill();
    }
  }

  // ------------------------------------------------------------------------
  //  Título formado por caracteres de la rejilla (intro)
  // ------------------------------------------------------------------------
  function buildTitle(sc, seed) {
    const rng = noise.mulberry32(seed);
    const { Wp, Hp, C, R, cw, ch, ox, oy } = sc;
    const scale = 0.5;
    const cv = document.createElement('canvas');
    cv.width = Math.max(8, Math.round(Wp * scale)); cv.height = Math.max(8, Math.round(Hp * scale));
    const g = cv.getContext('2d', { willReadFrequently: true });
    const fs = Math.min(Wp * 0.150, Hp * 0.30) * scale;
    g.fillStyle = '#fff';
    g.font = '900 ' + fs + 'px "Arial Black", "Helvetica Neue", Helvetica, Arial, sans-serif';
    g.textBaseline = 'middle';
    const word = 'INFINITE', gap = fs * 0.16;
    const widths = [...word].map((ch2) => g.measureText(ch2).width);
    const total = widths.reduce((a, b) => a + b, 0) + gap * (word.length - 1);
    let x = (cv.width - total) / 2;
    for (let i = 0; i < word.length; i++) { g.fillText(word[i], x, cv.height * 0.44); x += widths[i] + gap; }
    const data = g.getImageData(0, 0, cv.width, cv.height).data;
    const objs = [];
    const cxs = cw * scale, cys = ch * scale;
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      let sum = 0, cnt = 0;
      const x0 = Math.floor(c * cxs), x1 = Math.min(cv.width, Math.floor((c + 1) * cxs));
      const y0 = Math.floor(r * cys), y1 = Math.min(cv.height, Math.floor((r + 1) * cys));
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { sum += data[(yy * cv.width + xx) * 4 + 3]; cnt++; }
      const cov = cnt ? sum / (cnt * 255) : 0;
      if (cov < 0.12) continue;
      const tx = ox + (c + 0.5) * cw, ty = oy + (r + 0.5) * ch;
      const a = rng() * 6.2832, rad = (0.35 + rng() * 0.8) * Math.max(sc.W, sc.H) * 0.5;
      objs.push({
        tx, ty, sx: sc.W / 2 + Math.cos(a) * rad, sy: sc.H / 2 + Math.sin(a) * rad * 0.7,
        cov, chr: cov > 0.8 ? CI['@'] : cov > 0.6 ? CI['#'] : cov > 0.42 ? CI['*'] : cov > 0.26 ? CI['+'] : CI[':'],
        p: 0, q: 0, dx: (rng() - 0.5) * 520, dy: -(60 + rng() * 360), ph: rng() * 6.2832, sw: (rng() - 0.5) * 2,
      });
    }
    objs.sort((a, b) => a.tx - b.tx);
    return objs;
  }

  function drawTitle(R, ctx, objs, S, sc, t) {
    const T = S.title;
    if (!objs || T.a <= 0.002) return;
    for (let i = 0; i < objs.length; i++) {
      const o = objs[i];
      if (o.p <= 0.001) continue;
      const e = o.p, ie = 1 - e;
      // convergencia con una ligera espiral; dispersión hacia arriba al final
      const sw = Math.sin(ie * 5.0 + o.ph) * ie * 120 * o.sw;
      let x = o.sx + (o.tx - o.sx) * e + sw;
      let y = o.sy + (o.ty - o.sy) * e - sw * 0.35;
      const q = o.q;
      x += o.dx * q * q; y += o.dy * q * q;
      const shimmer = 0.78 + 0.22 * Math.sin(o.tx * 0.012 - t * 2.4 + T.shimmer * 6);
      const v = clamp(e * 1.2, 0, 1) * (1 - q) * T.a * shimmer * S.master.fade * (0.45 + 0.55 * o.cov);
      if (v <= 0.01) continue;
      R.glyph(q > 0.05 || e < 0.98 ? CI[':+*#'[((o.ph * 3) | 0) & 3]] : o.chr, v, x - sc.cw / 2, y - sc.ch / 2);
    }
  }

  INF.particles = { create, update, draw, drawField, buildTitle, drawTitle };
})(window.INF = window.INF || {});
