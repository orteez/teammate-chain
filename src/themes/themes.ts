/*
 * Theme registry (see ADR 11). A theme dresses up a sport: background, idle decor,
 * the score cut-scene, and which sounds play for each game moment.
 * A sport opts in with `theme: '<id>'`; anything a theme leaves out falls back to ARENA.
 */
import type { Sport } from '../types';

export type ShotKind = string; // a speed-tier id ('swish', 'touchdown', …), 'brick' or 'airball'

export interface ShotContext {
  /** Element the cut-scene is drawn in (the .court). */
  stage: HTMLElement;
  /** Where the ball starts (the submit button). */
  from?: DOMRect;
  /** Call at the moment of impact so sounds sync. */
  onContact?: (kind: ShotKind) => void;
}

export interface Theme {
  id: string;
  name: string;
  bodyClass: string;
  mount(): void;
  unmount(): void;
  countdownHTML(n: string): string;
  shot(kind: ShotKind, ctx: ShotContext): Promise<void>;
  /** game moment -> sound name. Moments: tier:<id>, brick, timeout, turnover, countdown, tipOff, stageUp, gameOver, newBest */
  sounds: Record<string, string>;
}

export const ARENA: Theme = {
  id: 'arena',
  name: 'Arena',
  bodyClass: 'theme-arena',
  mount() {},
  unmount() {},
  countdownHTML: (n) => n,
  async shot(kind, ctx) {
    ctx.onContact?.(kind);
  },
  sounds: {
    'tier:swish': 'swish', 'tier:fastbreak': 'fastbreak', 'tier:jumper': 'jumper', 'tier:buzzer': 'buzzerBeater',
    // timeout = shot-clock buzzer (no shot gets off)
    brick: 'brick', timeout: 'timeout', turnover: 'turnover', countdown: 'countdown', tipOff: 'tipOff',
    stageUp: 'stageUp', gameOver: 'gameOver', newBest: 'newBest',
  },
};

const THEMES: Record<string, Theme> = { arena: ARENA };

export function registerTheme(def: Partial<Theme> & Pick<Theme, 'id' | 'name' | 'bodyClass'>): Theme {
  const theme: Theme = { ...ARENA, ...def, sounds: { ...ARENA.sounds, ...(def.sounds || {}) } };
  THEMES[theme.id] = theme;
  return theme;
}

export const themeFor = (sport: Sport | null | undefined): Theme => (sport?.theme && THEMES[sport.theme]) || ARENA;

export const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- shared cut-scene helpers ----------
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** One keyframe placing a ball (half-size `half` px) centred at x,y. */
export const frame = (x: number, y: number, rot: number, scale: number, opacity = 1, half = 17): Keyframe => ({
  transform: `translate(${x - half}px, ${y - half}px) rotate(${rot}deg) scale(${scale})`,
  opacity,
});

export interface ArcOptions { n?: number; s0?: number; s1?: number; r0?: number; r1?: number; half?: number; rotFn?: ((t: number) => number) | null }

/** Keyframes along a parabola from (sx,sy) to (ex,ey), peaking h px above the straight line. */
export function arc(sx: number, sy: number, ex: number, ey: number, h: number, { n = 26, s0 = 1, s1 = 0.62, r0 = 0, r1 = -540, half = 17, rotFn = null }: ArcOptions = {}): Keyframe[] {
  const out: Keyframe[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const rot = rotFn ? rotFn(t) : lerp(r0, r1, t);
    out.push(frame(lerp(sx, ex, t), lerp(sy, ey, t) - h * 4 * t * (1 - t), rot, lerp(s0, s1, t), 1, half));
  }
  return out;
}

export const run = (el: Element, frames: Keyframe[], opts: KeyframeAnimationOptions) =>
  el.animate(frames, { fill: 'forwards', easing: 'linear', ...opts }).finished.then(() => undefined, () => undefined);
