// scoring.js — pure functions. Everything shown in the app is derived here
// from the raw day log, so edits and restored backups can never drift.
// No DOM, no storage, no clock: "today" is passed in, which keeps it testable.

import { POINTS, SHIELDS, SHOWER_ID, NIGHT_HOUR, LEVELS, LEVEL_STEP_AFTER_MAX, DEFAULT_SETTINGS } from "./config.js";

// ---------- Dates (local calendar days) ----------

export function dateKey(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
// Noon avoids daylight-saving edge cases when stepping day by day.
export function parseKey(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}
export function addDays(key, n) {
  const d = parseKey(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}
export const todayKey = (now = new Date()) => dateKey(now);

// Minutes after midnight for an "HH:MM" string.
const hhmm = (s) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };

// When a shower actually happened: the "It was earlier" time if set, else the tap time.
export function showerTime(entry) {
  return new Date(entry.actualTime || entry.loggedAt);
}
function minutesOfDay(entry) {
  const t = showerTime(entry);
  return t.getHours() * 60 + t.getMinutes();
}
export function isMorning(entry, settings) {
  const m = minutesOfDay(entry);
  return m >= hhmm(settings.morningStart) && m <= hhmm(settings.morningEnd);
}

// ---------- Levels ----------

export function levelFor(points) {
  let idx = 0;
  LEVELS.forEach((l, i) => { if (points >= l.min) idx = i; });
  const last = LEVELS[LEVELS.length - 1];
  if (idx === LEVELS.length - 1) {
    // Past the top: one more level for every LEVEL_STEP_AFTER_MAX points.
    const extra = Math.floor((points - last.min) / LEVEL_STEP_AFTER_MAX);
    const min = last.min + extra * LEVEL_STEP_AFTER_MAX;
    const level = LEVELS.length + extra;
    return {
      level,
      name: extra ? `${last.name} ${extra + 1}` : last.name,
      min,
      next: min + LEVEL_STEP_AFTER_MAX,
    };
  }
  return { level: idx + 1, name: LEVELS[idx].name, min: LEVELS[idx].min, next: LEVELS[idx + 1].min };
}

// ---------- The main computation ----------

/**
 * @param {object} input
 * @param {Array}  input.items       checklist items
 * @param {object} input.days        { "YYYY-MM-DD": { date, entries: [{itemId, loggedAt, actualTime}] } }
 * @param {Array}  input.skinChecks  [{ date }]
 * @param {object} input.settings    morningStart, morningEnd, maxShields
 * @param {string} input.today       "YYYY-MM-DD"
 */
export function computeAll({ items, days, skinChecks = [], settings = {}, today }) {
  settings = { ...DEFAULT_SETTINGS, ...settings };
  const itemById = Object.fromEntries(items.map((i) => [i.id, i]));
  const routineItems = items.filter((i) => i.active && i.cadence === "daily" && i.countsForFullRoutine);

  const dayResults = {};
  const badgeDates = {};
  const earn = (id, key) => { if (!badgeDates[id]) badgeDates[id] = key; };

  const keys = Object.keys(days).filter((k) => k <= today && (days[k].entries || []).length).sort();
  const result = {
    dayResults, totalPoints: 0, currentStreak: 0, longestStreak: 0,
    shields: SHIELDS.start, badgeDates, level: levelFor(0),
  };
  if (!keys.length) return result;

  // Running state while walking the calendar from the first logged day to today.
  let streak = 0, longest = 0, shields = SHIELDS.start, realRun = 0;
  let started = false;        // streak rules apply from the first shower on
  let prevStatus = null, prevBroke = false;
  let total = 0, totalShowers = 0, nightShowers = 0, morningShowers = 0;
  let fullRun = 0, teethRun = 0, shaveCount = 0, earsCount = 0;

  for (let key = keys[0]; key <= today; key = addDays(key, 1)) {
    const entries = (days[key] && days[key].entries) || [];
    const showers = entries.filter((e) => e.itemId === SHOWER_ID);
    const done = new Set(entries.map((e) => e.itemId));
    const breakdown = [];
    let points = 0, status = "none", broke = false;
    const add = (label, pts) => { if (pts) { breakdown.push({ label, pts }); points += pts; } };

    if (showers.length) {
      // ---- Shower day ----
      started = true;
      status = "shower";
      streak += 1;
      realRun += 1;
      if (realRun % SHIELDS.earnEvery === 0) shields = Math.min(settings.maxShields, shields + 1);
      longest = Math.max(longest, streak);

      const morning = showers.some((e) => isMorning(e, settings));
      add("Shower", itemById[SHOWER_ID] ? itemById[SHOWER_ID].points : 50);
      if (morning) add("Morning bonus", POINTS.morningBonus);
      add(`Streak day ${streak}`, Math.min(streak, POINTS.streakBonusCap));
      if (showers.length >= 2) add("Second shower", POINTS.secondShower);

      totalShowers += showers.length;
      showers.forEach((e) => {
        if (isMorning(e, settings)) morningShowers += 1;
        if (showerTime(e).getHours() >= NIGHT_HOUR) nightShowers += 1;
      });
      if (prevStatus === "shielded") earn("shield_saver", key);
      if (prevBroke) earn("comeback_kid", key);
      if (showers.length >= 2) earn("double_dip", key);
    } else if (key === today) {
      status = "pending"; // today is never missed while it is still today
    } else if (started) {
      // ---- Missed day ----
      realRun = 0; // shielded days don't count toward the next shield
      if (streak > 0 && shields > 0 && prevStatus !== "shielded") {
        shields -= 1;
        status = "shielded"; // streak survives but does not grow
      } else {
        status = "missed";
        if (streak > 0) broke = true;
        streak = 0; // two misses in a row, or no shield: streak resets
      }
    }

    // ---- Extras (earn points on any day) ----
    for (const id of done) {
      if (id === SHOWER_ID || !itemById[id]) continue;
      add(itemById[id].name, itemById[id].points);
    }
    const fullRoutine = routineItems.length > 0 && routineItems.every((i) => done.has(i.id));
    if (fullRoutine) add("Full routine", POINTS.fullRoutine);

    // ---- Badge counters ----
    fullRun = fullRoutine ? fullRun + 1 : 0;
    teethRun = done.has("teeth_am") && done.has("teeth_pm") ? teethRun + 1 : 0;
    if (done.has("shave")) shaveCount += 1;
    if (done.has("ears")) earsCount += 1;
    if (totalShowers >= 1) earn("first_rinse", key);
    if (streak >= 3) earn("three_peat", key);
    if (streak >= 7) earn("week_clean", key);
    if (streak >= 14) earn("fortnight", key);
    if (streak >= 30) earn("monthly", key);
    if (streak >= 100) earn("century", key);
    if (nightShowers >= 30) earn("night_owl", key);
    if (morningShowers >= 1) earn("early_bird", key);
    if (morningShowers >= 10) earn("morning_person", key);
    if (fullRoutine) earn("full_send", key);
    if (fullRun >= 7) earn("routine_machine", key);
    if (teethRun >= 14) earn("pearly_whites", key);
    if (shaveCount >= 10) earn("smooth", key);
    if (earsCount >= 10) earn("ears_club", key);
    if (totalShowers >= 100) earn("hundred", key);

    total += points;
    dayResults[key] = { points, breakdown, status, streak, shields, showers: showers.length, fullRoutine };
    if (status !== "pending" && status !== "none") { prevStatus = status; prevBroke = broke; }
    else if (status === "none" && key !== today) { prevStatus = null; prevBroke = false; }
  }

  const sortedSkin = [...skinChecks].sort((a, b) => (a.date < b.date ? -1 : 1));
  if (sortedSkin.length >= 4) earn("skin_diary", sortedSkin[3].date);

  Object.assign(result, {
    totalPoints: total,
    currentStreak: streak,
    longestStreak: longest,
    shields,
    level: levelFor(total),
  });
  return result;
}

// Is a weekly item done on any of the 7 days ending on `key`?
export function weeklyDoneOn(days, itemId, key) {
  for (let i = 0; i < 7; i++) {
    const k = addDays(key, -i);
    if ((days[k]?.entries || []).some((e) => e.itemId === itemId)) return k;
  }
  return null;
}
