// Turns the site's sound on and off, and holds the choir and drum heard at the
// entrance. The other themes' music and every effect are in music.js. All of it
// is our own, made in code: there are no audio files.
const Sound = {
  KEY: "dualtrading-sound",
  data: { music: true, effects: true, inMatch: true, volume: 0.7 },
  ctx: null,

  load() {
    try {
      const saved = JSON.parse(localStorage.getItem(this.KEY));
      for (const key of ["music", "effects", "inMatch"]) if (typeof saved?.[key] === "boolean") this.data[key] = saved[key];
      if (Number.isFinite(saved?.volume)) this.data.volume = Math.min(1, Math.max(0, saved.volume));
    } catch { /* use the defaults */ }
  },
  save() {
    try { localStorage.setItem(this.KEY, JSON.stringify(this.data)); } catch { /* storage is blocked */ }
    this.master?.gain.setTargetAtTime(this.data.volume, this.ctx.currentTime, 0.1);
  },

  // Browsers only allow sound after a click or key press, so call this from one.
  wake() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return false;
    if (!this.ctx) {
      this.ctx = new Context();
      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.value = -8;
      limiter.ratio.value = 8;
      this.master = this.ctx.createGain();
      this.master.gain.value = this.data.volume;
      this.master.connect(limiter).connect(this.ctx.destination);
      this.hall = new Hall(this.ctx, this.master);
      document.addEventListener("visibilitychange", () => (document.hidden ? this.ctx.suspend() : this.ctx.resume()));
    }
    this.ctx.resume();
    return true;
  },

  // ---------- Music ----------

  // The entrance: a drum, then the theme's music rising out of it.
  enter() {
    if (!this.data.music || this.playing || !this.wake()) return;
    const now = this.ctx.currentTime + 0.03;
    drum(this.hall, now, 1);
    drum(this.hall, now + 1.5, 0.5);
    drum(this.hall, now + 1.85, 0.75);
    this.startMusic(now + (Look.data.theme === "ink" ? 0.1 : 2.1));
  },
  // Plays a theme's music until stopMusic(). During a match it is quieter.
  startMusic(at = 0, { theme = Look.data.theme, quiet = false } = {}) {
    if (this.playing || !this.data.music || !this.wake()) return;
    const score = SCORES[theme];
    this.playing = { theme, quiet };
    const band = this.band = new Band(this.ctx, this.hall, score.level * (quiet ? score.match : 1), score.echo);
    band.dry.gain.value = score.dry;
    band.dry.connect(this.master);
    let next = Math.max(at, this.ctx.currentTime + 0.05), bar = 0;
    const plan = () => {
      // Write a few seconds ahead, so the music never stutters. After a pause,
      // carry on from now rather than rushing to catch up.
      if (next < this.ctx.currentTime) next = this.ctx.currentTime + 0.05;
      while (next < this.ctx.currentTime + 4) {
        score.play(band, next, bar++);
        next += score.beat * score.beats;
      }
    };
    plan();
    this.timer = setInterval(plan, 1000);
  },
  stopMusic(seconds = 1.5) {
    if (!this.playing) return;
    this.playing = null;
    clearInterval(this.timer);
    this.band.end(seconds);
  },
  // Changes to another theme's music, if music is playing.
  follow(theme) {
    if (!this.playing || this.playing.theme === theme) return;
    const { quiet } = this.playing;
    this.stopMusic(0.8);
    this.startMusic(this.ctx.currentTime + 0.4, { theme, quiet });
  },

  // ---------- Effects ----------

  coin(strength = 1) {
    if (!this.data.effects || !this.wake()) return;
    const now = this.ctx.currentTime;
    const base = 2100 + Math.random() * 900;
    for (const [ratio, level] of [[1, 0.1], [1.53, 0.06], [2.31, 0.04]]) {
      const tone = this.ctx.createOscillator(), gain = this.ctx.createGain();
      tone.frequency.value = base * ratio;
      gain.gain.setValueAtTime(level * strength, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22 + Math.random() * 0.15);
      tone.connect(gain).connect(this.master);
      tone.start(now);
      tone.stop(now + 0.4);
    }
  },
  // name is point, choose, trade, win or lose. side is 1 to buy, -1 to sell.
  play(name, side = 1, theme = Look.data.theme) {
    // Pointing isn't a click, so it can't be what wakes the sound up.
    if (!this.data.effects || (name === "point" && this.ctx?.state !== "running") || !this.wake()) return;
    if (!this.kit) {
      this.kit = new Band(this.ctx, this.hall, 1, 0.3);
      this.kit.dry.connect(this.master);
    }
    this.kit.out.gain.value = EFFECT_LEVELS[theme];
    EFFECTS[theme][name](this.kit, this.ctx.currentTime + 0.01, side);
  },
};

const BREATH = 6.5; // seconds between chords

// Notes as MIDI numbers (38 is a low D). "lead" is the slow tune on top.
// The mouth opens from a hum (0) towards "ah" (1).
const CHOIR = [
  { bass: [38, 45], tenor: [50, 57], lead: [57, 57], open: [0, 0.35] },
  { bass: [34, 46], tenor: [53, 58], lead: [58, 57], open: [0.3, 0.65] },
  { bass: [43, 50], tenor: [55, 58], lead: [55, 53], open: [0.7, 0.4] },
  { bass: [39, 46], tenor: [51, 55], lead: [55, 58], open: [0.35, 0.9] },
  { bass: [38, 45], tenor: [50, 57], lead: [57, 62], open: [0.9, 0.5] },
  { bass: [36, 43], tenor: [52, 55], lead: [60, 58], open: [0.5, 0.2] },
  { bass: [34, 41], tenor: [50, 53], lead: [58, 57], open: [0.2, 0.55] },
  { bass: [33, 45], tenor: [49, 52], lead: [57, 52], open: [0.5, 0] },
];

// A big stone room for everything to ring in.
class Hall {
  constructor(ctx, out) {
    this.ctx = ctx;
    this.input = ctx.createGain();
    const dry = ctx.createGain(), wet = ctx.createGain(), room = ctx.createConvolver(), soft = ctx.createBiquadFilter();
    dry.gain.value = 0.55;
    wet.gain.value = 0.9;
    soft.type = "lowpass";
    soft.frequency.value = 2600;
    const length = Math.floor(ctx.sampleRate * 4.8);
    const echo = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let side = 0; side < 2; side++) {
      const data = echo.getChannelData(side);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3.2;
    }
    room.buffer = echo;
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const hiss = this.noise.getChannelData(0);
    for (let i = 0; i < hiss.length; i++) hiss[i] = Math.random() * 2 - 1;
    this.input.connect(dry).connect(out);
    this.input.connect(room).connect(soft).connect(wet).connect(out);
  }
}

const pitch = (note) => 440 * 2 ** ((note - 69) / 12);

// A voice is a buzzing tone shaped by the mouth. Three filters stand in for
// the mouth, moving between a closed hum and an open "ah".
function singChord(ctx, out, at, chord, first) {
  const long = BREATH + 3.5;
  const rise = first ? 3.2 : 2.4;
  for (const [part, notes, level, pan] of [["bass", chord.bass, 1.1, -0.15], ["tenor", chord.tenor, 0.62, 0.3], ["lead", [chord.lead[0]], 0.6, -0.05]]) {
    const mouth = ctx.createGain(), swell = ctx.createGain(), place = ctx.createStereoPanner();
    place.pan.value = pan;
    swell.gain.setValueAtTime(0, at);
    swell.gain.linearRampToValueAtTime(level, at + rise);
    swell.gain.setValueAtTime(level, at + BREATH - 0.6);
    swell.gain.linearRampToValueAtTime(0, at + long);
    for (const [hum, ah, sharp, humLevel, ahLevel] of [[210, 560, 3.5, 1.9, 1.5], [420, 950, 5, 0.5, 1.15], [2100, 2500, 7, 0.03, 0.3]]) {
      const shape = ctx.createBiquadFilter(), loud = ctx.createGain();
      shape.type = "bandpass";
      shape.Q.value = sharp;
      const mix = (a, b, k) => a + (b - a) * k;
      shape.frequency.setValueAtTime(mix(hum, ah, chord.open[0]), at);
      shape.frequency.linearRampToValueAtTime(mix(hum, ah, chord.open[1]), at + BREATH);
      loud.gain.setValueAtTime(mix(humLevel, ahLevel, chord.open[0]), at);
      loud.gain.linearRampToValueAtTime(mix(humLevel, ahLevel, chord.open[1]), at + BREATH);
      mouth.connect(shape).connect(loud).connect(swell);
    }
    // The chest: the deep part of the voice that the mouth doesn't shape.
    const chest = ctx.createBiquadFilter(), weight = ctx.createGain();
    chest.type = "lowpass";
    chest.frequency.value = 170;
    weight.gain.value = part === "bass" ? 0.75 : 0.25;
    mouth.connect(chest).connect(weight).connect(swell);
    swell.connect(place).connect(out);

    for (const note of notes) {
      for (let singer = 0; singer < 4; singer++) {
        const tone = ctx.createOscillator(), shake = ctx.createOscillator(), depth = ctx.createGain(), own = ctx.createGain();
        tone.type = "sawtooth";
        // Nobody sings perfectly in tune or together.
        tone.detune.value = (singer - 1.5) * 7 + (Math.random() - 0.5) * 8;
        tone.frequency.setValueAtTime(pitch(note) * 0.985, at);
        tone.frequency.linearRampToValueAtTime(pitch(note), at + 0.35 + Math.random() * 0.4);
        if (part === "lead") {
          tone.frequency.setValueAtTime(pitch(note), at + BREATH * 0.5);
          tone.frequency.linearRampToValueAtTime(pitch(chord.lead[1]), at + BREATH * 0.5 + 0.5);
        }
        shake.frequency.value = 4.4 + Math.random() * 1.3;
        depth.gain.setValueAtTime(0, at);
        depth.gain.linearRampToValueAtTime(7 + Math.random() * 6, at + 3);
        shake.connect(depth).connect(tone.detune);
        own.gain.value = 0.22 + Math.random() * 0.12;
        tone.connect(own).connect(mouth);
        tone.start(at + Math.random() * 0.15);
        shake.start(at);
        tone.stop(at + long);
        shake.stop(at + long);
      }
    }
  }
}

// A large skin drum: a falling low note and the slap of the stick.
function drum(hall, at, strength) {
  const { ctx } = hall;
  const tone = ctx.createOscillator(), body = ctx.createGain();
  tone.frequency.setValueAtTime(118, at);
  tone.frequency.exponentialRampToValueAtTime(46, at + 0.28);
  body.gain.setValueAtTime(0.0001, at);
  body.gain.exponentialRampToValueAtTime(1.5 * strength, at + 0.008);
  body.gain.exponentialRampToValueAtTime(0.0001, at + 1.5);
  tone.connect(body).connect(hall.input);
  tone.start(at);
  tone.stop(at + 1.6);
  const slap = ctx.createBufferSource(), dull = ctx.createBiquadFilter(), hit = ctx.createGain();
  slap.buffer = hall.noise;
  dull.type = "lowpass";
  dull.frequency.value = 520;
  hit.gain.setValueAtTime(0.7 * strength, at);
  hit.gain.exponentialRampToValueAtTime(0.0001, at + 0.14);
  slap.connect(dull).connect(hit).connect(hall.input);
  slap.start(at);
  slap.stop(at + 0.16);
}
Sound.load();
