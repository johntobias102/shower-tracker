// scoring.js — pure functions. Everything shown in the app is derived here
// from the raw day log, so edits and restored backups can never drift.
// No DOM, no storage, no clock: "today" is passed in, which keeps it testable.

import { POINTS, SHIELDS, SHOWER_ID, RINSE_ID, RINSE_EVERY, NIGHT_HOUR, LEVELS, LEVEL_STEP_AFTER_MAX, DEFAULT_SETTINGS, EVENTS } from "./config.js";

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
 * @param {Array}  input.gear        [{ id, addedAt }]
 * @param {Array}  input.events      event definitions (defaults to config EVENTS)
 * @param {string} input.today       "YYYY-MM-DD"
 */
export function computeAll({ items, days, skinChecks = [], settings = {}, gear = [], events = EVENTS, today }) {
  settings = { ...DEFAULT_SETTINGS, ...settings };
  const itemById = Object.fromEntries(items.map((i) => [i.id, i]));
  const routineItems = items.filter((i) => i.active && isDaily(i) && i.countsForFullRoutine);
  // Deep clean: a shower plus every active item, whatever its frequency.
  const deepItems = items.filter((i) => i.active && i.id !== SHOWER_ID);

  const dayResults = {};
  const badgeDates = {};
  const earn = (id, key) => { if (!badgeDates[id]) badgeDates[id] = key; };

  // Event days by date, and per-event progress.
  const eventDay = {};
  const eventResults = {};
  for (const ev of events) {
    eventResults[ev.id] = { doors: 0, stars: 0, days: {} };
    for (const d of ev.days) eventDay[d.date] = { ev, d };
  }
  const skinDates = new Set(skinChecks.map((c) => c.date));

  // Gearhead: the 5th gear item added.
  const byAdded = [...gear].sort((a, b) => (a.addedAt < b.addedAt ? -1 : 1));
  if (byAdded.length >= 5) badgeDates.gearhead = dateKey(new Date(byAdded[4].addedAt));

  const keys = Object.keys(days).filter((k) => k <= today && (days[k].entries || []).length).sort();
  const result = {
    dayResults, totalPoints: 0, currentStreak: 0, longestStreak: 0,
    shields: SHIELDS.start, badgeDates, level: levelFor(0),
    realRun: 0, badgeCounts: {}, levelHistory: [], events: eventResults, ratedCount: 0, ratingSum: 0, tagCounts: {}, gearUse: {}, gearLast: {},
    rinseDates: [], shieldDates: [], deepDates: [], progress: {}, totalShowers: 0, moodCounts: {}, tempCounts: {}, minutesList: [],
  };
  if (!keys.length) return result;

  // Running state while walking the calendar from the first logged day to today.
  let streak = 0, longest = 0, shields = SHIELDS.start, realRun = 0;
  let started = false;        // streak rules apply from the first shower on
  let prevStatus = null, prevBroke = false;
  let total = 0, totalShowers = 0, nightShowers = 0, morningShowers = 0;
  let fullRun = 0, teethRun = 0, shaveCount = 0, earsCount = 0, groomCount = 0, deepCount = 0;
  const deepDates = [], deepByMonth = {};
  let ratedCount = 0, ratingSum = 0;
  let punctualRun = 0, lastHour = null, prevWasShower = false, lastLevel = 1;
  const badgeCounts = {};
  const levelHistory = [];
  const count = (id, key) => { badgeCounts[id] = (badgeCounts[id] || 0) + 1; earn(id, key); };
  const tagCounts = {}, gearUse = {}, gearLast = {};
  const moodCounts = {}, tempCounts = {}, minutesList = [];
  let coldCount = 0, shortCount = 0, noteCount = 0, timedCount = 0, lastRinse = null;
  const rinseDates = [], shieldDates = [];

  for (let key = keys[0]; key <= today; key = addDays(key, 1)) {
    const entries = (days[key] && days[key].entries) || [];
    const showers = entries.filter((e) => e.itemId === SHOWER_ID);
    const rinseLogged = !showers.length && entries.some((e) => e.itemId === RINSE_ID);
    // A rinse only counts if none counted in the RINSE_EVERY days before it.
    const rinsed = rinseLogged && started && (!lastRinse || addDays(lastRinse, RINSE_EVERY) <= key);
    const done = new Set(entries.map((e) => e.itemId));
    const breakdown = [];
    let points = 0, status = "none", broke = false;
    const add = (label, pts) => { if (pts) { breakdown.push({ label, pts }); points += pts; } };

    // Gear: one use per logged entry that lists it (shower, brushing, face wash...).
    for (const e of entries) for (const g of new Set(e.gear || [])) {
      gearUse[g] = (gearUse[g] || 0) + 1;
      gearLast[g] = key;
      if (gearUse[g] >= 30) earn("loyal", key);
    }

    if (showers.length) {
      // ---- Shower day ----
      started = true;
      status = "shower";
      streak += 1;
      realRun += 1;
      if (realRun % SHIELDS.earnEvery === 0) {
        if (shields < settings.maxShields) shieldDates.push(key);
        shields = Math.min(settings.maxShields, shields + 1);
      }
      longest = Math.max(longest, streak);

      const morning = showers.some((e) => isMorning(e, settings));
      add(itemById[SHOWER_ID] ? itemById[SHOWER_ID].name : "Shower", itemById[SHOWER_ID] ? itemById[SHOWER_ID].points : 50);
      if (morning) add("Morning bonus", POINTS.morningBonus);
      add(`Streak day ${streak}`, Math.min(streak, POINTS.streakBonusCap));
      if (showers.length >= 2) add("Second shower", POINTS.secondShower);

      totalShowers += showers.length;
      showers.forEach((e) => {
        if (isMorning(e, settings)) morningShowers += 1;
        if (showerTime(e).getHours() >= NIGHT_HOUR) nightShowers += 1;
      });
      // Optional rating, tags and gear live on the shower entries.
      const rating = Math.max(0, ...showers.map((e) => e.rating || 0));
      if (rating) { ratedCount += 1; ratingSum += rating; }
      new Set(showers.flatMap((e) => e.tags || [])).forEach((t) => { tagCounts[t] = (tagCounts[t] || 0) + 1; });
      // Mood, water temperature, length and note (optional, on the first shower).
      const s0 = showers[0];
      if (s0.mood) moodCounts[s0.mood] = (moodCounts[s0.mood] || 0) + 1;
      if (s0.temp) tempCounts[s0.temp] = (tempCounts[s0.temp] || 0) + 1;
      if (s0.minutes) { minutesList.push(s0.minutes); if (s0.minutes <= 5) shortCount += 1; }
      timedCount += showers.filter((e) => e.timed).length;
      if (timedCount >= 10) earn("on_the_clock", key);
      if ((s0.note || "").trim()) noteCount += 1;
      if (showers.some((e) => e.temp === "cold" || (e.tags || []).includes("cold_finish"))) coldCount += 1;
      if (coldCount >= 10) earn("polar_bear", key);
      if ((tempCounts.hot || 0) >= 10) earn("steam_room", key);
      if (shortCount >= 10) earn("speedrun", key);
      if (Object.keys(moodCounts).length >= 6) earn("mood_ring", key);
      if (noteCount >= 10) earn("diarist", key);
      if ((tagCounts.singing || 0) >= 10) earn("concert_hall", key);
      if (ratedCount >= 30) earn("critic", key);

      if (prevStatus === "shielded") earn("shield_saver", key);
      if (prevBroke) earn("comeback_kid", key);
      if (showers.length >= 2) count("double_dip", key);

      // Calendar and timing badges.
      if (key.slice(5) === "12-25") count("clean_xmas", key);
      if (key.slice(5) === "01-01") count("new_year", key);
      const times = showers.map((e) => showerTime(e).getTime()).sort((a, b) => a - b);
      const hour = new Date(times[0]).getHours();
      punctualRun = prevWasShower && hour === lastHour ? punctualRun + 1 : 1;
      lastHour = hour;
      if (punctualRun >= 7) earn("punctual", key);
      if (times.some((t, i) => i > 0 && t - times[i - 1] <= 3 * 3600e3)) count("live_here", key);
      if (showers.some((e) => typeof e.secsToLog === "number" && e.secsToLog <= 10)) count("speed_logger", key);
    } else if (rinsed) {
      // ---- Quick rinse: door opens, streak held, no growth, no shower points ----
      status = "rinsed";
      lastRinse = key;
      rinseDates.push(key);
      if (streak > 0) earn("rinse_saver", key);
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
    const deepClean = showers.length > 0 && deepItems.length > 0 && deepItems.every((i) => done.has(i.id));
    if (deepClean) add("Deep clean", POINTS.deepClean);

    // ---- Event door (opened by any shower) and star (the day's twist) ----
    let event = null;
    if (eventDay[key]) {
      const { ev, d } = eventDay[key];
      const door = showers.length > 0 || status === "rinsed";
      const star = showers.length > 0 && twistMet(d.twist, { key, showers, done, fullRoutine, skinDates, settings });
      if (star) add("Event star", POINTS.eventStar);
      const er = eventResults[ev.id];
      er.days[key] = { door, star };
      if (door) er.doors += 1;
      if (star) er.stars += 1;
      // Badge on the day the count is reached (repeatable ones count each month).
      if (ev.doorsBadge && door && er.doors === ev.doorsBadge.need) count(ev.doorsBadge.id, key);
      if (ev.starsBadge && star && er.stars === ev.days.length) count(ev.starsBadge.id, key);
      event = { id: ev.id, door, star };
    }

    // ---- Badge counters ----
    fullRun = fullRoutine ? fullRun + 1 : 0;
    teethRun = done.has("teeth_am") && done.has("teeth_pm") ? teethRun + 1 : 0;
    if (done.has("shave")) shaveCount += 1;
    if (done.has("ears")) earsCount += 1;
    if (done.has("groom")) groomCount += 1;
    if (deepClean) {
      deepCount += 1; count("deep_clean", key); deepDates.push(key);
      const m = key.slice(0, 7); deepByMonth[m] = (deepByMonth[m] || 0) + 1;
      if (deepByMonth[m] >= 4) earn("deep_month", key);
    }
    if (deepCount >= 5) earn("squeaky", key);
    if (groomCount >= 10) earn("groundskeeper", key);
    if (deepCount >= 10) earn("spotless", key);
    if (totalShowers >= 1) earn("first_rinse", key);
    if (streak >= 3) earn("three_peat", key);
    if (streak >= 7) earn("week_clean", key);
    if (streak >= 14) earn("fortnight", key);
    if (streak >= 30) earn("monthly", key);
    if (streak >= 100) earn("century", key);
    if (nightShowers >= 30) earn("night_owl", key);
    if (morningShowers >= 1) earn("early_bird", key);
    if (morningShowers >= 10) earn("morning_person", key);
    if (fullRoutine) count("full_send", key);
    if (fullRun >= 7) earn("routine_machine", key);
    if (teethRun >= 14) earn("pearly_whites", key);
    if (shaveCount >= 10) earn("smooth", key);
    if (earsCount >= 10) earn("ears_club", key);
    if (totalShowers >= 100) earn("hundred", key);

    total += points;
    prevWasShower = showers.length > 0;
    const lv = levelFor(total).level;
    if (lv > lastLevel) { levelHistory.push({ level: lv, name: levelFor(total).name, date: key }); lastLevel = lv; }
    dayResults[key] = { points, breakdown, status, streak, shields, showers: showers.length, fullRoutine, deepClean, event };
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
    realRun,          // real shower days in a row toward the next shield
    level: levelFor(total),
    ratedCount, ratingSum, tagCounts, gearUse, gearLast, totalShowers,
    badgeCounts, levelHistory, rinseDates, shieldDates, moodCounts, tempCounts, minutesList, deepDates,
  });

  // Progress toward badges not yet earned: [have, need]. Streak badges use the current streak.
  const curEv = events.find((e) => today >= e.start && today <= e.days[e.days.length - 1].date);
  const curEr = curEv && eventResults[curEv.id];
  const maxGear = Math.max(0, ...Object.values(gearUse));
  const p = {
    first_rinse: [totalShowers, 1], three_peat: [streak, 3], week_clean: [streak, 7], fortnight: [streak, 14],
    monthly: [streak, 30], century: [streak, 100], night_owl: [nightShowers, 30], early_bird: [morningShowers, 1],
    morning_person: [morningShowers, 10], routine_machine: [fullRun, 7], pearly_whites: [teethRun, 14],
    smooth: [shaveCount, 10], ears_club: [earsCount, 10], skin_diary: [skinChecks.length, 4], hundred: [totalShowers, 100],
    polar_bear: [coldCount, 10], concert_hall: [tagCounts.singing || 0, 10], critic: [ratedCount, 30],
    gearhead: [gear.filter((g) => !g.retired).length, 5], loyal: [maxGear, 30], punctual: [punctualRun, 7],
    steam_room: [tempCounts.hot || 0, 10], speedrun: [shortCount, 10], on_the_clock: [timedCount, 10], mood_ring: [Object.keys(moodCounts).length, 6],
    diarist: [noteCount, 10], deep_clean: [deepCount, 1], squeaky: [deepCount, 5], spotless: [deepCount, 10],
    deep_month: [deepByMonth[today.slice(0, 7)] || 0, 4], groundskeeper: [groomCount, 10],
  };
  if (curEv && curEv.doorsBadge) p[curEv.doorsBadge.id] = [curEr.doors, curEv.doorsBadge.need];
  if (curEv && curEv.starsBadge) p[curEv.starsBadge.id] = [curEr.stars, curEv.days.length];
  for (const [id, [have, need]] of Object.entries(p)) result.progress[id] = [Math.min(have, need), need];
  return result;
}

// Did this day meet an event twist?
export function twistMet(tw, { key, showers, done, fullRoutine, skinDates, settings }) {
  switch (tw.type) {
    case "any": return showers.length > 0;
    case "before": return showers.some((e) => minutesOfDay(e) < hhmm(tw.time));
    case "morning": return showers.some((e) => isMorning(e, settings));
    case "tag": return showers.some((e) => (e.tags || []).includes(tw.tag));
    case "item": return done.has(tw.item);
    case "fullRoutine": return fullRoutine;
    case "rated": return showers.some((e) => e.rating > 0);
    case "gearCount": return new Set(showers.flatMap((e) => e.gear || [])).size >= tw.n;
    case "skin": return skinDates.has(key);
    default: return false;
  }
}

// ---------- How often an item is due ----------
// item.every is in days. Items saved before 1.8 carry cadence "daily" or "weekly".
export const itemEvery = (item) => Math.max(1, Math.round(item.every || (item.cadence === "weekly" ? 7 : 1)));
export const isDaily = (item) => itemEvery(item) === 1;
export function everyLabel(n) {
  if (n === 1) return "Daily";
  if (n === 2) return "Every other day";
  if (n === 7) return "Weekly";
  if (n % 7 === 0) return `Every ${n / 7} weeks`;
  return `Every ${n} days`;
}

// The last day on or before `key` (looking back up to `within` days) the item was done.
export function lastDoneOn(days, itemId, key, within = 60) {
  for (let i = 0; i < within; i++) {
    const k = addDays(key, -i);
    if ((days[k]?.entries || []).some((e) => e.itemId === itemId)) return k;
  }
  return null;
}

// For an every-N item on `key`: { last, next, due }. Due when it was never done,
// or its last time was N or more days before `key`.
export function dueInfo(days, item, key) {
  const n = itemEvery(item);
  const last = lastDoneOn(days, item.id, key);
  const next = last ? addDays(last, n) : null;
  return { every: n, last, next, due: !last || (last !== key && next <= key) };
}

// ---------- Spending on gear ----------
// gear items carry purchases: [{ date: "YYYY-MM-DD", price: number }].
// gearUse is { gearId: showers used on } from computeAll.
export function spending(gear, gearUse, totalShowers, today) {
  const month = today.slice(0, 7);
  const prevMonth = dateKey(new Date(parseKey(today).getFullYear(), parseKey(today).getMonth() - 1, 15)).slice(0, 7);
  const year = today.slice(0, 4);
  const out = { thisMonth: 0, lastMonth: 0, thisYear: 0, allTime: 0, byCategory: {}, months: [], perGear: {}, perShower: null };
  const monthly = {};
  for (const g of gear) {
    const buys = [...(g.purchases || [])].sort((a, b) => (a.date < b.date ? -1 : 1));
    let total = 0;
    for (const b of buys) {
      const p = Number(b.price) || 0;
      total += p;
      out.allTime += p;
      const m = b.date.slice(0, 7);
      monthly[m] = (monthly[m] || 0) + p;
      if (m === month) out.thisMonth += p;
      if (m === prevMonth) out.lastMonth += p;
      if (b.date.slice(0, 4) === year) {
        out.thisYear += p;
        out.byCategory[g.category] = (out.byCategory[g.category] || 0) + p;
      }
    }
    // How long one purchase lasts: average gap between purchases.
    let lasts = null;
    if (buys.length >= 2) {
      const span = (parseKey(buys[buys.length - 1].date) - parseKey(buys[0].date)) / 864e5;
      lasts = Math.round(span / (buys.length - 1));
    }
    const uses = gearUse[g.id] || 0;
    out.perGear[g.id] = {
      total,
      count: buys.length,
      last: buys.length ? buys[buys.length - 1] : null,
      perUse: uses && total ? total / uses : null,
      lasts,
    };
  }
  // Last 6 months, oldest first.
  const base = parseKey(today);
  for (let i = 5; i >= 0; i--) {
    const k = dateKey(new Date(base.getFullYear(), base.getMonth() - i, 15)).slice(0, 7);
    out.months.push({ month: k, total: monthly[k] || 0 });
  }
  if (totalShowers && out.allTime) out.perShower = out.allTime / totalShowers;
  return out;
}

// Which checklist items a piece of gear is used with. Stored as gear.items;
// older gear falls back to a guess from its category and name.
export function gearItems(g, items) {
  if (Array.isArray(g.items)) return g.items;
  const ids = new Set(items.map((i) => i.id));
  const has = (...xs) => xs.filter((x) => ids.has(x));
  const n = (g.name || "").toLowerCase();
  if (/mouthwash|listerine|rinse|scope/.test(n)) return has("mouthwash", "mouthwash_pm");
  if (/razor|blade|trimmer|shav/.test(n)) return has("shave", "groom");
  if (/swab|q-tip|ear/.test(n)) return has("ears");
  switch (g.category) {
    case "teeth": return has("teeth_am", "teeth_pm");
    case "face": case "skin": return has("face");
    case "tools": return has("shave", "groom");
    default: return has(SHOWER_ID);
  }
}

// When an item is meant to be done: "am", "pm" or "any". Stored as item.slot;
// older items fall back to a guess from the name.
export function itemSlot(item) {
  if (item.slot) return item.slot;
  if (item.id === SHOWER_ID) return "any";
  if (/morning|\bam\b/i.test(item.name)) return "am";
  if (/night|evening|\bpm\b/i.test(item.name)) return "pm";
  return "any";
}

// Spending split across checklist items: each purchase is shared evenly
// between the items its gear is used with. { itemId: dollars } for [start, end].
export function spendByItem(gear, items, start, end) {
  const out = {};
  for (const g of gear) {
    const ids = gearItems(g, items);
    if (!ids.length) continue;
    for (const b of g.purchases || []) {
      if (b.date < start || b.date > end) continue;
      const share = (Number(b.price) || 0) / ids.length;
      for (const id of ids) out[id] = (out[id] || 0) + share;
    }
  }
  return out;
}

// When will this gear run out? Last purchase + its usual lifespan (needs 2+ buys).
export function runOutDate(g, lasts) {
  const buys = [...(g.purchases || [])].sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!lasts || !buys.length) return null;
  return addDays(buys[buys.length - 1].date, lasts * (1 + (g.stock || 0)));
}

// ---------- Item streaks ----------
// On-time completions in a row. Daily items: days in a row. Every-N items: times
// in a row with no more than N days between them. The current run is alive while
// the item isn't overdue (today still counts as a chance).
export function itemStreak(days, item, today) {
  const n = itemEvery(item);
  const dates = Object.keys(days).filter((k) => k <= today && (days[k].entries || []).some((e) => e.itemId === item.id)).sort();
  let run = 0, best = 0, prev = null;
  for (const k of dates) {
    run = prev && addDays(prev, n) >= k ? run + 1 : 1;
    best = Math.max(best, run);
    prev = k;
  }
  const alive = prev && addDays(prev, n) >= today;
  return { current: alive ? run : 0, best, unit: n === 1 ? "days" : "times" };
}

// ---------- How long gear lasts ----------
// Each purchase starts a new bottle (or pack). It ends at the next purchase, or
// earlier if "Used it up" was tapped (g.finished dates). Uses are logged entries
// that list the gear. The last bottle is open until it's used up.
export function gearLife(g, days, today) {
  const buys = [...(g.purchases || [])].sort((a, b) => (a.date < b.date ? -1 : 1));
  const finished = [...(g.finished || [])].sort();
  const useDates = [];
  for (const [k, d] of Object.entries(days)) {
    if (k > today) continue;
    for (const e of d.entries || []) if ((e.gear || []).includes(g.id)) useDates.push(k);
  }
  const bottles = buys.map((b, i) => {
    const next = buys[i + 1]?.date || null;
    const fin = finished.find((f) => f >= b.date && (!next || f <= next)) || null;
    const end = fin || next;
    const open = !end;
    const stop = end || today;
    const uses = useDates.filter((k) => k >= b.date && (open ? k <= stop : k < stop)).length;
    const lasted = Math.max(1, Math.round((parseKey(stop) - parseKey(b.date)) / 864e5));
    const price = Number(b.price) || 0;
    return { start: b.date, end, open, price, uses, days: lasted, perUse: uses && price ? price / uses : null };
  });
  const done = bottles.filter((b) => !b.open);
  const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const priced = bottles.filter((b) => b.perUse);
  return {
    bottles,
    totalUses: useDates.length,
    avgDays: done.length ? Math.round(avg(done.map((b) => b.days))) : null,
    avgUses: done.length ? Math.round(avg(done.map((b) => b.uses))) : null,
    perUse: priced.length ? priced.reduce((a, b) => a + b.price, 0) / priced.reduce((a, b) => a + b.uses, 0) : null,
  };
}

// Cost of what you actually used in [start, end]: each bottle's price spread
// evenly over the days it lasted (an open bottle over its expected life).
export function usedCost(gear, days, start, end, today) {
  const out = { total: 0, byCategory: {} };
  for (const g of gear) {
    const life = gearLife(g, days, today);
    for (const b of life.bottles) {
      const span = b.open ? Math.max(b.days, life.avgDays || 30) : b.days;
      const bEnd = addDays(b.start, span - 1);
      const from = b.start > start ? b.start : start;
      const to = bEnd < end ? bEnd : end;
      if (to < from) continue;
      const overlap = Math.round((parseKey(to) - parseKey(from)) / 864e5) + 1;
      const cost = (b.price * overlap) / span;
      out.total += cost;
      out.byCategory[g.category] = (out.byCategory[g.category] || 0) + cost;
    }
  }
  return out;
}

// ---------- Points shop ----------
// Lifetime points never go down; the shop spends from a separate balance.
export function pointsBalance(totalPoints, bought = [], shop = []) {
  const cost = (id) => shop.find((s) => s.id === id)?.cost || 0;
  return totalPoints - bought.reduce((a, id) => a + cost(id), 0);
}

// ---------- Replace reminders: loofahs and anything else with a shelf life ----------
// Loofahs and sponges hold bacteria, so the usual advice is a new one every 3–4
// weeks. g.replaceEvery overrides the default (0 turns it off). The clock starts
// at the latest of: added, bought, or "Changed it" (g.replacedAt).
export const REPLACE_DEFAULTS = { sponge: 28 };
export function replaceInfo(g, today) {
  const every = g.replaceEvery ?? REPLACE_DEFAULTS[g.category] ?? 0;
  if (!every || g.retired) return null;
  const since = [g.replacedAt, (g.addedAt || "").slice(0, 10), ...(g.purchases || []).map((p) => p.date)]
    .filter((d) => d && d <= today).sort().pop();
  if (!since) return null;
  const due = addDays(since, every);
  const age = Math.round((parseKey(today) - parseKey(since)) / 864e5);
  return { every, since, due, age, overdue: due <= today, soon: due > today && due <= addDays(today, 3) };
}
