// tests.js — scoring test cases. Run in the browser via tests.html,
// or with Node: node tests-node.mjs
import { computeAll, addDays, levelFor } from "./scoring.js";
import { DEFAULT_ITEMS, DEFAULT_SETTINGS } from "./config.js";

const items = DEFAULT_ITEMS;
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
const run = (days, today, extra = {}) => computeAll({ items, days, settings, today, ...extra });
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
test("Weekly items don't block the full routine", () => {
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
  eq(levelFor(0).name, "Swamp Creature", "0");
  eq(levelFor(299).level, 1, "299");
  eq(levelFor(300).name, "Slightly Damp", "300");
  eq(levelFor(15000).level, 10, "15000");
  eq(levelFor(19000).level, 11, "19000");
  eq(levelFor(19000).name, "Legendary Clean 2", "19000 name");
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
