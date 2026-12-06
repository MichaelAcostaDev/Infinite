/* INFINITE — coreografía con Anime.js.
 *   intro():   secuencia de apertura (título de caracteres -> dispersión -> revelado desde la puerta)
 *   ambient(): bucles y eventos que mantienen la pieza viva indefinidamente
 * Anime.js anima valores del estado compartido; no toca el DOM.
 */
(function (INF) {
  'use strict';
  const A = window.anime;
  const rand = (a, b) => a + Math.random() * (b - a);

  function intro(S, o) {
    const { createTimeline, stagger } = A;
    const [TX, TY] = INF.CFG.TILES;
    const tl = createTimeline({ defaults: { ease: 'inOutQuad' }, onComplete: o.onDone });
    tl.add(S.master, { fade: [0, 1], duration: 1100, ease: 'outQuad' }, 0)
      .add(S.sky, { dust: [0, 1], duration: 3400, ease: 'outQuad' }, 300)
      .add(S.sky, { stars: [0, 1], duration: 3800, ease: 'outQuad' }, 500)
      .add(S.sky, { field: [0, 1], duration: 3800, ease: 'outQuad' }, 900)
      // 1 · el título se compone con caracteres que convergen desde todo el cuadro
      .add(o.title, { p: [0, 1], duration: 1800, delay: stagger(Math.max(0.4, 1100 / Math.max(1, o.title.length)), { from: 'first' }), ease: 'outExpo' }, 700)
      .add(S.title, { shimmer: [0, 1], duration: 3600, ease: 'linear' }, 700)
      // 2 · el título se dispersa hacia arriba
      .add(o.title, { q: [0, 1], duration: 1500, delay: stagger(Math.max(0.3, 700 / Math.max(1, o.title.length)), { from: 'last' }), ease: 'inQuad' }, 4000)
      .add(S.title, { a: [1, 0], duration: 1300, ease: 'inQuad' }, 4800)
      // 3 · la puerta se enciende y la luz revela la arquitectura región a región
      .add(S.door, { glow: [0, 1], duration: 2400, ease: 'outExpo' }, 4600)
      .add(S.door, { flare: [0, 1, 0], duration: 2600, ease: 'inOutSine' }, 4700)
      .add(S.pulse, { r: [0, 1.3], amp: [1, 0], duration: 3800, ease: 'outQuad' }, 4900)
      .add(S.tiles, { p: [0, 1], duration: 1700, delay: stagger(92, { grid: [TX, TY], from: o.doorTile }), ease: 'outCubic' }, 4800)
      .call(() => burst(S), 5200)
      .call(() => burst(S), 6700)
      // 4 · aparecen los planetas, uno tras otro
      .add(S.planets, { p: [0, 1], duration: 2800, delay: stagger(430, { from: 'first' }), ease: 'outQuad' }, 5300)
      // 5 · empiezan las ondas y la figura
      .add(S.wave, { amp: [0, 1], duration: 2600, ease: 'inOutSine' }, 7400)
      .call(() => o.startWalk(), 8300);
    return tl;
  }

  function burst(S) {
    S.glitch.y = rand(0.08, 0.9); S.glitch.h = rand(0.025, 0.09); S.glitch.dir = Math.random() < 0.5 ? -1 : 1;
    A.animate(S.glitch, { amt: [0, 1, 0], duration: 340, ease: 'outExpo' });
  }

  /** Recorrido de la figura: aparece, camina por los peldaños, se disuelve en la luz y vuelve a empezar. */
  function walk(S) {
    const { createTimeline } = A;
    const tl = createTimeline({ loop: true, loopDelay: 2600, defaults: { ease: 'linear' } });
    tl.add(S.fig, { alpha: [0, 1], duration: 2600, ease: 'outQuad' }, 0)
      .add(S.fig, { prog: [0, 1], duration: 36000 }, 0)
      .add(S.fig, { alpha: [1, 0], duration: 4200, ease: 'inQuad' }, 31800)
      .add(S.door, { flare: [0, 1, 0], duration: 3200, ease: 'inOutSine' }, 31000)
      .add(S.pulse, { r: [0, 1.25], amp: [1, 0], duration: 4200, ease: 'outQuad' }, 31300);
    return tl;
  }

  /** Bucles y eventos ocasionales con intención: ondas, respiración, destellos, distorsiones. */
  function ambient(S, ctx) {
    const { animate, createTimer } = A;
    const anims = [];
    anims.push(animate(S.wave, { phase: [0, Math.PI * 2], duration: 7200, ease: 'linear', loop: true }));
    anims.push(animate(S.cam, { breath: [-1, 1], duration: 12000, ease: 'inOutSine', alternate: true, loop: true }));
    anims.push(animate(S.title, { shimmer: [0, 1], duration: 9000, ease: 'linear', loop: true }));

    const timers = [];
    function every(min, max, fn) {
      function arm() { timers.push(createTimer({ duration: rand(min, max), onComplete: () => { fn(); arm(); } })); if (timers.length > 6) timers.shift(); }
      arm();
    }
    every(8000, 17000, () => burst(S));
    every(11000, 19000, () => { S.pulse.r = 0; S.pulse.amp = 0.8; animate(S.pulse, { r: [0, 1.25], amp: [0.8, 0], duration: 4000, ease: 'outQuad' }); });
    every(900, 2200, () => {                                       // destellos de estrellas
      const f = S.flares.find((x) => x.v < 0.02) || S.flares[0];
      f.i = ctx.pickBright();
      animate(f, { v: [0, 1, 0], duration: rand(900, 1700), ease: 'inOutSine' });
    });
    return { anims, timers };
  }

  INF.timeline = { intro, walk, ambient, burst };
})(window.INF = window.INF || {});
