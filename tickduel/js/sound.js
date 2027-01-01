let ctx, on = localStorage.getItem('sound') !== 'off';
export const soundOn = () => on;
export function toggleSound() { on = !on; localStorage.setItem('sound', on ? 'on' : 'off'); if (on) play('chip'); return on; }
addEventListener('pointerdown', () => { ctx ??= new AudioContext(); ctx.resume(); }, { capture: true });
addEventListener('keydown', () => { ctx ??= new AudioContext(); ctx.resume(); }, { capture: true });

function tone(freq, at, len, { type = 'sine', vol = 0.15, to } = {}) {
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + len);
}
const SOUNDS = {
  chip: () => { tone(2400, 0, 0.05, { type: 'triangle' }); tone(3100, 0.035, 0.06, { type: 'triangle', vol: 0.1 }); },
  buy: () => { tone(440, 0, 0.09, { type: 'triangle' }); tone(660, 0.06, 0.14, { type: 'triangle' }); },
  sell: () => { tone(440, 0, 0.09, { type: 'triangle' }); tone(300, 0.06, 0.14, { type: 'triangle' }); },
  slam: () => { tone(160, 0, 0.5, { to: 35, vol: 0.5 }); tone(90, 0, 0.25, { type: 'sawtooth', vol: 0.12, to: 30 }); },
  count: () => tone(520, 0, 0.14, { type: 'square', vol: 0.06 }),
  bell: () => { for (const f of [880, 1320, 1870]) tone(f, 0, 1.5, { vol: 0.1 }); },
  lead: () => { tone(520, 0, 0.1, { type: 'triangle' }); tone(780, 0.09, 0.2, { type: 'triangle' }); },
  behind: () => { tone(420, 0, 0.1, { type: 'triangle' }); tone(280, 0.09, 0.22, { type: 'triangle' }); },
  beat: () => { tone(70, 0, 0.16, { vol: 0.5, to: 40 }); tone(60, 0.17, 0.16, { vol: 0.35, to: 36 }); },
  win: () => { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.1, 0.5, { type: 'triangle' })); for (let i = 0; i < 14; i++) tone(2200 + Math.random() * 1500, 0.5 + i * 0.07, 0.07, { type: 'triangle', vol: 0.06 }); },
  lose: () => [392, 330, 262].forEach((f, i) => tone(f, i * 0.17, 0.4, { type: 'triangle', vol: 0.1 })),
};
export function play(name) { if (on && ctx?.state === 'running') SOUNDS[name](); }
