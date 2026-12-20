// backup.js — export everything to one JSON file, and import it back.
// iOS can clear website data, so this file is the only safety net.

import { APP_NAME, SCHEMA_VERSION } from "./config.js";
import { getAll, putMany, setSetting, STORES } from "./db.js";

// ---- Blob <-> base64 data URL (for skin photos) ----
const blobToDataURL = (blob) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(r.result);
  r.onerror = () => rej(r.error);
  r.readAsDataURL(blob);
});
function dataURLToBlob(url) {
  const [head, b64] = url.split(",");
  const type = (head.match(/data:([^;]+)/) || [])[1] || "image/jpeg";
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

export async function buildBackup(includePhotos) {
  const out = { app: APP_NAME, schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), includesPhotos: includePhotos, stores: {} };
  for (const name of STORES) out.stores[name] = await getAll(name);
  out.stores.skinChecks = await Promise.all(out.stores.skinChecks.map(async (c) => ({
    ...c,
    photo: includePhotos && c.photo instanceof Blob ? await blobToDataURL(c.photo) : null,
  })));
  return out;
}

// Build the file and hand it to the share sheet, or fall back to a download.
// Returns true if the file went somewhere.
export async function exportBackup(includePhotos) {
  const data = await buildBackup(includePhotos);
  const stamp = data.exportedAt.slice(0, 10);
  const name = `${APP_NAME.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-backup-${stamp}.json`;
  const file = new File([JSON.stringify(data)], name, { type: "application/json" });

  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: `${APP_NAME} backup` });
    } catch (err) {
      if (err.name === "AbortError") return false; // user closed the share sheet
      throw err;
    }
  } else {
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  await setSetting("lastExportAt", data.exportedAt);
  return true;
}

// Check the file's shape before touching any data. Returns { ok, error, summary }.
export function validateBackup(obj) {
  if (!obj || typeof obj !== "object" || !obj.stores) return { ok: false, error: "This isn't a backup file." };
  if (typeof obj.schemaVersion !== "number") return { ok: false, error: "The backup has no schema version." };
  if (obj.schemaVersion > SCHEMA_VERSION) return { ok: false, error: "This backup is from a newer version of the app. Update first." };
  if (!obj.stores.gear) obj.stores.gear = []; // v1 backups predate gear
  if (!obj.stores.feedback) obj.stores.feedback = []; // before v4
  for (const name of STORES) {
    if (!Array.isArray(obj.stores[name])) return { ok: false, error: `The backup is missing "${name}".` };
  }
  const days = obj.stores.days;
  if (!days.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date) && Array.isArray(d.entries)))
    return { ok: false, error: "Some days in the backup are malformed." };
  if (!obj.stores.items.some((i) => i.builtIn)) return { ok: false, error: "The backup has no Routine item." };
  const dates = days.map((d) => d.date).sort();
  return {
    ok: true,
    summary: {
      exportedAt: obj.exportedAt,
      days: days.length,
      showers: days.reduce((n, d) => n + d.entries.filter((e) => e.itemId === "shower").length, 0),
      firstDay: dates[0] || null,
      lastDay: dates[dates.length - 1] || null,
      items: obj.stores.items.length,
      skinChecks: obj.stores.skinChecks.length,
      photos: obj.stores.skinChecks.filter((c) => c.photo).length,
      badges: obj.stores.badges.length,
      gear: obj.stores.gear.length,
    },
  };
}

const newestStamp = (day) => day.entries.reduce((m, e) => (e.loggedAt > m ? e.loggedAt : m), "");

// mode "replace": wipe and restore. mode "merge": keep the newer entry per day.
export async function importBackup(obj, mode) {
  const incoming = {
    ...obj.stores,
    skinChecks: obj.stores.skinChecks.map((c) => ({ ...c, photo: c.photo ? dataURLToBlob(c.photo) : null })),
  };
  if (mode === "replace") {
    // Keep this device's install flag so the first-run screen doesn't come back.
    incoming.settings = incoming.settings.filter((s) => s.key !== "installSeen").concat({ key: "installSeen", value: true });
    return putMany(incoming, { clearFirst: true });
  }

  // Merge
  const [items, days, skin, badges, gear, feedback] = await Promise.all(["items", "days", "skinChecks", "badges", "gear", "feedback"].map(getAll));
  const byKey = (arr, k) => Object.fromEntries(arr.map((x) => [x[k], x]));
  const dayMap = byKey(days, "date");
  const mergedDays = incoming.days.filter((d) => !dayMap[d.date] || newestStamp(d) > newestStamp(dayMap[d.date]));
  const itemIds = new Set(items.map((i) => i.id));
  const skinIds = new Set(skin.map((c) => c.id));
  const gearIds = new Set(gear.map((g) => g.id));
  const badgeMap = byKey(badges, "badgeId");
  const mergedBadges = incoming.badges.filter((b) => !badgeMap[b.badgeId] || b.firstUnlockedAt < badgeMap[b.badgeId].firstUnlockedAt);
  return putMany({
    days: mergedDays,
    items: incoming.items.filter((i) => !itemIds.has(i.id)),
    skinChecks: incoming.skinChecks.filter((c) => !skinIds.has(c.id)),
    badges: mergedBadges,
    gear: incoming.gear.filter((g) => !gearIds.has(g.id)),
    feedback: incoming.feedback.filter((f) => !feedback.some((x) => x.id === f.id)),
  });
}
