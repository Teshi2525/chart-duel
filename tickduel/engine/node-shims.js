/** The few Node pieces the match engine uses, for the browser. */
export const randomUUID = () => crypto.randomUUID();
export function randomInt(max) { const [a, b] = crypto.getRandomValues(new Uint32Array(2)); return Math.floor(((a * 2 ** 21 + (b >>> 11)) / 2 ** 53) * max); }
export class EventEmitter {
  #on = {};
  on(name, fn) { (this.#on[name] ??= []).push(fn); return this; }
  emit(name, ...args) { for (const fn of this.#on[name] ?? []) fn(...args); return !!this.#on[name]; }
}
