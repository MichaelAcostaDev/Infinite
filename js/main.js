/* INFINITE — arranque, bucle único de animación, redimensionado, entrada de puntero y limpieza. */
(function (INF) {
  'use strict';
  const A = window.anime;
  const { CFG } = INF;

  function start() {
    const canvas = document.getElementById('stage');
    if (!canvas || !A) return;
    const veil = document.querySelector('.veil');
    const ac = new AbortController();                      // un solo punto para retirar listeners
    const opts = { signal: ac.signal };
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');

    A.engine.useDefaultMainLoop = false;                    // un único requestAnimationFrame: el nuestro
    const S = INF.createState();
    S.reduced = mq.matches;
    const renderer = INF.Renderer(canvas);

    let sc = null, P = null, title = null, raf = 0, last = 0, running = false;
    let introTl = null, walkTl = null, amb = null, resizeTimer = 0, idleTimer = 0, planetT = -1;
    let ema = 16.7, slowFor = 0;                            // gobernador: si el equipo va justo, baja la carga
    const pointer = A.createAnimatable(S.ptr, { x: 520, y: 520, nx: 900, ny: 900, strength: 400, ease: 'outQuad' });

    const viewport = () => ({ W: Math.max(320, document.documentElement.clientWidth), H: Math.max(240, document.documentElement.clientHeight) });

    function rebuild(initial) {
      const { W, H } = viewport();
      const dpr = INF.quality.level >= 2 ? 1 : Math.min(2, window.devicePixelRatio || 1);
      sc = INF.scene.build(W, H, dpr, renderer.measure);
      renderer.setScene(sc, dpr);
      P = INF.particles.create(sc, 20260);
      if (!S.introDone || initial) title = INF.particles.buildTitle(sc, 7);
      planetT = -1;
      if (!initial && !S.reduced) { S.master.rebuild = 0; A.animate(S.master, { rebuild: [0, 1], duration: 700, ease: 'outQuad' }); }
    }

    function pickBright() {
      let best = 0, tries = 0;
      while (tries++ < 14) { const i = (Math.random() * P.n) | 0; if (P.b[i] > 0.45) return i; best = i; }
      return best;
    }

    function startWalk() { if (!walkTl && !S.reduced) walkTl = INF.timeline.walk(S); }

    function onIntroDone() {
      S.introDone = true; title = null;
      amb = INF.timeline.ambient(S, { pickBright });
    }

    function frame(now) {
      raf = requestAnimationFrame(frame);
      const raw = now - last, dt = Math.min(0.05, raw / 1000); last = now;
      S.time += dt;
      if (S.time > 3 && raw < 250) {
        ema += (raw - ema) * 0.04;
        slowFor = ema > 27 ? slowFor + dt : Math.max(0, slowFor - dt);
        if (slowFor > 2.5 && INF.quality.level < 5) { INF.quality.set(INF.quality.level + 1); slowFor = 0; ema = 16.7; if (INF.quality.level >= 2) rebuild(false); }
      }
      A.engine.update(now);
      INF.particles.update(P, dt, S.time, S);
      if (S.time - planetT > 0.1) {                         // los planetas giran tan despacio que 10 Hz basta
        for (let i = 0; i < sc.planets.length; i++) if (S.planets[i].p > 0.002) INF.scene.shadePlanet(sc, sc.planets[i], S.time);
        planetT = S.time;
      }
      renderer.frame(S, P, title, S.time);
    }

    function renderStatic() {
      for (let i = 0; i < sc.planets.length; i++) INF.scene.shadePlanet(sc, sc.planets[i], 40);
      renderer.frame(S, P, null, 40);
    }

    function run() { if (running) return; running = true; last = performance.now(); raf = requestAnimationFrame(frame); }
    function stop() { running = false; cancelAnimationFrame(raf); raf = 0; }

    // ---- movimiento reducido: composición final inmóvil, sin intro ni bucles ----
    function applyMotionPreference() {
      S.reduced = mq.matches;
      if (S.reduced) {
        stop();
        for (const t of [introTl, walkTl]) if (t) t.cancel();
        if (amb) { amb.anims.forEach((a) => a.cancel()); amb.timers.forEach((t) => t.cancel()); amb = null; }
        introTl = walkTl = null; title = null;
        INF.finalState(S);
        S.ptr.strength = 0;
        renderStatic();
      } else if (!S.introDone) {
        S.reduced = false; introTl = INF.timeline.intro(S, { title, doorTile: doorTile(), startWalk, onDone: onIntroDone }); run();
      } else { INF.finalState(S); S.fig.alpha = 0; startWalk(); amb = amb || INF.timeline.ambient(S, { pickBright }); run(); }
    }

    function doorTile() {
      const [TX, TY] = CFG.TILES;
      const x = Math.min(TX - 1, Math.max(0, Math.floor((sc.Wp / 2 + sc.door.u * sc.Hp) / sc.Wp * TX)));
      const y = Math.min(TY - 1, Math.max(0, Math.floor((sc.Hp / 2 - sc.door.v * sc.Hp) / sc.Hp * TY)));
      return y * TX + x;
    }

    // ---- entrada: el cursor perturba partículas y campo ASCII (discreto) ----
    function onMove(e) {
      if (S.reduced) return;
      const { W, H } = viewport();
      pointer.x(e.clientX); pointer.y(e.clientY);
      pointer.nx((e.clientX / W - 0.5) * 2); pointer.ny((e.clientY / H - 0.5) * 2);
      pointer.strength(1);
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => pointer.strength(0), 2200);
    }
    function onLeave() { pointer.strength(0); pointer.nx(0); pointer.ny(0); }

    // ---- redimensionado (ventana normal <-> F11 nativo): se reconstruye la composición ----
    function onResize() {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        rebuild(false);
        if (S.reduced) renderStatic();
      }, 140);
    }

    // ---- limpieza ----
    function dispose() {
      stop();
      ac.abort();
      clearTimeout(resizeTimer); clearTimeout(idleTimer);
      for (const t of [introTl, walkTl]) if (t) t.revert();
      if (amb) { amb.anims.forEach((a) => a.revert()); amb.timers.forEach((t) => t.cancel()); }
      pointer.revert && pointer.revert();
      renderer.dispose();
      sc = P = title = null;
    }
    INF.dispose = dispose;

    window.addEventListener('resize', onResize, opts);
    window.addEventListener('pointermove', onMove, { passive: true, signal: ac.signal });
    window.addEventListener('pointerleave', onLeave, opts);
    document.documentElement.addEventListener('mouseleave', onLeave, opts);
    window.addEventListener('blur', onLeave, opts);
    window.addEventListener('pagehide', dispose, opts);
    mq.addEventListener('change', applyMotionPreference, opts);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && running) last = performance.now(); }, opts);

    rebuild(true);
    makeGrain(veil);
    if (S.reduced) { applyMotionPreference(); }
    else {
      introTl = INF.timeline.intro(S, { title, doorTile: doorTile(), startWalk, onDone: onIntroDone });
      run();
    }
    document.documentElement.classList.add('ready');
    INF.debug = { S, renderer, get sc() { return sc; }, get P() { return P; } };
  }

  /** Grano de película: un solo tile de ruido como fondo CSS (animado por CSS, sin trabajo de JS). */
  function makeGrain(el) {
    if (!el) return;
    const c = document.createElement('canvas'); c.width = c.height = 160;
    const g = c.getContext('2d'), d = g.createImageData(160, 160);
    for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
    g.putImageData(d, 0, 0);
    el.style.setProperty('--grain', 'url(' + c.toDataURL('image/png') + ')');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})(window.INF = window.INF || {});
