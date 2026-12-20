// scenes.js — one picture per month that you build a piece at a time.
// Each logged shower places that day's piece in its spot. Missed days leave a
// gap; a shield or light day places a faded piece; the day's twist star adds a
// sparkle; logging every day adds the finishing touch (the topper).
//
// A scene is: a background drawn on a 1000×1000 canvas, 31 spots in the order
// days fill them ({ x, y, e: emoji, s: size }), and a topper spot.
// The calendar's reward for day N is the emoji of spot N, so the two match.
// No images or libraries: shapes are drawn with canvas paths, pieces are emoji.

// ---------- Helpers ----------
// Seeded shuffle so a month's fill order is the same on every phone.
function shuffle(list, seed) {
  const a = [...list];
  let s = seed;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const cyc = (list, i) => list[i % list.length];
const sky = (x, top, bottom, to = 1000) => {
  const g = x.createLinearGradient(0, 0, 0, to);
  g.addColorStop(0, top); g.addColorStop(1, bottom);
  x.fillStyle = g; x.fillRect(0, 0, 1000, to);
};
const rect = (x, color, l, t, w, h) => { x.fillStyle = color; x.fillRect(l, t, w, h); };
const ellipse = (x, color, cx, cy, rx, ry) => { x.fillStyle = color; x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); x.fill(); };
const poly = (x, color, pts) => { x.fillStyle = color; x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.closePath(); x.fill(); };
function roundRect(x, color, l, t, w, h, r) {
  x.fillStyle = color; x.beginPath();
  x.moveTo(l + r, t); x.arcTo(l + w, t, l + w, t + h, r); x.arcTo(l + w, t + h, l, t + h, r);
  x.arcTo(l, t + h, l, t, r); x.arcTo(l, t, l + w, t, r); x.closePath(); x.fill();
}
const hills = (x, color, y, amp, phase = 0) => {
  x.fillStyle = color; x.beginPath(); x.moveTo(0, 1000);
  for (let px = 0; px <= 1000; px += 20) x.lineTo(px, y + Math.sin(px / 160 + phase) * amp);
  x.lineTo(1000, 1000); x.closePath(); x.fill();
};

// ---------- The twelve scenes ----------
function tree() { // December: decorate the tree
  const spots = [];
  const rows = [[1, 230], [2, 300], [3, 370], [4, 445], [5, 520], [6, 600], [7, 680]];
  for (const [n, y] of rows) {
    const half = (y - 160) * 0.5 * 0.8; // tree half-width at this height, kept inside the edge
    for (let i = 0; i < n; i++) spots.push({ x: n === 1 ? 500 : 500 - half + (2 * half * i) / (n - 1), y });
  }
  const balls = ["🔴", "🟡", "🔵", "🔔", "🍬", "🟣", "🎀", "🕯️", "🟠", "🍭", "❄️", "🧸", "🍪", "🧦"];
  const order = shuffle(spots, 12).map((p, i) => ({ ...p, e: cyc(balls, i), s: 62 }));
  const gifts = [{ x: 330, y: 850, e: "🎁", s: 90 }, { x: 670, y: 850, e: "🎁", s: 90 }, { x: 500, y: 880, e: "🎁", s: 80 }];
  return {
    name: "Christmas tree", spots: [...order, ...gifts], topper: { x: 500, y: 140, e: "⭐", s: 110 },
    bg(x) {
      sky(x, "#0b1f4d", "#1e3a8a");
      for (let i = 0; i < 40; i++) ellipse(x, "rgba(255,255,255,.5)", (i * 211) % 1000, (i * 97) % 600, 3, 3);
      hills(x, "#e0f2fe", 820, 12);
      rect(x, "#7c4a1e", 460, 720, 80, 110);
      poly(x, "#166534", [[500, 160], [200, 740], [800, 740]]);
      poly(x, "#15803d", [[500, 160], [260, 560], [740, 560]]);
      poly(x, "#16a34a", [[500, 160], [330, 400], [670, 400]]);
    },
  };
}

function town() { // January: a snowy town at night
  const spots = [];
  for (let i = 0; i < 8; i++) spots.push({ x: 75 + i * 121, y: 770, e: i % 2 ? "🏡" : "🏠", s: 92 });
  for (let i = 0; i < 6; i++) spots.push({ x: 135 + i * 146, y: 680, e: "🌲", s: 84 });
  for (let i = 0; i < 5; i++) spots.push({ x: 90 + i * 160, y: 110 + (i % 2) * 120, e: "⭐", s: 44 });
  for (let i = 0; i < 5; i++) spots.push({ x: 170 + i * 150, y: 330 + (i % 3) * 60, e: "❄️", s: 50 });
  spots.push({ x: 820, y: 150, e: "🌙", s: 110 });
  spots.push({ x: 500, y: 890, e: "⛄", s: 110 });
  [["🛷", 250], ["🦌", 760], ["⛸️", 380], ["🧣", 640], ["🐧", 120]].forEach(([e, xx]) => spots.push({ x: xx, y: 900, e, s: 66 }));
  return {
    name: "Snowy town", spots: shuffle(spots, 1), topper: { x: 500, y: 200, e: "🎆", s: 140 },
    bg(x) {
      sky(x, "#0f172a", "#1e3a8a");
      hills(x, "#cbd5e1", 640, 30, 1);
      hills(x, "#f1f5f9", 720, 14);
    },
  };
}

function chocolates() { // February: fill the box of chocolates
  const spots = [];
  for (let r = 0; r < 5; r++) for (let c = 0; c < 6; c++) spots.push({ x: 215 + c * 114, y: 330 + r * 112 });
  const sweets = ["🍫", "🍓", "🍬", "🍒", "💝", "🧁", "🍪"];
  const order = shuffle(spots, 2).map((p, i) => ({ ...p, e: cyc(sweets, i), s: 72 }));
  order.push({ x: 500, y: 900, e: "💌", s: 90 });
  return {
    name: "Box of chocolates", spots: order, topper: { x: 500, y: 210, e: "🎀", s: 140 },
    bg(x) {
      sky(x, "#fda4af", "#be123c");
      roundRect(x, "#7f1d1d", 130, 250, 740, 600, 40);
      roundRect(x, "#991b1b", 150, 270, 700, 560, 30);
      for (let r = 0; r < 5; r++) for (let c = 0; c < 6; c++) ellipse(x, "#5b1414", 215 + c * 114, 330 + r * 112, 48, 44);
      rect(x, "#f43f5e", 480, 250, 40, 600);
    },
  };
}

function garden() { // March: plant the garden bed
  const spots = [];
  const rowsY = [640, 735, 830, 925];
  const flowers = ["🌷", "🌼", "🌱", "🌸", "🍀", "🌻", "🌹", "🪻"];
  rowsY.forEach((y, r) => { const n = r === 3 ? 6 : 7; for (let i = 0; i < n; i++) spots.push({ x: 100 + i * 135 + (r % 2) * 50, y, e: cyc(flowers, spots.length), s: 70 }); });
  [["🐝", 220, 380], ["🦋", 720, 330], ["🐦", 470, 260], ["🐌", 900, 560]].forEach(([e, xx, yy]) => spots.push({ x: xx, y: yy, e, s: 64 }));
  return {
    name: "Spring garden", spots: shuffle(spots, 3), topper: { x: 150, y: 150, e: "🌞", s: 150 },
    bg(x) {
      sky(x, "#7dd3fc", "#e0f2fe", 600);
      rect(x, "#65a30d", 0, 560, 1000, 50);
      rect(x, "#78350f", 0, 600, 1000, 400);
      for (const y of [640, 735, 830, 925]) rect(x, "#5c2a0b", 0, y + 28, 1000, 10);
    },
  };
}

function rainbow() { // April: the rainbow after the rain
  const colors = ["🔴", "🟠", "🟡", "🟢", "🔵", "🟣"];
  const spots = [];
  colors.forEach((e, band) => {
    const r = 430 - band * 55;
    for (let k = 0; k < 5; k++) {
      const a = Math.PI * (0.92 - k * 0.21);
      spots.push({ x: 500 + Math.cos(a) * r, y: 760 - Math.sin(a) * r, e, s: 64 });
    }
  });
  spots.push({ x: 860, y: 150, e: "☀️", s: 110 });
  return {
    name: "Rainbow", spots, topper: { x: 900, y: 800, e: "💰", s: 110 },
    bg(x) {
      sky(x, "#94a3b8", "#bae6fd", 760);
      for (const [cx, cy] of [[220, 170], [560, 120], [380, 240]]) { ellipse(x, "#e2e8f0", cx, cy, 120, 50); ellipse(x, "#f8fafc", cx + 50, cy - 25, 80, 45); }
      // Faint bands so the dots read as a rainbow while it fills in.
      ["#ef4444", "#f97316", "#eab308", "#22c55e", "#3b82f6", "#a855f7"].forEach((c, band) => {
        x.strokeStyle = c; x.globalAlpha = 0.22; x.lineWidth = 50;
        x.beginPath(); x.arc(500, 760, 430 - band * 55, Math.PI, 0); x.stroke();
      });
      x.globalAlpha = 1;
      hills(x, "#22c55e", 770, 20);
      hills(x, "#16a34a", 860, 25, 2);
    },
  };
}

function bouquet() { // May: build a bouquet
  const spots = [];
  const rings = [[1, 0], [6, 110], [10, 220], [14, 330]];
  for (const [n, r] of rings) for (let i = 0; i < n; i++) {
    const a = Math.PI * (0.05 + (0.9 * (i + 0.5)) / n);
    spots.push({ x: 500 + Math.cos(a) * r, y: 520 - Math.sin(a) * r * 0.95 });
  }
  const blooms = ["🌷", "🌹", "🌺", "🌸", "🌼", "🌻", "🪻", "🪷", "💮"];
  const order = shuffle(spots, 5).map((p, i) => ({ ...p, e: cyc(blooms, i), s: 76 }));
  return {
    name: "Bouquet", spots: order, topper: { x: 830, y: 230, e: "🦋", s: 110 },
    stems: { x: 500, y: 640 },
    bg(x) {
      sky(x, "#fce7f3", "#fbcfe8");
      rect(x, "#a16207", 0, 860, 1000, 140);
      poly(x, "#38bdf8", [[400, 600], [600, 600], [640, 870], [360, 870]]);
      poly(x, "rgba(255,255,255,.35)", [[420, 610], [450, 610], [440, 860], [400, 860]]);
    },
  };
}

function beach() { // June: a day at the beach
  const sandItems = ["🐚", "🦀", "🩴", "🕶️", "🏐", "🍉", "🪣", "🐚", "🦀", "⛱️", "🌴", "🐚"];
  const spots = [];
  for (let i = 0; i < 12; i++) spots.push({ x: 90 + (i % 6) * 165, y: 760 + Math.floor(i / 6) * 120, e: sandItems[i], s: 70 });
  for (let i = 0; i < 5; i++) spots.push({ x: 120 + i * 190, y: 560 + (i % 2) * 40, e: ["⛵", "🐬", "🏄", "🌊", "🐳"][i], s: 72 });
  for (let i = 0; i < 6; i++) spots.push({ x: 120 + i * 150, y: 180 + (i % 2) * 90, e: i % 3 ? "🕊️" : "☁️", s: 60 });
  for (let i = 0; i < 6; i++) spots.push({ x: 70 + i * 175, y: 690, e: ["🌴", "🧴", "🍹", "🦩", "🌴", "🧺"][i], s: 64 });
  spots.push({ x: 500, y: 880, e: "🏰", s: 120 });
  spots.push({ x: 850, y: 150, e: "☀️", s: 120 });
  return {
    name: "Beach day", spots: shuffle(spots, 6), topper: { x: 500, y: 420, e: "🌅", s: 130 },
    bg(x) {
      sky(x, "#38bdf8", "#bae6fd", 500);
      rect(x, "#0284c7", 0, 480, 1000, 160);
      rect(x, "#0ea5e9", 0, 480, 1000, 30);
      hills(x, "#fde68a", 650, 10);
    },
  };
}

function campsite() { // July: campsite under the fireworks
  const spots = [];
  for (let i = 0; i < 14; i++) spots.push({ x: 90 + (i % 7) * 135, y: 110 + Math.floor(i / 7) * 170 + (i % 2) * 50, e: ["🎆", "🎇", "✨"][i % 3], s: 80 });
  for (let i = 0; i < 6; i++) spots.push({ x: 60 + i * 180, y: 640, e: "🌲", s: 96 });
  [["⛺", 300, 780, 120], ["⛺", 700, 790, 110], ["🔥", 500, 840, 90], ["🛶", 860, 900, 80], ["🌭", 420, 920, 60], ["🍔", 580, 920, 60],
   ["🍉", 160, 900, 64], ["🦉", 60, 520, 64], ["🦌", 900, 740, 76], ["🎸", 240, 920, 60], ["🔦", 760, 930, 56]]
    .forEach(([e, xx, yy, s]) => spots.push({ x: xx, y: yy, e, s }));
  return {
    name: "Campsite fireworks", spots: shuffle(spots, 7), topper: { x: 500, y: 90, e: "🌕", s: 110 },
    bg(x) {
      sky(x, "#020617", "#312e81");
      poly(x, "#1e293b", [[0, 640], [180, 420], [360, 620], [560, 400], [780, 610], [1000, 440], [1000, 700], [0, 700]]);
      hills(x, "#14532d", 700, 10);
    },
  };
}

function aquarium() { // August: fill the aquarium
  const spots = [];
  for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) spots.push({ x: 180 + c * 160 + (r % 2) * 60 - 30, y: 260 + r * 110 });
  const fish = ["🐠", "🐟", "🐡", "🐙", "🐢", "🦑", "🐬", "🦐", "🪼", "🦈"];
  const order = shuffle(spots, 8).map((p, i) => ({ ...p, e: cyc(fish, i), s: 74 }));
  [["🪸", 200], ["🌿", 340], ["🐚", 480], ["🦀", 600], ["🪸", 740], ["🌿", 860]].forEach(([e, xx]) => order.push({ x: xx, y: 850, e, s: 72 }));
  return {
    name: "Aquarium", spots: order, topper: { x: 500, y: 180, e: "🐳", s: 120 },
    bg(x) {
      sky(x, "#1e293b", "#0f172a");
      roundRect(x, "#0369a1", 80, 120, 840, 800, 30);
      const g = x.createLinearGradient(0, 140, 0, 900);
      g.addColorStop(0, "#38bdf8"); g.addColorStop(1, "#0c4a6e");
      x.fillStyle = g; x.fillRect(100, 140, 800, 760);
      hills(x, "#fcd34d", 880, 12);
      rect(x, "#1e293b", 0, 920, 1000, 80);
      for (let i = 0; i < 12; i++) ellipse(x, "rgba(255,255,255,.35)", 150 + (i * 67) % 700, 180 + (i * 131) % 600, 8, 8);
    },
  };
}

function bookshelf() { // September: fill the bookshelf
  const spots = [];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 8; c++) spots.push({ x: 175 + c * 93, y: 255 + r * 190 });
  const books = ["📕", "📗", "📘", "📙", "📚", "📓", "🍎", "📔", "🪴", "📒", "🕯️", "🦉"];
  const order = shuffle(spots.slice(0, 31), 9).map((p, i) => ({ ...p, e: cyc(books, i), s: 74 }));
  return {
    name: "Bookshelf", spots: order, topper: { x: 500, y: 90, e: "🎓", s: 110 },
    bg(x) {
      sky(x, "#fef3c7", "#fde68a");
      rect(x, "#78350f", 110, 150, 780, 800);
      rect(x, "#92400e", 130, 170, 740, 760);
      for (let r = 0; r < 4; r++) rect(x, "#78350f", 110, 300 + r * 190, 780, 22);
    },
  };
}

function pumpkins() { // October: the pumpkin patch
  const spots = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) spots.push({ x: 100 + c * 160 + (r % 2) * 70, y: 680 + r * 110, e: "🎃", s: 84 });
  [["👻", 180, 220], ["👻", 820, 300], ["👻", 500, 380], ["🦇", 320, 150], ["🦇", 640, 200], ["🦇", 420, 300], ["🦇", 900, 140],
   ["🕸️", 70, 80], ["🧙", 860, 560], ["🐈‍⬛", 120, 560], ["🦉", 640, 520], ["🍬", 400, 560], ["🍭", 560, 600]]
    .forEach(([e, xx, yy]) => spots.push({ x: xx, y: yy, e, s: 70 }));
  return {
    name: "Pumpkin patch", spots: shuffle(spots, 10), topper: { x: 760, y: 140, e: "🌕", s: 150 },
    bg(x) {
      sky(x, "#1e1b4b", "#7c2d12", 640);
      hills(x, "#3f6212", 620, 18);
      for (let i = 0; i < 11; i++) rect(x, "#57534e", 40 + i * 92, 600, 14, 70);
      rect(x, "#57534e", 40, 615, 940, 10);
    },
  };
}

function feast() { // November: set the Thanksgiving table
  const spots = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 8; c++) if (!(r === 1 && (c === 3 || c === 4))) spots.push({ x: 150 + c * 100, y: 470 + r * 120 });
  spots.push({ x: 120, y: 700 }, { x: 880, y: 700 });
  const food = ["🥧", "🍠", "🌽", "🥔", "🍗", "🥖", "🍎", "🍇", "🧀", "🥗", "🍷", "🕯️", "🍂", "🥕", "🫘", "🍐"];
  const order = shuffle(spots, 11).map((p, i) => ({ ...p, e: cyc(food, i), s: 66 }));
  [["🍁", 120, 180], ["🍂", 340, 120], ["🍁", 600, 160], ["🍂", 860, 220], ["🌾", 70, 860], ["🌾", 930, 860]].forEach(([e, xx, yy]) => order.push({ x: xx, y: yy, e, s: 66 }));
  order.splice(4, 0, { x: 500, y: 590, e: "🦃", s: 130 }); // the turkey comes early
  return {
    name: "Thanksgiving table", spots: order, topper: { x: 500, y: 300, e: "🍽️", s: 100 },
    bg(x) {
      sky(x, "#fed7aa", "#fdba74");
      rect(x, "#7c2d12", 0, 780, 1000, 220);
      ellipse(x, "#92400e", 500, 590, 470, 230);
      ellipse(x, "#fef3c7", 500, 590, 440, 205);
    },
  };
}

const BUILDERS = [town, chocolates, garden, rainbow, bouquet, beach, campsite, aquarium, bookshelf, pumpkins, feast, tree];
const cache = {};

// The scene for month m (1–12).
export function sceneFor(m) {
  if (!cache[m]) cache[m] = BUILDERS[m - 1]();
  return cache[m];
}

// The calendar rewards for a month: day N gets spot N's piece.
export function scenePieces(m, count) {
  const sc = sceneFor(m);
  return Array.from({ length: count }, (_, i) => sc.spots[i % sc.spots.length].e);
}

// Draw a scene. states[i] per day: "done" | "dim" (shield or light day) | "gap"
// (missed) | "open" (today or still editable) | "future". stars[i]: twist done.
// gold[i]: a deep clean day (gold glow). full: every day logged (adds the topper). peek: show future pieces faintly.
export function drawScene(canvas, m, { states, stars = [], gold = [], full = false, peek = false, size = 1000 } = {}) {
  const sc = sceneFor(m);
  const x = canvas.getContext("2d");
  x.save();
  x.scale(size / 1000, size / 1000);
  sc.bg(x);
  x.textAlign = "center"; x.textBaseline = "middle";
  const emoji = (e, px) => { x.font = `${px}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`; };
  // Stems for the bouquet: drawn to every placed flower.
  if (sc.stems) {
    x.strokeStyle = "#15803d"; x.lineWidth = 7;
    states.forEach((st, i) => {
      if (st !== "done" && st !== "dim") return;
      const p = sc.spots[i];
      x.beginPath(); x.moveTo(sc.stems.x, sc.stems.y); x.lineTo(p.x, p.y + 20); x.stroke();
    });
  }
  states.forEach((st, i) => {
    const p = sc.spots[i];
    if (!p) return;
    const r = p.s * 0.55;
    if (st === "done" || st === "dim") {
      if (gold[i]) {
        // Deep clean day: the piece sits on a gold glow.
        const g = x.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 1.35);
        g.addColorStop(0, "rgba(253,224,71,.95)"); g.addColorStop(1, "rgba(253,224,71,0)");
        x.fillStyle = g; x.beginPath(); x.arc(p.x, p.y, r * 1.35, 0, Math.PI * 2); x.fill();
      }
      x.globalAlpha = st === "dim" ? 0.4 : 1;
      emoji(p.e, p.s); x.fillText(p.e, p.x, p.y);
      x.globalAlpha = 1;
      if (stars[i]) { emoji("✨", p.s * 0.45); x.fillText("✨", p.x + r * 0.9, p.y - r * 0.9); }
    } else if (st === "gap") {
      // Missed: an empty, crossed-out spot.
      x.setLineDash([10, 8]); x.lineWidth = 5; x.strokeStyle = "rgba(248,113,113,.85)";
      x.beginPath(); x.arc(p.x, p.y, r, 0, Math.PI * 2); x.stroke();
      x.setLineDash([]);
      x.beginPath(); x.moveTo(p.x - r * 0.5, p.y - r * 0.5); x.lineTo(p.x + r * 0.5, p.y + r * 0.5); x.stroke();
    } else if (st === "open") {
      x.lineWidth = 6; x.strokeStyle = "#fde047";
      x.beginPath(); x.arc(p.x, p.y, r, 0, Math.PI * 2); x.stroke();
      emoji("✨", p.s * 0.5); x.fillText("✨", p.x, p.y);
    } else {
      // Future: a faint placeholder (or a faint preview of the piece).
      if (peek && st === "future") { x.globalAlpha = 0.25; emoji(p.e, p.s); x.fillText(p.e, p.x, p.y); x.globalAlpha = 1; }
      else { x.setLineDash([4, 10]); x.lineWidth = 4; x.strokeStyle = "rgba(255,255,255,.35)"; x.beginPath(); x.arc(p.x, p.y, r * 0.7, 0, Math.PI * 2); x.stroke(); x.setLineDash([]); }
    }
  });
  if (full) { const t = sc.topper; emoji(t.e, t.s); x.fillText(t.e, t.x, t.y); }
  x.restore();
  return sc;
}

// Which spot (day index) is at canvas point (px, py) on a canvas of `size`.
export function spotAt(m, count, px, py, size) {
  const sc = sceneFor(m);
  const k = 1000 / size;
  let best = -1, bestD = Infinity;
  for (let i = 0; i < count; i++) {
    const p = sc.spots[i];
    const d = Math.hypot(p.x - px * k, p.y - py * k);
    if (d < p.s * 0.8 && d < bestD) { best = i; bestD = d; }
  }
  return best;
}
