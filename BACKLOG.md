# Backlog

Queued for the next build. Not started.

## Shower start and end buttons

- **What:** a Start button on the shower row and an End button while it runs.
  - Start sets the shower's time.
  - End sets the duration and logs the shower.
- **Fits with what's there:**
  - The shower entry already stores `actualTime`, and `minutes` from the Length stepper in the "How was it?" sheet.
  - Start/End fills both automatically. The stepper stays for manual edits and for showers logged after the fact.
- **Must handle:**
  - The app being closed mid-shower: save the start time as soon as you tap Start, and show "Shower running · 12 min" when you reopen.
  - A forgotten End: cap it, or ask "Still going?" after about 60 min.
  - Cancel.
- **Stats:**
  - Average length and trend.
  - Shortest and longest.
  - Length by time of day.
  - Length on cold-finish days.
  - Possibly badges: Speedrun already exists and could use real timing; a "Marathon" badge for long showers.
