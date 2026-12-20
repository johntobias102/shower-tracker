// views/feedback.js — notes to the developer about what to change.
// You write items here. Copy or Share sends the unsent ones as text (paste them
// into the Claude chat). The developer sets each item's status in
// feedback-status.json on this app's own site; the app reads it when you open
// this tab. Statuses: not_started → in_progress → r4r (ready for review) → completed.

import { put, del } from "../db.js";
import { APP_NAME } from "../config.js";
import { h, fmtDate } from "../ui.js";

const STATUS = {
  not_started: { label: "Not started", emoji: "⚪" },
  in_progress: { label: "In progress", emoji: "🔵" },
  r4r:         { label: "Ready for review", emoji: "🟡" },
  completed:   { label: "Completed", emoji: "✅" },
};

let draft = "";           // the new-item text, kept across redraws
let followUp = {};        // id -> follow-up text while sending an item back
let msg = "";             // one-line status after copy/share/sync
let lastSync = null;      // when statuses were last fetched

// Pull the developer's statuses from feedback-status.json (same site, no cache).
// An entry wins if it is newer than the last change made on the phone.
export async function syncStatuses(state, refresh) {
  try {
    const res = await fetch(`feedback-status.json?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return false;
    const remote = (await res.json()).items || {};
    let changed = 0;
    for (const f of state.data.feedback) {
      const r = remote[f.id];
      if (r && r.at && r.at > (f.statusAt || "") && STATUS[r.status]) {
        await put("feedback", { ...f, status: r.status, note: r.note || "", statusAt: r.at });
        changed++;
      }
    }
    lastSync = new Date();
    if (changed && refresh) await refresh();
    return true;
  } catch { return false; } // offline: keep what we have
}
export const onEnter = () => { msg = ""; };

// The text that goes to Claude.
function exportText(items) {
  const lines = items.map((f) => {
    const st = STATUS[f.status].label;
    return `${f.id} [${st}] (${fmtDate(f.createdAt.slice(0, 10))})\n${f.text}`;
  });
  return `${APP_NAME} feedback (${items.length} item${items.length === 1 ? "" : "s"}):\n\n${lines.join("\n\n")}`;
}

export function render(root, ctx) {
  const { state, refresh } = ctx;
  const all = state.data.feedback || [];
  const redraw = () => { root.replaceChildren(); render(root, ctx); };
  const now = () => new Date().toISOString();
  if (!lastSync) syncStatuses(state, refresh).then((ok) => { if (ok) redraw(); });

  async function add() {
    const text = draft.trim();
    if (!text) return;
    const n = Math.max(0, ...all.map((f) => f.n)) + 1;
    await put("feedback", { id: `F${n}`, n, text, createdAt: now(), status: "not_started", statusAt: now(), note: "", sentAt: null });
    draft = ""; msg = "";
    await refresh();
  }
  const unsent = all.filter((f) => !f.sentAt && f.status !== "completed");
  async function markSent(items) {
    for (const f of items) await put("feedback", { ...f, sentAt: now() });
  }
  async function copy() {
    const text = exportText(unsent);
    try { await navigator.clipboard.writeText(text); }
    catch {
      // Older Safari: select a hidden textarea and copy.
      const ta = h("textarea", { style: "position:fixed;opacity:0" }, text);
      document.body.append(ta); ta.select(); document.execCommand("copy"); ta.remove();
    }
    await markSent(unsent);
    msg = `Copied ${unsent.length}. Paste it into your Claude chat.`;
    await refresh();
  }
  async function share() {
    try { await navigator.share({ text: exportText(unsent) }); }
    catch (e) { if (e && e.name === "AbortError") return; return copy(); }
    await markSent(unsent);
    msg = `Shared ${unsent.length}.`;
    await refresh();
  }

  const card = (f) => {
    const st = STATUS[f.status];
    const actions = [];
    if (f.status === "r4r") {
      const box = h("textarea", { placeholder: "What still needs to change? (optional)", value: followUp[f.id] || "",
        oninput: (e) => { followUp[f.id] = e.target.value; } });
      actions.push(box, h("div.row", { style: "margin-top:8px" },
        h("button.grow", { onclick: async () => { await put("feedback", { ...f, status: "completed", statusAt: now() }); refresh(); } }, "✓ Looks good"),
        h("button.secondary.grow", { onclick: async () => {
          const extra = (followUp[f.id] || "").trim();
          delete followUp[f.id];
          await put("feedback", { ...f, status: "not_started", statusAt: now(), sentAt: null,
            text: extra ? `${f.text}\n\nFollow-up (${fmtDate(now().slice(0, 10))}): ${extra}` : f.text });
          refresh();
        } }, "↩ Needs changes")));
    }
    if (f.status === "not_started" && !f.sentAt) {
      actions.push(h("div.row", { style: "margin-top:6px" }, h("span.grow"),
        h("button.ghost", { onclick: async () => { if (confirm(`Delete ${f.id}?`)) { await del("feedback", f.id); refresh(); } } }, "Delete")));
    }
    return h("div.card.fb-item.fb-" + f.status,
      h("div.row.small",
        h("b", f.id), h("span.muted.grow", fmtDate(f.createdAt.slice(0, 10), { month: "short", day: "numeric" })),
        h("span.fb-pill", `${st.emoji} ${st.label}`)),
      h("p.fb-text", f.text),
      f.note ? h("div.fb-note", h("b", "Claude: "), f.note) : null,
      f.status === "not_started" ? h("span.small.muted", f.sentAt ? "Sent, waiting for Claude" : "Not sent yet") : null,
      actions);
  };
  const section = (status) => {
    const list = all.filter((f) => f.status === status).sort((a, b) => b.n - a.n);
    if (!list.length) return null;
    const st = STATUS[status];
    if (status === "completed") {
      return h("details.fb-done", h("summary", `${st.emoji} ${st.label} (${list.length})`), list.map(card));
    }
    return [h("h2", `${st.emoji} ${st.label} (${list.length})`), list.map(card)];
  };

  const input = h("textarea", { placeholder: "What should change? Be specific: which screen, what you expected, what happened.", value: draft, "aria-label": "New feedback",
    oninput: (e) => { draft = e.target.value; } });

  root.append(...[
    h("h1", "Feedback"),
    h("div.card",
      input,
      h("button", { style: "width:100%;margin-top:8px", onclick: add }, "Add")),
    h("div.card.fb-send",
      h("div.row",
        h("span.grow.small", unsent.length ? `${unsent.length} not sent yet` : "Everything is sent."),
        h("button.secondary", { disabled: !unsent.length, onclick: copy }, "📋 Copy"),
        navigator.share ? h("button.secondary", { disabled: !unsent.length, onclick: share }, "📤 Share") : null),
      h("p.small.muted", { style: "margin:6px 0 0" }, msg || "Send new items to your Claude chat. Claude sets the status; it shows up here next time you open this tab.")),
    section("r4r"),
    section("in_progress"),
    section("not_started"),
    section("completed"),
    all.length ? null : h("p.muted.center", "Nothing yet. Add what you'd like changed."),
    h("div.row.small.muted", { style: "margin-top:12px" },
      h("span.grow", lastSync ? `Statuses checked ${lastSync.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}` : "Statuses not checked yet"),
      h("button.ghost", { onclick: async () => { msg = (await syncStatuses(state, refresh)) ? "Statuses updated." : "Couldn't reach the site. Try again online."; redraw(); } }, "↻ Check")),
  ].flat(2).filter(Boolean));
}
