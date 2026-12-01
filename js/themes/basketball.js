/*
 * Basketball theme: hardwood court floor, bouncing ball, and a shot cut-scene
 * (ball arcs from the SHOOT button into a hoop; the net ripples on a make).
 * Styles live in css/themes/basketball.css.
 */
(function (root) {
  const PG = root.PG;

  const BALL = `<svg viewBox="0 0 40 40" aria-hidden="true">
    <circle cx="20" cy="20" r="18.5" fill="#e8742a" stroke="#4a1d05" stroke-width="1.4"/>
    <circle cx="14.5" cy="13" r="9" fill="#ffc08f" opacity=".35"/>
    <path d="M1.5 20h37M20 1.5v37M7.5 6.5c5.5 6 5.5 21 0 27M32.5 6.5c-5.5 6-5.5 21 0 27" fill="none" stroke="#4a1d05" stroke-width="1.5"/>
  </svg>`;

  // Hoop is split in two layers so the ball can pass *between* back rim and front rim/net.
  const HOOP_BACK = `<svg viewBox="0 0 120 112" aria-hidden="true">
    <rect x="8" y="2" width="104" height="62" rx="4" fill="rgba(235,245,255,.16)" stroke="#f4f7ff" stroke-width="3"/>
    <rect x="42" y="28" width="36" height="26" fill="none" stroke="#ff5a3c" stroke-width="3"/>
    <rect x="56" y="60" width="8" height="10" fill="#9aa3b5"/>
    <path d="M36 72 A24 6 0 0 1 84 72" fill="none" stroke="#c2410c" stroke-width="3.5"/>
  </svg>`;
  const HOOP_FRONT = `<svg viewBox="0 0 120 112" aria-hidden="true">
    <g class="bb-net">
      <path d="M36 72 L46 104 M44 73.5 L51 104 M52 74.3 L56 104 M60 74.5 L60 104 M68 74.3 L64 104 M76 73.5 L69 104 M84 72 L74 104
               M38 80 L82 80 M41 88 L79 88 M44 96 L76 96 M36 72 L56 104 M84 72 L64 104 M46 73 L69 104 M74 73 L51 104"
            fill="none" stroke="rgba(255,255,255,.85)" stroke-width="1.3" stroke-linecap="round"/>
    </g>
    <path d="M36 72 A24 6 0 0 0 84 72" fill="none" stroke="#f97316" stroke-width="4" stroke-linecap="round"/>
  </svg>`;

  const FLOOR = `<div class="bb-floor" aria-hidden="true">
    <div class="bb-boards"></div>
    <svg class="bb-lines" viewBox="0 0 500 320" preserveAspectRatio="none">
      <path d="M0 2 H500" />
      <path d="M190 2 A60 60 0 0 0 310 2" />
      <rect x="185" y="190" width="130" height="130" class="paint"/>
      <path d="M185 190 A65 65 0 0 1 315 190" />
      <path d="M185 190 A65 65 0 0 0 315 190" stroke-dasharray="8 8" />
      <path d="M40 320 V250 A215 215 0 0 1 460 250 V320" />
      <circle cx="250" cy="300" r="12" />
    </svg>
  </div>`;

  let scene = null; // { wrap, back, ball, front, anims[] }

  function ensureScene(stage) {
    if (scene && scene.wrap.parentElement === stage) return scene;
    const wrap = document.createElement('div');
    wrap.className = 'bb-scene';
    wrap.innerHTML = `<div class="bb-hoop back">${HOOP_BACK}</div><div class="bb-shot-ball">${BALL}</div><div class="bb-hoop front">${HOOP_FRONT}</div>`;
    stage.appendChild(wrap);
    scene = { wrap, back: wrap.children[0], ball: wrap.children[1], front: wrap.children[2], token: 0 };
    return scene;
  }

  const { frame, arc, run } = PG.themeKit;

  async function shot(kind, ctx) {
    if (PG.reducedMotion()) { ctx.onContact && ctx.onContact(kind); return; }
    const sc = ensureScene(ctx.stage);
    const token = ++sc.token;
    [sc.ball, sc.wrap, sc.front.querySelector('.bb-net')].forEach((el) => el.getAnimations().forEach((a) => a.cancel()));

    // Place the hoop over the top-centre of the jumbotron.
    const sr = ctx.stage.getBoundingClientRect();
    const jumbo = ctx.stage.querySelector('.jumbotron') || ctx.stage;
    const jr = jumbo.getBoundingClientRect();
    const W = Math.min(124, jr.width * 0.36);
    const s = W / 120;
    const hx = jr.left - sr.left + jr.width / 2 - W / 2;
    const hy = jr.top - sr.top + 26;
    for (const h of [sc.back, sc.front]) Object.assign(h.style, { width: W + 'px', left: hx + 'px', top: hy + 'px' });
    const rim = { x: hx + 60 * s, y: hy + 72 * s };

    const from = ctx.from;
    const sx = from ? from.left + from.width / 2 - sr.left : rim.x;
    const sy = from ? from.top - sr.top : sr.height + 40;
    const dist = Math.hypot(rim.x - sx, rim.y - sy);

    sc.wrap.style.display = 'block';
    run(sc.wrap, [{ opacity: 0 }, { opacity: 1 }], { duration: 160 });

    const style = {
      fastbreak: { h: 0.32, dur: 480 },  // flat, quick layup-ish arc
      buzzer: { h: 0.75, dur: 980 },     // big heave
      airball: { h: 0.45, dur: 640 },
    }[kind] || { h: 0.55, dur: 720 };
    const h = Math.max(70, dist * style.h);

    let end = { x: rim.x, y: rim.y - 8 * s };
    if (kind === 'jumper') end = { x: rim.x - 16 * s, y: rim.y - 6 * s };
    if (kind === 'brick') end = { x: rim.x + 22 * s, y: rim.y - 4 * s };
    if (kind === 'airball') end = { x: rim.x - 40 * s, y: rim.y + 26 * s };

    await run(sc.ball, arc(sx, sy, end.x, end.y, h), { duration: style.dur });
    if (token !== sc.token) return;
    const sEnd = 0.62;
    ctx.onContact && ctx.onContact(kind);

    const net = sc.front.querySelector('.bb-net');
    const ripple = () => run(net, [
      { transform: 'scaleY(1)' }, { transform: 'scaleY(1.32) skewX(5deg)' }, { transform: 'scaleY(.9) skewX(-3deg)' }, { transform: 'scaleY(1.06)' }, { transform: 'scaleY(1)' },
    ], { duration: 520, easing: 'ease-out' });

    if (kind === 'brick') {
      // off the front rim, up and away, then off-screen
      await run(sc.ball, [
        frame(end.x, end.y, -540, sEnd),
        frame(end.x + 40 * s, end.y - 46, -620, 0.66),
        frame(end.x + 85 * s, end.y - 30, -700, 0.7),
        frame(end.x + 130 * s, end.y + 150, -820, 0.78, 0),
      ], { duration: 620, easing: 'cubic-bezier(.3,.6,.6,1)' });
    } else if (kind === 'airball') {
      await run(sc.ball, [frame(end.x, end.y, -540, sEnd), frame(end.x - 10, end.y + 170, -620, 0.7, 0)], { duration: 520, easing: 'cubic-bezier(.5,0,1,1)' });
    } else {
      if (kind === 'jumper') {
        // roll around the rim before dropping in
        await run(sc.ball, [
          frame(end.x, end.y, -540, sEnd),
          frame(rim.x, rim.y - 11 * s, -600, sEnd),
          frame(rim.x + 15 * s, rim.y - 6 * s, -660, sEnd),
          frame(rim.x + 4 * s, rim.y - 7 * s, -700, sEnd),
          frame(rim.x, rim.y - 8 * s, -720, sEnd),
        ], { duration: 420, easing: 'ease-in-out' });
      }
      ripple();
      await run(sc.ball, [
        frame(rim.x, rim.y - 8 * s, -720, sEnd),
        frame(rim.x, rim.y + 22 * s, -760, 0.6),
        frame(rim.x, rim.y + 70 * s, -800, 0.6, 0),
      ], { duration: 380, easing: 'cubic-bezier(.4,0,1,1)' });
    }
    if (token !== sc.token) return;
    await run(sc.wrap, [{ opacity: 1 }, { opacity: 0 }], { duration: 220 });
    if (token === sc.token) sc.wrap.style.display = 'none';
  }

  PG.registerTheme({
    id: 'basketball',
    name: 'Hardwood',
    bodyClass: 'theme-basketball',
    mount() {
      const arena = document.querySelector('.arena');
      if (arena && !arena.querySelector('.bb-floor')) arena.insertAdjacentHTML('afterbegin', FLOOR);
      const logo = document.querySelector('#screen-start .logo');
      if (logo && !document.querySelector('.bb-bouncer.idle')) {
        logo.insertAdjacentHTML('afterend', `<div class="bb-bouncer idle" aria-hidden="true"><div class="bb-ball">${BALL}</div><div class="bb-shadow"></div></div>`);
      }
    },
    unmount() {
      document.querySelectorAll('.bb-floor, .bb-bouncer.idle, .bb-scene').forEach((el) => el.remove());
      scene = null;
    },
    countdownHTML: (n) => `<div class="bb-count"><span>${n}</span><div class="bb-bouncer once"><div class="bb-ball">${BALL}</div><div class="bb-shadow"></div></div></div>`,
    shot,
  });
})(typeof window !== 'undefined' ? window : globalThis);
