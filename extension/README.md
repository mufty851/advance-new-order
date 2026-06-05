# Advance New Order System — Chrome Extension

Scrapes the Matchcraft Superadmin **Manage / Campaigns** search-results table and pushes the visible orders to the local Advance New Order System app at `POST /api/imports`.

## Install (developer mode)

1. Open `chrome://extensions`, toggle **Developer mode** (top right).
2. Click **Load unpacked**, choose this `extension/` folder.
3. Pin the extension for easy access.

## Usage

1. Run the app: `docker-compose up` from the project root → http://localhost:3001.
2. Optionally set an import token in the app's Settings page.
3. In Matchcraft Superadmin, log in and apply the desired Tag filter under **Manage → Campaigns**, then click Search.
4. Click the extension icon.
   - **Preview rows on this page** — runs the scraper and shows the headers it detected and the first row, without sending anything. Use this on the first run to confirm the table layout matches.
   - **Scrape this page → Send to App** — sends the rows to `POST /api/imports`. The popup reports how many were inserted vs. updated.

## Status

`content.js` uses heuristic selectors based on a screenshot. They will be tightened against a real HTML snapshot of the Superadmin page before the extension is ready for daily use. If Preview shows the wrong headers / no ID column, share an HTML snapshot of the table and the selectors will be updated.
