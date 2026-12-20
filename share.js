// share.js — draws a share card on a canvas (on the phone, no server)
// and hands it to the share sheet. Falls back to a download.

import { APP_NAME } from "./config.js";

// card: { title, bigEmoji, big, bigLabel, rows: [[label, value]], footer }
export function drawCard(card) {
  const W = 1080, H = 1350;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const x = c.getContext("2d");
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#38bdf8");
  g.addColorStop(1, "#1d4ed8");
  x.fillStyle = g;
  x.fillRect(0, 0, W, H);
  // Soft bubbles for decoration.
  x.strokeStyle = "rgba(255,255,255,.18)";
  x.lineWidth = 6;
  [[160, 220, 70], [930, 160, 50], [880, 1180, 90], [120, 1120, 40], [990, 640, 30]].forEach(([cx, cy, r]) => {
    x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.stroke();
  });
  const font = (size, weight = 700) => `${weight} ${size}px -apple-system, "Segoe UI", system-ui, sans-serif`;
  x.fillStyle = "#fff";
  x.textAlign = "center";
  x.font = font(44, 600);
  x.globalAlpha = 0.85;
  x.fillText(APP_NAME.toUpperCase(), W / 2, 130);
  x.globalAlpha = 1;
  x.font = font(64);
  x.fillText(card.title, W / 2, 230);
  x.font = font(170, 400);
  x.fillText(card.bigEmoji, W / 2, 470);
  x.font = font(190, 800);
  x.fillText(card.big, W / 2, 680);
  x.font = font(52, 600);
  x.fillText(card.bigLabel, W / 2, 760);
  // Rows in a translucent panel.
  const rows = card.rows.slice(0, 6);
  const top = 810, rowH = 64, pad = 70;
  x.fillStyle = "rgba(255,255,255,.16)";
  roundRect(x, pad, top, W - pad * 2, rows.length * rowH + 40, 36);
  x.fill();
  rows.forEach(([label, value], i) => {
    const y = top + 70 + i * rowH;
    x.textAlign = "left"; x.font = font(40, 500); x.fillStyle = "rgba(255,255,255,.85)";
    x.fillText(label, pad + 40, y);
    x.textAlign = "right"; x.font = font(42, 700); x.fillStyle = "#fff";
    x.fillText(value, W - pad - 40, y);
  });
  x.textAlign = "center"; x.font = font(34, 500); x.fillStyle = "rgba(255,255,255,.8)";
  x.fillText(card.footer || "", W / 2, H - 46);
  return c;
}

function roundRect(x, l, t, w, h, r) {
  x.beginPath();
  x.moveTo(l + r, t);
  x.arcTo(l + w, t, l + w, t + h, r);
  x.arcTo(l + w, t + h, l, t + h, r);
  x.arcTo(l, t + h, l, t, r);
  x.arcTo(l, t, l + w, t, r);
  x.closePath();
}

export async function shareCard(card, filename) {
  return shareCanvas(drawCard(card), filename);
}

// Hand any canvas to the share sheet (or download it).
export async function shareCanvas(canvas, filename) {
  const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
  const file = new File([blob], filename, { type: "image/png" });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (err) { if (err.name !== "AbortError") throw err; }
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
