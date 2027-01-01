// Carries messages between two friends' pages. Home and phone networks often
// refuse direct connections between browsers, so both pages connect out to
// public message relays instead, which works like opening any website. Every
// message goes through each relay, so one of them can be down.
//
// Messages are encrypted with a key made from the invite code. The relays never
// see the code, so they can't read or fake anything.
const RELAYS = ["wss://broker.emqx.io:8084/mqtt", "wss://broker.hivemq.com:8884/mqtt"];

// One relay, spoken to in MQTT 3.1.1: join a topic, send to a topic. It
// connects again by itself until closed.
class Relay {
  constructor(url, topic, receive) {
    Object.assign(this, { url, topic, receive, up: false, closed: false, wait: 1000 });
    this.connect();
  }
  static text(words) { const bytes = new TextEncoder().encode(words); return [bytes.length >> 8, bytes.length & 255, ...bytes]; }
  static packet(type, body) {
    const size = [];
    let left = body.length;
    do { size.push((left % 128) | (left > 127 ? 128 : 0)); left = Math.floor(left / 128); } while (left);
    return new Uint8Array([type, ...size, ...body]);
  }
  connect() {
    if (this.closed) return;
    clearTimeout(this.retry);
    const socket = this.socket = new WebSocket(this.url, "mqtt");
    socket.binaryType = "arraybuffer";
    let waiting = new Uint8Array(0);
    const give = setTimeout(() => socket.close(), 10000);
    socket.onopen = () => socket.send(Relay.packet(0x10, [...Relay.text("MQTT"), 4, 2, 0, 200, ...Relay.text(`dt${crypto.randomUUID().replaceAll("-", "").slice(0, 20)}`)]));
    socket.onmessage = ({ data }) => {
      if (socket !== this.socket) return;
      this.heard = Date.now();
      const all = new Uint8Array(waiting.length + data.byteLength);
      all.set(waiting);
      all.set(new Uint8Array(data), waiting.length);
      let at = 0;
      for (;;) {
        let size = 0, step = 1, i = at + 1;
        while (i < all.length && all[i] & 128) { size += (all[i++] & 127) * step; step *= 128; }
        if (i >= all.length) break;
        size += all[i++] * step;
        if (i + size > all.length) break;
        const type = all[at] >> 4, body = all.subarray(i, i + size);
        if (type === 2) {
          if (body[1]) { socket.close(); return; }
          socket.send(Relay.packet(0x82, [0, 1, ...Relay.text(this.topic), 0]));
        } else if (type === 9) {
          clearTimeout(give);
          this.up = true;
          this.wait = 1000;
        } else if (type === 3) this.receive(body.slice(2 + (body[0] << 8) + body[1]));
        at = i + size;
      }
      waiting = all.slice(at);
    };
    socket.onclose = () => {
      clearTimeout(give);
      if (socket !== this.socket) return;
      this.up = false;
      this.retry = setTimeout(() => this.connect(), this.wait);
      this.wait = Math.min(8000, this.wait * 2);
    };
  }
  send(topic, bytes) { if (this.up && this.socket.readyState === 1) this.socket.send(Relay.packet(0x30, [...Relay.text(topic), ...bytes])); }
  // Makes sure the line is alive, for a page that was asleep.
  check() {
    if (this.closed) return;
    if (!this.up) { if (this.socket.readyState > 1) this.connect(); return; }
    const asked = Date.now(), { socket } = this;
    if (socket.readyState === 1) socket.send(Relay.packet(0xc0, []));
    setTimeout(() => {
      if (this.closed || socket !== this.socket || this.heard >= asked) return;
      this.socket = null; // a dead line can take minutes to close by itself
      socket.close();
      this.up = false;
      this.connect();
    }, 5000);
  }
  close() {
    this.closed = true;
    clearTimeout(this.retry);
    this.socket?.close();
  }
}

// An invite's line. hear(message, from) gets each message once. Messages are
// repeated until the other page says it has them, except ones sent with quick.
class Line {
  static async open(code, host, hear) {
    const digest = async (words) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(words)));
    const key = await crypto.subtle.importKey("raw", await digest(`dualtrading key ${code}`), "AES-GCM", false, ["encrypt", "decrypt"]);
    const room = [...(await digest(`dualtrading room ${code}`)).slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("");
    return new Line(key, `dualtrading/${room}/`, host, hear);
  }
  constructor(key, room, host, hear) {
    Object.assign(this, { key, hear, me: crypto.randomUUID().slice(0, 13), count: 0, unheard: new Map(), seen: new Set(), last: {} });
    this.out = room + (host ? "guest" : "host");
    this.relays = RELAYS.map((url) => new Relay(url, room + (host ? "host" : "guest"), (bytes) => this.receive(bytes)));
    this.stopper = new AbortController();
    this.timer = setInterval(() => this.repeat(), 1000);
    this.keep = setInterval(() => this.check(), 45000);
    const awake = () => { if (!document.hidden) this.check(); };
    document.addEventListener("visibilitychange", awake, { signal: this.stopper.signal });
    addEventListener("online", awake, { signal: this.stopper.signal });
  }
  get up() { return this.relays.some((relay) => relay.up); }
  check() { for (const relay of this.relays) relay.check(); }
  async seal(message) {
    const nonce = crypto.getRandomValues(new Uint8Array(12));
    const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce, additionalData: new TextEncoder().encode(this.out) }, this.key, new TextEncoder().encode(JSON.stringify(message)));
    return new Uint8Array([...nonce, ...new Uint8Array(sealed)]);
  }
  post(bytes) { for (const relay of this.relays) relay.send(this.out, bytes); }
  async send(message, to, { quick = false } = {}) {
    const n = ++this.count;
    const bytes = await this.seal({ ...message, n, to, from: this.me, quick });
    if (!quick) this.unheard.set(n, { bytes, tries: 0 });
    this.post(bytes);
  }
  repeat() {
    for (const [n, item] of this.unheard) {
      if (++item.tries > 90) this.unheard.delete(n);
      else if (item.tries < 8 || item.tries % 3 === 0) this.post(item.bytes);
    }
  }
  async receive(bytes) {
    if (bytes.length < 30 || bytes.length > 1000) return;
    let message;
    try {
      const mine = this.out.endsWith("guest") ? this.out.replace(/guest$/, "host") : this.out.replace(/host$/, "guest");
      const open = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12), additionalData: new TextEncoder().encode(mine) }, this.key, bytes.slice(12));
      message = JSON.parse(new TextDecoder().decode(open));
    } catch { return; } // not from someone with the invite
    const { from, to, n } = message ?? {};
    if (this.ended || typeof from !== "string" || !Number.isInteger(n) || (to && to !== this.me)) return;
    this.last[from] = Date.now();
    if (message.t === "got") { this.unheard.delete(message.v); return; }
    if (!message.quick) this.send({ t: "got", v: n }, from, { quick: true });
    const id = `${from} ${n}`;
    if (this.seen.has(id)) return;
    this.seen.add(id);
    this.hear(message, from);
  }
  // A goodbye made ahead of time, because a closing page has no time to encrypt.
  async prepare(message, to) { this.goodbye = await this.seal({ ...message, n: ++this.count, to, from: this.me, quick: true }); }
  sayGoodbye() { if (this.goodbye) this.post(this.goodbye); }
  // Closes once the last messages have had time to arrive.
  close() {
    this.ended = true;
    clearInterval(this.keep);
    this.stopper.abort();
    setTimeout(() => { clearInterval(this.timer); for (const relay of this.relays) relay.close(); }, 4000);
  }
}
