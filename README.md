# Shower Tracker

A personal iPhone web app that turns the nightly shower into a game: streaks,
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
| `ui.js` | DOM helper and the one-at-a-time celebration card. |
| `views/*.js` | One module per screen. `today.js` is the home calendar; tapping a date opens `day.js`, where you log that day. Plus Stats, Gear, Badges, Skin, Settings. |
| `sw.js` | Offline cache. **Bump `CACHE` on every deploy** so phones get the update bar. |
| `tests.html` / `tests.js` | Scoring tests in the browser. `node tests-node.mjs` runs the same tests in a terminal. |
| `tools/make_icons.py` | Regenerates the PNG icons (Python standard library only). |

## The calendar

Every month is a calendar of doors, generated in `config.js` (`monthEvent`,
`EVENTS` for 2026–2030). Any shower opens that day's door and shows its reward
emoji; doing the day's twist earns a star worth `POINTS.eventStar`. Opening
every door in a month earns Full House; every star earns Perfect Month.
January 2027 is a special Fresh Start event with its own badges. Edit
`MONTH_TWISTS`, `MONTH_REWARDS` and `MONTH_EMOJI` to change them.

## Quick rinse

On a night you can't shower, a quick rinse opens the day's door and holds the
streak without growing it. It earns no points and never earns the twist star.
One counts per `RINSE_EVERY` days (7); a second one in that window is treated
like a missed day (a shield covers it if you have one).

## Feedback loop

The Feedback tab keeps notes for the developer on the phone (IndexedDB store
`feedback`). Copy or Share sends unsent items as text; paste them into the
Claude chat. Claude sets each item's status in `feedback-status.json` at the
repo root:

```json
{ "items": { "F1": { "status": "r4r", "note": "Done in v13.", "at": "2026-12-20T22:00:00Z" } } }
```

Statuses: `not_started`, `in_progress`, `r4r` (ready for review), `completed`.
The app fetches the file from its own site when the tab opens and applies an
entry only if `at` is newer than the phone's last change. On the phone, an R4R
item gets "Looks good" (completed) or "Needs changes" (back to not started,
with a follow-up note to send).

## Look

White type and frosted panels on a blue gradient, the same as the share
cards. Settings → Look: Light is bright blue, Dark is deep blue, Auto follows
the phone.

## Renaming

Change `APP_NAME` in `config.js`. iOS reads the home screen label before any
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

Edit, bump `CACHE` in `sw.js`, commit, push. The next time the app opens it
shows "Update ready, tap to reload".
