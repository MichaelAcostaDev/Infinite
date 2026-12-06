/* INFINITE — renderizador Canvas 2D.
 * Dibuja cada carácter con un atlas de glifos pre-renderizado (gris = nivel de brillo), aplica
 * los efectos por celda (revelado, ondas, pulso, distorsión, cursor) y una pasada de bloom barata.
 */
(function (INF) {
  'use strict';
  const { CFG, scene: SC, particles: PT } = INF;
  const { NL, LEVELS, CHARS, CI, RAMP } = CFG;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const NR = RAMP.length;

  // tablas de consulta: valor 0..1 -> nivel de gris / carácter de rampa
  const LV = new Uint8Array(1025);
  for (let i = 0; i <= 1024; i++) LV[i] = Math.round(Math.pow(i / 1024, 0.85) * (NL - 1));
  const RC = new Uint8Array(1025);
  for (let i = 0; i <= 1024; i++) RC[i] = Math.min(NR - 1, Math.floor((i / 1024) * NR));
  const SCR = [CI['.'], CI[','], CI[':'], CI[';'], CI['-'], CI['='], CI['+'], CI['*'], CI['x']];

  function Renderer(canvas) {
    const ctx = canvas.getContext('2d', { alpha: false });
    let sc = null, dpr = 1, atlas = null, sw = 0, sh = 0, dw = 0, dh = 0;
    let bloom = null, bctx = null, spark = null;
    const figOut = { n: 0, cn: 0, idx: new Uint32Array(900), chr: new Uint8Array(900), val: new Float32Array(900), clearIdx: new Uint32Array(1800), h: 0 };
    let figClear = null, figClearList = [];

    // ---- medición de la tipografía (para que la rejilla se adapte a cualquier sistema) ----
    const mctx = document.createElement('canvas').getContext('2d');
    function measure(chh) {
      mctx.font = Math.round(chh * 0.86) + 'px ' + CFG.FONT;
      return Math.max(4, Math.round(mctx.measureText('M').width * 2) / 2);
    }

    function buildAtlas(chh) {
      sw = Math.ceil(sc.cw * dpr); sh = Math.ceil(sc.ch * dpr);
      dw = sw / dpr; dh = sh / dpr;
      atlas = document.createElement('canvas');
      atlas.width = sw * CHARS.length; atlas.height = sh * NL;
      const a = atlas.getContext('2d');
      a.font = Math.round(sc.ch * 0.86 * dpr) + 'px ' + CFG.FONT;
      a.textAlign = 'center'; a.textBaseline = 'middle';
      for (let l = 1; l < NL; l++) {
        const g = LEVELS[l];
        a.fillStyle = 'rgb(' + g + ',' + g + ',' + g + ')';
        for (let i = 1; i < CHARS.length; i++) a.fillText(CHARS[i], i * sw + sw / 2, l * sh + sh * 0.53);
      }
      // sprite de destello (gradiente radial)
      spark = document.createElement('canvas'); spark.width = spark.height = 64;
      const s = spark.getContext('2d');
      const gr = s.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      s.fillStyle = gr; s.fillRect(0, 0, 64, 64);
    }

    function setScene(scene, ratio) {
      sc = scene; dpr = ratio;
      canvas.width = Math.round(sc.W * dpr); canvas.height = Math.round(sc.H * dpr);
      canvas.style.width = sc.W + 'px'; canvas.style.height = sc.H + 'px';
      buildAtlas();
      bloom = document.createElement('canvas');
      bloom.width = Math.max(16, Math.round(sc.W / 6)); bloom.height = Math.max(16, Math.round(sc.H / 6));
      bctx = bloom.getContext('2d');
      figClear = new Uint8Array(sc.N); figClearList = [];
      // coordenadas de origen de cada celda por capa
      for (const L of [sc.stair, sc.halo, sc.dust]) {
        L.x = new Float32Array(L.n); L.y = new Float32Array(L.n);
        for (let i = 0; i < L.n; i++) { const k = L.idx[i]; L.x[i] = sc.ox + (k % sc.C) * sc.cw; L.y[i] = sc.oy + ((k / sc.C) | 0) * sc.ch; }
      }
    }

    function glyph(chIdx, v, x, y) {
      const l = LV[(clamp(v, 0, 1) * 1024) | 0];
      if (l < 1) return;
      // alineado al píxel físico: copia rápida y texto nítido (el movimiento sigue siendo suave por el ritmo de frames)
      ctx.drawImage(atlas, chIdx * sw, l * sh, sw, sh, Math.round(x * dpr) / dpr, Math.round(y * dpr) / dpr, dw, dh);
    }

    const glyphRenderer = { glyph };

    // ------------------------------------------------------------------
    //  Efectos por celda (variables de módulo para evitar objetos temporales)
    // ------------------------------------------------------------------
    let FX_X = 0, FX_Y = 0, FX_F = 1, FX_B = 0;
    let wAmp = 0, wPh = 0, pR = 0, pAmp = 0, dist = 0, ph1 = 0, ph2 = 0, fl = 0;
    let gY = 0, gH = 0, gAmt = 0, gDir = 1;
    let ptrX = 0, ptrY = 0, ptrS = 0, ptrR = 150;
    let Hp = 1;

    function fx(cx, cy, rnd, rnd2, tileP, dd) {
      let f = tileP * 1.5 - rnd * 0.5;
      f = f < 0 ? 0 : f > 1 ? 1 : f; f = f * f * (3 - 2 * f);
      const inv = 1 - f;
      let ox = 0, oy = 0, boost = 0;
      if (inv > 0.002) {                                  // revelado: los caracteres llegan dispersos
        const ang = rnd2 * 6.2832, m = inv * inv * (26 + 110 * rnd);
        ox = Math.cos(ang) * m; oy = Math.sin(ang) * m * 0.6 - inv * inv * 30;
      }
      if (wAmp > 0.002) boost += wAmp * (0.20 * Math.sin(dd * 34 - wPh) + 0.09 * Math.sin(dd * 13 + wPh * 0.6 + cx * 0.004));
      if (pAmp > 0.002) { const e = (dd - pR) / 0.055; boost += pAmp * 0.6 * Math.exp(-e * e); }
      ox += dist * Math.sin(cy * 0.043 + ph1 + cx * 0.003);  // distorsión orgánica controlada
      oy += dist * 0.6 * Math.cos(cx * 0.031 - ph2 + cy * 0.002);
      if (fl > 0.002 && dd < 0.4) {                         // destello de la puerta: dispersión local
        const k = fl * (1 - dd / 0.4), ang = rnd2 * 6.2832;
        ox += Math.cos(ang) * k * 42 * rnd; oy += Math.sin(ang) * k * 30 * rnd; boost += k * 0.35;
      }
      if (gAmt > 0.01) {                                     // desplazamiento de franja (glitch)
        const yy = cy / Hp - gY;
        if (yy > 0 && yy < gH) { ox += gDir * gAmt * (10 + 36 * rnd); boost += gAmt * 0.12; }
      }
      if (ptrS > 0.01) {                                     // el cursor perturba el campo
        const dx = cx - ptrX, dy = cy - ptrY, d2 = dx * dx + dy * dy;
        if (d2 < ptrR * ptrR) {
          const d = Math.sqrt(d2) + 1e-3, k = 1 - d / ptrR, kk = k * k * ptrS;
          ox += dx / d * kk * 12; oy += dy / d * kk * 8; boost += kk * 0.30;
        }
      }
      FX_X = ox; FX_Y = oy; FX_F = f; FX_B = boost;
    }

    // ------------------------------------------------------------------
    //  Fotograma
    // ------------------------------------------------------------------
    function frame(S, P, titleObjs, t, planetsT) {
      const { W, H, C, ox, oy, cw, ch } = sc;
      Hp = sc.Hp;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
      ctx.imageSmoothingEnabled = false;
      const master = S.master.fade * S.master.rebuild;
      if (master <= 0.002) return;

      // parámetros de efectos del fotograma
      wAmp = S.wave.amp; wPh = S.wave.phase; pR = S.pulse.r; pAmp = S.pulse.amp;
      dist = S.reduced ? 0 : 0.55; ph1 = t * 0.5; ph2 = t * 0.41;
      fl = S.door.flare; gY = S.glitch.y; gH = S.glitch.h; gAmt = S.glitch.amt; gDir = S.glitch.dir;
      ptrX = S.ptr.x; ptrY = S.ptr.y; ptrS = S.ptr.strength;
      const flick = 0.93 + 0.045 * Math.sin(t * 1.7) + 0.025 * Math.sin(t * 4.3 + 1.0);
      const glow = S.door.glow;
      const doorGain = flick * glow * (1 + 0.9 * fl);
      const step = (t * 10) | 0;
      const px = S.ptr.nx, py = S.ptr.ny, br = S.cam.breath;

      // parallax por capas: desplazamiento (px) y escala alrededor del centro
      const cx0 = W / 2, cy0 = H / 2;
      const LstOx = -px * 20 + br * 3, LstOy = -py * 12 + br * 1.5, LstS = 1 + br * 0.004;
      const LfldOx = -px * 0.35 * 20 + br * 0.35 * 3;
      const LfldOy = -py * 0.35 * 12 + br * 0.35 * 1.5;
      const Fx = LfldOx, Fy = LfldOy;

      // 1) campo de puntos ondulante
      PT.drawField(ctx, sc, S, t, Fx, Fy);
      // 2) estrellas lejanas
      PT.draw(glyphRenderer, ctx, P, S, sc, t, 0, -px * 6, -py * 4);

      // 3) polvo estelar
      const dust = sc.dust, dv = S.sky.dust;
      if (dv > 0.002) {
        const LdOx = -px * 0.45 * 20 + br * 0.45 * 3;
        const LdOy = -py * 0.45 * 12 + br * 0.45 * 1.5;
        const LdS = 1 + br * 0.004 * 0.45;
        for (let i = 0; i < dust.n; i++) {
          const x0 = dust.x[i], y0 = dust.y[i];
          const f = clamp(dv * 1.6 - dust.rnd[i] * 0.6, 0, 1);
          if (f <= 0) continue;
          const v = dust.val[i] * (0.8 + 0.4 * Math.sin(t * 0.6 + dust.rnd[i] * 6.28)) * f * master;
          if (v < 0.04) continue;
          const x = cx0 + (x0 - cx0) * LdS + LdOx, y = cy0 + (y0 - cy0) * LdS + LdOy;
          glyph(CI['.'], v, x, y);
        }
      }

      // 4) resplandor de la puerta sobre el vacío
      const halo = sc.halo;
      if (glow > 0.002) {
        for (let i = 0; i < halo.n; i++) {
          const rd = halo.rd[i];
          const rays = 1 + 0.30 * Math.sin(halo.ang[i] * 9 + 0.6 * Math.sin(t * 0.05) + t * 0.01) * Math.exp(-rd * 2.5);
          let v = halo.hr[i] * rays * flick * glow * (1 + 0.5 * fl) + halo.jit[i];
          if (v < 0.06) continue;
          const x0 = halo.x[i], y0 = halo.y[i];
          fx(x0, y0, halo.rnd[i], halo.rnd[i] * 7.3 % 1, S.tiles[halo.tile[i]].p, rd);
          v = (v + FX_B) * FX_F * master;
          if (v < 0.045) continue;
          const x = cx0 + (x0 - cx0) * LstS + LstOx + FX_X, y = cy0 + (y0 - cy0) * LstS + LstOy + FX_Y;
          glyph(RC[(clamp(v, 0, 0.999) * 1024) | 0], v, x, y);
        }
      }

      // 5) planetas (sombreados con rotación lenta)
      const planets = sc.planets;
      for (let pi = 0; pi < planets.length; pi++) {
        const p = planets[pi], pf = S.planets[pi].p;
        if (pf <= 0.002) continue;
        const par = 0.45 + p.par * 0.7;
        const LpOx = -px * par * 20 + br * par * 3;
        const LpOy = -py * par * 12 + br * par * 1.5;
        const LpS = 1 + br * 0.004 * par;
        const { c0, r0, w, h } = p.box;
        const ease = 1 - Math.pow(1 - pf, 3);
        for (let j = 0; j < h; j++) {
          for (let i = 0; i < w; i++) {
            const o = j * w + i, val = p.val[o];
            if (val < 0.04) continue;
            const x0 = ox + (c0 + i) * cw, y0 = oy + (r0 + j) * ch;
            if (sc.stairMask[(r0 + j) * C + c0 + i]) continue;
            // aparición: los caracteres emergen desde el centro del planeta (barrido radial)
            const reach = clamp((ease * 1.25 - p.radial[o]) * 3, 0, 1);
            if (reach <= 0) continue;
            fx(x0, y0, p.grain[o], p.grain[o] * 5.1 % 1, 1, 0.9);
            let v = (val + FX_B * 0.6) * reach * master;
            if (v < 0.04) continue;
            const x = cx0 + (x0 - cx0) * LpS + LpOx + FX_X * 0.5, y = cy0 + (y0 - cy0) * LpS + LpOy + FX_Y * 0.5;
            let c = RC[(clamp(v, 0, 0.999) * 1024) | 0];
            if (reach < 0.98 && p.grain[o] > reach) c = SCR[(p.grain[o] * 977 + step) % SCR.length | 0];
            glyph(c, v, x, y);
          }
        }
      }

      // 6) arquitectura: escalera + marco + puerta
      const st = sc.stair;
      // marcas de la figura (aclara el fondo alrededor de la silueta)
      for (let k = 0; k < figClearList.length; k++) figClear[figClearList[k]] = 0;
      figClearList.length = 0;
      const fa = S.fig.alpha;
      if (fa > 0.01) {
        SC.figure(sc, S.fig.prog, figOut);
        for (let k = 0; k < figOut.cn; k++) { const id = figOut.clearIdx[k]; figClear[id] = 1; figClearList.push(id); }
      }
      for (let i = 0; i < st.n; i++) {
        const x0 = st.x[i], y0 = st.y[i], kind = st.kind[i], dd = st.dd[i];
        fx(x0, y0, st.rnd[i], st.rnd2[i], S.tiles[st.tile[i]].p, dd);
        if (FX_F <= 0.003) continue;
        let v = st.v0[i] + st.vd[i] * doorGain;
        let c = 0;
        if (kind === 5) { v = st.rd[i] * flick * glow * (1 + 0.15 * fl); c = v > 0.80 ? CI['@'] : CI['%']; }
        else if (kind === 6) { v = 0.85 * flick * glow; c = CI['#']; }
        else if (kind === 7) { const hv = (0.95 * Math.exp(-dd / 0.07) + 0.55 * Math.exp(-dd / 0.22)) * flick * glow; v = st.v0[i] + st.hc[i] * hv; c = RC[(clamp(v, 0, 0.999) * 1024) | 0]; }
        else {
          const vv = clamp(v, 0, 0.999);
          c = RC[(vv * 1024) | 0];
          if (kind === 1) c = v <= 0.05 ? 0 : v < 0.55 ? CI['|'] : c;
          else if (kind === 2) c = v < 0.04 ? 0 : c;
          else if (kind === 3) c = v > 0.04 ? CI['-'] : c;
          else if (kind === 4) c = CI['_'];
        }
        v += FX_B;
        if (figClear[st.idx[i]]) v *= 1 - 0.85 * fa;
        v *= FX_F * master;
        if (c === 0 || v < 0.03) continue;
        // los caracteres que aún no han llegado se "mezclan" con símbolos de la rampa (scramble)
        if (FX_F < 0.85 && ((i * 9301 + step * 49297) % 233) / 233 < 1 - FX_F) c = SCR[((i * 2654435761 + step * 40503) >>> 8) % SCR.length];
        const x = cx0 + (x0 - cx0) * LstS + LstOx + FX_X, y = cy0 + (y0 - cy0) * LstS + LstOy + FX_Y;
        glyph(c, v, x, y);
      }

      // 7) figura humana
      if (fa > 0.01) {
        for (let k = 0; k < figOut.n; k++) {
          const id = figOut.idx[k], cc = id % C, rr = (id / C) | 0;
          const x0 = ox + cc * cw, y0 = oy + rr * ch;
          const x = cx0 + (x0 - cx0) * LstS + LstOx, y = cy0 + (y0 - cy0) * LstS + LstOy;
          glyph(figOut.chr[k], figOut.val[k] * fa * master, x, y);
        }
      }

      // 8) estrellas de primer plano
      PT.draw(glyphRenderer, ctx, P, S, sc, t, 1, -px * 6, -py * 4);

      // 9) destellos ocasionales
      ctx.globalCompositeOperation = 'lighter';
      ctx.imageSmoothingEnabled = true;
      for (let k = 0; k < S.flares.length; k++) {
        const f = S.flares[k];
        if (f.v <= 0.01) continue;
        const i = f.i, par = 0.35 + P.z[i] * 1.7;
        const x = P.x[i] + P.ox[i] - px * 6 * par, y = P.y[i] + P.oy[i] - py * 4 * par;
        const s = 26 + 40 * f.v;
        ctx.globalAlpha = clamp(f.v * 0.85 * master, 0, 1);
        ctx.drawImage(spark, x - s / 2, y - s / 2, s, s);
      }

      // 10) luz de la puerta (gradiente aditivo)
      if (glow > 0.002) {
        const dx = cx0 + (ox + sc.Wp / 2 + sc.door.u * sc.Hp - cx0) * LstS + LstOx;
        const dy = cy0 + (oy + sc.Hp / 2 - sc.door.v * sc.Hp - cy0) * LstS + LstOy;
        const rad = sc.Hp * (0.30 + 0.18 * fl);
        const g = ctx.createRadialGradient(dx, dy, 0, dx, dy, rad);
        const a = (0.16 + 0.22 * fl) * flick * glow * master;
        g.addColorStop(0, 'rgba(255,255,255,' + a.toFixed(3) + ')');
        g.addColorStop(0.25, 'rgba(255,255,255,' + (a * 0.32).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fillRect(dx - rad, dy - rad, rad * 2, rad * 2);
      }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';

      // 11) título formado por caracteres (solo durante la introducción)
      if (titleObjs) PT.drawTitle(glyphRenderer, ctx, titleObjs, S, sc, t);

      // 12) bloom barato: copia reducida reescalada con suavizado
      if (INF.quality.bloom) {
        bctx.globalCompositeOperation = 'copy';
        bctx.imageSmoothingQuality = 'high';
        bctx.drawImage(canvas, 0, 0, bloom.width, bloom.height);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.34;
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(bloom, 0, 0, canvas.width, canvas.height);
        ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      }
    }

    function dispose() { atlas = bloom = bctx = spark = null; sc = null; }
    return { setScene, frame, measure, dispose, glyph, get scene() { return sc; } };
  }

  INF.Renderer = Renderer;
})(window.INF = window.INF || {});
