/*
 * Basketball sound kit — synthesized with WebAudio, no audio files.
 *
 *   PG.sound.play('swish')            // play on the shared context
 *   PG.sound.muted = true
 *   PG.sound.render(ctx, name, t0)    // render into any (Offline)AudioContext — used by tests
 *
 * Every sound is a function (ctx, out, t) that schedules nodes starting at time t
 * and returns its approximate duration in seconds.
 */
(function (root) {
  const PG = (root.PG = root.PG || {});

  // ---------- building blocks ----------
  const noiseCache = new WeakMap();
  function noiseBuffer(ctx) {
    if (noiseCache.has(ctx)) return noiseCache.get(ctx);
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    noiseCache.set(ctx, buf);
    return buf;
  }

  function noise(ctx, t, dur) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx);
    src.loop = true;
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
    return src;
  }

  function env(ctx, t, { a = 0.005, peak = 1, hold = 0, d = 0.2, start = 0.0001 } = {}) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(start, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setValueAtTime(peak, t + a + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + d);
    return g;
  }

  function filter(ctx, type, freq, Q = 1) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = Q;
    return f;
  }

  function osc(ctx, type, freq, t, dur) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  }

  function chain(...nodes) {
    for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
    return nodes[nodes.length - 1];
  }

  // ---------- sounds ----------
  const S = {};

  /** Ball through the net: a fast high-to-low filtered noise "shhhk" with a little net rattle. */
  S.swish = (ctx, out, t) => {
    const dur = 0.42;
    const bp = filter(ctx, 'bandpass', 7000, 1.4);
    bp.frequency.setValueAtTime(7500, t);
    bp.frequency.exponentialRampToValueAtTime(1400, t + dur);
    chain(noise(ctx, t, dur), filter(ctx, 'highpass', 900), bp, env(ctx, t, { a: 0.03, peak: 0.55, d: dur }), out);
    // net rattle: a second, shorter, slightly delayed brush
    const t2 = t + 0.09;
    const bp2 = filter(ctx, 'bandpass', 4200, 3);
    bp2.frequency.exponentialRampToValueAtTime(2200, t2 + 0.2);
    chain(noise(ctx, t2, 0.25), bp2, env(ctx, t2, { a: 0.01, peak: 0.25, d: 0.22 }), out);
    return dur + 0.1;
  };

  /** Rim clank: inharmonic metal partials ringing out, plus the impact click. */
  S.clank = (ctx, out, t) => {
    const partials = [[466, 0.9, 0.35], [1187, 0.55, 0.28], [2131, 0.35, 0.2], [3310, 0.2, 0.12], [5020, 0.1, 0.08]];
    for (const [f, d, v] of partials) chain(osc(ctx, 'sine', f, t, d), env(ctx, t, { a: 0.002, peak: v * 0.55, d }), out);
    chain(noise(ctx, t, 0.04), filter(ctx, 'highpass', 2500), env(ctx, t, { a: 0.001, peak: 0.35, d: 0.04 }), out);
    S.dribble(ctx, out, t + 0.38, 0.5); // ball drops off the rim
    return 0.9;
  };

  /** One ball bounce on hardwood: pitched-down thump + floor slap. */
  S.dribble = (ctx, out, t, vol = 1) => {
    const o = osc(ctx, 'sine', 160, t, 0.16);
    o.frequency.exponentialRampToValueAtTime(52, t + 0.12);
    chain(o, env(ctx, t, { a: 0.002, peak: 0.62 * vol, d: 0.16 }), out);
    chain(noise(ctx, t, 0.05), filter(ctx, 'lowpass', 1600), env(ctx, t, { a: 0.001, peak: 0.22 * vol, d: 0.05 }), out);
    return 0.2;
  };

  /** Ball rolls around the rim before dropping in. */
  S.rimRoll = (ctx, out, t) => {
    for (let i = 0; i < 4; i++) {
      const ti = t + i * 0.07;
      const v = 0.18 - i * 0.035;
      chain(osc(ctx, 'sine', 980 + i * 40, ti, 0.1), env(ctx, ti, { a: 0.002, peak: v, d: 0.09 }), out);
      chain(osc(ctx, 'sine', 2450 + i * 70, ti, 0.06), env(ctx, ti, { a: 0.002, peak: v * 0.5, d: 0.05 }), out);
    }
    return 0.35;
  };

  /** Arena horn — the shot-clock / end-of-quarter buzzer. Harsh, layered, slightly detuned. */
  S.horn = (ctx, out, t, len = 1.1) => {
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; curve[i] = Math.tanh(x * 3); }
    shaper.curve = curve;
    const lp = filter(ctx, 'lowpass', 2400, 0.8);
    const g = env(ctx, t, { a: 0.015, peak: 0.22, hold: len, d: 0.12 });
    chain(shaper, lp, g, out);
    for (const [type, f] of [['sawtooth', 196], ['sawtooth', 197.6], ['square', 247], ['sawtooth', 294], ['square', 98]]) {
      osc(ctx, type, f, t, len + 0.15).connect(shaper);
    }
    return len + 0.15;
  };

  /** Shot-clock buzzer: short, flat, nasal electric buzz — distinct from the game-ending horn. */
  S.shotClock = (ctx, out, t, len = 0.85) => {
    const bp = filter(ctx, 'bandpass', 900, 0.9);
    const amp = ctx.createGain();
    amp.gain.value = 0.75;
    const buzz = osc(ctx, 'square', 60, t, len); // 60 Hz mains-style rasp
    const bd = ctx.createGain();
    bd.gain.value = 0.25;
    buzz.connect(bd).connect(amp.gain);
    chain(amp, bp, env(ctx, t, { a: 0.008, peak: 0.25, hold: len - 0.05, d: 0.04 }), out);
    for (const f of [440, 443.5, 880]) osc(ctx, 'square', f, t, len).connect(amp);
    return len + 0.05;
  };

  /** Referee whistle: pea-whistle trill (fast frequency + amplitude wobble). */
  S.whistle = (ctx, out, t, blasts = 1) => {
    let end = t;
    for (let b = 0; b < blasts; b++) {
      const tb = t + b * 0.32;
      const len = blasts > 1 && b === 0 ? 0.16 : 0.42;
      const o = osc(ctx, 'sine', 2850, tb, len);
      const lfo = osc(ctx, 'sine', 32, tb, len);
      const depth = ctx.createGain();
      depth.gain.value = 140;
      lfo.connect(depth).connect(o.frequency);
      const trem = ctx.createGain();
      trem.gain.value = 0.7;
      const tremDepth = ctx.createGain();
      tremDepth.gain.value = 0.3;
      lfo.connect(tremDepth).connect(trem.gain);
      chain(o, trem, env(ctx, tb, { a: 0.01, peak: 0.16, hold: len - 0.06, d: 0.05 }), out);
      // breath
      chain(noise(ctx, tb, len), filter(ctx, 'bandpass', 2900, 4), env(ctx, tb, { a: 0.01, peak: 0.05, hold: len - 0.06, d: 0.05 }), out);
      end = tb + len;
    }
    return end - t + 0.05;
  };

  /** Sneaker squeaks on hardwood. */
  S.squeak = (ctx, out, t, count = 2) => {
    for (let i = 0; i < count; i++) {
      const ti = t + i * 0.13;
      const o = osc(ctx, 'triangle', 2100 + i * 250, ti, 0.09);
      o.frequency.linearRampToValueAtTime(3300 + i * 200, ti + 0.05);
      o.frequency.linearRampToValueAtTime(2700, ti + 0.09);
      chain(o, filter(ctx, 'bandpass', 2900, 2), env(ctx, ti, { a: 0.004, peak: 0.28, hold: 0.05, d: 0.03 }), out);
    }
    return count * 0.13 + 0.05;
  };

  /** Crowd: many voices = band-limited noise with a slow random swell. size 0..1 */
  S.crowd = (ctx, out, t, size = 0.6, len = 1.6) => {
    const peak = 0.12 + size * 0.28;
    const g = env(ctx, t, { a: 0.18, peak, hold: len * 0.35, d: len * 0.65 });
    const bp = filter(ctx, 'bandpass', 900, 0.6);
    const lp = filter(ctx, 'lowpass', 3200, 0.5);
    chain(noise(ctx, t, len + 0.3), bp, lp, g, out);
    // "voice" formants wobbling so it reads as people, not static
    for (const f of [520, 1150]) {
      const f2 = filter(ctx, 'bandpass', f, 5);
      const lfo = osc(ctx, 'sine', 3 + Math.random() * 4, t, len + 0.3);
      const d = ctx.createGain();
      d.gain.value = f * 0.12;
      lfo.connect(d).connect(f2.frequency);
      chain(noise(ctx, t, len + 0.3), f2, env(ctx, t, { a: 0.2, peak: peak * 0.8, hold: len * 0.3, d: len * 0.7 }), out);
    }
    return len + 0.3;
  };

  /** Crowd "ohhh" after a miss: a falling vowel-ish groan. */
  S.groan = (ctx, out, t) => {
    const len = 0.9;
    const bp = filter(ctx, 'bandpass', 620, 3);
    bp.frequency.setValueAtTime(650, t);
    bp.frequency.exponentialRampToValueAtTime(330, t + len);
    chain(noise(ctx, t, len), bp, filter(ctx, 'lowpass', 1400), env(ctx, t, { a: 0.12, peak: 0.45, hold: 0.25, d: len - 0.35 }), out);
    return len;
  };

  /** Scoreboard digit tick (count-ups). */
  S.tick = (ctx, out, t) => {
    chain(osc(ctx, 'square', 2600 + Math.random() * 600, t, 0.015), filter(ctx, 'bandpass', 3000, 2), env(ctx, t, { a: 0.001, peak: 0.05, d: 0.015 }), out);
    return 0.03;
  };

  /** Shot-clock warning beep (last 5 seconds). */
  S.clockBeep = (ctx, out, t) => {
    chain(osc(ctx, 'square', 1250, t, 0.09), filter(ctx, 'lowpass', 3000), env(ctx, t, { a: 0.003, peak: 0.07, hold: 0.06, d: 0.03 }), out);
    return 0.1;
  };

  /** Soft UI blip (unknown name, already used). */
  S.blip = (ctx, out, t) => {
    chain(osc(ctx, 'sine', 520, t, 0.08), env(ctx, t, { a: 0.003, peak: 0.08, d: 0.08 }), out);
    return 0.1;
  };

  /** Baseball: wood bat crack — sharp broadband snap + short woody resonance. */
  S.batCrack = (ctx, out, t) => {
    chain(noise(ctx, t, 0.03), filter(ctx, 'highpass', 1800), env(ctx, t, { a: 0.0008, peak: 0.32, d: 0.03 }), out);
    for (const [f, d, v] of [[1180, 0.12, 0.2], [2350, 0.07, 0.12], [620, 0.09, 0.15]]) chain(osc(ctx, 'triangle', f, t, d), env(ctx, t, { a: 0.001, peak: v, d }), out);
    return 0.15;
  };

  /** Baseball: ball popping into a catcher's mitt. */
  S.mittPop = (ctx, out, t) => {
    const o = osc(ctx, 'sine', 210, t, 0.08);
    o.frequency.exponentialRampToValueAtTime(90, t + 0.07);
    chain(o, env(ctx, t, { a: 0.001, peak: 0.6, d: 0.08 }), out);
    chain(noise(ctx, t, 0.05), filter(ctx, 'bandpass', 900, 1.2), env(ctx, t, { a: 0.001, peak: 0.45, d: 0.05 }), out);
    return 0.1;
  };

  /** Football: foot on ball — a dull, punchy thud. */
  S.kick = (ctx, out, t) => {
    const o = osc(ctx, 'sine', 120, t, 0.14);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.12);
    chain(o, env(ctx, t, { a: 0.001, peak: 0.68, d: 0.14 }), out);
    chain(noise(ctx, t, 0.04), filter(ctx, 'lowpass', 700), env(ctx, t, { a: 0.001, peak: 0.3, d: 0.04 }), out);
    return 0.16;
  };

  /** Football: quarterback's "Hut!" — a short barked vowel (formant-filtered buzz). */
  S.hut = (ctx, out, t) => {
    const src = osc(ctx, 'sawtooth', 130, t, 0.14);
    src.frequency.exponentialRampToValueAtTime(105, t + 0.13);
    const g = env(ctx, t, { a: 0.01, peak: 0.5, hold: 0.06, d: 0.06 });
    for (const [f, q, v] of [[650, 6, 1], [1100, 8, 0.6], [2400, 10, 0.25]]) {
      const bp = filter(ctx, 'bandpass', f, q);
      const gv = ctx.createGain();
      gv.gain.value = v;
      src.connect(bp).connect(gv).connect(g);
    }
    g.connect(out);
    chain(noise(ctx, t, 0.04), filter(ctx, 'highpass', 3000), env(ctx, t, { a: 0.002, peak: 0.15, d: 0.04 }), out); // the "h"
    return 0.16;
  };

  // ---------- composed moments ----------
  const M = {
    // tier results
    swish: (c, o, t) => Math.max(S.swish(c, o, t), S.crowd(c, o, t + 0.12, 0.7, 1.4) + 0.12),
    fastbreak: (c, o, t) => { S.squeak(c, o, t, 2); S.swish(c, o, t + 0.24); return S.crowd(c, o, t + 0.34, 0.5, 1.2) + 0.34; },
    jumper: (c, o, t) => { S.rimRoll(c, o, t); S.swish(c, o, t + 0.3); return S.crowd(c, o, t + 0.4, 0.35, 1.0) + 0.4; },
    buzzerBeater: (c, o, t) => { S.horn(c, o, t, 0.9); S.swish(c, o, t + 0.1); return S.crowd(c, o, t + 0.25, 1, 2.4) + 0.25; },
    // misses & mistakes
    brick: (c, o, t) => { S.clank(c, o, t); return S.groan(c, o, t + 0.25) + 0.25; },
    timeout: (c, o, t) => { S.shotClock(c, o, t); return S.groan(c, o, t + 0.5) + 0.5; },
    turnover: (c, o, t) => S.whistle(c, o, t, 2),
    // football
    touchdown: (c, o, t) => { S.horn(c, o, t, 0.5); return S.crowd(c, o, t + 0.05, 1, 2.2) + 0.05; },
    firstDown: (c, o, t) => { S.whistle(c, o, t, 1); return S.crowd(c, o, t + 0.1, 0.55, 1.3) + 0.1; },
    fieldGoal: (c, o, t) => { S.kick(c, o, t); return S.crowd(c, o, t + 0.45, 0.45, 1.2) + 0.45; },
    hailMary: (c, o, t) => { S.crowd(c, o, t, 0.4, 0.6); S.horn(c, o, t + 0.3, 0.4); return S.crowd(c, o, t + 0.35, 1, 2.6) + 0.35; },
    incomplete: (c, o, t) => { S.whistle(c, o, t, 1); return S.groan(c, o, t + 0.2) + 0.2; },
    delayOfGame: (c, o, t) => { S.whistle(c, o, t, 2); return S.groan(c, o, t + 0.5) + 0.5; },
    hut: S.hut,
    kick: S.kick,
    // baseball
    homeRun: (c, o, t) => { S.batCrack(c, o, t); return S.crowd(c, o, t + 0.15, 1, 2.4) + 0.15; },
    double: (c, o, t) => { S.batCrack(c, o, t); return S.crowd(c, o, t + 0.15, 0.6, 1.4) + 0.15; },
    single: (c, o, t) => { S.batCrack(c, o, t); return S.crowd(c, o, t + 0.15, 0.35, 1.0) + 0.15; },
    walkOff: (c, o, t) => { S.batCrack(c, o, t); S.horn(c, o, t + 0.5, 0.6); return S.crowd(c, o, t + 0.1, 1, 2.8) + 0.1; },
    strike: (c, o, t) => { S.mittPop(c, o, t); return S.groan(c, o, t + 0.15) + 0.15; },
    batCrack: S.batCrack,
    mittPop: S.mittPop,
    // flow
    countdown: (c, o, t) => S.dribble(c, o, t),
    tipOff: (c, o, t) => S.whistle(c, o, t, 1),
    stageUp: (c, o, t) => { S.horn(c, o, t, 0.35); return S.crowd(c, o, t + 0.1, 0.6, 1.5) + 0.1; },
    gameOver: (c, o, t) => S.horn(c, o, t, 1.6),
    newBest: (c, o, t) => S.crowd(c, o, t, 1, 2.6),
    tick: S.tick,
    clockBeep: S.clockBeep,
    blip: S.blip,
  };

  // ---------- player ----------
  const sound = {
    muted: false,
    ctx: null,
    master: null,
    names: Object.keys(M),
    ensure() {
      if (this.ctx) return this.ctx;
      const AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.9;
      this.master.connect(comp).connect(this.ctx.destination);
      return this.ctx;
    },
    play(name, delay = 0) {
      if (this.muted || !M[name]) return;
      try {
        const ctx = this.ensure();
        if (!ctx) return;
        if (ctx.state === 'suspended') ctx.resume();
        M[name](ctx, this.master, ctx.currentTime + 0.01 + delay);
      } catch {}
    },
    /**
     * Unlock audio on iOS/Safari: must run synchronously inside a user gesture (tap/keypress).
     * Creates/resumes the context and plays one silent sample. Safe to call repeatedly.
     */
    unlock() {
      try {
        const ctx = this.ensure();
        if (!ctx) return;
        if (ctx.state === 'suspended') ctx.resume();
        if (this.unlocked) return;
        const src = ctx.createBufferSource();
        src.buffer = ctx.createBuffer(1, 1, 22050);
        src.connect(ctx.destination);
        src.start(0);
        this.unlocked = true;
      } catch {}
    },
    /** Render a named sound into any context (e.g. OfflineAudioContext for tests). Returns duration. */
    render(ctx, name, t = 0, out = ctx.destination) {
      return M[name](ctx, out, t);
    },
  };

  PG.sound = sound;
  if (typeof module !== 'undefined' && module.exports) module.exports = PG;
})(typeof window !== 'undefined' ? window : globalThis);
