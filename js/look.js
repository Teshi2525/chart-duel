// The site's theme, and whether the visitor has agreed to the terms. Loaded in
// the head of every page, after online.js and pass.js, before anything is drawn, so the colors
// never flash. Themes other than Yin Yang are unlocked in the DuelPass.
//
// A theme's colors are in css/themes.css, its picture in scenes.js and its
// sounds in music.js. "chart" is the chart background that comes with it.
const Look = {
  KEY: "dualtrading-look",
  PICTURE: "dualtrading-picture",
  THEMES: {
    ink: { label: "Yin Yang", about: "Gold koi, a low choir and temple drums", chart: "space" },
    pirate: { label: "High seas", about: "A squeezebox shanty and the ship's bell", chart: "pirate" },
    space: { label: "Deep space", about: "Slow chords and a distant radio", chart: "space" },
    anime: { label: "Anime nights", about: "Bright city pop and a music box", chart: "anime" },
    wallstreet: { label: "Wall Street", about: "Swinging lounge jazz and a busy cash register", chart: "wallstreet" },
    samurai: { label: "Red samurai", about: "Taiko, koto, bamboo flute and drawn steel", chart: "samurai" },
  },
  // dim is how dark the chart background is made, out of 100.
  data: { theme: "ink", dim: 58, motion: true },
  preview: false, // true when the DuelPass is showing this page

  load() {
    try {
      const saved = JSON.parse(localStorage.getItem(this.KEY));
      if (Object.hasOwn(this.THEMES, saved?.theme) && Pass.hasTheme(saved.theme)) this.data.theme = saved.theme;
      if (saved?.dim >= 0 && saved.dim <= 90) this.data.dim = saved.dim;
      if (typeof saved?.motion === "boolean") this.data.motion = saved.motion;
    } catch { /* use the defaults */ }
    // The DuelPass shows the menu in themes that may still be locked.
    const preview = new URLSearchParams(location.search).get("preview");
    if (parent !== window && Object.hasOwn(this.THEMES, preview)) { this.data.theme = preview; this.preview = true; }
    this.show();
  },
  save() {
    try { localStorage.setItem(this.KEY, JSON.stringify(this.data)); } catch { /* storage is blocked */ }
    this.show();
  },
  show() { document.documentElement.dataset.theme = this.data.theme; },
  get moving() { return this.data.motion && !matchMedia("(prefers-reduced-motion: reduce)").matches; },

  // ---------- The visitor's own chart picture ----------
  // It is made smaller and kept in this browser. It is never uploaded.

  picture() {
    try { return localStorage.getItem(this.PICTURE); } catch { return null; }
  },
  async usePicture(file) {
    if (!/^image\/(png|jpeg|webp|gif|avif)$/.test(file.type)) throw new Error("Pick a PNG, JPG, WebP, GIF or AVIF picture.");
    let image;
    try { image = await createImageBitmap(file); } catch { throw new Error("That picture couldn't be opened."); }
    const scale = Math.min(1, 1920 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    try { localStorage.setItem(this.PICTURE, canvas.toDataURL("image/jpeg", 0.8)); } catch { throw new Error("This browser has no room left to keep it."); }
  },
  removePicture() {
    try { localStorage.removeItem(this.PICTURE); } catch { /* storage is blocked */ }
  },
};
Look.load();

// Entering the site means agreeing to the terms. Change VERSION whenever
// terms.html changes in a way that matters, and everyone is asked again.
const Terms = {
  KEY: "dualtrading-terms",
  // The server version has its own wording, so everyone is asked when it goes on.
  VERSION: (Online.on ? "2027-01-02-server-4" : "2027-01-02-live-4") + (OPEN ? "-open" : ""), // they're different terms once evaluations open
  agreed() {
    try { return localStorage.getItem(this.KEY) === this.VERSION; } catch { return true; } // can't be remembered, so don't trap anyone
  },
  agree() {
    try { localStorage.setItem(this.KEY, this.VERSION); } catch { /* storage is blocked */ }
  },
};
// DualTrading isn't open in Malaysia for now. Our server checks where a visit comes
// from (server/access.js). The copy on GitHub has no server, so it goes by the
// device's time zone, which is rougher. A copy on your own computer is let through.
const Closed = {
  ZONES: ["Asia/Kuala_Lumpur", "Asia/Kuching"],
  OPEN: /\/(terms|privacy|cookies|rules|blocked)\.html$/, // these can be read anywhere
  get here() {
    if (Online.on || window.goingToTickDuel || ["", "localhost", "127.0.0.1"].includes(location.hostname) || this.OPEN.test(location.pathname)) return false;
    return this.ZONES.includes(Intl.DateTimeFormat().resolvedOptions().timeZone);
  },
};
if (Closed.here) location.replace("blocked.html");

// Anyone who arrives on an inner page first goes to the entrance. Pages that
// explain the site can be read before agreeing.
// A friend's invite is kept for after they have agreed.
else if (!document.currentScript.hasAttribute("data-open") && !Terms.agreed()) {
  try { if (location.hash.startsWith("#friend=")) sessionStorage.setItem("dualtrading-invite", location.hash); } catch { /* storage is blocked */ }
  location.replace("index.html");
}
