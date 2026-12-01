/** Phone-specific behaviour: iOS audio unlock and on-screen keyboard tracking. */
import { sound } from '../audio/sound';

/** iOS only allows audio that starts inside a user gesture: unlock on the very first one. */
export function unlockAudioOnFirstGesture() {
  const unlock = () => sound.unlock();
  for (const ev of ['pointerdown', 'touchend', 'keydown']) document.addEventListener(ev, unlock, { once: true, capture: true });
}

/**
 * iOS Safari keeps position:fixed elements anchored to the layout viewport, i.e. *behind* the
 * on-screen keyboard. visualViewport reports the visible area, so lift the dock by the difference
 * (--kb) and switch to a compact layout while the keyboard is up.
 */
export function trackKeyboard() {
  const vv = window.visualViewport;
  if (!vv) return;
  const update = () => {
    const inset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
    document.documentElement.style.setProperty('--kb', inset + 'px');
    document.body.classList.toggle('kb-open', inset > 80);
  };
  vv.addEventListener('resize', update);
  vv.addEventListener('scroll', update);
  update();
}
