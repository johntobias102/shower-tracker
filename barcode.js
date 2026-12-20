// barcode.js — reads UPC-A / EAN-13 barcodes from images. No libraries.
// How it works: sample straight lines across the image, turn light/dark into
// bar widths, then match the widths against the EAN-13 digit patterns and
// check the final check digit. Pure functions; the camera UI lives in scanner.js.

// Bar widths (in modules) for each digit's "L" code. "G" codes are these reversed;
// right-hand "R" codes have the same widths as L.
const L = ["3211", "2221", "2122", "1411", "1132", "1231", "1114", "1312", "1213", "3112"]
  .map((s) => [...s].map(Number));
const G = L.map((w) => [...w].reverse());
// Which left-hand digits use L or G encodes the first digit.
const PARITY = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];

export function checksumOK(code) {
  if (!/^\d{13}$/.test(code)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(code[i]) * (i % 2 ? 3 : 1);
  return (10 - (sum % 10)) % 10 === Number(code[12]);
}

// Normalize a typed UPC-A (12) or EAN-13 (13) number to 13 digits, or null.
export function normalizeCode(text) {
  const digits = String(text).replace(/\D/g, "");
  const code = digits.length === 12 ? "0" + digits : digits;
  return checksumOK(code) ? code : null;
}
// Show US codes as 12-digit UPC.
export const displayCode = (code) => (code && code.length === 13 && code[0] === "0" ? code.slice(1) : code);

// Best digit for 4 bar widths. Returns { d, par, err } or null.
function matchDigit(w, allowG) {
  const s = w[0] + w[1] + w[2] + w[3];
  let best = null;
  for (let d = 0; d < 10; d++) {
    for (const [par, table] of allowG ? [["L", L], ["G", G]] : [["L", L]]) {
      const p = table[d];
      let err = 0;
      for (let i = 0; i < 4; i++) err += Math.abs((w[i] * 7) / s - p[i]);
      if (!best || err < best.err) best = { d, par, err };
    }
  }
  return best && best.err < 2 ? best : null; // the check digit catches bad reads
}

// Guard bars should each be about one module wide.
const guardOK = (ws, m) => ws.every((x) => x > m * 0.4 && x < m * 1.9);

// Try to decode EAN-13 from alternating runs; runs[firstDark] is the first dark one.
function decodeRuns(runs, firstDark) {
  for (let i = firstDark; i + 59 <= runs.length; i += 2) {
    const seg = runs.slice(i, i + 59);
    const m = seg.reduce((a, b) => a + b, 0) / 95;
    if (!guardOK(seg.slice(0, 3), m) || !guardOK(seg.slice(27, 32), m) || !guardOK(seg.slice(56, 59), m)) continue;
    // Quiet zone: the light run before the start guard should be wide.
    // (The run touching the image edge is cut off, so it isn't checked.)
    if (i > 1 && runs[i - 1] < m * 3) continue;
    let parity = "", digits = "", ok = true;
    for (let k = 0; k < 6 && ok; k++) {
      const r = matchDigit(seg.slice(3 + 4 * k, 7 + 4 * k), true);
      if (!r) ok = false; else { digits += r.d; parity += r.par; }
    }
    for (let k = 0; k < 6 && ok; k++) {
      const r = matchDigit(seg.slice(32 + 4 * k, 36 + 4 * k), false);
      if (!r) ok = false; else digits += r.d;
    }
    if (!ok) continue;
    const first = PARITY.indexOf(parity);
    if (first < 0) continue;
    const code = first + digits;
    if (checksumOK(code)) return code;
  }
  return null;
}

// Light/dark runs along a line of brightness values, with sub-pixel edges.
// thresh(i) gives the cut-off at position i. Returns { runs, firstDark }.
function lineRuns(v, thresh) {
  const n = v.length;
  const edges = [];
  let dark = v[0] < thresh(0);
  const startDark = dark;
  for (let i = 1; i < n; i++) {
    const t = thresh(i);
    const d = v[i] < t;
    if (d !== dark) {
      const a = v[i - 1], b = v[i];
      const f = b === a ? 0.5 : Math.min(1, Math.max(0, (t - a) / (b - a)));
      edges.push(i - 1 + f);
      dark = d;
    }
  }
  const runs = [];
  let prev = 0;
  for (const e of edges) { runs.push(e - prev); prev = e; }
  runs.push(n - prev);
  return { runs, firstDark: startDark ? 0 : 1 };
}

// Runs from edges found as peaks of the brightness slope. Copes with blur
// better than a fixed cut-off, because thin bars blur but still slope.
function edgeRuns(v, minStep) {
  const n = v.length;
  const d = new Float32Array(n - 1);
  for (let i = 0; i < n - 1; i++) d[i] = v[i + 1] - v[i];
  const edges = []; // { pos, sign }
  for (let i = 1; i < n - 2; i++) {
    const a = d[i];
    if (Math.abs(a) < minStep) continue;
    if (Math.abs(a) >= Math.abs(d[i - 1]) && Math.abs(a) > Math.abs(d[i + 1]) && Math.sign(a) !== 0) {
      // Parabola through three slope samples gives a sub-pixel peak.
      const y0 = Math.abs(d[i - 1]), y1 = Math.abs(a), y2 = Math.abs(d[i + 1]);
      const den = y0 - 2 * y1 + y2;
      const off = den === 0 ? 0 : (0.5 * (y0 - y2)) / den;
      const e = { pos: i + 0.5 + off, sign: Math.sign(a) };
      const last = edges[edges.length - 1];
      if (last && last.sign === e.sign) {
        // Two edges the same way in a row: keep the stronger one.
        if (y1 > last.mag) edges[edges.length - 1] = { ...e, mag: y1 };
      } else edges.push({ ...e, mag: y1 });
    }
  }
  if (edges.length < 60) return null;
  const runs = [edges[0].pos];
  for (let k = 1; k < edges.length; k++) runs.push(edges[k].pos - edges[k - 1].pos);
  runs.push(n - edges[edges.length - 1].pos);
  // After a falling edge (sign -1) the line is dark. runs[k+1] follows edges[k].
  return { runs, firstDark: edges[0].sign < 0 ? 1 : 2 };
}

// Decode one line of brightness values (either direction, two threshold styles).
export function decodeLine(values) {
  const n = values.length;
  if (n < 95) return null;
  // Light smoothing removes sensor noise.
  const v = new Float32Array(n);
  for (let i = 0; i < n; i++) v[i] = (values[Math.max(0, i - 1)] + 2 * values[i] + values[Math.min(n - 1, i + 1)]) / 4;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { if (v[i] < lo) lo = v[i]; if (v[i] > hi) hi = v[i]; }
  if (hi - lo < 30) return null; // no contrast, nothing to read
  const globalT = () => (lo + hi) / 2;
  // Local threshold: midpoint of min/max in a sliding window (handles glare and shadow).
  const w = Math.max(12, Math.round(n / 12));
  const local = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let a = Infinity, b = -Infinity;
    for (let j = Math.max(0, i - w); j < Math.min(n, i + w); j += 2) { if (v[j] < a) a = v[j]; if (v[j] > b) b = v[j]; }
    local[i] = b - a < 25 ? (lo + hi) / 2 : (a + b) / 2;
  }
  const localT = (i) => local[i];
  const rev = Float32Array.from(v).reverse();
  const localRev = Float32Array.from(local).reverse();
  for (const [line, t] of [[v, globalT], [v, localT], [rev, globalT], [rev, (i) => localRev[i]]]) {
    const { runs, firstDark } = lineRuns(line, t);
    const code = decodeRuns(runs, firstDark);
    if (code) return code;
  }
  // Slope-based edges, on the raw and the smoothed line, both directions.
  const raw = Float32Array.from(values);
  for (const line of [raw, v]) {
    for (const dir of [line, Float32Array.from(line).reverse()]) {
      const er = edgeRuns(dir, (hi - lo) * 0.08);
      const code = er && decodeRuns(er.runs, er.firstDark);
      if (code) return code;
    }
  }
  return null;
}

// Scan an ImageData across many rows (and columns, for a sideways barcode).
// Returns the code seen most often, or null.
export function decodeImageData({ data, width, height }, { lines = 24, columns = true } = {}) {
  const lum = (x, y) => {
    const p = (y * width + x) * 4;
    return data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114;
  };
  const votes = {};
  const vote = (c) => { if (c) votes[c] = (votes[c] || 0) + 1; };
  for (let k = 1; k <= lines; k++) {
    const y = Math.floor((height * k) / (lines + 1));
    const row = new Float32Array(width);
    for (let x = 0; x < width; x++) row[x] = lum(x, y);
    vote(decodeLine(row));
  }
  if (columns) {
    for (let k = 1; k <= lines; k++) {
      const x = Math.floor((width * k) / (lines + 1));
      const col = new Float32Array(height);
      for (let y = 0; y < height; y++) col[y] = lum(x, y);
      vote(decodeLine(col));
    }
  }
  const best = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
  return best ? best[0] : null;
}
