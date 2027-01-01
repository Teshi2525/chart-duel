// The badges, drawn like enamel pins. Their names are in pass.js.
const BADGE_ART = {
  s1: `<path d="M50 4 90 25v42L50 96 10 67V25z" fill="#14264d" class="rim"/>
    <path d="M50 14 81 30v32L50 85 19 62V30z" fill="none" stroke="#4f86ef" stroke-width="2"/>
    <path d="M46 39c-1-6-6-8-11-7-7 1-9 8-5 12 4 5 15 4 16 12 1 7-5 10-10 10-6 0-10-3-11-8" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round"/>
    <path d="M57 41l10-9v34M57 66h20" fill="none" stroke="#f3cf7a" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`,
  chud: `<path d="M50 6c25 0 41 18 41 43S74 95 50 95 9 74 9 49 25 6 50 6z" fill="#f1c49a" class="rim"/>
    <path d="M10 50C6 22 26 6 50 6s44 17 40 43c-5-6-9-12-11-19-9 7-22 7-32 2-9 7-22 9-37 18z" fill="#54331f"/>
    <path d="M28 20c7-5 14-7 22-7" fill="none" stroke="#8a5a38" stroke-width="4" stroke-linecap="round"/>
    <path d="M18 46h28v19H18zM54 46h28v19H54z" fill="#e6f4ff" stroke="#191621" stroke-width="4.500" stroke-linejoin="round"/>
    <path d="M46 53h8M18 51l-8-2M82 51l8-2" stroke="#191621" stroke-width="4.500" fill="none"/>
    <path d="M32 48.500v14M68 48.500v14" stroke="#191621" stroke-width="1.600"/>
    <path d="M29 53h6v8h-6z" fill="#22a86b"/><path d="M65 50h6v9h-6z" fill="#d9322b"/>
    <path d="M37 80c9 4 20 2 27-6" fill="none" stroke="#6b2f22" stroke-width="4" stroke-linecap="round"/>
    <path d="M50 64l-4 8h6" fill="none" stroke="#c98d62" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`,
  fvg: `<path d="M17 6h66q11 0 11 11v66q0 11-11 11H17Q6 94 6 83V17Q6 6 17 6z" fill="#0b3434" class="rim"/>
    <path d="M9 41h82v18H9z" fill="#3fe0b0" opacity=".3"/><path d="M9 41h82M9 59h82" stroke="#7df2cf" stroke-width="2" stroke-dasharray="5 4"/>
    <path d="M25 59v27M46 19v62M67 13v28" stroke="#eafff6" stroke-width="3"/>
    <path d="M18 65h14v16H18zM39 25h14v48H39zM60 18h14v17H60z" fill="#2fc58c"/>
    <g transform="rotate(38 72 74)"><path d="M54 74c6-12 30-12 36 0-6 12-30 12-36 0z" fill="#9a4b22" stroke="#4d220d" stroke-width="2"/><path d="M65 74h14M68 71v6M72 71v6M76 71v6" stroke="#fff" stroke-width="2" stroke-linecap="round"/></g>
    <path d="M60 50l3 8M70 47l2 9M80 50l1 8" stroke="#fff" stroke-width="2.500" stroke-linecap="round" opacity=".8"/>`,
  onemore: `<circle cx="50" cy="50" r="45" fill="#231a5a" class="rim"/>
    <path d="M47 15A36 36 0 1 0 82 66 31 31 0 1 1 47 15z" fill="#ffd772"/>
    <path d="M29 33a24 24 0 0 0-5 24" fill="none" stroke="#fff3cc" stroke-width="4" stroke-linecap="round"/>
    <path d="M47 46h17M55.500 37.500v17M71 41l8-7v26" fill="none" stroke="#fff" stroke-width="6.500" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M78 74l1.500 3.500L83 79l-3.500 1.500L78 84l-1.500-3.500L73 79l3.500-1.500zM66 17l1.200 2.800L70 21l-2.800 1.200L66 25l-1.200-2.800L62 21l2.800-1.200z" fill="#bfb2ff"/>`,
  warrior: `<path d="M50 4c13 8 26 11 41 11 2 37-8 64-41 81C17 79 7 52 9 15c15 0 28-3 41-11z" fill="#b01a20" class="rim"/>
    <path d="M50 6c13 7.500 25 10.500 39 10.700C90.500 52 81 77 50 93.500z" fill="#17161d"/>
    <g fill="none" stroke-linecap="round"><path d="M77 25 36 66" stroke="#0005" stroke-width="10"/><path d="M78 23 37 64" stroke="#f4f7f8" stroke-width="7"/><path d="M76 23 38 61" stroke="#a9b7bd" stroke-width="2"/><path d="M30 57l15 15" stroke="#f0cb74" stroke-width="5.500"/><path d="M34 68l-9 9" stroke="#3a2114" stroke-width="7"/>
    <path d="M23 25l41 41" stroke="#0005" stroke-width="10"/><path d="M22 23l41 41" stroke="#f4f7f8" stroke-width="7"/><path d="M24 23l38 38" stroke="#a9b7bd" stroke-width="2"/><path d="M70 57 55 72" stroke="#f0cb74" stroke-width="5.500"/><path d="M66 68l9 9" stroke="#3a2114" stroke-width="7"/></g>`,
  exit: `<path d="M50 3c22 27 36 42 36 59a36 36 0 0 1-72 0C14 45 28 30 50 3z" fill="#1579c2" class="rim"/>
    <path d="M25 63a26 26 0 0 0 11 20" fill="none" stroke="#9bdcff" stroke-width="5" stroke-linecap="round"/>
    <path d="M37 41h25v40H37z" fill="#06243f"/><path d="M37 41l16 6v40l-16-6z" fill="#eafaff"/><circle cx="49" cy="66" r="2" fill="#06243f"/>
    <path d="M57 62h22M71 53l9 9-9 9" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M57 62h22M71 53l9 9-9 9" fill="none" stroke="#17b26a" stroke-width="5.500" stroke-linecap="round" stroke-linejoin="round"/>`,
  grass: `<circle cx="50" cy="50" r="45" fill="#8fd6ff" class="rim"/>
    <circle cx="24" cy="32" r="9" fill="#ffe17a"/>
    <path d="M7 62h86A45 45 0 0 1 50 95 45 45 0 0 1 7 62z" fill="#2c8f3f"/>
    <path d="M12 70c-2-12 0-20 3-27 2 10 4 16 5 25 1-10 4-20 9-27 0 12 1 20 1 28 3-9 6-14 11-19-1 9-1 14 0 21zM88 70c2-10 1-18-3-25-2 9-4 15-6 23-1-10-3-18-8-25-1 11 0 18-1 27-3-8-6-13-10-17 0 8 0 12-1 18z" fill="#55c562"/>
    <path d="M50 52v33" stroke="#eafff0" stroke-width="2.500"/><path d="M45 58h10v19H45z" fill="#16b36c" stroke="#eafff0" stroke-width="1.500"/>
    <path d="M71 6 53 40" stroke="#7d4b31" stroke-width="15" stroke-linecap="round"/><path d="M71 6 53 40" stroke="#f0bb92" stroke-width="11.500" stroke-linecap="round"/><path d="M52 37l5 3" stroke="#fff1e6" stroke-width="5" stroke-linecap="round"/>`,
};

// One badge as a picture. Without a label it is decoration next to its name.
function badgeArt(id, label = BADGES[id].name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 100 100");
  svg.setAttribute("class", "badge");
  if (label) { svg.setAttribute("role", "img"); svg.setAttribute("aria-label", label); } else svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = BADGE_ART[id];
  if (label) svg.insertAdjacentHTML("afterbegin", `<title>${label}</title>`);
  return svg;
}
// Lets a name like DualChud break in the middle where there is no room.
const breakable = (name) => name.replace(/([a-z])([A-Z])/g, "$1\u200b$2");
// Every badge being worn, for the menu and the leaderboard.
const wornBadges = () => Profile.badges.map((id) => badgeArt(id));
