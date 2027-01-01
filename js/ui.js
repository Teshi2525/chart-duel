// Small building blocks shared by the trading screen and the settings page:
// icons, buttons and pop-up menus.

// Our own icons, drawn on a 24 by 24 grid.
const ICONS = {
  cursor: "M12 3v6M12 15v6M3 12h6M15 12h6",
  trend: "M6.5 17.5l11-11M5 17.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M16 6.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0",
  ray: "M6.5 17.5L21 3M5 17.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M12 11a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0",
  extended: "M3 21L21 3M7 15.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M14 8.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0",
  horizontal: "M3 12h7M14 12h7M10 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
  horizontalRay: "M7 12h14M3 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
  vertical: "M12 3v7M12 14v7M10 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
  channel: "M4 14L16 4M8 20L20 10",
  fib: "M3 5h18M3 10h18M3 15h18M3 20h18",
  pattern: "M4 19L8 6l5 8 5-9 2 14-7-5z",
  path: "M3 18l6-8 5 5 7-9M16 5.500h5v5",
  long: "M3 6h18M3 13h18M3 19h18M12 11V8M10 9.500L12 7.500l2 2",
  short: "M3 5h18M3 11h18M3 18h18M12 13v3M10 14.500l2 2 2-2",
  priceRange: "M5 4h14M5 20h14M12 7v10M9.500 9.500L12 7l2.500 2.500",
  barRange: "M4 5v14M20 5v14M7 12h10M14.500 9.500L17 12l-2.500 2.500",
  profile: "M5 3v18M5 6h6M5 10h12M5 14h9M5 18h4",
  brush: "M4 20c4 0 5-1 5-4l9-11 2 2-10 10M9 16l2 2",
  rectangle: "M5 6h14v12H5z",
  text: "M5 7V5h14v2M12 5v14M9 19h6",
  emoji: "M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0M9 10v.5M15 10v.5M8.500 14c2 2.500 5 2.500 7 0",
  measure: "M3 16L16 3l5 5L8 21zM7 12l2 2M10 9l2.500 2.500M13 6l2 2",
  zoom: "M4 10.500a6.500 6.500 0 1 0 13 0a6.500 6.500 0 1 0-13 0M15.500 15.500L21 21M10.500 7.500v6M7.500 10.500h6",
  magnet: "M5 4h4v8a3 3 0 0 0 6 0V4h4v8a7 7 0 0 1-14 0zM5 8h4M15 8h4",
  stay: "M4 20l1-4L15 6l3 3L8 19zM16 15h5v5h-5zM17 15v-1.500a1.500 1.500 0 0 1 3 0V15",
  lock: "M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3",
  hide: "M3 12c4-7 14-7 18 0c-4 7-14 7-18 0M9.500 12a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0-5 0",
  link: "M10 14l4-4M8 11l-2.500 2.500a3.500 3.500 0 0 0 5 5L13 16M11 8l2.500-2.500a3.500 3.500 0 0 1 5 5L16 13",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5",
  undo: "M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3",
  redo: "M16 5l4 4-4 4M20 9H10a5 5 0 0 0 0 10h3",
  candles: "M8 3v3M8 16v4M5.500 6h5v10h-5zM16 5v3M16 15v5M13.500 8h5v7h-5z",
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M13 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M7 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
  indicators: "M3 17l5-6 4 3 8-9M4 21h16",
  reset: "M4 12a8 8 0 1 0 3-6.200M7 2v4h4",
  grip: "M9 6v.1M15 6v.1M9 12v.1M15 12v.1M9 18v.1M15 18v.1",
  close: "M6 6l12 12M18 6L6 18",
  down: "M7 10l5 5 5-5",
};
function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "icon-svg");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", ICONS[name]);
  svg.append(path);
  return svg;
}

// Builds an element: el("button", { class: "x", onclick }, "text", child)
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "class") node.className = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key in node && key !== "list") node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.filter((c) => c !== null && c !== undefined));
  return node;
}
const iconButton = (name, label, onclick, extra = {}) =>
  el("button", { type: "button", class: "icon-button", title: label, "aria-label": label, onclick, ...extra }, icon(name));

// ---------- Pop-up menus ----------

let openMenu = null;
function closeMenu() {
  openMenu?.node.remove();
  openMenu = null;
}
function showMenu(anchor, ...content) {
  const again = openMenu?.anchor === anchor;
  closeMenu();
  if (again) return;
  const node = el("div", { class: "menu", "data-ui": "" }, ...content.filter(Boolean));
  document.body.append(node);
  const a = anchor.getBoundingClientRect(), m = node.getBoundingClientRect();
  const beside = anchor.closest(".tool-rail");
  const left = beside ? a.right + 4 : a.left;
  const top = beside ? a.top : a.bottom + 4;
  node.style.left = `${Math.max(4, Math.min(left, innerWidth - m.width - 4))}px`;
  node.style.top = `${Math.max(4, Math.min(top, innerHeight - m.height - 4))}px`;
  openMenu = { node, anchor };
  node.querySelector("button, input, select")?.focus();
}
document.addEventListener("pointerdown", (e) => {
  if (openMenu && !openMenu.node.contains(e.target) && !openMenu.anchor.contains(e.target)) closeMenu();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && openMenu) { openMenu.anchor.focus(); closeMenu(); e.stopImmediatePropagation(); }
});
