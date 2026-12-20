// config.js — every tunable number and name lives here.
// Change a value, reload the app, and every score is recomputed from the log.

// Rename the app by changing this one line.
export const APP_NAME = "Shower Tracker";

// Bump when the IndexedDB layout changes, and add a step in db.js migrate().
export const SCHEMA_VERSION = 1;

// The built-in shower item. It cannot be removed and is the only streak driver.
export const SHOWER_ID = "shower";

// Point values (defaults).
export const POINTS = {
  morningBonus: 25,     // shower between morningStart and morningEnd
  streakBonusCap: 30,   // streak bonus = streak day number, capped here
  secondShower: 10,     // one extra shower per day, no streak or bonus
  fullRoutine: 15,      // every daily routine item done that day
  newItem: 5,           // points for an item the user adds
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
  editWindowDays: 2,      // today plus this many past days are editable
  maxShields: 3,
  reminderTime: "21:30",  // shown in the reminder guide only
  lastCallTime: "23:00",
  backupReminderDays: 14,
  includePhotosInBackup: true,
  lastExportAt: null,
  firstRunAt: null,
  installSeen: false,
  lastSeenLevel: 1,
  bannerDismissedOn: null,
};

// Showers at or after this hour count toward Night Owl.
export const NIGHT_HOUR = 18;

// Default checklist. cadence: "daily" or "weekly" (done once in the last 7 days).
export const DEFAULT_ITEMS = [
  { id: SHOWER_ID,  name: "Shower",              points: 50, cadence: "daily",  countsForFullRoutine: true,  builtIn: true },
  { id: "teeth_am", name: "Brush teeth (morning)", points: 5, cadence: "daily",  countsForFullRoutine: true },
  { id: "teeth_pm", name: "Brush teeth (night)",   points: 5, cadence: "daily",  countsForFullRoutine: true },
  { id: "mouthwash", name: "Mouthwash",            points: 5, cadence: "daily",  countsForFullRoutine: true },
  { id: "face",     name: "Wash face",             points: 5, cadence: "daily",  countsForFullRoutine: true },
  { id: "ears",     name: "Clean ears",            points: 5, cadence: "weekly", countsForFullRoutine: false },
  { id: "shave",    name: "Shave or trim",         points: 10, cadence: "weekly", countsForFullRoutine: false },
].map((item, i) => ({ builtIn: false, active: true, order: i, ...item }));

// Levels by lifetime points. Past the last one: +4,000 per level.
export const LEVELS = [
  { min: 0,     name: "Swamp Creature" },
  { min: 300,   name: "Slightly Damp" },
  { min: 800,   name: "Rinsed" },
  { min: 1500,  name: "Lathered" },
  { min: 2500,  name: "Squeaky" },
  { min: 4000,  name: "Fresh" },
  { min: 6000,  name: "Spa Regular" },
  { min: 8500,  name: "Steam Lord" },
  { min: 11500, name: "Pristine" },
  { min: 15000, name: "Legendary Clean" },
];
export const LEVEL_STEP_AFTER_MAX = 4000;

// Badges. The rule logic lives in scoring.js under the same id.
export const BADGES = [
  { id: "first_rinse",    emoji: "💧", name: "First Rinse",     rule: "Log your first shower" },
  { id: "three_peat",     emoji: "🔥", name: "Three-Peat",      rule: "3-day streak" },
  { id: "week_clean",     emoji: "🧼", name: "Week Clean",      rule: "7-day streak" },
  { id: "fortnight",      emoji: "🫧", name: "Fortnight Fresh", rule: "14-day streak" },
  { id: "monthly",        emoji: "🛁", name: "Monthly Squeaky", rule: "30-day streak" },
  { id: "century",        emoji: "💯", name: "Century Soak",    rule: "100-day streak" },
  { id: "night_owl",      emoji: "🦉", name: "Night Owl",       rule: "30 showers after 6 PM" },
  { id: "early_bird",     emoji: "🐦", name: "Early Bird",      rule: "First morning shower" },
  { id: "morning_person", emoji: "🌅", name: "Morning Person",  rule: "10 morning showers" },
  { id: "full_send",      emoji: "✅", name: "Full Send",       rule: "Full routine in one day" },
  { id: "routine_machine", emoji: "🤖", name: "Routine Machine", rule: "Full routine 7 days in a row" },
  { id: "shield_saver",   emoji: "🛡️", name: "Shield Saver",    rule: "A shield saves your streak" },
  { id: "comeback_kid",   emoji: "🔁", name: "Comeback Kid",    rule: "Shower the day after a streak breaks" },
  { id: "double_dip",     emoji: "✌️", name: "Double Dip",      rule: "Two showers in one day" },
  { id: "pearly_whites",  emoji: "🦷", name: "Pearly Whites",   rule: "Both teeth items 14 days in a row" },
  { id: "smooth",         emoji: "🪒", name: "Smooth Operator", rule: "10 shaves or trims" },
  { id: "ears_club",      emoji: "👂", name: "Clean Ears Club", rule: "10 ear cleans" },
  { id: "skin_diary",     emoji: "📸", name: "Skin Diary",      rule: "4 weekly skin check-ins" },
  { id: "hundred",        emoji: "🏆", name: "Hundred Club",    rule: "100 lifetime showers" },
];
