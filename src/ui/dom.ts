/** Small DOM + storage helpers shared by the UI modules. */

export const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} not found`);
  return el as T;
};

export const esc = (s: unknown) =>
  String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c as '&' | '<' | '>' | '"']);

export const pick = <T>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Restart a CSS animation class on an element. */
export function restartAnim(el: Element, cls: string) {
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
}

/**
 * Write a number into fixed-width digit cells. The pixel font's digits have different widths, so plain
 * text makes a changing number (and anything beside it) shift sideways every update.
 */
export function setDigits(el: HTMLElement, text: string) {
  if (el.dataset.digits === text) return;
  el.dataset.digits = text;
  el.innerHTML = [...text].map((c) => `<span class="d${/\d/.test(c) ? '' : ' p'}">${c}</span>`).join('');
}

export const prefersReducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** localStorage with a "pg:" prefix that never throws (private mode, blocked storage). */
export const store = {
  get<T>(key: string, fallback: T): T {
    try {
      const v = localStorage.getItem('pg:' + key);
      return v == null ? fallback : (JSON.parse(v) as T);
    } catch {
      return fallback;
    }
  },
  set(key: string, value: unknown) {
    try { localStorage.setItem('pg:' + key, JSON.stringify(value)); } catch { /* storage blocked */ }
  },
};
