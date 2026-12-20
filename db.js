// db.js — small promise wrapper around IndexedDB.
// Stores only the raw log. Points, streaks, shields and levels are computed in scoring.js.

import { APP_NAME, SCHEMA_VERSION, DEFAULT_ITEMS, DEFAULT_SETTINGS } from "./config.js";

// Fixed name: the app was first called Shower Tracker. Renaming the app must not
// change this, or the phone would open an empty database.
const DB_NAME = "shower-tracker";
export const STORES = ["items", "days", "skinChecks", "badges", "settings", "gear", "feedback"];

let dbPromise = null;

// Each step upgrades from one schema version to the next. Add new steps at the end.
function migrate(db, oldVersion, tx) {
  if (oldVersion < 1) {
    db.createObjectStore("items", { keyPath: "id" });
    db.createObjectStore("days", { keyPath: "date" });        // date = YYYY-MM-DD local
    db.createObjectStore("skinChecks", { keyPath: "id" });    // photos live here for phase 3
    db.createObjectStore("badges", { keyPath: "badgeId" });
    db.createObjectStore("settings", { keyPath: "key" });
    seedDefaults(tx);
  }
  if (oldVersion < 2) {
    // Gear: products and tools. Shower entries list the gear ids used.
    db.createObjectStore("gear", { keyPath: "id" });
  }
  if (oldVersion >= 1 && oldVersion < 3) {
    // Mouthwash splits into morning and night, like brushing. The old item keeps
    // its id (and its history) as the morning one; night slots in right after it.
    const store = tx.objectStore("items");
    store.getAll().onsuccess = (e) => {
      const all = e.target.result;
      const mw = all.find((i) => i.id === "mouthwash");
      if (!mw || all.some((i) => i.id === "mouthwash_pm")) return;
      if (mw.name === "Mouthwash") store.put({ ...mw, name: "Mouthwash (morning)" });
      all.filter((i) => i.order > mw.order).forEach((i) => store.put({ ...i, order: i.order + 1 }));
      store.put({ ...mw, id: "mouthwash_pm", name: "Mouthwash (night)", order: mw.order + 1, builtIn: false });
    };
  }
  if (oldVersion < 4) {
    // Feedback: notes for the developer, with a status the developer sets.
    db.createObjectStore("feedback", { keyPath: "id" });
  }
  // if (oldVersion < 5) { ... next migration ... }
}

function seedDefaults(tx) {
  const items = tx.objectStore("items");
  DEFAULT_ITEMS.forEach((item) => items.put(item));
  const settings = tx.objectStore("settings");
  Object.entries(DEFAULT_SETTINGS).forEach(([key, value]) => settings.put({ key, value }));
}

export function openDB() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, SCHEMA_VERSION);
      req.onupgradeneeded = (e) => migrate(req.result, e.oldVersion, req.transaction);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

// Turn an IDBRequest into a promise.
const wrap = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

async function store(name, mode = "readonly") {
  const db = await openDB();
  return db.transaction(name, mode).objectStore(name);
}

export async function getAll(name) { return wrap((await store(name)).getAll()); }
export async function get(name, key) { return wrap((await store(name)).get(key)); }
export async function put(name, value) { return wrap((await store(name, "readwrite")).put(value)); }
export async function del(name, key) { return wrap((await store(name, "readwrite")).delete(key)); }

// Write many records across stores in one transaction.
export async function putMany(records /* { storeName: [values] } */, { clearFirst = false } = {}) {
  const db = await openDB();
  const names = Object.keys(records);
  const tx = db.transaction(names, "readwrite");
  for (const name of names) {
    const s = tx.objectStore(name);
    if (clearFirst) s.clear();
    for (const v of records[name]) s.put(v);
  }
  return new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
}

// ---- Settings: stored as { key, value } rows, read as one object. ----
export async function getSettings() {
  const rows = await getAll("settings");
  const out = { ...DEFAULT_SETTINGS };
  rows.forEach((r) => { out[r.key] = r.value; });
  return out;
}
export async function setSetting(key, value) { return put("settings", { key, value }); }

// ---- Load everything scoring needs in one go. ----
export async function loadAll() {
  const [items, dayRows, skinChecks, badgeRows, settings, gear, feedback] = await Promise.all([
    getAll("items"), getAll("days"), getAll("skinChecks"), getAll("badges"), getSettings(), getAll("gear"), getAll("feedback"),
  ]);
  feedback.sort((a, b) => a.n - b.n);
  gear.sort((a, b) => (a.addedAt < b.addedAt ? -1 : 1));
  items.sort((a, b) => a.order - b.order);
  const days = {};
  dayRows.forEach((d) => { days[d.date] = d; });
  const badges = {};
  badgeRows.forEach((b) => { badges[b.badgeId] = b.firstUnlockedAt; });
  return { items, days, skinChecks, badges, settings, gear, feedback };
}

// Wipe every store and reseed the default checklist and settings.
export async function resetAll() {
  const db = await openDB();
  const tx = db.transaction(STORES, "readwrite");
  STORES.forEach((n) => tx.objectStore(n).clear());
  seedDefaults(tx);
  return new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
}
