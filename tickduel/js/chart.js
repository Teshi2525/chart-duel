import { fit, pnlText } from './dom.js';
import { S, HOME } from './state.js';

/** The big price line behind the headline. */
export function drawHero(canvas) {
  const { ctx, w, h } = fit(canvas);
  const list = S.candles[HOME]?.slice(-180);
  if (!list?.length || !w) return;
  const vals = list.map((c) => c[4]);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const pts = vals.map((v, i) => [(i / (vals.length - 1)) * w, h * 0.92 - ((v - lo) / (hi - lo || 1)) * h * 0.78]);
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  const fade = ctx.createLinearGradient(0, 0, w, 0);
  fade.addColorStop(0, '#8d63ff00'); fade.addColorStop(0.4, '#8d63ff4d'); fade.addColorStop(0.65, '#8d63ff');
  ctx.strokeStyle = fade; ctx.lineWidth = 1.75; ctx.lineJoin = 'round';
  ctx.shadowColor = '#8d63ff'; ctx.shadowBlur = 18; ctx.stroke(); ctx.shadowBlur = 0;
  ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath();
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#5a37b852'); g.addColorStop(1, '#5a37b800');
  ctx.fillStyle = g; ctx.fill();
  const k = ((performance.now() / 6000) % 1) * (pts.length - 1), i = Math.floor(k), f = k - i;
  const [x0, y0] = pts[i], [x1, y1] = pts[Math.min(i + 1, pts.length - 1)];
  ctx.fillStyle = '#dcff3c'; ctx.shadowColor = '#dcff3c'; ctx.shadowBlur = 24;
  ctx.beginPath(); ctx.arc(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, 5, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
}

/** P&L of every player. With `total` samples given, the line grows across the full length of the match and money labels are drawn. */
export function drawRace(canvas, players, colors, total) {
  const { ctx, w: full, h } = fit(canvas);
  const w = full - (total ? 78 : 0);
  const all = players.flatMap((p) => p.curve).concat(0);
  const lo = Math.min(...all), hi = Math.max(...all), span = hi - lo || 1;
  const y = (v) => h - 18 - ((v - lo) / span) * (h - 36);
  ctx.fillStyle = '#4a3f74'; ctx.fillRect(0, y(0), w, 1);
  if (total) {
    ctx.font = '500 12px SplineMono, monospace'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#a59dc4';
    for (const v of new Set([lo, 0, hi])) if (!v || Math.abs(y(v) - y(0)) > 16) ctx.fillText(pnlText(Math.round(v / 100) * 100), w + 6, y(v));
  }
  players.forEach((p, n) => {
    ctx.strokeStyle = colors[n]; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.beginPath();
    p.curve.forEach((v, i) => { const x = 12 + (i / Math.max(1, p.curve.length - 1, (total ?? 0) - 1)) * (w - 24); i ? ctx.lineTo(x, y(v)) : ctx.moveTo(x, y(v)); });
    ctx.stroke();
  });
}
