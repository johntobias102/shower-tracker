# Routine Tracker

A personal iPhone web app that turns a daily routine into a game: streaks,
shields, points, levels and badges. Plain HTML, CSS and JavaScript. No
frameworks, no packages, no build step. The only request to another site is the optional barcode lookup
(Open Beauty Facts, barcode number only, can be turned off in Settings). All data
stays in IndexedDB on the phone.

## Files

| File | What it does |
|---|---|
| `config.js` | App name, point values, levels, badges, default checklist. Most tweaks happen here. |
| `scoring.js` | Pure functions that derive points, streaks, shields, levels and badges from the day log. |
| `db.js` | IndexedDB wrapper, schema version and migrations. |
| `barcode.js` / `scanner.js` | UPC/EAN barcode reader (no libraries) and the camera screen. |
| `lookup.js` | The one outside request: barcode → product name via Open Beauty Facts. Off switch in Settings. |
| `backup.js` | Export to one JSON file (share sheet or download) and import (Replace or Merge). |
| `app.js` | Startup, tabs, recompute on every change, midnight rollover, update bar. |
| `ui.js` | DOM helper, the one-at-a-time celebration card, and the iOS grouped-list rows Settings and Gear share. |
| `guide.js` | Quick start: seven cards. Offered on Home once per app open while `settings.guidePrompt` is on; finishing, skipping or "Don't ask again" turns it off. Settings → Help reopens it or turns the offer back on. |
| `views/*.js` | One module per screen. `today.js` is the home calendar; tapping a date opens `day.js`, where you log that day. Plus Stats, Gear, Badges, Skin, Settings. |
| `sw.js` | Offline cache. **Set `VERSION` on every deploy** so phones get the update bar. |
| `tests.html` / `tests.js` | Scoring tests in the browser. `node tests-node.mjs` runs the same tests in a terminal. |
| `tools/make_icons.py` | Regenerates the PNG icons (Python standard library only). |

## The calendar

Every month is a calendar of days, generated in `config.js` (`monthEvent`,
`EVENTS` for 2026–2030). Any logged shower unlocks that day's reward
emoji; doing the day's twist earns a star worth `POINTS.eventStar`. Opening
every day in a month earns Full House; every star earns Perfect Month.
January 2027 is a special Fresh Start event with its own badges. Edit
`MONTH_TWISTS` and `MONTH_EMOJI` to change them; the daily rewards come from `scenes.js`.

## Shower and the streak

Shower is the built-in checklist item that keeps the streak (the day screen
says so). Every other item adds points. Tapping Shower logs it and opens its
details: mood, stars, water, length, tags, gear, note, time.

## Build tab (scenes)

`scenes.js` holds one picture per month: a background drawn with canvas paths
and 31 spots, each with its emoji piece. Day N's calendar reward is spot N's
piece, so the calendar and the picture match. `views/build.js` draws the
month from the log: logged days place their piece, shields and light days a
faded one, missed days leave a dashed gap, a twist star adds ✨, and logging
every day adds the scene's topper. No images or libraries.

## Gear per item

Each piece of gear has a "Used for" list of checklist items (`gear.items`).
Older gear without one is guessed from its category and name (`gearItems` in
`scoring.js`). Checking an item attaches its usual gear, so cost per use and
spending by item work for teeth, face and shaving gear too, not just showers.
Gear with 2+ purchases gets a run-out date and lands on the To buy list 10
days ahead.

## Light day

On a day you can't shower, a light day unlocks the day's reward and holds the
streak without growing it. It earns no points and never earns the twist star.
One counts per `RINSE_EVERY` days (7); a second one in that window is treated
like a missed day (a shield covers it if you have one).

## Checklist frequency

Each item has `every` (days). 1 is daily and can count toward the full
routine. Anything longer shows under "Every few days" on the day screen and
is due once that many days have passed since you last did it. Items saved
before 1.8 carried `cadence` ("daily"/"weekly"); `itemEvery()` in
`scoring.js` still reads it.

Settings → Checklist splits items into Tracking and Not tracking, each with a
switch. Off hides the item from the day screen; its history stays. The day
screen's "Turn items on or off" link opens that page. Extras ship off:
Floss, Deodorant, Moisturize, Sunscreen (daily), Wash hair, Exfoliate, Trim
nails, Trim eyebrows. Trim nose hair (every 14 days) ships on. The one-time
`extrasAdded` migration adds them to existing checklists.

## Shower timer

`settings.showerTimer` holds `{ date, startedAt }` while a timer runs, so it
survives closing the app. End logs a shower entry with `actualTime` = start,
`minutes` (rounded, at least 1), `timedSecs` and `timed: true`. The Length
stepper in the sheet still edits `minutes`. After `TIMER_STALE_MS` (1 hour)
the row and Home card ask "Still going?".

## Deep clean

A day with a shower and every active checklist item done, daily or not, is a
deep clean: +`POINTS.deepClean` (50). Hidden items don't count.

## Gear: how long it lasts

Each purchase starts a new bottle or pack. It ends at the next purchase, or
on the day you tap Used it up (stored in `gear.finished`). Uses are logged
entries that list the gear. Stats → Spending → Used spreads each purchase over
the days it lasted (an open one over its expected life).

Loofahs and sponges get a replace reminder every 28 days (`REPLACE_DEFAULTS`
in `scoring.js`); any gear can set `replaceEvery` in its detail, 0 turns it
off. "Changed it" stores `replacedAt`.

Gear screens: the list (tap a row to open it), one page per item (stats,
＋ Bought / Used it up, stock, how long it lasts, replace reminder, used for,
purchases, details, delete), and New gear with Save in a sticky top bar.

## Points shop

Items in `SHOP` (`config.js`). The balance is lifetime points minus what's
been bought (`settings.shopBought`), so levels never drop.

## Look

White type and frosted panels on a blue gradient, the same as the share
cards. Settings → Appearance: Light is bright blue, Dark is deep blue, Auto follows
the phone.

## Renaming

Change `APP_NAME` in `config.js`. The database name is pinned in `db.js` so a rename keeps your data. iOS reads the home screen label before any
JavaScript runs, so also update `name`/`short_name` in `manifest.webmanifest`
and the `<title>` in `index.html`, then reinstall the icon.

## Hosting on GitHub Pages

Safari only installs a home screen app from HTTPS. GitHub Pages is free for
public repositories (private repos need a paid plan). The app contains no
personal data; your log never leaves the phone.

1. Put the contents of this folder at the root of a public repository's `main` branch.
2. On GitHub: Settings → Pages → Deploy from a branch → `main` / root → Save.
3. Open the Pages address in Safari, tap Share → Add to Home Screen.
4. From then on, only open the app from the home screen icon (it has its own storage, separate from Safari).

## Deploying a change

Edit, set `VERSION` in `sw.js` (see Versions), commit, push. The next time the app opens it
shows "Update ready, tap to reload".

## Versions

`VERSION` in `sw.js` is MAJOR.MINOR.PATCH, shown in Settings.

- **Patch** (1.4.0 → 1.4.1): fixes, wording, styling. Nothing new to learn.
- **Minor** (1.4 → 1.5): a batch of new features or a new screen.
- **Major** (1.x → 2.0): a rebuild, or a data change an older version can't read.

Several pushes in one sitting count as one version.

| Version | What changed |
|---|---|
| 1.12.0 | Shower timer: ▶ on the shower row or Home starts it, the clock keeps running if the app closes, End logs the shower at the start time with its real length. After an hour it asks "Still going?" with Forgot to stop (logs without a length) and Cancel. Stats card for shower length (shortest, longest, morning vs later, cold finish vs others). New badge On the Clock (10 timed showers). |
| 1.11.1 | Shower sheet no longer flashes and re-slides on every tap, keeps its scroll position, and a note being typed survives other taps; saved notes show again when the sheet reopens. The page now runs under the status bar (no darker strip at the top), and the browser bar color follows the theme. |
| 1.11.0 | Gear rebuilt: New gear page with Save always on screen (and Enter saves), one page per item instead of the crowded fold-out, ＋ and 📷 next to the title. Checklist switches to track items on or off, plus a link from the day screen. New item Trim nose hair, and eight extras (off by default). Quick start guide, offered on launch, with an off switch in Settings. |
| 1.10.0 | Year in review (Wrapped) with share image and next year's goal; points shop (themes, confetti, gold checks; spending never lowers your level); due and late items on Home, not-due items folded on the day screen; one progress bar for the full routine and deep clean; deep cleans on the calendar, in Build (gold glow), badges (Squeaky Clean, Spotless, Deep Month), Stats and the weekly recap; item streaks; per-item heatmap; spending as bought or used; how long each piece of gear lasts, uses and cost per use; loofah change reminder; skin photo compare; Undo bar; inbox Mark all read; backup warning after 30 days. |
| 1.9.0 | Deep clean: shower plus every active item in one day earns +50, a gold card and the Deep Clean (epic) and Spotless (legendary, 10) badges. New weekly item 🍆 Landscaping, with the Groundskeeper badge. |
| 1.8.0 | Checklist items repeat every N days (ears every other day, shave every 4 days by default; presets or custom). Settings redone as iPhone-style grouped lists with pages; Log moved into Settings; skin check-in on the day checklist; ✉️ inbox. Feedback tab removed (database v5 drops its store). |
| 1.7.0 | Build tab: each month is a picture you assemble one piece per shower (tree, snowy town, chocolates, garden, rainbow, bouquet, beach, campsite, aquarium, bookshelf, pumpkins, feast). Gaps for missed days, topper for a full month, gallery, share image. Calendar rewards are the scene pieces. |
| 1.6.0 | Gear per checklist item (used-for, true cost per use, spend by item); run-out forecast on To buy; one-tap Log on Home; Morning/Night groups; Sunday recap; one card for 3+ new badges; Log shows routine items; tags and long Stats cards fold; future rewards hidden (Settings → Look). |
| 1.5.1 | Badges get a List view like Poop Map's achievements (✓ date, Earned ×N, rarity on the right), Recently earned, rarity colors; Stats badge card shows recent badges. |
| 1.5.0 | Shower is a checklist row again (it keeps the streak); Stats routine breakdown and spending by category; Gear as an inventory (spares, running low, to-buy list); badges as a medallion collection. |
| 1.4.2 | Swipe down to close sheets; "doors" → days; full month and future months visible; loofah gets 🧽. |
| 1.4.1 | Shower → routine wording; "tonight" → today. |
| 1.4.0 | Reminder card, log sheet, inbox, light days, Log tab, profile stats. |
| 1.3.0 | Calendar home, blue theme, gear picker, morning and night mouthwash. |
| 1.2.0 | Gear tab, Week/Month/Year stats, share cards, Light/Dark/Auto. |
| 1.1.0 | Gear with barcode scanner and spending, ratings and tags, Fresh Start event. |
| 1.0.0 | First release. |
