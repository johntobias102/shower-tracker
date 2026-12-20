// views/skin.js — weekly skin check-in: photo, 1–5 rating, note, and a timeline.
// Photos stay on the phone, in their own IndexedDB store (phase 3 can read them later).

import { put, del } from "../db.js";
import { h, fmtDate } from "../ui.js";

const form = { photo: null, rating: 0, note: "" }; // survives re-renders
let pair = null; // [beforeId, afterId] picked for the compare card
let urls = [];                                       // object URLs to free on the next render

// Shrink a photo to about 1080 px on the long side, as JPEG.
export async function resizePhoto(file, maxSide = 1080) {
  const src = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error("Could not read that photo."));
      i.src = src;
    });
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.85));
  } finally {
    URL.revokeObjectURL(src);
  }
}

const objectURL = (blob) => { const u = URL.createObjectURL(blob); urls.push(u); return u; };

export function render(root, ctx) {
  const { state, refresh } = ctx;
  urls.forEach((u) => URL.revokeObjectURL(u));
  urls = [];
  const checks = [...state.data.skinChecks].sort((a, b) => (a.date < b.date ? 1 : -1)); // newest first
  const last = checks[0];
  const daysSince = last ? Math.round((new Date(state.today) - new Date(last.date)) / 864e5) : null;
  const redraw = () => { root.replaceChildren(); render(root, ctx); };

  const fileInput = h("input", {
    type: "file", accept: "image/*", hidden: true,
    onchange: async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try { form.photo = await resizePhoto(file); } catch (err) { alert(err.message); }
      redraw();
    },
  });

  async function save() {
    if (!form.rating) return alert("Pick a rating from 1 to 5.");
    await put("skinChecks", {
      id: `${state.today}-${Date.now()}`,
      date: state.today,
      rating: form.rating,
      note: form.note.trim(),
      photo: form.photo, // Blob or null
    });
    Object.assign(form, { photo: null, rating: 0, note: "" });
    await refresh();
  }

  // Rating trend, oldest to newest.
  const series = [...checks].reverse();
  let trend = null;
  if (series.length >= 2) {
    const W = 320, H = 90, step = (W - 20) / (series.length - 1);
    const pts = series.map((c, i) => [10 + i * step, H - 10 - ((c.rating - 1) / 4) * (H - 20)]);
    trend = h("div.card", h("b", "Rating trend"));
    const box = h("div");
    box.innerHTML = `<svg class="trend" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Skin rating trend">
      <polyline points="${pts.map((p) => p.join(",")).join(" ")}"/>
      ${pts.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="4"/>`).join("")}</svg>`;
    trend.append(box);
  }

  // ---- Compare: first vs latest photo (or any two), with a slider ----
  const withPhoto = series.filter((c) => c.photo);
  let compare = null;
  if (withPhoto.length >= 2) {
    const ids = withPhoto.map((c) => c.id);
    if (!pair || !ids.includes(pair[0]) || !ids.includes(pair[1])) pair = [ids[0], ids[ids.length - 1]];
    const [a, b] = pair.map((id) => withPhoto.find((c) => c.id === id));
    const label = (c) => `${fmtDate(c.date, { month: "short", day: "numeric", year: "numeric" })} · ${c.rating}/5`;
    const pick = (n) => {
      const sel = h("select", { "aria-label": n ? "After photo" : "Before photo", onchange: (e) => { pair[n] = e.target.value; redraw(); } },
        withPhoto.map((c) => h("option", { value: c.id }, label(c))));
      sel.value = pair[n];
      return sel;
    };
    const top = h("div.cmp-top", h("img", { src: objectURL(b.photo), alt: "After" }));
    const slider = h("input.cmp-range", { type: "range", min: "0", max: "100", value: "50", "aria-label": "Slide between photos",
      oninput: (e) => { top.style.clipPath = `inset(0 0 0 ${e.target.value}%)`; line.style.left = e.target.value + "%"; } });
    const line = h("div.cmp-line");
    top.style.clipPath = "inset(0 0 0 50%)";
    compare = h("div.card.stack",
      h("b", "Compare"),
      h("div.cmp-picks", h("div", h("div.small.muted", "Before"), pick(0)), h("div", h("div.small.muted", "After"), pick(1))),
      h("div.cmp", h("img", { src: objectURL(a.photo), alt: "Before" }), top, line),
      slider,
      h("div.small.muted", `${Math.round((new Date(b.date) - new Date(a.date)) / 864e5)} days apart · rating ${a.rating} → ${b.rating}`));
  }

  root.append(...[
    ctx.back ? h("button.ghost.back", { onclick: ctx.back }, "‹ Back") : null,
    h("h1", "Skin"),
    h("p.muted.small", last
      ? (daysSince >= 7 ? `Last check-in ${daysSince} days ago. Time for this week's.` : `Last check-in ${daysSince === 0 ? "today" : daysSince + " days ago"}. Next one in ${7 - daysSince} days.`)
      : "Once a week: a photo in the same light, a quick rating, and a note."),
    h("div.card.stack",
      fileInput,
      form.photo ? h("img.preview", { src: objectURL(form.photo), alt: "New check-in photo" }) : null,
      h("button.secondary", { onclick: () => fileInput.click() }, form.photo ? "Change photo" : "📷 Take or pick a photo"),
      h("div", h("div.small.muted", { style: "margin-bottom:6px" }, "How's your skin? (1 rough, 5 great)"),
        h("div.stars", [1, 2, 3, 4, 5].map((n) =>
          h("button", { "aria-pressed": String(form.rating === n), onclick: () => { form.rating = n; redraw(); } }, n)))),
      h("textarea", { placeholder: "Note (optional)", oninput: (e) => { form.note = e.target.value; } }, form.note),
      h("button", { onclick: save }, "Save check-in")),
    compare,
    trend,
    checks.length ? h("h2", "Timeline") : null,
    checks.length ? h("ul.timeline", checks.map((c) =>
      h("li",
        c.photo ? h("img", { src: objectURL(c.photo), alt: "" }) : h("div.noimg"),
        h("div.grow",
          h("b", fmtDate(c.date, { month: "short", day: "numeric", year: "numeric" })),
          h("div", "★".repeat(c.rating) + "☆".repeat(5 - c.rating)),
          c.note ? h("div.small.muted", c.note) : null),
        h("button.ghost", {
          "aria-label": "Delete check-in",
          onclick: async () => { if (confirm("Delete this check-in?")) { await del("skinChecks", c.id); refresh(); } },
        }, "🗑")))) : null,
  ].filter(Boolean));
}
