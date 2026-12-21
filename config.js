// config.js — every tunable number and name lives here.
// Change a value, reload the app, and every score is recomputed from the log.

// Rename the app by changing this one line.
import { scenePieces } from "./scenes.js";

export const APP_NAME = "Routine Tracker";

// Bump when the IndexedDB layout changes, and add a step in db.js migrate().
export const SCHEMA_VERSION = 5; // v2 gear store, v3 mouthwash morning/night, v5 drops a v4 store

// The built-in main item (id "shower" for old data; shown as "Routine").
// It cannot be removed and is the only streak driver.
export const SHOWER_ID = "shower";

// Light day: on a day you can't do the routine, it keeps the door open and
// holds the streak (no points, no growth). One counts per RINSE_EVERY days.
// (Stored as itemId "rinse" from when it was called Quick rinse.)
export const RINSE_ID = "rinse";
export const RINSE_EVERY = 7;

// Point values (defaults).
export const POINTS = {
  morningBonus: 25,     // shower between morningStart and morningEnd
  streakBonusCap: 30,   // streak bonus = streak day number, capped here
  secondShower: 10,     // one extra shower per day, no streak or bonus
  fullRoutine: 15,      // every daily routine item done that day
  deepClean: 50,        // a shower and every checklist item done the same day
  newItem: 5,           // points for an item the user adds
  eventStar: 10,        // completing an event's daily twist
};

// Streak shields (defaults).
export const SHIELDS = {
  start: 1,             // shields held on day one
  earnEvery: 7,         // real shower days in a row to earn one
};

// Settings the user can change in the Settings screen (defaults).
export const DEFAULT_SETTINGS = {
  morningStart: "04:00",
  morningEnd: "11:59",
  editWindowDays: 3,      // today plus this many past days are editable
  maxShields: 3,
  reminderTime: "21:30",  // shown in the reminder guide only
  riskTime: "21:00",      // Home turns urgent after this if today's shower isn't logged
  lastCallTime: "23:00",
  backupReminderDays: 14,
  includePhotosInBackup: true,
  lastExportAt: null,
  firstRunAt: null,
  installSeen: false,
  lastSeenLevel: 1,
  productLookup: true,
  theme: "auto",          // auto (follow the phone), light or dark
  bannerDismissedOn: null,
  reminderDone: false,    // hides the week-1 reminder card on Home
  showUpcoming: false,    // calendar shows future days' rewards
  recapDismissed: null,   // last Sunday whose weekly recap was closed
  inboxReadAt: null,      // before 1.10: the date the inbox was last opened
  inboxSeen: null,        // keys of inbox items you've seen
  shopBought: [],         // ids from SHOP that you've unlocked
  fx: {},                 // { fx_confetti: true } effects switched on
  yearGoals: {},          // { "2027": 300 } showers you're aiming for that year
  customTags: [],         // [{ id, label }] tags the user adds in the log sheet
  editWindowBumped: false, // one-time move from the old default of 2 days to 3
  guidePrompt: true,      // offer the quick start when the app opens
  showerTimer: null,      // { date, startedAt } while the shower timer runs
};

// Routines at or after this hour count toward Night Owl.
export const NIGHT_HOUR = 18;

// Default checklist. every: how often it's due, in days (1 = daily). Only daily
// items count toward the full routine.
export const DEFAULT_ITEMS = [
  { id: SHOWER_ID,  name: "Shower",              points: 50, every: 1, countsForFullRoutine: true,  builtIn: true },
  { id: "teeth_am", name: "Brush teeth (morning)", points: 5, every: 1, countsForFullRoutine: true },
  { id: "teeth_pm", name: "Brush teeth (night)",   points: 5, every: 1, countsForFullRoutine: true },
  { id: "mouthwash", name: "Mouthwash (morning)",  points: 5, every: 1, countsForFullRoutine: true },
  { id: "mouthwash_pm", name: "Mouthwash (night)", points: 5, every: 1, countsForFullRoutine: true },
  { id: "face",     name: "Wash face",             points: 5, every: 1, countsForFullRoutine: true },
  { id: "ears",     name: "Clean ears",            points: 5, every: 2, countsForFullRoutine: false },
  { id: "shave",    name: "Shave or trim",         points: 10, every: 4, countsForFullRoutine: false },
  { id: "groom",    name: "🍆 Landscaping",         points: 10, every: 7, countsForFullRoutine: false },
  { id: "nose",     name: "Trim nose hair",        points: 5, every: 14, countsForFullRoutine: false },
  // Extras: off until you switch them on in Settings › Checklist.
  { id: "floss",     name: "Floss",                points: 5, every: 1, countsForFullRoutine: true,  active: false },
  { id: "deodorant", name: "Deodorant",            points: 5, every: 1, countsForFullRoutine: true,  active: false },
  { id: "moisturize", name: "Moisturize",          points: 5, every: 1, countsForFullRoutine: true,  active: false },
  { id: "sunscreen", name: "Sunscreen",            points: 5, every: 1, countsForFullRoutine: true,  active: false },
  { id: "hair",      name: "Wash hair",            points: 5, every: 2, countsForFullRoutine: false, active: false },
  { id: "exfoliate", name: "Exfoliate",            points: 5, every: 7, countsForFullRoutine: false, active: false },
  { id: "nails",     name: "Trim nails",           points: 5, every: 7, countsForFullRoutine: false, active: false },
  { id: "brows",     name: "Trim eyebrows",        points: 5, every: 14, countsForFullRoutine: false, active: false },
].map((item, i) => ({ builtIn: false, active: true, order: i, ...item }));

// Levels by lifetime points. Past the last one: +4,000 per level.
export const LEVELS = [
  { min: 0,     name: "Just Starting" },
  { min: 300,   name: "Showing Up" },
  { min: 800,   name: "Warming Up" },
  { min: 1500,  name: "Finding a Rhythm" },
  { min: 2500,  name: "Regular" },
  { min: 4000,  name: "Consistent" },
  { min: 6000,  name: "Dialed In" },
  { min: 8500,  name: "Locked In" },
  { min: 11500, name: "Clockwork" },
  { min: 15000, name: "Legendary" },
];
export const LEVEL_STEP_AFTER_MAX = 4000;

// Badges. The rule logic lives in scoring.js under the same id.
// tier: common, rare, epic or legendary (shown on the badge).
export const BADGES = [
  { id: "first_rinse",    emoji: "💧", tier: "common",    name: "Day One",         rule: "Log your first shower" },
  { id: "three_peat",     emoji: "🔥", tier: "common",    name: "Three-Peat",      rule: "3-day streak" },
  { id: "week_clean",     emoji: "🧼", tier: "common",    name: "Week Clean",      rule: "7-day streak" },
  { id: "fortnight",      emoji: "🫧", tier: "rare",      name: "Fortnight Fresh", rule: "14-day streak" },
  { id: "monthly",        emoji: "🛁", tier: "epic",      name: "Monthly Regular", rule: "30-day streak" },
  { id: "century",        emoji: "💯", tier: "legendary", name: "Century Streak",  rule: "100-day streak" },
  { id: "night_owl",      emoji: "🦉", tier: "rare",      name: "Night Owl",       rule: "30 showers after 6 PM" },
  { id: "early_bird",     emoji: "🐦", tier: "common",    name: "Early Bird",      rule: "First morning shower" },
  { id: "morning_person", emoji: "🌅", tier: "epic",      name: "Morning Person",  rule: "10 morning showers" },
  { id: "full_send",      emoji: "✅", tier: "common",    name: "Full Send",       rule: "Full routine in one day" },
  { id: "routine_machine", emoji: "🤖", tier: "rare",     name: "Routine Machine", rule: "Full routine 7 days in a row" },
  { id: "shield_saver",   emoji: "🛡️", tier: "common",    name: "Shield Saver",    rule: "A shield saves your streak" },
  { id: "comeback_kid",   emoji: "🔁", tier: "common",    name: "Comeback Kid",    rule: "Shower the day after a streak breaks" },
  { id: "double_dip",     emoji: "✌️", tier: "rare",      name: "Double Dip",      rule: "Two showers in one day" },
  { id: "pearly_whites",  emoji: "🦷", tier: "rare",      name: "Pearly Whites",   rule: "Both teeth items 14 days in a row" },
  { id: "smooth",         emoji: "🪒", tier: "rare",      name: "Smooth Operator", rule: "10 shaves or trims" },
  { id: "ears_club",      emoji: "👂", tier: "rare",      name: "Clean Ears Club", rule: "10 ear cleans" },
  { id: "groundskeeper",  emoji: "🍆", tier: "rare",      name: "Groundskeeper",   rule: "10 landscaping sessions" },
  { id: "deep_clean",     emoji: "✨", tier: "epic",      name: "Deep Clean",      rule: "Shower and every checklist item in one day" },
  { id: "squeaky",        emoji: "💫", tier: "epic",      name: "Squeaky Clean",   rule: "5 deep cleans" },
  { id: "spotless",       emoji: "💎", tier: "legendary", name: "Spotless",        rule: "10 deep cleans" },
  { id: "deep_month",     emoji: "🧽", tier: "legendary", name: "Deep Month",      rule: "4 deep cleans in one month" },
  { id: "skin_diary",     emoji: "📸", tier: "common",    name: "Skin Diary",      rule: "4 weekly skin check-ins" },
  { id: "hundred",        emoji: "🏆", tier: "epic",      name: "Hundred Club",    rule: "100 lifetime showers" },
  { id: "polar_bear",     emoji: "🥶", tier: "epic",      name: "Polar Bear",      rule: "10 cold finishes" },
  { id: "concert_hall",   emoji: "🎤", tier: "rare",      name: "Concert Hall",    rule: "10 showers tagged Concert" },
  { id: "critic",         emoji: "⭐", tier: "rare",      name: "Shower Critic",   rule: "Rate 30 showers" },
  { id: "gearhead",       emoji: "🧰", tier: "common",    name: "Gearhead",        rule: "5 gear items in rotation" },
  { id: "loyal",          emoji: "🤝", tier: "epic",      name: "Brand Loyal",     rule: "Use the same gear 30 times" },
  { id: "clean_xmas",     emoji: "🎄", tier: "rare",      name: "Christmas Keeper", rule: "Shower on December 25" },
  { id: "new_year",       emoji: "🎉", tier: "rare",      name: "New Year, New Me", rule: "Shower on January 1" },
  { id: "punctual",       emoji: "⏰", tier: "epic",      name: "Punctual",        rule: "Log in the same hour 7 days in a row" },
  { id: "speed_logger",   emoji: "⚡", tier: "common",    name: "Speed Logger",    rule: "Log a shower within 10 seconds of opening the app" },
  { id: "live_here",      emoji: "🏠", tier: "rare",      name: "Back for More",   rule: "Two showers within 3 hours" },
  { id: "full_house",     emoji: "📅", tier: "epic",      name: "Full House",      rule: "Log every day in a month" },
  { id: "perfect_month",  emoji: "🌟", tier: "legendary", name: "Perfect Month",   rule: "Earn every star in a month" },
  { id: "fresh_start",    emoji: "🎆", tier: "epic",      name: "Fresh Start",     rule: "Log 25 days in Fresh Start January" },
  { id: "perfect_jan",    emoji: "🌟", tier: "legendary", name: "Perfect January", rule: "Earn all 31 stars in Fresh Start January" },
  { id: "steam_room",     emoji: "♨️", tier: "rare",      name: "Steam Room",      rule: "10 showers with hot water" },
  { id: "speedrun",       emoji: "⏱️", tier: "rare",      name: "Speedrun",        rule: "10 showers of 5 minutes or less" },
  { id: "on_the_clock",   emoji: "⌛", tier: "common",    name: "On the Clock",    rule: "Time 10 showers with the timer" },
  { id: "mood_ring",      emoji: "💍", tier: "rare",      name: "Mood Ring",       rule: "Log 6 different moods" },
  { id: "diarist",        emoji: "📝", tier: "common",    name: "Shower Diarist", rule: "Write 10 notes" },
  { id: "rinse_saver",    emoji: "🍃", tier: "common",    name: "Saved by a Light Day", rule: "A light day holds your streak" },
];

// Badges that can be earned again; the Badges screen shows "×N".
export const REPEATABLE = ["full_house", "perfect_month", "double_dip", "live_here", "speed_logger", "full_send", "clean_xmas", "new_year", "deep_clean"];

// ---------- Shower rating tags (optional, after logging) ----------
export const TAGS = [
  { id: "cold_finish",  label: "🥶 Cold finish" },
  { id: "hair_wash",    label: "🧴 Hair wash" },
  { id: "quick",        label: "⚡ Quick" },
  { id: "marathon",     label: "⏳ Marathon" },
  { id: "post_workout", label: "🏋️ Post-workout" },
  { id: "singing",      label: "🎤 Concert" },
  { id: "thoughts",     label: "💭 Deep thoughts" },
  { id: "steam",        label: "♨️ Extra steamy" },
  { id: "sick",         label: "🤒 Under the weather" },
  { id: "away",         label: "🧳 Away game" },
];

// Tags grouped for the log sheet. Custom tags (settings.customTags) go last.
export const TAG_GROUPS = [
  { label: "Vibe",           tags: ["thoughts", "singing", "quick", "marathon"] },
  { label: "Water & extras", tags: ["cold_finish", "steam", "hair_wash", "post_workout"] },
  { label: "Life",           tags: ["sick", "away"] },
];

// Optional mood and water temperature on each shower.
export const MOODS = [
  { id: "drained", emoji: "😩", label: "Drained" },
  { id: "meh",     emoji: "😐", label: "Meh" },
  { id: "calm",    emoji: "😌", label: "Calm" },
  { id: "great",   emoji: "🤩", label: "Great" },
  { id: "frozen",  emoji: "🥶", label: "Frozen" },
  { id: "fired",   emoji: "🔥", label: "Fired up" },
  { id: "sick",    emoji: "🤒", label: "Sick" },
];
export const TEMPS = [
  { id: "cold", label: "Cold" },
  { id: "warm", label: "Warm" },
  { id: "hot",  label: "Hot" },
];

// ---------- Gear: the products and tools you shower with ----------
export const GEAR_CATEGORIES = [
  { id: "hair",  emoji: "🧴", label: "Hair" },
  { id: "body",  emoji: "🧼", label: "Body" },
  { id: "face",  emoji: "🫧", label: "Face" },
  { id: "skin",  emoji: "💆", label: "Skin care" },
  { id: "teeth", emoji: "🪥", label: "Teeth" },
  { id: "sponge", emoji: "🧽", label: "Loofahs & sponges" },
  { id: "tools", emoji: "🪒", label: "Razors & tools" },
  { id: "other", emoji: "✨", label: "Other" },
];
// Prices are shown in this currency.
export const CURRENCY = "USD";

// One-tap suggestions on an empty gear shelf.
export const GEAR_SUGGESTIONS = [
  ["Shampoo", "hair"], ["Conditioner", "hair"], ["Body wash", "body"], ["Loofah", "sponge"],
  ["Face wash", "face"], ["Moisturizer", "skin"], ["Razor", "tools"], ["Toothpaste", "teeth"],
];

// ---------- Events: a door a day, opened by showering ----------
// Twist types (checked in scoring.js): any, before (time), morning, tag, item,
// fullRoutine, rated, gearCount (n items), skin (skin check-in that day).
const JAN_TWISTS = [
  { type: "any",         text: "Shower on New Year's Day" },
  { type: "tag",         tag: "cold_finish", text: "Finish with 30 seconds cold (tag Cold finish)" },
  { type: "skin",        text: "Do a skin check-in" },
  { type: "before",      time: "22:00", text: "Finish before 10 PM" },
  { type: "fullRoutine", text: "Do the full routine" },
  { type: "tag",         tag: "hair_wash", text: "Wash your hair (tag Hair wash)" },
  { type: "rated",       text: "Rate today's shower" },
  { type: "item",        item: "face", text: "Wash your face" },
  { type: "gearCount",   n: 2, text: "Use at least 2 gear items" },
  { type: "tag",         tag: "singing", text: "Sing (tag Concert)" },
];
function buildDays(start, count, twists, rewards) {
  const [y, m, d] = start.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    const dt = new Date(y, m - 1, d + i, 12);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    // Sundays are always skin check-in days; otherwise rotate through the twists.
    const twist = i === 0 ? twists[0] : dt.getDay() === 0 ? twists[2] : twists[1 + ((i - 1) % (twists.length - 1))];
    return { date: key, twist, reward: rewards[i % rewards.length] };
  });
}
// Twists for every other month (same rotation; day 1 is just "show up").
const MONTH_TWISTS = [{ type: "any", text: "Open the month with a shower" }, ...JAN_TWISTS.slice(1)];

// Daily rewards come from each month's scene (scenes.js): day N gets the piece for spot N.
const MONTH_EMOJI = ["🎆", "💌", "🍀", "🌧️", "🌺", "🏖️", "🎇", "☀️", "🍎", "🎃", "🦃", "🎄"];

// Every month is a door calendar. January 2027 is the special Fresh Start event.
function monthEvent(y, m) {
  const start = `${y}-${String(m).padStart(2, "0")}-01`;
  const count = new Date(y, m, 0).getDate();
  if (y === 2027 && m === 1) {
    return {
      id: "fresh-start-2027", name: "Fresh Start January", emoji: "🎆", start,
      doorsBadge: { id: "fresh_start", need: 25 }, starsBadge: { id: "perfect_jan" },
      days: buildDays(start, count, JAN_TWISTS, scenePieces(1, count)),
    };
  }
  const name = new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "long" });
  return {
    id: `doors-${start.slice(0, 7)}`, name: name, emoji: MONTH_EMOJI[m - 1], start,
    doorsBadge: { id: "full_house", need: count }, starsBadge: { id: "perfect_month" },
    days: buildDays(start, count, MONTH_TWISTS, scenePieces(m, count)),
  };
}
export const EVENTS = [];
for (let y = 2026; y <= 2030; y++) for (let m = 1; m <= 12; m++) EVENTS.push(monthEvent(y, m));
export const eventFor = (date) => EVENTS.find((e) => date >= e.start && date <= e.days[e.days.length - 1].date);

// Points shop: cosmetic unlocks paid from the spendable balance (lifetime
// points minus what you've bought). Levels still use lifetime points.
export const SHOP = [
  { id: "theme_sunset",   kind: "theme", emoji: "🌅", name: "Sunset theme",   text: "Peach to pink gradient.",          cost: 1500 },
  { id: "theme_mint",     kind: "theme", emoji: "🌿", name: "Mint theme",     text: "Fresh teal and green.",            cost: 1500 },
  { id: "theme_grape",    kind: "theme", emoji: "🍇", name: "Grape theme",    text: "Deep purple.",                     cost: 2500 },
  { id: "theme_midnight", kind: "theme", emoji: "🌌", name: "Midnight theme", text: "Near-black with violet glow.",     cost: 4000 },
  { id: "fx_confetti",    kind: "fx",    emoji: "🎊", name: "Confetti",       text: "Confetti instead of bubbles when you log a shower.", cost: 2000 },
  { id: "fx_gold",        kind: "fx",    emoji: "🥇", name: "Gold checks",    text: "Checked items turn gold.",         cost: 3000 },
];
