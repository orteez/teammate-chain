/** Sport/theme presentation: theme switching, vocabulary, sounds for game moments, tier colours. */
import { sound } from '../audio/sound';
import { themeFor } from '../themes';
import type { ShotContext } from '../themes/themes';
import type { SpeedTier, SportLabels } from '../types';
import { $ } from './dom';
import { sport, state } from './state';

export function applyTheme() {
  const next = themeFor(state.sport);
  if (next === state.theme && document.body.classList.contains(next.bodyClass)) return;
  state.theme.unmount();
  document.body.classList.remove(state.theme.bodyClass);
  state.theme = next;
  document.body.classList.add(next.bodyClass);
  next.mount();
}

export const shotCtx = (onContact?: () => void): ShotContext => ({
  stage: document.querySelector<HTMLElement>('.court')!,
  from: $('btn-shoot').getBoundingClientRect(),
  onContact,
});

export const tierColor = (tier: SpeedTier | null | undefined) =>
  tier?.color || (tier?.id ? `var(--t-${tier.id}, var(--good))` : 'var(--good)');

/** Sport vocabulary (basketball words live in the NBA data, not here). */
export const labels = (): SportLabels => ({ start: '▶ PLAY', shoot: 'GO', wrong: 'MISS', ...(sport().labels || {}) });

/** Game moment -> sound: sport override, then theme, then the moment name itself. */
const moment = (m: string) => sound.play(sport().sounds?.[m] || state.theme.sounds[m] || m);

export const sfx = {
  tier: (tier: SpeedTier) => moment('tier:' + tier.id),
  brick: () => moment('brick'),
  soft: () => sound.play('blip'),
  tick: () => sound.play('clockBeep'),
  timeout: () => moment('timeout'),
  turnover: () => moment('turnover'),
  count: () => moment('countdown'),
  go: () => moment('tipOff'),
  flip: () => sound.play('tick'),
  stageUp: () => moment('stageUp'),
  gameOver: () => moment('gameOver'),
  newBest: () => moment('newBest'),
};
