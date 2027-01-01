/** The browser-only version: the match engine runs on this page instead of on a server, and bots take the other seats. Same exports as public/js/net.js. */
import { INSTRUMENTS, RULES } from '../engine/instruments.js';
import { Arena } from '../engine/arena.js';
import { Market, STEP_MS } from '../engine/market.js';
import { Store, UserError } from '../engine/store.js';
import { makeFriends } from './online.js';

export const LOCAL = true;
try { localStorage.setItem('dualtrading-version', 'tickduel'); } catch { /* storage is blocked */ } // the site opens the version you used last

const store = new Store(), market = new Market(), arena = new Arena({ store, market });
let handler = () => {}, watching = null, lobbyDirty = false;
// Copied, so the page and the engine never change each other's lists.
const send = (msg) => handler(structuredClone(msg));
const me = () => store.sessionUser();
const sendUser = () => send({ t: 'user', user: store.user(me()) });

arena.on('lobby', () => { lobbyDirty = true; });
arena.on('end', (id, msg) => { if (id === watching) { send(msg); watching = null; } });
arena.on('user', (id, msg) => {
  if (id !== me()) return friends.relay(id, msg);
  send(msg.t === 'result' && friends.isHost() && !msg.practice ? { ...msg, friends: true } : msg);
  if (['waiting', 'left', 'match', 'result'].includes(msg.t)) sendUser();
});

function sendLobby() {
  const lobby = arena.lobby();
  for (const m of lobby.live) m.watchers = m.id === watching ? 1 : 0;
  send({ t: 'lobby', ...lobby, online: 1, wins: store.recentWins() });
}
function hello() {
  const id = me();
  send({ t: 'hello', rules: RULES, instruments: INSTRUMENTS, candles: market.snapshot(), user: id ? store.user(id) : null, now: Date.now() });
  sendLobby();
  const current = id && arena.current(id);
  if (current) send(current);
}

// ---------- bots ----------
const NAMES = ['Bot_Ada', 'Bot_Bolt', 'Bot_Cobra', 'Bot_Dash', 'Bot_Echo', 'Bot_Flint', 'Bot_Gizmo', 'Bot_Hex', 'Bot_Iris', 'Bot_Jolt', 'Bot_Koda', 'Bot_Lynx', 'Bot_Moss', 'Bot_Nova', 'Bot_Onyx', 'Bot_Pixel', 'Bot_Quartz', 'Bot_Rook', 'Bot_Sable', 'Bot_Turbo', 'Bot_Umber', 'Bot_Vex', 'Bot_Widget', 'Bot_Zippy'];
const any = (list) => list[Math.floor(Math.random() * list.length)];
const between = (a, b) => a + Math.random() * (b - a);
let serial = 0;
function freeBot() {
  const busy = new Set([...arena.rooms.values(), ...arena.matches.values()].flatMap((g) => g.players.map((p) => p.name)));
  const name = any(NAMES.filter((n) => !busy.has(n)));
  return name && { id: -++serial, name, bot: true }; // never the id of a person, and never the same twice
}
function sit(room, now = Date.now()) {
  const bot = freeBot();
  if (!bot) return false;
  room.players.push(bot);
  room.nextBot = now + (room.players.some((p) => !p.bot) ? between(1500, 3500) : between(12_000, 45_000));
  if (room.start === 'now' && room.players.length === room.size) arena.begin(room, room.players, now);
  else arena.tellRoom(room);
  arena.emit('lobby');
  return true;
}
export const friends = makeFriends({ store, market, arena, send, sendUser, hello, addBot: sit });
const setup = () => ({ size: any([2, 2, 2, 4, 6]), minutes: any([5, 5, 10, 15, 30]), stake: any([10, 25, 50, 100, 100, 250, 500, 1000, 2500, 5000]) * 100, start: 'now', startsAt: null });
function openRoom(now) { const room = { id: crypto.randomUUID(), ...setup(), players: [] }; arena.rooms.set(room.id, room); sit(room, now); }

let nextRoom = 0;
function runBots(now) {
  for (const room of [...arena.rooms.values()]) {
    if (room.private) continue; // kept for the people who were invited
    const person = room.players.some((p) => !p.bot);
    room.nextBot ??= now + between(1500, 3500);
    if (person && room.startsAt === null) room.nextBot = Math.min(room.nextBot, now + 3500);
    if (room.players.length < room.size && (room.startsAt === null ? now >= room.nextBot : room.startsAt - now < 8000 && person)) sit(room, now);
  }
  const waiting = [...arena.rooms.values()].filter((r) => r.players.every((p) => p.bot)).length;
  if (waiting < 4 && arena.matches.size < 6 && now >= nextRoom) { openRoom(now); nextRoom = now + between(4000, 15_000); }
}
for (let i = 0; i < 3; i++) openRoom(Date.now());
for (let i = 0; i < 2; i++) { const cfg = setup(); arena.begin(cfg, Array.from({ length: cfg.size }, freeBot).filter((b, n, all) => b && all.findIndex((x) => x.name === b.name) === n), Date.now()); }

// ---------- clock ----------
let at = Date.now(), n = 0;
function tick() {
  if (friends.remote) return; // another page runs the match, so its prices count
  const now = Date.now();
  let steps = Math.floor((now - at) / STEP_MS);
  // Browsers slow down pages in the background. Catch the market up first, then start the page again from where it is now.
  const behind = steps > 20;
  if (steps > 720 * 20) { at = now - 720 * 5000; steps = 720 * 20; }
  for (; steps > 0; steps--) { at += STEP_MS; market.step(at); if (!behind) { const px = { t: 'px', at, p: market.prices, v: market.volumes }; send(px); friends.cast(px); } }
  if (behind) { hello(); friends.resync(); }
  runBots(now);
  arena.tick(now);
  const match = watching && arena.matches.get(watching);
  if (match) send(arena.watchState(match, now));
  if (lobbyDirty || (++n % 8 === 0 && arena.matches.size)) { lobbyDirty = false; sendLobby(); }
}

// ---------- what the page calls ----------
let started = false;
export function connect(onMessage) {
  handler = onMessage ?? handler;
  setTimeout(() => { hello(); if (!started) { started = true; setInterval(tick, STEP_MS); friends.resume(); } });
}
export function reconnect() { connect(); }

const actions = {
  join: (id, m) => arena.join(store.user(id), m.cfg), leave: (id) => { arena.leave(id); friends.end(); }, practice: (id, m) => arena.practice(store.user(id), m.minutes),
  order: (id, m) => arena.order(id, m), close: (id, m) => arena.flatten(id, String(m.symbol)), emote: (id, m) => arena.emote(id, m.emoji),
};
export function say(m) {
  setTimeout(() => {
    try {
      if (friends.remote) return friends.say(m);
      if (m.t === 'unwatch') watching = null;
      else if (m.t === 'watch') { const start = arena.watchStart(String(m.id)); watching = start ? String(m.id) : null; send(start ?? { t: 'watchGone', id: m.id }); } else if (!me()) throw new UserError('Pick a name first');
      else actions[m.t]?.(me(), m);
    } catch (e) { if (e instanceof UserError) send({ t: 'error', error: e.message }); else throw e; }
  });
  return true;
}

const routes = {
  register: (id, b) => ({ user: store.user(store.register(b.name)) }),
  leaderboard: () => ({ rows: store.leaderboard() }), history: () => ({ rows: store.history() }),
  chart: () => ({ data: null }), // the chart's own settings are already kept in this browser
  topup: (id) => { store.topUp(id); return { user: store.user(id) }; },
  limits: (id, b) => { store.setLimits(id, { maxStake: b.maxStake ?? null, lossLimit: b.lossLimit ?? null }); return { user: store.user(id) }; },
  exclude: (id, b) => { store.exclude(id, b.days); if (arena.seat.get(id)?.room) arena.leave(id); return { user: store.user(id) }; },
};
export async function api(path, body = {}) { return structuredClone(routes[path](me(), body)); }
