/** Matches between real people without a game server. The page of whoever sends the invite runs the match; the others connect straight to it (WebRTC, introduced to each other by the free PeerJS service). */
import { RULES, INSTRUMENTS } from '../engine/instruments.js';
import { UserError } from '../engine/store.js';

const PREFIX = 'tickduel-', SAVED = 'tickduel-friend', ME = 1;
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

export function makeFriends({ store, market, arena, send, sendUser, hello, addBot }) {
  let host = null, guest = null;

  // ---------- the page that sent the invite ----------
  async function invite({ size, minutes, stake }) {
    const cfg = { size, minutes, stake };
    if (!validCfg(cfg)) throw new UserError('Pick a match type');
    if (arena.seat.has(ME) || host || guest) throw new UserError('You already have a seat in a match');
    const h = (host = { code: newCode(), cfg, guests: new Map(), serial: 1000, roomId: null });
    try {
      h.peer = await openPeer(PREFIX + h.code);
      if (host !== h) { h.peer.destroy(); return; }
      seat(store.user(ME));
    } catch (e) { if (host === h) { host = null; h.peer?.destroy(); } throw e; }
    h.peer.on('disconnected', () => setTimeout(() => { if (host === h && !h.peer.destroyed) h.peer.reconnect(); }, 2000));
    h.peer.on('connection', meet);
  }
  function seat(player) {
    let room = arena.rooms.get(host.roomId);
    if (!room) {
      room = { id: crypto.randomUUID(), ...host.cfg, start: 'now', startsAt: null, private: true, players: [] };
      arena.rooms.set(room.id, room);
      host.roomId = room.id;
    }
    try { arena.join({ id: player.id, name: player.name }, { roomId: room.id }); } catch (e) { if (!room.players.length) arena.rooms.delete(room.id); throw e; }
  }
  const sync = (g) => {
    post(g.conn, { t: 'sync', candles: market.snapshot(), now: Date.now() });
    const current = arena.current(g.id);
    if (current) post(g.conn, current);
  };
  const playing = () => [...arena.matches.values()].some((m) => m.players.some((p) => p.id === ME) && !m.practice);

  function meet(conn) {
    const h = host;
    let g = null, budget = 20;
    const refill = setInterval(() => { budget = Math.min(20, budget + 10); }, 1000);
    const late = setTimeout(() => { if (!g) conn.close(); }, 180_000); // an open invite window, then nothing
    conn.on('data', (raw) => {
      if (host !== h || budget-- <= 0) return;
      const m = parse(raw, 2048);
      if (!m) return;
      try {
        if (g) return fromGuest(g, m);
        if (m.t === 'ask') return post(conn, { t: 'info', from: store.user(ME).name, cfg: h.cfg, full: playing() || h.guests.size >= h.cfg.size - 1 });
        if (m.t === 'back') { g = h.guests.get(String(m.token)) ?? null; if (!g) return post(conn, { t: 'no', error: 'That match is over.' }); } else if (m.t === 'sit') {
          if (!NAME.test(m.name) || m.name in {} || !/^[\w-]{20,60}$/.test(m.token)) return post(conn, { t: 'no', error: 'Pick another name.' });
          if (playing() || h.guests.size >= h.cfg.size - 1 || h.guests.has(m.token)) return post(conn, { t: 'no', error: 'That match is full.' });
          const taken = new Set([store.user(ME).name, ...[...h.guests.values()].map((x) => x.name)].map((n) => n.toLowerCase()));
          let name = m.name;
          for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${m.name.slice(0, 13)}_${n}`;
          g = { id: ++h.serial, name, token: m.token };
          h.guests.set(m.token, g);
        } else return;
        if (g.conn !== conn) { const old = g.conn; g.conn = conn; old?.close(); }
        clearTimeout(g.away);
        post(conn, { t: 'sync', candles: market.snapshot(), now: Date.now() });
        if (m.t === 'sit') seat(g); else { const current = arena.current(g.id); if (current) post(conn, current); }
      } catch (e) { if (e instanceof UserError) post(conn, { t: 'error', error: e.message }); else console.error(e); }
    });
    conn.on('close', () => {
      clearInterval(refill); clearTimeout(late);
      if (!g || g.conn !== conn || host !== h) return;
      g.conn = null;
      g.away = setTimeout(() => { if (host === h && !g.conn && !arena.seat.get(g.id)?.match) drop(g); }, GIVE_UP_MS);
    });
    conn.on('error', () => conn.close());
  }
  function fromGuest(g, m) {
    if (m.t === 'order') arena.order(g.id, m);
    else if (m.t === 'close') arena.flatten(g.id, String(m.symbol));
    else if (m.t === 'emote') arena.emote(g.id, m.emoji);
    else if (m.t === 'again') { if (!arena.seat.has(g.id)) { seat(g); if (!arena.seat.has(ME)) send({ t: 'error', error: `${g.name} wants to play again` }); } } else if (m.t === 'leave' && !arena.seat.get(g.id)?.match) drop(g);
  }
  function drop(g) {
    if (arena.seat.get(g.id)?.room) arena.leave(g.id);
    host?.guests.delete(g.token);
    clearTimeout(g.away);
    const { conn } = g;
    setTimeout(() => conn?.close(), 500); // lets the last message arrive
  }

  // ---------- the page that opened the invite ----------
  /** Everything a guest's page may be told by the page that runs the match. */
  const fromHost = {
    sync: (m) => send({ t: 'hello', rules: RULES, instruments: INSTRUMENTS, candles: m.candles, user: store.user(ME), now: m.now }),
    px: send, go: send, state: send, fill: send, emote: send, error: send,
    waiting: (m) => { hold(); send(m); sendUser(); },
    match: (m) => { if (m.stake !== guest.cfg.stake || m.minutes !== guest.cfg.minutes) return; hold(); guest.match = m.id; send(m); sendUser(); },
    left: (m) => { finish(); hello(); send({ t: 'left', reason: String(m.reason ?? 'Seat given up. Your stake is back in your balance.') }); },
    no: (m) => { finish(); hello(); send({ t: 'error', error: String(m.error) }); },
    result: (m) => {
      const mine = m.players[m.you], { stake, minutes, size } = guest.cfg, own = store.user(ME).name;
      const payout = Number.isInteger(mine.payout) ? Math.min(stake * size, Math.max(0, mine.payout)) : 0;
      if (guest.match) store.settleMatch({ id: guest.match, ended: Date.now(), stake, minutes, refunded: !!m.refunded }, m.players.map((p, i) => (i === m.you
        ? { ...p, id: ME, name: own, payout }
        : { ...p, id: -1, name: !NAME.test(p.name) || p.name in {} ? 'Friend' : p.name === own ? `${own.slice(0, 13)}_2` : p.name })));
      guest.match = null;
      send({ ...m, friends: true });
      sendUser();
    },
  };
  function hold() { if (!store.user(ME).held) store.hold(ME, guest.cfg.stake); }

  /** Connects and asks what the match is. Nothing is staked yet. */
  async function look(code) {
    if (!/^[a-z0-9]{6,20}$/.test(code)) throw new UserError("That invite link isn't complete.");
    if (arena.seat.has(ME) || host || guest) throw new UserError('Leave the match you are in first.');
    const line = await dial(code);
    post(line.conn, { t: 'ask' });
    let info;
    try { info = await line.next('info'); } catch (e) { line.peer.destroy(); throw e; }
    if (!validCfg(info.cfg)) { line.peer.destroy(); throw new UserError("That invite isn't valid."); }
    return { from: NAME.test(info.from) ? info.from : 'A friend', ...info.cfg, full: !!info.full, close: () => { if (guest?.line !== line) line.peer.destroy(); }, accept: () => accept(code, info.cfg, line) };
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
    if (arena.seat.has(ME) || host || guest) throw new UserError('Leave the match you are in first.');
    if (!line.conn.open) throw new UserError('The connection closed. Open the invite link again.');
    store.hold(ME, cfg.stake);
    guest = { code, cfg, token: crypto.randomUUID(), line, match: null };
    sessionStorage.setItem(SAVED, JSON.stringify({ code, cfg, token: guest.token }));
    follow(line);
    post(line.conn, { t: 'sit', name: store.user(ME).name, token: guest.token });
  }
  function follow(line) {
    const g = guest;
    g.line = line; g.lost = 0;
    line.on = (m) => {
      if (guest !== g || g.line !== line || !Object.hasOwn(fromHost, m.t)) return;
      try { fromHost[m.t](m); } catch (e) { if (e instanceof UserError) send({ t: 'error', error: e.message }); else console.error(e); }
    };
    line.conn.on('close', () => { if (guest === g && g.line === line) lost(g); });
  }
  async function lost(g) {
    if (g.lost) return;
    g.lost = Date.now();
    send({ t: 'offline' });
    while (guest === g && Date.now() - g.lost < GIVE_UP_MS) {
      g.line?.peer.destroy();
      try {
        const line = await dial(g.code);
        if (guest !== g) { line.peer.destroy(); return; }
        follow(line);
        post(line.conn, { t: 'back', token: g.token });
        return;
      } catch { await new Promise((r) => setTimeout(r, 2000)); }
    }
    if (guest !== g) return;
    finish();
    hello();
    send({ t: 'error', error: 'Lost the connection to your friend, so the match is off. Your stake is back.' });
  }
  /** Stops following the other page. A stake that was never settled comes back. */
  function finish() {
    const g = guest;
    guest = null;
    sessionStorage.removeItem(SAVED);
    store.release(ME);
    setTimeout(() => g?.line?.peer.destroy(), 500);
  }
  return {
    invite, look,
    get remote() { return !!guest; },
    get link() { return host ? `${location.origin}${location.pathname}#/join/${host.code}` : null; },
    get canFill() { return !!host && host.cfg.size > 2 && host.guests.size > 0; },
    /** Empty seats go to bots, so three friends can still play a match for four. */
    fill() { const room = arena.rooms.get(host?.roomId); while (room && arena.rooms.has(room.id) && addBot(room)); },
    /** After a reload the page goes back to the match it was in. */
    resume() {
      setInterval(() => { if (guest && !guest.lost && Date.now() - guest.line.last > QUIET_MS) lost(guest); }, 1000);
      addEventListener('beforeunload', (e) => { if (host?.guests.size && playing()) e.preventDefault(); }); // closing this page ends the match for everyone
      let s = null;
      try { s = JSON.parse(sessionStorage.getItem(SAVED)); } catch { /* nothing to go back to */ }
      if (!s || !validCfg(s.cfg) || !store.user(ME)) return;
      guest = { code: String(s.code), cfg: s.cfg, token: s.token, line: null, match: null, lost: 0 };
      lost(guest);
    },
    again() { try { if (guest) post(guest.line?.conn, { t: 'again' }); else if (host) {
      seat(store.user(ME));
      for (const g of host.guests.values()) if (!arena.seat.has(g.id)) post(g.conn, { t: 'error', error: `${store.user(ME).name} wants to play again` });
    } else throw new UserError('Your friend has left. Invite them again to play.'); } catch (e) { send({ t: 'error', error: e.message }); } },
    /** Leaves the whole thing: closes the invite, or stops following someone else's. */
    end() {
      if (guest) { post(guest.line?.conn, { t: 'leave' }); finish(); hello(); }
      if (!host) return;
      const h = host;
      for (const g of [...h.guests.values()]) {
        if (arena.seat.get(g.id)?.room) arena.leave(g.id);
        post(g.conn, { t: 'left', reason: 'Your friend closed the match. Any stake you had in it is back.' });
      }
      host = null;
      setTimeout(() => h.peer?.destroy(), 800);
    },
    /** What this page does with its own buttons while it follows another page. */
    say(m) { if (['order', 'close', 'emote', 'leave'].includes(m.t)) post(guest.line?.conn, m); else if (m.t === 'watch') send({ t: 'watchGone', id: m.id }); else if (m.t !== 'unwatch') send({ t: 'error', error: 'You already have a seat in a match' }); },
    /** A message from the engine for one of the guests. */
    relay(id, msg) { if (host) for (const g of host.guests.values()) if (g.id === id) post(g.conn, msg); },
    cast(msg) { if (host) for (const g of host.guests.values()) post(g.conn, msg); },
    resync() { if (host) for (const g of host.guests.values()) sync(g); },
    isHost: () => !!host,
  };
}
