/** Matches between real people without a game server. The page of whoever sends the invite runs the match; the others connect straight to it (WebRTC, introduced to each other by the free PeerJS service). */
import { RULES, INSTRUMENTS } from '../engine/instruments.js';
import { UserError } from '../engine/store.js';

const PREFIX = 'tickduel-', SAVED = 'tickduel-friends', ME = 1;
const QUIET_MS = 8000, GIVE_UP_MS = 45_000; // how long without news before trying again, and before stopping
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
const NAME = /^[A-Za-z0-9_]{3,16}$/;
const newCode = () => [...crypto.getRandomValues(new Uint8Array(12))].map((n) => LETTERS[n % LETTERS.length]).join('');
const validCfg = (c) => c && RULES.sizes.includes(c.size) && RULES.minutes.includes(c.minutes) && Number.isInteger(c.stake) && c.stake % 100 === 0 && c.stake >= RULES.minStake && c.stake <= RULES.maxStake;

let library;
const loadPeer = () => (library ??= globalThis.Peer ? Promise.resolve(globalThis.Peer) : new Promise((ok, no) => {
  const s = document.createElement('script');
  s.src = new URL('../vendor/peerjs.min.js', import.meta.url).href;
  s.onload = () => ok(globalThis.Peer);
  s.onerror = () => { library = null; s.remove(); no(new UserError("Couldn't load the connection software. Check your internet and try again.")); };
  document.head.append(s);
}));
const post = (conn, msg) => { if (conn?.open) conn.send(JSON.stringify(msg)); };
const parse = (raw, max) => { try { const m = typeof raw === 'string' && raw.length <= max ? JSON.parse(raw) : null; return m && typeof m === 'object' ? m : null; } catch { return null; } };
const WHY = { 'peer-unavailable': "That invite isn't open any more. Ask your friend for a new link.", 'browser-incompatible': "This browser can't connect to other players." };
const reason = (e) => new UserError(WHY[e?.type] ?? "Couldn't connect. Check your internet and try again.");

/** Opens our own end, under a name others can find or a random one. */
async function openPeer(id) {
  const Peer = await loadPeer();
  const peer = id ? new Peer(id) : new Peer();
  await new Promise((ok, no) => {
    const stop = setTimeout(() => no(reason()), 15_000);
    peer.once('open', () => { clearTimeout(stop); ok(); });
    peer.once('error', (e) => { clearTimeout(stop); no(reason(e)); });
  }).catch((e) => { peer.destroy(); throw e; });
  peer.on('error', () => {}); // later problems show up as a closed connection
  return peer;
}

export function makeFriends({ store, market, arena, send, sendUser, addBot }) {
  const hosts = new Map(), visits = new Map(); // code -> an invite of ours, code -> a friend's match we are in
  let serial = 1000; // ids for guests, far away from our own
  const seatIn = (id, code) => arena.mine(id).find((g) => g.group === code);
  const playing = (h) => [...arena.matches.values()].some((m) => m.group === h.code);
  const inRoom = (id) => arena.mine(id).find((g) => arena.rooms.has(g.id));
  const full = (h) => playing(h) || h.guests.size >= h.cfg.size - 1;
  const checkSeats = () => { if (arena.mine(ME).length + visits.size >= RULES.maxSeats) throw new UserError(`You can be in ${RULES.maxSeats} games at once. Finish or leave one first.`); };

  // ---------- the page that sent the invite ----------
  async function invite({ size, minutes, stake }) {
    const cfg = { size, minutes, stake };
    if (!validCfg(cfg)) throw new UserError('Pick a match type');
    checkSeats();
    const h = { code: newCode(), cfg, guests: new Map(), roomId: null, matchId: null };
    h.peer = await openPeer(PREFIX + h.code);
    hosts.set(h.code, h);
    try { seat(h, store.user(ME)); } catch (e) { hosts.delete(h.code); h.peer.destroy(); throw e; }
    h.peer.on('disconnected', () => setTimeout(() => { if (hosts.has(h.code) && !h.peer.destroyed) h.peer.reconnect(); }, 2000));
    h.peer.on('connection', (conn) => meet(h, conn));
  }
  function seat(h, player) {
    let room = arena.rooms.get(h.roomId);
    if (!room) {
      room = { id: crypto.randomUUID(), ...h.cfg, start: 'now', startsAt: null, private: true, group: h.code, players: [] };
      arena.rooms.set(room.id, room);
      h.roomId = room.id;
    }
    try { arena.join({ id: player.id, name: player.name }, { roomId: room.id }); } catch (e) { if (!room.players.length) arena.rooms.delete(room.id); throw e; }
  }
  function sync(g) {
    post(g.conn, { t: 'sync', candles: market.snapshot(), now: Date.now() });
    post(g.conn, arena.current(g.id));
  }

  function meet(h, conn) {
    let g = null, budget = 20;
    const open = () => hosts.get(h.code) === h;
    const refill = setInterval(() => { budget = Math.min(20, budget + 10); }, 1000);
    const late = setTimeout(() => { if (!g) conn.close(); }, 180_000); // an open invite window, then nothing
    conn.on('data', (raw) => {
      if (!open() || budget-- <= 0) return;
      const m = parse(raw, 2048);
      if (!m) return;
      try {
        if (g) return fromGuest(h, g, m);
        if (m.t === 'ask') return post(conn, { t: 'info', from: store.user(ME).name, cfg: h.cfg, full: full(h) });
        if (m.t === 'back') { g = h.guests.get(String(m.token)) ?? null; if (!g) return post(conn, { t: 'no', error: 'That match is over.' }); } else if (m.t === 'sit') {
          if (!NAME.test(m.name) || m.name in {} || !/^[\w-]{20,60}$/.test(m.token)) return post(conn, { t: 'no', error: 'Pick another name.' });
          if (full(h) || h.guests.has(m.token)) return post(conn, { t: 'no', error: 'That match is full.' });
          const taken = new Set([store.user(ME).name, ...[...h.guests.values()].map((x) => x.name)].map((n) => n.toLowerCase()));
          let name = m.name;
          for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${m.name.slice(0, 13)}_${n}`;
          g = { id: ++serial, name, token: m.token, result: null };
          h.guests.set(m.token, g);
        } else return;
        if (g.conn !== conn) { const old = g.conn; g.conn = conn; old?.close(); }
        clearTimeout(g.away);
        sync(g);
        if (m.t === 'sit') seat(h, g); else if (g.result && !arena.mine(g.id).length) post(conn, g.result); // it ended while they were away
      } catch (e) { if (e instanceof UserError) post(conn, { t: 'error', error: e.message }); else console.error(e); }
    });
    conn.on('close', () => {
      clearInterval(refill); clearTimeout(late);
      if (!g || g.conn !== conn || !open()) return;
      g.conn = null;
      g.away = setTimeout(() => { if (open() && !g.conn && !playing(h)) drop(h, g); }, GIVE_UP_MS);
    });
    conn.on('error', () => conn.close());
  }
  function fromGuest(h, g, m) {
    if (m.t === 'order') arena.order(g.id, m);
    else if (m.t === 'close') arena.flatten(g.id, m.id, String(m.symbol));
    else if (m.t === 'emote') arena.emote(g.id, m.id, m.emoji);
    else if (m.t === 'again') {
      if (arena.mine(g.id).length) return;
      seat(h, g);
      if (!seatIn(ME, h.code)) send({ t: 'error', error: `${g.name} wants to play again` });
    } else if (m.t === 'leave' && !(playing(h) && seatIn(g.id, h.code))) drop(h, g);
  }
  function drop(h, g) {
    const room = inRoom(g.id);
    if (room) arena.leave(g.id, room.id);
    h.guests.delete(g.token);
    clearTimeout(g.away);
    const { conn } = g;
    setTimeout(() => conn?.close(), 500); // lets the last message arrive
  }
  function endInvite(h) {
    if (seatIn(ME, h.code)) return; // still playing: an old result was closed
    for (const g of [...h.guests.values()]) {
      const room = inRoom(g.id);
      if (room) arena.leave(g.id, room.id);
      else post(g.conn, { t: 'left', reason: 'Your friend closed the match.' });
    }
    hosts.delete(h.code);
    setTimeout(() => h.peer.destroy(), 800);
  }

  // ---------- the page that opened the invite ----------
  const save = () => sessionStorage.setItem(SAVED, JSON.stringify([...visits.values()].map(({ code, cfg, token, match }) => ({ code, cfg, token, match }))));
  function hold(v) { if (!v.held) { store.hold(ME, v.cfg.stake); v.held = true; } }
  const ours = (v, m) => m.id === v.match && send(m);

  /** Everything a guest's page may be told by the page that runs the match. */
  const fromHost = {
    sync: (v, m) => send({ t: 'feed', feed: v.code, candles: m.candles, now: m.now }),
    px: (v, m) => send({ ...m, feed: v.code }),
    go: ours, state: ours, fill: ours, emote: ours, error: (v, m) => send({ t: 'error', error: String(m.error) }),
    seats: (v, m) => { for (const room of m.rooms) fromHost.waiting(v, { t: 'waiting', room }); for (const x of m.matches) fromHost.match(v, { ...x, resumed: true }); },
    waiting: (v, m) => { hold(v); v.room = m.room.id; send({ t: 'waiting', room: { ...m.room, feed: v.code } }); sendUser(); },
    match: (v, m) => {
      if (m.stake !== v.cfg.stake || m.minutes !== v.cfg.minutes) return;
      hold(v);
      send({ ...m, from: v.room, feed: v.code });
      v.match = m.id; v.room = null;
      save(); sendUser();
    },
    left: (v, m) => finish(v, m.reason),
    no: (v, m) => finish(v, String(m.error)),
    result: (v, m) => {
      if (m.id !== v.match) return;
      const mine = m.players[m.you], { stake, minutes, size } = v.cfg, own = store.user(ME).name;
      const payout = Number.isInteger(mine.payout) ? Math.min(stake * size, Math.max(0, mine.payout)) : 0;
      hold(v); // the page may have been reloaded, which gave the stake back
      store.settleMatch({ id: m.id, ended: Date.now(), stake, minutes, refunded: !!m.refunded }, m.players.map((p, i) => (i === m.you
        ? { ...p, id: ME, name: own, payout }
        : { ...p, id: -1, name: !NAME.test(p.name) || p.name in {} ? 'Friend' : p.name === own ? `${own.slice(0, 13)}_2` : p.name })));
      v.match = null; v.held = false;
      save();
      send({ ...m, friends: v.code });
      sendUser();
    },
  };

  /** Connects and asks what the match is. Nothing is staked yet. */
  async function look(code) {
    if (!/^[a-z0-9]{6,20}$/.test(code)) throw new UserError("That invite link isn't complete.");
    if (hosts.has(code)) throw new UserError('This is your own invite. Send the link to a friend.');
    if (visits.has(code)) throw new UserError('You already joined this match.');
    const line = await dial(code);
    post(line.conn, { t: 'ask' });
    let info;
    try { info = await line.next('info'); } catch (e) { line.peer.destroy(); throw e; }
    if (!validCfg(info.cfg)) { line.peer.destroy(); throw new UserError("That invite isn't valid."); }
    return { from: NAME.test(info.from) ? info.from : 'A friend', ...info.cfg, full: !!info.full, close: () => { if (visits.get(code)?.line !== line) line.peer.destroy(); }, accept: () => accept(code, info.cfg, line) };
  }
  async function dial(code) {
    const peer = await openPeer();
    const conn = peer.connect(PREFIX + code, { reliable: true });
    const line = { peer, conn, last: Date.now(), on: null };
    conn.on('data', (raw) => { const m = parse(raw, 3_000_000); if (m) { line.last = Date.now(); line.on?.(m); } });
    line.next = (t) => new Promise((ok, no) => { const stop = setTimeout(() => no(reason()), 15_000); line.on = (m) => { if (m.t === t) { clearTimeout(stop); line.on = null; ok(m); } }; });
    await new Promise((ok, no) => {
      const stop = setTimeout(() => no(new UserError("Couldn't connect to your friend. Some work and school networks block this. Try another network or a phone hotspot.")), 20_000);
      conn.once('open', () => { clearTimeout(stop); ok(); });
      peer.once('error', (e) => { clearTimeout(stop); no(reason(e)); });
    }).catch((e) => { peer.destroy(); throw e; });
    return line;
  }
  function accept(code, cfg, line) {
    checkSeats();
    if (!line.conn.open) throw new UserError('The connection closed. Open the invite link again.');
    const v = { code, cfg, token: crypto.randomUUID(), line, room: null, match: null, held: false, lost: 0 };
    hold(v);
    visits.set(code, v);
    save();
    follow(v, line);
    post(line.conn, { t: 'sit', name: store.user(ME).name, token: v.token });
  }
  function follow(v, line) {
    v.line = line; v.lost = 0;
    line.on = (m) => {
      if (visits.get(v.code) !== v || v.line !== line || !Object.hasOwn(fromHost, m.t)) return;
      try { fromHost[m.t](v, m); } catch (e) { if (e instanceof UserError) send({ t: 'error', error: e.message }); else console.error(e); }
    };
    line.conn.on('close', () => { if (visits.get(v.code) === v && v.line === line) lost(v); });
  }
  async function lost(v) {
    if (v.lost) return;
    v.lost = Date.now();
    const here = () => visits.get(v.code) === v;
    if (v.line) send({ t: 'offline' });
    while (here() && Date.now() - v.lost < GIVE_UP_MS) {
      v.line?.peer.destroy();
      try {
        const line = await dial(v.code);
        if (!here()) { line.peer.destroy(); return; }
        follow(v, line);
        post(line.conn, { t: 'back', token: v.token });
        return;
      } catch { await new Promise((r) => setTimeout(r, 2000)); }
    }
    if (here()) finish(v, 'Lost the connection to your friend, so the match is off. Your stake is back.');
  }
  /** Stops following the other page. A stake that was never settled comes back. */
  function finish(v, why) {
    visits.delete(v.code);
    save();
    if (v.held) { store.release(ME, v.cfg.stake); v.held = false; }
    send({ t: 'left', id: v.match ?? v.room, reason: why });
    sendUser();
    setTimeout(() => v.line?.peer.destroy(), 500);
  }

  const byRoom = (id) => [...hosts.values()].find((h) => h.roomId === id && arena.rooms.has(id));
  return {
    invite, look,
    isVisit: (roomId) => [...visits.values()].some((v) => v.room === roomId),
    link: (roomId) => { const h = byRoom(roomId); return h ? `${location.origin}${location.pathname}#/join/${h.code}` : null; },
    canFill: (roomId) => { const h = byRoom(roomId); return !!h && h.cfg.size > 2 && h.guests.size > 0; },
    /** Empty seats go to bots, so three friends can still play a match for four. */
    fill(roomId) { const room = arena.rooms.get(roomId); while (room && arena.rooms.has(room.id) && addBot(room)); },
    /** After a reload the page goes back to the friends' matches it was in. */
    resume() {
      setInterval(() => { for (const v of visits.values()) if (!v.lost && Date.now() - v.line.last > QUIET_MS) lost(v); }, 1000);
      addEventListener('beforeunload', (e) => { if ([...hosts.values()].some((h) => h.guests.size && playing(h))) e.preventDefault(); }); // closing this page ends the match for everyone
      let list = [];
      try { list = JSON.parse(sessionStorage.getItem(SAVED)) ?? []; } catch { /* nothing to go back to */ }
      if (!store.user(ME) || !Array.isArray(list)) return;
      for (const x of list) {
        if (!validCfg(x?.cfg)) continue;
        const v = { code: String(x.code), cfg: x.cfg, token: x.token, line: null, room: null, match: x.match ?? null, held: false, lost: 0 };
        visits.set(v.code, v);
        lost(v);
      }
    },
    again(code) {
      try {
        const h = hosts.get(code), v = visits.get(code);
        if (v) { post(v.line?.conn, { t: 'again' }); } else if (h) {
          if (seatIn(ME, code)) return;
          checkSeats();
          seat(h, store.user(ME));
          for (const g of h.guests.values()) if (!arena.mine(g.id).length) post(g.conn, { t: 'error', error: `${store.user(ME).name} wants to play again` });
        } else throw new UserError('Your friend has left. Invite them again to play.');
      } catch (e) { send({ t: 'error', error: e.message }); }
    },
    /** Leaves the whole thing: closes our invite, or stops visiting a friend's. */
    end(code) {
      const h = hosts.get(code), v = visits.get(code);
      if (h) endInvite(h);
      if (v && !v.match && !v.room) { post(v.line?.conn, { t: 'leave' }); visits.delete(code); save(); setTimeout(() => v.line?.peer.destroy(), 500); }
    },
    /** Passes a button press on to the page that runs that match. False if the match runs here. */
    say(m) {
      const v = [...visits.values()].find((x) => m.id && (x.match === m.id || x.room === m.id));
      if (!v || !['order', 'close', 'emote', 'leave'].includes(m.t)) return false;
      post(v.line?.conn, m);
      return true;
    },
    /** A message from the engine for one of the guests. */
    relay(id, msg) {
      for (const h of hosts.values()) for (const g of h.guests.values()) {
        if (g.id !== id) continue;
        if (msg.t === 'result') g.result = msg;
        post(g.conn, msg);
      }
    },
    /** Which invite one of our own matches came from. */
    codeOf(msg) {
      if (msg.t === 'match') { const h = hosts.get(arena.matches.get(msg.id)?.group); if (h) h.matchId = msg.id; }
      return msg.t === 'result' ? [...hosts.values()].find((h) => h.matchId === msg.id)?.code : undefined;
    },
    codeOfRoom: (id) => byRoom(id)?.code,
    cast(msg) { for (const h of hosts.values()) for (const g of h.guests.values()) post(g.conn, msg); },
    resync() { for (const h of hosts.values()) for (const g of h.guests.values()) sync(g); },
  };
}
