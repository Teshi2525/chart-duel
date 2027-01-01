// The music and sound effects of every theme. All of it is our own, written
// as notes and played by the instruments below. There are no audio files.

// ---------- Instruments ----------
// Each one plays a note into "out". Notes are MIDI numbers: 60 is middle C.

class Band {
  constructor(ctx, hall, level, echo) {
    this.ctx = ctx;
    this.hall = hall;
    this.out = ctx.createGain();
    this.out.gain.value = level;
    const room = ctx.createGain();
    room.gain.value = echo;
    this.dry = ctx.createGain();
    this.out.connect(this.dry);
    this.out.connect(room).connect(hall.input);
    this.room = room;
    this.strings = new Map();
  }

  // Shapes one note: rises to level, then fades away by the end.
  shape(at, rise, hold, fall, level, pan = 0) {
    const gain = this.ctx.createGain(), place = this.ctx.createStereoPanner();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(level, at + rise);
    gain.gain.setValueAtTime(level, at + rise + hold);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + rise + hold + fall);
    place.pan.value = pan;
    gain.connect(place).connect(this.out);
    return gain;
  }
  tone(type, hertz, at, end, to, detune = 0) {
    const tone = this.ctx.createOscillator();
    tone.type = type;
    tone.frequency.setValueAtTime(hertz, at);
    tone.detune.value = detune;
    tone.connect(to);
    tone.start(at);
    tone.stop(end);
    return tone;
  }
  filter(type, hertz, sharp, to) {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hertz;
    f.Q.value = sharp;
    f.connect(to);
    return f;
  }

  // Slow, warm chords.
  pad(notes, at, long, level = 0.1, bright = 900) {
    const gain = this.shape(at, long * 0.35, long * 0.3, long * 0.6, level);
    const warm = this.filter("lowpass", bright, 0.6, gain);
    warm.frequency.setValueAtTime(bright * 0.5, at);
    warm.frequency.linearRampToValueAtTime(bright, at + long * 0.5);
    warm.frequency.linearRampToValueAtTime(bright * 0.45, at + long * 1.2);
    for (const note of notes) for (const off of [-9, 0, 8]) this.tone("sawtooth", pitch(note), at, at + long * 1.3, warm, off);
  }
  // An electric piano.
  keys(note, at, long = 1.4, level = 0.16, pan = 0) {
    const gain = this.shape(at, 0.006, 0, long, level, pan);
    const body = this.tone("sine", pitch(note), at, at + long, gain);
    for (const [ratio, depth, fade] of [[1, 1.1, 0.7], [14, 0.5, 0.12]]) {
      const bend = this.ctx.createGain();
      bend.gain.setValueAtTime(pitch(note) * depth, at);
      bend.gain.exponentialRampToValueAtTime(0.01, at + long * fade);
      bend.connect(body.frequency);
      this.tone("sine", pitch(note) * ratio, at, at + long, bend);
    }
  }
  // A plucked string. The sound of the string itself is worked out once.
  pluck(note, at, level = 0.4, pan = 0, damp = 0.994) {
    const key = `${note} ${damp}`;
    if (!this.strings.has(key)) {
      const rate = this.ctx.sampleRate, size = Math.round(rate / pitch(note)), length = Math.floor(rate * 2.2);
      const buffer = this.ctx.createBuffer(1, length, rate), data = buffer.getChannelData(0);
      let soft = 0;
      for (let i = 0; i < size; i++) { soft = soft * 0.45 + (Math.random() * 2 - 1) * 0.55; data[i] = soft; }
      for (let i = size; i < length; i++) data[i] = damp * 0.5 * (data[i - size] + data[i - size + 1 > i - 1 ? i - 1 : i - size + 1]);
      for (let i = 0; i < 2000; i++) data[length - 1 - i] *= i / 2000;
      this.strings.set(key, buffer);
    }
    const string = this.ctx.createBufferSource();
    string.buffer = this.strings.get(key);
    string.connect(this.shape(at, 0.002, 1.2, 0.9, level, pan));
    string.start(at);
  }
  // A small bell or music box.
  bell(note, at, long = 1.6, level = 0.1, pan = 0) {
    for (const [ratio, part] of [[1, 1], [2.76, 0.35], [5.4, 0.16]]) this.tone("sine", pitch(note) * ratio, at, at + long, this.shape(at, 0.003, 0, long / Math.sqrt(ratio), level * part, pan));
  }
  // A breathy bamboo flute that slides up into its notes.
  flute(note, at, long, level = 0.16, pan = 0.2) {
    const gain = this.shape(at, Math.min(0.22, long * 0.25), long * 0.5, long * 0.45, level, pan), end = at + long * 1.25;
    const shake = this.ctx.createGain();
    shake.gain.setValueAtTime(0, at + long * 0.25);
    shake.gain.linearRampToValueAtTime(26, at + long * 0.8);
    this.tone("sine", 5.1, at, end, shake);
    for (const [ratio, part] of [[1, 1], [2, 0.22], [3, 0.09]]) {
      const own = this.ctx.createGain();
      own.gain.value = part;
      own.connect(gain);
      const tone = this.tone("sine", pitch(note - 0.9) * ratio, at, end, own);
      tone.frequency.linearRampToValueAtTime(pitch(note) * ratio, at + Math.min(0.28, long * 0.3));
      shake.connect(tone.detune);
    }
    this.hiss(at, long, level * 0.55, "bandpass", pitch(note) * 2, 3, long * 0.2);
  }
  // A squeezebox: three reeds, slightly out of tune with each other.
  reed(note, at, long, level = 0.07, pan = -0.15) {
    const gain = this.shape(at, 0.035, Math.max(0.01, long * 0.75), 0.09, level, pan);
    const box = this.filter("lowpass", 2600, 0.5, gain);
    for (const [off, kind] of [[-11, "sawtooth"], [0, "square"], [12, "sawtooth"]]) this.tone(kind, pitch(note), at, at + long + 0.2, box, off);
  }
  // A muted horn.
  horn(note, at, long, level = 0.1, pan = 0.25) {
    const gain = this.shape(at, 0.05, long * 0.6, long * 0.4, level, pan);
    const mute = this.filter("bandpass", 1150, 1.1, gain);
    mute.frequency.setValueAtTime(700, at);
    mute.frequency.linearRampToValueAtTime(1500, at + long * 0.35);
    const tone = this.tone("sawtooth", pitch(note - 0.4), at, at + long * 1.1, mute);
    tone.frequency.linearRampToValueAtTime(pitch(note), at + 0.07);
    this.tone("sawtooth", pitch(note), at, at + long * 1.1, mute, 7);
  }
  bass(note, at, long = 0.45, level = 0.34) {
    const gain = this.shape(at, 0.01, long * 0.5, long * 0.6, level);
    const round = this.filter("lowpass", 420, 1, gain);
    this.tone("sawtooth", pitch(note), at, at + long * 1.2, round);
    this.tone("sine", pitch(note), at, at + long * 1.2, gain);
  }
  kick(at, level = 0.6) {
    const tone = this.tone("sine", 130, at, at + 0.35, this.shape(at, 0.003, 0.02, 0.28, level));
    tone.frequency.exponentialRampToValueAtTime(44, at + 0.11);
  }
  hiss(at, long, level, kind = "highpass", hertz = 7000, sharp = 0.7, rise = 0.002, pan = 0) {
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.hall.noise;
    noise.loop = true;
    const f = this.filter(kind, hertz, sharp, this.shape(at, rise, 0, long, level, pan));
    noise.connect(f);
    noise.start(at, Math.random());
    noise.stop(at + rise + long + 0.05);
    return f.frequency;
  }
  // Steel: a blade drawn or struck.
  steel(at, level = 0.09, long = 1.8) {
    for (const hertz of [2093, 3311, 4672, 6011, 7333]) this.tone("sine", hertz * (1 + Math.random() * 0.004), at, at + long, this.shape(at, 0.004, 0, long * (2600 / hertz), (level * 1500) / hertz, 0.1));
    this.hiss(at, 0.2, level * 0.9, "highpass", 4200);
  }
  blade(at, level = 0.16) { // the swish of a cut
    const sweep = this.hiss(at, 0.24, level, "bandpass", 900, 1.4, 0.07);
    sweep.setValueAtTime(700, at);
    sweep.exponentialRampToValueAtTime(5200, at + 0.2);
  }
  wood(at, hertz = 1100, level = 0.3) {
    for (const [ratio, part] of [[1, 1], [2.42, 0.4]]) this.tone("triangle", hertz * ratio, at, at + 0.12, this.shape(at, 0.001, 0, 0.085, level * part));
  }
  taiko(at, strength) {
    const body = this.shape(at, 0.006, 0, 1.1, 0.95 * strength);
    const skin = this.tone("sine", 112, at, at + 1.2, body);
    skin.frequency.exponentialRampToValueAtTime(48, at + 0.24);
    this.hiss(at, 0.1, 0.5 * strength, "lowpass", 620);
  }
  register(at, level = 0.16) { // ker-ching
    this.wood(at, 420, level);
    this.hiss(at, 0.07, level * 0.7, "highpass", 3000);
    for (const t of [0.09, 0.2]) this.bell(96, at + t, 1.1, level * 0.55, 0.2);
  }
  end(seconds) {
    this.out.gain.setTargetAtTime(0, this.ctx.currentTime, seconds / 4);
    setTimeout(() => { this.out.disconnect(); this.dry.disconnect(); this.room.disconnect(); }, seconds * 2000);
  }
}

// ---------- The pieces ----------
// play() writes one bar of music, starting at "at". bar counts up from 0.

const SPACE_CHORDS = [[37, 56, 65, 68, 75], [34, 53, 61, 65, 72], [30, 49, 58, 65, 72], [32, 51, 58, 61, 70], [39, 54, 58, 65, 70], [32, 54, 58, 63, 72]];
const SPACE_TUNE = [[77, 80, 84], [82, 80, 77], [75, 77, 72], [70, 75, 77], [80, 77, 75], [72, 75, 80]];

const KOTO = [[50, 57, 62, 63], [50, 58, 62, 67], [51, 58, 63, 70], [50, 57, 62, 69]];
const SHAKUHACHI = { 2: [[74, 0, 2.2], [75, 2.3, 0.7], [74, 3, 1]], 3: [[70, 0, 1.6], [69, 1.7, 2.2]], 6: [[69, 0, 1], [70, 1, 1], [74, 2, 2]], 7: [[67, 0, 1.4], [63, 1.5, 0.6], [62, 2.1, 2.6]] };
const TAIKO = [[[0, 1], [2.5, 0.5], [3, 0.7]], [[0, 0.8], [3, 0.35], [3.5, 0.45]], [[0, 1], [1.5, 0.4], [2, 0.6], [3, 0.5]], [[0, 0.9], [2, 0.45], [2.5, 0.5], [3, 0.6], [3.25, 0.65], [3.5, 0.75], [3.75, 0.85]]];

const LOUNGE = [
  { bass: [43, 46, 50, 49], keys: [53, 58, 62, 65, 69] }, { bass: [48, 52, 55, 54], keys: [52, 58, 62, 64, 69] },
  { bass: [41, 45, 48, 51], keys: [52, 57, 60, 64, 67] }, { bass: [50, 48, 45, 44], keys: [54, 60, 65, 66] },
];
const LOUNGE_TUNE = { 1: [[74, 0.5, 0.7], [76, 1.34, 0.3], [79, 2, 1.3]], 2: [[77, 0, 0.3], [76, 0.67, 0.3], [72, 1.34, 1.6]], 5: [[81, 0, 0.5], [79, 0.67, 0.3], [76, 1.34, 0.5], [74, 2.67, 0.9]], 6: [[72, 0, 0.5], [69, 0.67, 2]], 7: [[66, 1.34, 0.3], [69, 2, 0.3], [72, 2.67, 0.9]] };

const CITY = [{ bass: 41, keys: [57, 60, 64, 67] }, { bass: 43, keys: [59, 62, 65, 69] }, { bass: 40, keys: [55, 59, 62, 67] }, { bass: 45, keys: [55, 60, 64, 71] }];
const CITY_TUNE = [[[76, 0], [79, 0.75], [81, 1.5], [79, 2.5], [76, 3]], [[74, 0], [76, 0.75], [79, 1.5], [83, 2.5]], [[81, 0], [79, 0.5], [76, 1.5], [74, 2], [71, 3]], [[72, 0], [76, 1], [74, 1.75], [72, 2.5]],
  [[84, 0], [83, 0.75], [79, 1.5], [81, 2.5], [84, 3]], [[86, 0], [83, 1], [79, 1.75], [81, 2.5]], [[79, 0], [76, 0.75], [79, 1.5], [83, 2], [81, 3]], [[81, 0], [76, 1.5], [79, 2.5], [76, 3.25]]];

// Six short beats to a bar. Each tune note is [note, beat, length].
const SHANTY = [
  { root: 43, chord: [59, 62, 67], tune: [[74, 0, 2], [71, 2, 1], [67, 3, 2], [69, 5, 1]] }, { root: 43, chord: [59, 62, 67], tune: [[71, 0, 1], [72, 1, 1], [74, 2, 1], [76, 3, 3]] },
  { root: 36, chord: [60, 64, 67], tune: [[79, 0, 2], [76, 2, 1], [72, 3, 2], [76, 5, 1]] }, { root: 38, chord: [57, 62, 66], tune: [[74, 0, 2], [72, 2, 1], [69, 3, 3]] },
  { root: 40, chord: [59, 64, 67], tune: [[71, 0, 2], [76, 2, 1], [74, 3, 1], [71, 4, 1], [67, 5, 1]] }, { root: 36, chord: [60, 64, 67], tune: [[72, 0, 1], [74, 1, 1], [76, 2, 1], [72, 3, 3]] },
  { root: 38, chord: [57, 62, 66], tune: [[74, 0, 1], [76, 1, 1], [78, 2, 1], [81, 3, 2], [78, 5, 1]] }, { root: 43, chord: [59, 62, 67], tune: [[79, 0, 3], [67, 3, 3]] },
];

const SCORES = {
  ink: {
    beat: BREATH / 4, beats: 4, level: 1, echo: 1, dry: 0, match: 0.45,
    play(band, at, bar) {
      singChord(band.ctx, band.out, at, CHOIR[bar % CHOIR.length], bar === 0);
      if (bar % 4 === 3) drum(band.hall, at + 3.5, 0.35);
    },
  },
  space: {
    beat: 2, beats: 4, level: 1.55, echo: 0.75, dry: 0.5, match: 0.75,
    play(band, at, bar) {
      const chord = SPACE_CHORDS[bar % 6], tune = SPACE_TUNE[bar % 6];
      band.pad(chord.slice(1), at, 8.6, 0.055, 850);
      band.pad([chord[0], chord[0] + 12], at, 8.6, 0.12, 260);
      if (bar) tune.forEach((note, i) => {
        const t = at + [1, 2.6, 5][i] + (bar % 2) * 0.5;
        for (const [late, part] of [[0, 1], [0.66, 0.42], [1.32, 0.18]]) band.keys(note, t + late, 2.6, 0.11 * part, (i - 1) * 0.4 * (late ? -1 : 1));
      });
      band.hiss(at + 2, 4, 0.012, "bandpass", 480, 0.8, 2.5); // breathing in the helmet
      if (bar % 3 === 2) band.tone("sine", 2475, at + 6.4, at + 6.6, band.shape(at + 6.4, 0.01, 0.1, 0.06, 0.012, 0.5)); // a far-off radio
    },
  },
  samurai: {
    beat: 0.86, beats: 4, level: 1.25, echo: 0.55, dry: 0.6, match: 0.6,
    play(band, at, bar) {
      const b = this.beat;
      for (const [t, strength] of TAIKO[bar % 4]) band.taiko(at + t * b, strength * 0.75);
      band.pad([26, 38, 45], at, b * 4.3, 0.11, 340);
      const koto = KOTO[(bar >> 1) % 4];
      for (const [t, i] of [[0, 0], [0.5, 1], [1, 2], [1.5, 3], [2.5, 2], [3, 1]]) if (bar % 4 !== 3 || t < 2) band.pluck(koto[i], at + t * b + Math.random() * 0.012, 0.42 - t * 0.04, i * 0.25 - 0.4, 0.995);
      for (const [note, t, long] of SHAKUHACHI[bar % 8] || []) band.flute(note, at + t * b, long * b, 0.17);
      if (bar % 8 === 0) band.steel(at, 0.07, 2.6);
      band.hiss(at, b * 2, 0.022, "bandpass", 520, 0.6, b * 2); // wind over the field
    },
  },
  wallstreet: {
    beat: 0.53, beats: 4, level: 0.8, echo: 0.12, dry: 0.9, match: 0.6,
    play(band, at, bar) {
      const b = this.beat, chord = LOUNGE[bar % 4];
      chord.bass.forEach((note, i) => band.bass(note - 12, at + i * b, b * 0.85, 0.36));
      for (let i = 0; i < 4; i++) {
        band.hiss(at + i * b, 0.16, 0.055, "highpass", 7600, 0.7, 0.002, 0.3);
        if (i % 2) { band.hiss(at + (i + 0.67) * b, 0.07, 0.04, "highpass", 8200, 0.7, 0.002, 0.3); band.hiss(at + i * b, 0.09, 0.2, "bandpass", 1900, 1.2); }
      }
      band.kick(at, 0.34);
      const stabs = bar % 2 ? [0.67, 2.67] : [0, 1.67];
      for (const t of stabs) for (const note of chord.keys) band.keys(note, at + t * b, b * 1.5, 0.062, -0.25);
      for (const [note, t, long] of LOUNGE_TUNE[bar % 8] || []) band.horn(note, at + t * b, long * b, 0.17);
    },
  },
  anime: {
    beat: 0.56, beats: 4, level: 0.85, echo: 0.2, dry: 0.85, match: 0.6,
    play(band, at, bar) {
      const b = this.beat, chord = CITY[bar % 4];
      for (let i = 0; i < 4; i++) {
        band.kick(at + i * b, 0.42);
        band.hiss(at + (i + 0.5) * b, 0.06, 0.07, "highpass", 8000);
        if (i % 2) band.hiss(at + i * b, 0.13, 0.17, "bandpass", 1700, 0.8);
      }
      for (const [t, up] of [[0, 0], [0.75, 12], [1.5, 0], [2, 12], [2.75, 0], [3.5, 12]]) band.bass(chord.bass - 12 + up, at + t * b, b * 0.5, 0.3);
      for (const t of [0.5, 1.5, 2.25, 3.5]) for (const note of chord.keys) band.keys(note, at + t * b, b * 0.9, 0.055, 0.2);
      band.pad(chord.keys, at, b * 4, 0.022, 1500);
      if (bar >= 2) for (const [note, t] of CITY_TUNE[bar % 8]) { band.bell(note, at + t * b, 1.3, 0.13, -0.15); band.bell(note, at + (t + 0.75) * b, 0.9, 0.035, 0.4); }
    },
  },
  pirate: {
    beat: 0.215, beats: 6, level: 0.9, echo: 0.16, dry: 0.85, match: 0.55,
    play(band, at, bar) {
      const b = this.beat, line = SHANTY[bar % 8];
      for (const half of [0, 3]) {
        band.taiko(at + half * b, half ? 0.3 : 0.5);
        band.bass(line.root - (half ? 5 : 0), at + half * b, b * 2, 0.3);
        for (const t of [1, 2]) for (const note of line.chord) band.reed(note, at + (half + t) * b, b * 0.55, 0.026, -0.35);
      }
      if (bar >= 4) for (const [note, t, long] of line.tune) {
        band.reed(note, at + t * b, long * b * 0.92, 0.075, 0.1);
        if (bar % 16 >= 8) band.pluck(note - 12, at + t * b, 0.26, 0.4, 0.99);
      }
      if (bar % 4 === 0) band.hiss(at, 3.2, 0.06, "lowpass", 700, 0.5, 1.9, 0.3); // a wave rolling past
      if (bar % 16 === 0) for (const t of [0, 0.34]) band.bell(79, at + t, 2.4, 0.07, 0.5); // the ship's bell
    },
  },
};

// ---------- Effects ----------
// What each theme sounds like when you point, choose, trade, win and lose.

const run = (band, at, notes, gap, play) => notes.forEach((note, i) => play.call(band, note, at + i * gap));
// How loud each theme's effects are, so that none of them stands out.
const EFFECT_LEVELS = { ink: 1, space: 1.7, samurai: 1, wallstreet: 1.7, anime: 1.6, pirate: 1.2 };
const EFFECTS = {
  ink: {
    point(b, t) { b.hiss(t, 0.25, 0.2, "bandpass", 1900, 0.8, 0.05).exponentialRampToValueAtTime(3200, t + 0.22); },
    choose(b, t) { drum(b.hall, t, 0.8); },
    trade(b, t, side) { b.wood(t, side > 0 ? 1250 : 880, 0.3); b.taiko(t, 0.35); },
    win(b, t) { for (const [late, s] of [[0, 0.7], [0.35, 0.8], [0.7, 1]]) drum(b.hall, t + late, s); singChord(b.ctx, b.hall.input, t + 0.5, { bass: [38, 45], tenor: [54, 57], lead: [62, 66], open: [0.6, 1] }, false); },
    lose(b, t) { drum(b.hall, t, 0.9); drum(b.hall, t + 1, 0.45); },
  },
  space: {
    point(b, t) { b.keys(84 + Math.floor(Math.random() * 3) * 2, t, 0.5, 0.09); },
    choose(b, t) { run(b, t, [65, 72, 77], 0.07, function (n, s) { this.keys(n, s, 1.8, 0.11); }); },
    trade(b, t, side) { run(b, t, side > 0 ? [72, 77] : [77, 70], 0.08, function (n, s) { this.keys(n, s, 0.9, 0.13); }); },
    win(b, t) { run(b, t, [61, 65, 68, 72, 75, 80, 84], 0.11, function (n, s) { this.keys(n, s, 2.6, 0.12); }); b.pad([49, 61, 65, 68, 72], t, 4, 0.06); },
    lose(b, t) { run(b, t, [72, 68, 65, 58], 0.28, function (n, s) { this.keys(n, s, 2.2, 0.12); }); },
  },
  samurai: {
    point(b, t) { b.hiss(t, 0.2, 0.2, "bandpass", 1500, 1.2, 0.06).exponentialRampToValueAtTime(3800, t + 0.2); },
    choose(b, t) { b.blade(t, 0.6); b.steel(t + 0.12, 0.2, 1.8); },
    trade(b, t, side) { if (side > 0) { b.wood(t, 1500, 0.4); b.taiko(t, 0.5); } else { b.blade(t, 0.75); b.steel(t + 0.15, 0.15, 0.8); b.taiko(t + 0.02, 0.2); } },
    win(b, t) { for (let i = 0; i < 8; i++) b.taiko(t + i * 0.11, 0.3 + i * 0.07); b.taiko(t + 1, 1.1); b.steel(t + 1, 0.12, 3); b.flute(74, t + 1.1, 2.4, 0.18); },
    lose(b, t) { b.blade(t, 0.3); b.taiko(t + 0.25, 1); b.flute(63, t + 0.6, 0.9, 0.17); b.flute(62, t + 1.5, 2, 0.15); },
  },
  wallstreet: {
    point(b, t) { b.hiss(t, 0.04, 0.5, "bandpass", 3000, 1.2); },
    choose(b, t) { for (let i = 0; i < 9; i++) b.hiss(t + i * 0.032, 0.025, 0.14, "bandpass", 2400 + i * 170, 1.2); b.register(t + 0.3, 0.14); },
    trade(b, t) { b.register(t, 0.16); },
    win(b, t) { for (let i = 0; i < 9; i++) b.bell(88, t + i * 0.13, 1, 0.1, -0.2); b.register(t + 1.3, 0.22); run(b, t + 1.35, [65, 69, 72, 77], 0.09, function (n, s) { this.horn(n, s, 0.7, 0.16); }); },
    lose(b, t) { run(b, t, [63, 62, 61], 0.42, function (n, s) { this.horn(n, s, 0.4, 0.22); }); b.horn(60, t + 1.26, 1.4, 0.24); },
  },
  anime: {
    point(b, t) { b.bell(91, t, 0.3, 0.09); },
    choose(b, t) { run(b, t, [79, 84], 0.09, function (n, s) { this.bell(n, s, 0.9, 0.12); }); },
    trade(b, t, side) { run(b, t, side > 0 ? [76, 83] : [83, 76], 0.06, function (n, s) { this.bell(n, s, 0.6, 0.13); }); b.kick(t, 0.25); },
    win(b, t) { run(b, t, [72, 76, 79, 83, 84, 88, 91, 96], 0.085, function (n, s) { this.bell(n, s, 1.5, 0.13); }); for (const n of [60, 64, 67, 71]) b.keys(n, t + 0.7, 2.2, 0.1); },
    lose(b, t) { run(b, t, [79, 76, 72, 71], 0.19, function (n, s) { this.bell(n, s, 1, 0.12); }); },
  },
  pirate: {
    point(b, t) { b.hiss(t, 0.3, 0.22, "lowpass", 1200, 0.6, 0.08); },
    choose(b, t) { b.wood(t, 300, 0.45); b.bell(79, t + 0.06, 1.6, 0.11); },
    trade(b, t, side) { b.taiko(t, 0.6); if (side > 0) b.bell(79, t, 0.9, 0.08); else b.blade(t, 0.2); },
    win(b, t) { b.taiko(t, 1.2); b.hiss(t, 1.1, 0.4, "lowpass", 480); run(b, t + 0.45, [67, 71, 74, 79], 0.13, function (n, s) { this.reed(n, s, 0.13, 0.09); }); for (const n of [67, 71, 74, 79]) b.reed(n, t + 0.98, 1.1, 0.06); },
    lose(b, t) { b.hiss(t, 1.3, 0.34, "lowpass", 900, 0.5, 0.12); run(b, t + 0.1, [67, 65, 62, 58], 0.26, function (n, s) { this.reed(n, s, 0.24, 0.085); }); },
  },
};
