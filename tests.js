// tests.js — scoring test cases. Run in the browser via tests.html,
// or with Node: node tests-node.mjs
import { computeAll, addDays, levelFor, gearItems, itemSlot, spendByItem, runOutDate, itemEvery, dueInfo, everyLabel, itemStreak, gearLife, usedCost, pointsBalance, replaceInfo } from "./scoring.js";
import { DEFAULT_ITEMS, DEFAULT_SETTINGS } from "./config.js";

// The worked example in the brief predates the night mouthwash, so tests use the original list.
const items = DEFAULT_ITEMS.filter((i) => i.id !== "mouthwash_pm");
const settings = { ...DEFAULT_SETTINGS };

// Build an entry at a local date and "HH:MM".
function e(itemId, date, time = "21:00") {
  const [y, m, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  return { itemId, loggedAt: new Date(y, m - 1, d, h, mi).toISOString() };
}
// days("2026-12-14", [[...entries for day 0], [...day 1], ...])
function log(start, perDay) {
  const days = {};
  perDay.forEach((spec, i) => {
    const date = addDays(start, i);
    const entries = spec.map(([id, t]) => e(id, date, t));
    if (entries.length) days[date] = { date, entries };
  });
  return days;
}
// Month door events are tested on their own, so most tests run without them.
const run = (days, today, extra = {}) => computeAll({ items, days, settings, today, events: [], ...extra });
const showerDays = (n, t = "21:00") => Array.from({ length: n }, () => [["shower", t]]);

export const tests = [];
const test = (name, fn) => tests.push({ name, fn });
function eq(actual, expected, what) {
  if (JSON.stringify(actual) !== JSON.stringify(expected))
    throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

// ---- Worked example from the brief (Mon 2026-12-14 .. Fri 2026-12-18) ----
const MON = "2026-12-14";
const worked = log(MON, [
  [["shower", "22:00"], ["teeth_am"], ["teeth_pm"], ["mouthwash"], ["face"]],
  [],
  [["shower", "07:00"]],
  [],
  [["shower", "21:00"]],
]);
const W = run(worked, addDays(MON, 4)).dayResults;
const rows = [
  ["Mon", 0, 1, 1, 86, "shower"],
  ["Tue", 1, 1, 0, 0, "shielded"],
  ["Wed", 2, 2, 0, 77, "shower"],
  ["Thu", 3, 0, 0, 0, "missed"],
  ["Fri", 4, 1, 0, 51, "shower"],
];
for (const [name, off, streak, shields, pts, status] of rows) {
  test(`Worked example ${name}: streak ${streak}, shields ${shields}, ${pts} pts`, () => {
    const r = W[addDays(MON, off)];
    eq(r.streak, streak, "streak"); eq(r.shields, shields, "shields");
    eq(r.points, pts, "points"); eq(r.status, status, "status");
  });
}
test("Worked example total is 214", () => eq(run(worked, addDays(MON, 4)).totalPoints, 214, "total"));

// ---- Edge cases ----
test("Two missed days in a row break the streak even with shields held", () => {
  const r = run(log(MON, [...showerDays(3), [], [], [["shower"]]]), addDays(MON, 5));
  eq(r.dayResults[addDays(MON, 3)].status, "shielded", "day 4");
  eq(r.dayResults[addDays(MON, 4)].status, "missed", "day 5");
  eq(r.dayResults[addDays(MON, 4)].streak, 0, "streak after 2 misses");
  eq(r.currentStreak, 1, "streak after comeback");
});
test("Seventh straight shower day earns a shield", () => {
  const r = run(log(MON, showerDays(7)), addDays(MON, 6)).dayResults;
  eq(r[addDays(MON, 5)].shields, 1, "day 6");
  eq(r[addDays(MON, 6)].shields, 2, "day 7");
});
test("Shields stop at 3", () => {
  const r = run(log(MON, showerDays(35)), addDays(MON, 34));
  eq(r.shields, 3, "shields after 35 days");
});
test("Shielded days don't count toward the next shield", () => {
  // 6 showers, miss (shield used), 6 showers: run resets, so no new shield yet.
  const r = run(log(MON, [...showerDays(6), [], ...showerDays(6)]), addDays(MON, 12));
  eq(r.shields, 0, "shields");
  eq(r.currentStreak, 12, "streak");
});
test("Second shower adds 10 and no streak", () => {
  const r = run(log(MON, [[["shower", "20:00"], ["shower", "22:00"]]]), MON);
  eq(r.dayResults[MON].points, 50 + 1 + 10, "points");
  eq(r.currentStreak, 1, "streak");
});
test("Shower at 11:58 PM counts for that day", () => {
  const r = run(log(MON, [[["shower", "23:58"]], []]), addDays(MON, 1));
  eq(r.dayResults[MON].status, "shower", "status");
  eq(r.dayResults[addDays(MON, 1)].status, "pending", "next day pending");
});
test("Today is never missed while it is still today", () => {
  const r = run(log(MON, [[["shower"]], []]), addDays(MON, 1));
  eq(r.currentStreak, 1, "streak");
  eq(r.shields, 1, "shields untouched");
});
test("'It was earlier' time decides the morning bonus", () => {
  const days = log(MON, [[["shower", "22:00"]]]);
  days[MON].entries[0].actualTime = new Date(2026, 11, 14, 8, 30).toISOString();
  eq(run(days, MON).dayResults[MON].points, 50 + 25 + 1, "points");
});
test("Every-few-days items don't block the full routine", () => {
  const r = run(log(MON, [[["shower"], ["teeth_am"], ["teeth_pm"], ["mouthwash"], ["face"]]]), MON);
  eq(r.dayResults[MON].fullRoutine, true, "full routine");
});
test("Hidden daily items don't block the full routine", () => {
  const its = items.map((i) => (i.id === "mouthwash" ? { ...i, active: false } : i));
  const r = computeAll({ items: its, days: log(MON, [[["shower"], ["teeth_am"], ["teeth_pm"], ["face"]]]), settings, today: MON });
  eq(r.dayResults[MON].fullRoutine, true, "full routine");
});
test("Streak bonus caps at 30", () => {
  const r = run(log(MON, showerDays(32)), addDays(MON, 31)).dayResults;
  eq(r[addDays(MON, 31)].points, 50 + 30, "day 32 points");
});
test("No shield: a missed day resets to 0", () => {
  const r = run(log(MON, [[["shower"]], [], [["shower"]], [], []]), addDays(MON, 4));
  eq(r.dayResults[addDays(MON, 3)].streak, 0, "streak");
});

// ---- Levels and badges ----
test("Levels: thresholds and numbered titles past 10", () => {
  eq(levelFor(0).name, "Just Starting", "0");
  eq(levelFor(299).level, 1, "299");
  eq(levelFor(300).name, "Showing Up", "300");
  eq(levelFor(15000).level, 10, "15000");
  eq(levelFor(19000).level, 11, "19000");
  eq(levelFor(19000).name, "Legendary 2", "19000 name");
});
test("Badges from the worked example", () => {
  const b = run(worked, addDays(MON, 4)).badgeDates;
  eq(b.first_rinse, MON, "first rinse");
  eq(b.full_send, MON, "full send");
  eq(b.early_bird, addDays(MON, 2), "early bird");
  eq(b.shield_saver, addDays(MON, 2), "shield saver");
  eq(b.comeback_kid, addDays(MON, 4), "comeback kid");
  eq(b.three_peat, undefined, "no three-peat");
});
test("Streak badges and Double Dip", () => {
  const days = log(MON, showerDays(7));
  days[MON].entries.push(e("shower", MON, "23:00"));
  const b = run(days, addDays(MON, 6)).badgeDates;
  eq(b.three_peat, addDays(MON, 2), "three-peat");
  eq(b.week_clean, addDays(MON, 6), "week clean");
  eq(b.double_dip, MON, "double dip");
});
test("Skin Diary after 4 check-ins", () => {
  const skin = ["2026-11-01", "2026-11-08", "2026-11-15", "2026-11-22"].map((date) => ({ date }));
  eq(run(log(MON, [[["shower"]]]), MON, { skinChecks: skin }).badgeDates.skin_diary, "2026-11-22", "date");
});

// ---- Gear, tags, ratings, events, shield progress ----
const withExtras = (date, extra) => { const x = e("shower", date); return { ...x, ...extra }; };

test("Shield progress: realRun counts real shower days toward the next shield", () => {
  eq(run(log(MON, showerDays(4)), addDays(MON, 3)).realRun, 4, "after 4");
  eq(run(log(MON, [...showerDays(4), []]), addDays(MON, 4)).realRun, 4, "today pending keeps it");
  eq(run(log(MON, [...showerDays(4), [], [["shower"]]]), addDays(MON, 5)).realRun, 1, "miss resets");
});
test("Ratings and tags are counted per shower day", () => {
  const days = { [MON]: { date: MON, entries: [withExtras(MON, { rating: 4, tags: ["cold_finish", "singing"] })] } };
  const r = run(days, MON);
  eq([r.ratedCount, r.ratingSum, r.tagCounts.cold_finish], [1, 4, 1], "counts");
});
test("Polar Bear after 10 cold finishes", () => {
  const days = {};
  for (let i = 0; i < 10; i++) { const d = addDays(MON, i); days[d] = { date: d, entries: [withExtras(d, { tags: ["cold_finish"] })] }; }
  eq(run(days, addDays(MON, 9)).badgeDates.polar_bear, addDays(MON, 9), "date");
});
test("Gear use counts and Brand Loyal at 30", () => {
  const days = {};
  for (let i = 0; i < 30; i++) { const d = addDays(MON, i); days[d] = { date: d, entries: [withExtras(d, { gear: ["g1", "g2"] })] }; }
  const r = run(days, addDays(MON, 29));
  eq(r.gearUse.g1, 30, "uses"); eq(r.gearLast.g2, addDays(MON, 29), "last used");
  eq(r.badgeDates.loyal, addDays(MON, 29), "loyal");
});
test("Gearhead on the 5th gear item", () => {
  const gear = [1, 2, 3, 4, 5].map((n) => ({ id: "g" + n, addedAt: new Date(2026, 11, n, 12).toISOString() }));
  eq(run(log(MON, [[["shower"]]]), MON, { gear }).badgeDates.gearhead, "2026-12-05", "date");
});
test("Event: shower opens the door, twist earns a star worth 10", () => {
  const events = [{ id: "t", start: MON, doorsBadge: { id: "fresh_start", need: 2 }, starsBadge: { id: "perfect_jan" }, days: [
    { date: MON, twist: { type: "before", time: "22:00" } },
    { date: addDays(MON, 1), twist: { type: "tag", tag: "hair_wash" } },
    { date: addDays(MON, 2), twist: { type: "gearCount", n: 2 } },
  ] }];
  const days = log(MON, [[["shower", "21:00"]], [["shower", "23:00"]], []]);
  const r = run(days, addDays(MON, 2), { events });
  eq(r.dayResults[MON].points, 50 + 1 + 10, "day 1 points with star");
  eq(r.events.t.days[addDays(MON, 1)], { door: true, star: false }, "day 2 door no star");
  eq([r.events.t.doors, r.events.t.stars], [2, 1], "totals");
  eq(r.badgeDates.fresh_start, addDays(MON, 1), "doors badge");
  eq(r.badgeDates.perfect_jan, undefined, "no stars badge");
});
test("Event twists: item, fullRoutine, rated, skin, morning", () => {
  const tw = (type, extra = {}) => ({ type, ...extra });
  const events = [{ id: "t", days: [
    { date: MON, twist: tw("item", { item: "face" }) },
    { date: addDays(MON, 1), twist: tw("fullRoutine") },
    { date: addDays(MON, 2), twist: tw("rated") },
    { date: addDays(MON, 3), twist: tw("skin") },
    { date: addDays(MON, 4), twist: tw("morning") },
  ] }];
  const days = log(MON, [
    [["shower"], ["face"]],
    [["shower"], ["teeth_am"], ["teeth_pm"], ["mouthwash"], ["face"]],
    [["shower"]],
    [["shower"]],
    [["shower", "08:00"]],
  ]);
  days[addDays(MON, 2)].entries[0].rating = 3;
  const r = run(days, addDays(MON, 4), { events, skinChecks: [{ date: addDays(MON, 3) }] });
  eq(r.events.t.stars, 5, "all five stars");
});

// ---- Spending ----
import { spending } from "./scoring.js";
test("Spending: month, year, per use, how long a purchase lasts", () => {
  const gear = [
    { id: "a", category: "hair", purchases: [{ date: "2026-10-01", price: 8 }, { date: "2026-11-15", price: 9 }, { date: "2026-12-30", price: 10 }] },
    { id: "b", category: "body", purchases: [{ date: "2026-12-02", price: 5.5 }] },
    { id: "c", category: "tools", purchases: [] },
  ];
  const s = spending(gear, { a: 54, b: 10 }, 60, "2026-12-31");
  eq([s.thisMonth, s.lastMonth, s.thisYear, s.allTime], [15.5, 9, 32.5, 32.5], "totals");
  eq(s.byCategory, { hair: 27, body: 5.5 }, "by category");
  eq(s.perGear.a.perUse, 0.5, "cost per use");
  eq(s.perGear.a.lasts, 45, "days a purchase lasts");
  eq(s.perGear.c.total, 0, "no purchases");
  eq(s.months.map((m) => m.month), ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"], "months");
  eq(s.perShower, 32.5 / 60, "per shower");
});

// ---- Calendar, timing and repeat badges; level history ----
test("Clean for Christmas, New Year, repeat counts", () => {
  const days = log("2026-12-25", [[["shower"]]]);
  Object.assign(days, log("2027-01-01", [[["shower"]]]));
  const r = run(days, "2027-01-01");
  eq(r.badgeDates.clean_xmas, "2026-12-25", "xmas"); eq(r.badgeDates.new_year, "2027-01-01", "new year");
  eq(r.badgeCounts.clean_xmas, 1, "count");
});
test("Punctual: same hour 7 nights in a row; a different hour resets", () => {
  eq(run(log(MON, showerDays(7, "21:15")), addDays(MON, 6)).badgeDates.punctual, addDays(MON, 6), "earned");
  const mixed = log(MON, [...showerDays(3, "21:15"), [["shower", "22:05"]], ...showerDays(3, "21:15")]);
  eq(run(mixed, addDays(MON, 6)).badgeDates.punctual, undefined, "reset by 10 PM shower");
});
test("Should Just Live Here: two showers within 3 hours, counted per day", () => {
  const days = log(MON, [[["shower", "18:00"], ["shower", "20:30"]], [["shower", "08:00"], ["shower", "21:00"]], [["shower", "19:00"], ["shower", "19:40"]]]);
  const r = run(days, addDays(MON, 2));
  eq(r.badgeDates.live_here, MON, "first"); eq(r.badgeCounts.live_here, 2, "count");
  eq(r.badgeCounts.double_dip, 3, "double dip count");
});
test("Speed Logger: logged within 10 seconds of opening", () => {
  const days = log(MON, [[["shower"]], [["shower"]]]);
  days[MON].entries[0].secsToLog = 25;
  days[addDays(MON, 1)].entries[0].secsToLog = 6;
  eq(run(days, addDays(MON, 1)).badgeDates.speed_logger, addDays(MON, 1), "date");
});
test("Level history records the day each level was reached", () => {
  const r = run(log(MON, showerDays(6)), addDays(MON, 5)); // 51,52,...: 300 crossed on day 6
  eq(r.levelHistory, [{ level: 2, name: "Showing Up", date: addDays(MON, 5) }], "history");
});

// ---- Monthly door calendars ----
import { EVENTS, eventFor } from "./config.js";
test("Every month has a door calendar; Jan 2027 is Fresh Start", () => {
  eq(eventFor("2026-12-20").id, "doors-2026-12", "december");
  eq(eventFor("2026-12-20").days.length, 31, "31 doors");
  eq(eventFor("2027-01-05").id, "fresh-start-2027", "january");
  eq(eventFor("2027-02-28").days.length, 28, "february");
});
test("Full House on the day the last door opens", () => {
  const feb = EVENTS.find((e) => e.id === "doors-2027-02");
  const r = run(log("2027-02-01", showerDays(28)), "2027-02-28", { events: [feb] });
  eq(r.badgeDates.full_house, "2027-02-28", "date"); eq(r.badgeCounts.full_house, 1, "count");
});
test("Night mouthwash counts toward the full routine by default", () => {
  const r = computeAll({ items: DEFAULT_ITEMS, days: log(MON, [[["shower"], ["teeth_am"], ["teeth_pm"], ["mouthwash"], ["face"]]]), settings, today: MON, events: [] });
  eq(r.dayResults[MON].fullRoutine, false, "missing night mouthwash");
  const r2 = computeAll({ items: DEFAULT_ITEMS, days: log(MON, [[["shower"], ["teeth_am"], ["teeth_pm"], ["mouthwash"], ["mouthwash_pm"], ["face"]]]), settings, today: MON, events: [] });
  eq(r2.dayResults[MON].fullRoutine, true, "all six");
});
test("Quick rinse holds the streak without growing it or earning shower points", () => {
  const r = run(log(MON, [[["shower"]], [["shower"]], [["rinse"]], [["shower"]]]), addDays(MON, 3)).dayResults;
  eq(r[addDays(MON, 2)].status, "rinsed", "status"); eq(r[addDays(MON, 2)].streak, 2, "held");
  eq(r[addDays(MON, 2)].points, 0, "no points"); eq(r[addDays(MON, 3)].streak, 3, "continues");
  eq(r[addDays(MON, 3)].shields, 1, "shield untouched");
});
test("Only one quick rinse counts per 7 days", () => {
  const r = run(log(MON, [[["shower"]], [["rinse"]], [["shower"]], [["rinse"]]]), addDays(MON, 4)).dayResults;
  eq(r[addDays(MON, 1)].status, "rinsed", "first"); eq(r[addDays(MON, 3)].status, "shielded", "second falls back to a shield");
  const r2 = run(log(MON, [[["shower"]], [["rinse"]], ...showerDays(6), [["rinse"]]]), addDays(MON, 9)).dayResults;
  eq(r2[addDays(MON, 8)].status, "rinsed", "a week later it counts again");
});
test("A rinse opens the door but never earns the star", () => {
  const dec = EVENTS.find((x) => x.id === "doors-2026-12");
  const r = run(log("2026-12-01", [[["shower"]], [["rinse"]]]), "2026-12-02", { events: [dec] });
  eq(r.events[dec.id].days["2026-12-02"], { door: true, star: false }, "door only");
});
test("Mood, temperature, length and notes feed badges and progress", () => {
  const days = log(MON, showerDays(10));
  Object.values(days).forEach((d, i) => Object.assign(d.entries[0], { temp: "hot", minutes: 4, note: "n", mood: ["drained","meh","calm","great","frozen","fired","sick"][i % 7] }));
  const r = run(days, addDays(MON, 9));
  eq(!!r.badgeDates.steam_room && !!r.badgeDates.speedrun && !!r.badgeDates.diarist && !!r.badgeDates.mood_ring, true, "all four");
  eq(r.progress.hundred, [10, 100], "progress");
});

test("Gear: used-with guesses, per-item spend split, uses on any item, run-out date", () => {
  const all = DEFAULT_ITEMS;
  eq(gearItems({ category: "teeth", name: "Sensodyne" }, all), ["teeth_am", "teeth_pm"], "teeth");
  eq(gearItems({ category: "teeth", name: "Listerine" }, all), ["mouthwash", "mouthwash_pm"], "mouthwash by name");
  eq(gearItems({ category: "hair", name: "Shampoo" }, all), ["shower"], "hair");
  eq(gearItems({ category: "teeth", name: "x", items: ["face"] }, all), ["face"], "stored wins");
  eq(itemSlot({ id: "teeth_pm", name: "Brush teeth (night)" }), "pm", "slot");
  const gear = [{ id: "p", category: "teeth", name: "Paste", purchases: [{ date: "2026-12-01", price: 10 }, { date: "2025-01-01", price: 99 }] }];
  eq(spendByItem(gear, all, "2026-01-01", "2026-12-31"), { teeth_am: 5, teeth_pm: 5 }, "split");
  eq(runOutDate({ purchases: [{ date: "2026-12-01" }], stock: 1 }, 30), "2027-01-30", "run-out with a spare");
  const days = { [MON]: { date: MON, entries: [{ ...e("teeth_am", MON, "08:00"), gear: ["p"] }, { ...e("teeth_pm", MON), gear: ["p"] }, e("shower", MON)] } };
  eq(run(days, MON).gearUse.p, 2, "two uses in a day");
});

test("Frequency: every N days, old daily/weekly items, due dates", () => {
  eq([itemEvery({ every: 4 }), itemEvery({ cadence: "weekly" }), itemEvery({ cadence: "daily" }), itemEvery({})], [4, 7, 1, 1], "every");
  eq([everyLabel(1), everyLabel(2), everyLabel(4), everyLabel(7), everyLabel(14)], ["Daily", "Every other day", "Every 4 days", "Weekly", "Every 2 weeks"], "labels");
  const shave = { id: "shave", every: 4 };
  const days = log(MON, [[["shave"]]]);
  eq(dueInfo(days, shave, MON), { every: 4, last: MON, next: addDays(MON, 4), due: false }, "done today");
  eq(dueInfo(days, shave, addDays(MON, 3)).due, false, "day 3 not due");
  eq(dueInfo(days, shave, addDays(MON, 4)).due, true, "day 4 due");
  eq(dueInfo({}, shave, MON).due, true, "never done");
  const its = items.map((i) => (i.id === "face" ? { ...i, every: 2 } : i));
  const r = computeAll({ items: its, days: log(MON, [[["shower"], ["teeth_am"], ["teeth_pm"], ["mouthwash"]]]), settings, today: MON });
  eq(r.dayResults[MON].fullRoutine, true, "an every-2 item leaves the full routine");
});

test("Deep clean: shower and every active item in one day", () => {
  const all = DEFAULT_ITEMS.map((i) => [i.id]);
  const r = computeAll({ items: DEFAULT_ITEMS, days: log(MON, [all]), settings, today: MON, events: [] }).dayResults[MON];
  eq(r.deepClean, true, "all done");
  eq(r.breakdown.some((b) => b.label === "Deep clean" && b.pts === 50), true, "bonus");
  const r2 = computeAll({ items: DEFAULT_ITEMS, days: log(MON, [all.filter(([id]) => id !== "groom")]), settings, today: MON, events: [] });
  eq(r2.dayResults[MON].deepClean, false, "one left");
  const hidden = DEFAULT_ITEMS.map((i) => (i.id === "groom" ? { ...i, active: false } : i));
  eq(computeAll({ items: hidden, days: log(MON, [all.filter(([id]) => id !== "groom")]), settings, today: MON, events: [] }).dayResults[MON].deepClean, true, "hidden items don't count");
  eq(computeAll({ items: DEFAULT_ITEMS, days: log(MON, [all.filter(([id]) => id !== "shower")]), settings, today: MON, events: [] }).dayResults[MON].deepClean, false, "needs a shower");
});

test("Item streaks, gear life, used cost, deep clean badges", () => {
  const ears = { id: "ears", every: 2 };
  const days = log(MON, [[["ears"]], [], [["ears"]], [], [], [], [["ears"]]]);
  eq(itemStreak(days, ears, addDays(MON, 6)), { current: 1, best: 2, unit: "times" }, "every-2 streak");
  eq(itemStreak(days, ears, addDays(MON, 9)).current, 0, "overdue ends it");
  const g = { id: "p", category: "teeth", purchases: [{ date: MON, price: 6 }, { date: addDays(MON, 4), price: 8 }] };
  const gd = log(MON, [[["teeth_am"]], [["teeth_am"]], [["teeth_am"]], [], [["teeth_am"]]]);
  Object.values(gd).forEach((d) => d.entries.forEach((x) => (x.gear = ["p"])));
  const life = gearLife(g, gd, addDays(MON, 4));
  eq(life.bottles.map((b) => [b.days, b.uses, b.open]), [[4, 3, false], [1, 1, true]], "bottles");
  eq(life.bottles[0].perUse, 2, "per use");
  eq(life.avgDays, 4, "lasts");
  const c = usedCost([{ id: "x", category: "hair", purchases: [{ date: "2026-11-01", price: 30 }, { date: "2026-12-01", price: 30 }] }], {}, "2026-11-01", "2026-11-30", "2026-12-20");
  eq(Math.round(c.total), 30, "one bottle a month");
  const all = DEFAULT_ITEMS.map((i) => [i.id]);
  const r = computeAll({ items: DEFAULT_ITEMS, days: log("2026-12-01", [all, all, all, all, all]), settings, today: "2026-12-05", events: [] });
  eq([!!r.badgeDates.squeaky, r.badgeDates.deep_month, r.deepDates.length], [true, "2026-12-04", 5], "deep badges");
  eq(pointsBalance(5000, ["a"], [{ id: "a", cost: 1500 }]), 3500, "balance");
});

test("Replace reminder: loofah every 28 days from the latest swap or purchase", () => {
  const g = { id: "l", category: "sponge", addedAt: "2026-11-01T10:00:00Z", purchases: [{ date: "2026-11-10", price: 4 }] };
  eq(replaceInfo(g, "2026-12-07").overdue, false, "27 days");
  eq(replaceInfo(g, "2026-12-08"), { every: 28, since: "2026-11-10", due: "2026-12-08", age: 28, overdue: true, soon: false }, "due");
  eq(replaceInfo({ ...g, replacedAt: "2026-12-08" }, "2026-12-08").overdue, false, "changed it");
  eq(replaceInfo({ ...g, replaceEvery: 0 }, "2027-01-01"), null, "off");
  eq(replaceInfo({ id: "s", category: "hair", addedAt: "2026-01-01" }, "2026-12-01"), null, "shampoo has none");
});
