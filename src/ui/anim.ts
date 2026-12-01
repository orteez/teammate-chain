/** Count-ups and split-flap text: the two signature reveal animations. */
import { pick, prefersReducedMotion, restartAnim, setDigits } from './dom';

/** Count a number up (or down) into an element, then slam it. `onTick` fires ~14×/s (scoreboard clicks). */
export function countUp(el: HTMLElement, from: number, to: number, ms = 900, onTick?: () => void): Promise<void> {
  return new Promise((resolve) => {
    if (prefersReducedMotion() || from === to) {
      setDigits(el, to.toLocaleString());
      resolve();
      return;
    }
    const t0 = performance.now();
    let lastTick = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / ms);
      const eased = 1 - Math.pow(1 - k, 3);
      setDigits(el, Math.round(from + (to - from) * eased).toLocaleString());
      if (now - lastTick > 70 && k < 1) { onTick?.(); lastTick = now; }
      if (k < 1) requestAnimationFrame(step);
      else { restartAnim(el, 'slam'); resolve(); }
    };
    requestAnimationFrame(step);
  });
}

/** Split-flap reveal: each letter cycles random glyphs, then settles left to right. */
export function flipText(el: HTMLElement, text: string, cls = '', onFlip?: () => void): Promise<void> {
  el.className = 'mystery-name' + (cls ? ' ' + cls : '');
  if (prefersReducedMotion()) {
    el.textContent = text;
    return Promise.resolve();
  }
  // Letters are grouped per word so names wrap between words, never mid-word.
  el.innerHTML = text
    .split(' ')
    .map((w) => `<span class="word">${[...w].map(() => '<span class="ch">&nbsp;</span>').join('')}</span>`)
    .join('<span class="gap"> </span>');
  const spans = [...el.querySelectorAll<HTMLElement>('.ch')];
  const letters = [...text.replace(/ /g, '')];
  const glyphs = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#'];
  return Promise.all(
    spans.map(
      (span, i) =>
        new Promise<void>((resolve) => {
          let n = 0;
          const cycles = 3 + Math.floor(i * 0.6);
          const iv = setInterval(() => {
            if (n++ < cycles) {
              span.textContent = pick(glyphs);
              restartAnim(span, 'flip');
              if (i % 3 === 0) onFlip?.();
            } else {
              clearInterval(iv);
              span.textContent = letters[i];
              span.classList.remove('flip');
              span.classList.add('set');
              resolve();
            }
          }, 45);
        })
    )
  ).then(() => undefined);
}
