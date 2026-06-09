# Advance New Order — Project Context

Use this document to resume work in a new chat. Paste it at the start of the conversation.

---

## What This Is

A workflow tool for the **Advance Local** Matchcraft client. Pulls orders that the Matchcraft Superadmin has filtered (typically by **Tag**), then dispatches one templated email per order to the fulfillment team. Permanent audit log of every send.

**Why scrape instead of API?** Matchcraft Tags are an internal Superadmin concept — not exposed in the public ROAR API. So a Chrome extension scrapes the table the user has already filtered manually, pushes order data to our local app.

**Why Apps Script for email?** No direct Gmail API access from our system. Google Apps Script (deployed as a web app under user's Google identity) is the workaround — calls `MailApp.sendEmail` server-side.

**Architecture:** Chrome extension → local web app (Docker) → Google Apps Script → Gmail.

### Run Commands

```bash
cd "/Users/anupmunir/Desktop/Claude Projects/advance-new-order"
docker-compose up --build       # First time / after code changes (5-10 min)
docker-compose up               # Subsequent runs (seconds)
docker-compose down             # Stop
```

**App URL:** http://localhost:3002

**Chrome extension:** download from app's Extension page → unzip → `chrome://extensions` → Developer mode → Load unpacked → pick the unzipped folder.

> **Note:** The extension has `http://localhost:3001` hardcoded in `popup.js`. If the app runs on 3002, update that URL in the extension source and reload it via `chrome://extensions`.

---

## User

- **Name:** Anup Munir — mmunir@vendasta.com
- **Role:** Manages Google Search Ads through Matchcraft for the Advance Local client at Vendasta. Previously also runs the `ad-copy-editor` app for the Gray TV team (Client ID 1354).
- **Matchcraft Superadmin:** https://superusers.advertiserreports.com — login required, no API access for Tags
- **Apps Script account:** mmunir@vendasta.com (Workspace) — but **Workspace policy stale-deploy gotcha**, see below
- **Preferences:** Docker for cross-OS / multi-device deployment, simple UIs, audit history that survives data resets

---

## Tech Stack

| Layer | Tech |
|-------|------|
| Frontend | React 18 + Vite + TailwindCSS + react-router-dom (built statically, served by Express) |
| Backend | Node.js + Express (port 3002 via `SERVER_PORT` env var, NOT `PORT`) |
| Database | SQLite via `better-sqlite3` v12 |
| Email | Google Apps Script web app (one-time deploy by Anup) |
| Zip | `archiver` package (used to ship the Chrome extension as a download from the app) |
| **Deployment** | **Docker (node:18-slim base) + docker-compose** |

---

## Project Structure

```
/advance-new-order/
├── Dockerfile                      # node:18-slim, builds frontend, runs server
├── docker-compose.yml              # port 3001, mounts ./advance.db
├── .dockerignore                   # **/node_modules pattern (critical)
├── package.json                    # express, better-sqlite3, archiver, cors
├── advance.db                      # SQLite (auto-created)
├── server/
│   ├── index.js                    # Express on SERVER_PORT, serves client/dist
│   ├── db.js                       # Schema + migrations + seed default template
│   ├── emailService.js             # Placeholder render + Apps Script POST helper
│   └── routes/
│       ├── settings.js             # GET/PUT /api/settings (Apps Script URL + secret)
│       ├── imports.js              # POST/GET/DELETE /api/imports + bulk send + retry + CSV
│       ├── orders.js               # GET /api/orders (search, sort)
│       ├── templates.js            # CRUD /api/templates + /preview + /default
│       ├── sends.js                # GET /api/sends + /export.csv
│       ├── appsscript.js           # /generate-secret + /test-connection + /script
│       └── extension.js            # /api/extension/info + /download (zip)
├── client/
│   ├── package.json                # vite + react + tailwind
│   ├── src/
│   │   ├── App.jsx                 # Router + nav header
│   │   ├── pages/
│   │   │   ├── HomePage.jsx        # Imports list + Clear All + send-status badge
│   │   │   ├── OrdersPage.jsx      # Searchable union of all imported orders
│   │   │   ├── ImportDetailPage.jsx# Per-batch view + Send to Fulfillment button + CSV
│   │   │   ├── TemplatesPage.jsx   # CRUD + editor with live preview
│   │   │   ├── SentEmailsPage.jsx  # Audit log + filter + CSV export
│   │   │   ├── ExtensionPage.jsx   # Download .zip + install/usage instructions
│   │   │   └── SettingsPage.jsx    # Apps Script URL/secret + Generate + setup steps + Test
│   │   └── components/
│   │       ├── OrdersTable.jsx     # Order ID / Name / Account / Vertical / First Provision Date
│   │       ├── SendsTable.jsx      # Sent at / Order / Account / Template / Recipients / Status
│   │       ├── TemplateEditor.jsx  # Editor + placeholder cheat sheet
│   │       ├── PreviewPane.jsx     # Renders subject + body against sample order
│   │       └── SendModal.jsx       # 3-phase: pick template → progress → done with retry-failed
│   └── (vite.config.js, tailwind.config.js, postcss.config.js, index.html)
├── extension/
│   ├── manifest.json               # MV3, host_permissions for superusers.advertiserreports.com
│   ├── content.js                  # Virtualized scroll-and-collect scraper
│   ├── background.js               # Stub MV3 service worker
│   ├── popup.html / popup.js       # 2 buttons: Preview, Scrape → Send to App (localhost:3001 hardcoded)
│   └── README.md
└── docs/
    └── apps-script.gs              # Source for the script Anup deploys to script.google.com
```

---

## Database Schema

```sql
-- App config (single row, id always = 1)
CREATE TABLE settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  import_token TEXT,                 -- legacy, unused
  apps_script_url TEXT,              -- web app URL from script.google.com
  apps_script_secret TEXT,           -- shared secret with the deployed script
  updated_at DATETIME
);

-- One row per push from the Chrome extension
CREATE TABLE imports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_url TEXT,
  scraped_at DATETIME,
  imported_at DATETIME,
  order_count INTEGER NOT NULL,
  orphan_count INTEGER DEFAULT 0,
  send_status TEXT,                  -- null | 'all_sent' | 'partial' | 'failed' (fulfillment)
  last_sent_at DATETIME,
  sent_count INTEGER DEFAULT 0,
  failed_count INTEGER DEFAULT 0,
  client_send_status TEXT,           -- same enum for client sends
  client_sent_count INTEGER DEFAULT 0,
  client_failed_count INTEGER DEFAULT 0
);

-- Junction table: which orders appeared in each import scrape.
-- Decouples Import Detail view from last_import_id pointer so re-imported
-- orders always appear in their original batch.
CREATE TABLE import_orders (
  import_id INTEGER NOT NULL REFERENCES imports(id) ON DELETE CASCADE,
  matchcraft_order_id TEXT NOT NULL,
  PRIMARY KEY (import_id, matchcraft_order_id)
);

-- Orders: central deduplicated database. Upserted by matchcraft_order_id.
-- first_imported_at is set once on insert and never overwritten.
-- Wiped on Clear All Imports (sends audit log is preserved).
CREATE TABLE orders (
  matchcraft_order_id TEXT PRIMARY KEY,
  name TEXT,
  account_id TEXT,
  account_name TEXT,
  business_vertical TEXT,
  first_activation_date TEXT,
  last_import_id INTEGER,
  first_imported_at DATETIME,        -- when this order first entered the system
  last_seen_at DATETIME,             -- most recent import that contained this order
  fulfillment_status TEXT,           -- null | 'sent' | 'failed'
  fulfillment_sent_at DATETIME,
  client_status TEXT,                -- null | 'sent' | 'failed'
  client_sent_at DATETIME,
  archived_at DATETIME               -- set when archived; null = active
);

-- Email templates (two kinds)
CREATE TABLE templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  kind TEXT DEFAULT 'fulfillment',   -- 'fulfillment' | 'client'
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  recipients_json TEXT NOT NULL,     -- JSON array; used by fulfillment templates
  vertical_routing_json TEXT,        -- JSON object; used by client templates (per-vertical routing)
  is_default INTEGER DEFAULT 0,
  created_at DATETIME,
  updated_at DATETIME
);

-- Send audit log. Self-contained snapshots survive Clear All Imports.
CREATE TABLE sends (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  matchcraft_order_id TEXT NOT NULL,
  order_name TEXT,
  account_id TEXT,
  account_name TEXT,
  business_vertical TEXT,
  first_activation_date TEXT,
  template_id INTEGER,
  template_name TEXT,
  recipients TEXT,
  subject TEXT,
  body TEXT,
  status TEXT NOT NULL,              -- 'sent' | 'failed'
  apps_script_response TEXT,
  sent_at DATETIME,
  created_at DATETIME,
  source_import_id INTEGER,
  kind TEXT DEFAULT 'fulfillment',   -- 'fulfillment' | 'client'
  attachment_name TEXT,
  attachment_size INTEGER,
  attachment_mime TEXT,
  vertical_used TEXT
);
```

**Migration policy:** `ensureColumn(table, col, type)` helper in `db.js` adds columns idempotently on startup. Two default templates (Fulfillment + Client Recommendation) are seeded on first run only. Apps Script URL/secret can also be seeded from `APPS_SCRIPT_URL` / `APPS_SCRIPT_SECRET` env vars in `docker-compose.yml` — set them once to survive any DB reset.

---

## Key Implementation Details

### Chrome Extension (extension/)

**Target:** `superusers.advertiserreports.com/rip/launch/home#manage/campaigns`

**DOM anchors (locked in via DevTools snapshot):**
- Header table: `<table class="finder-head-table">` → `<tr class="finder-head-row">` → `<th class="finder-head-cell">` cells
- Body viewport: `<div class="finder-body" style="height:1080px">` (scrollable)
- Body inner: `<div class="finder-body-scroller" style="padding-top:…; height:<total>;">` (virtualized)
- Body table: `<table class="finder-body-table">` → `<tr class="finder-body-row">` → `<td class="finder-body-cell">`

**Scraper algorithm (`content.js`):**
1. Build column index map from header (`name`, `id`, `vertical`, `first activation date`)
2. Set `viewport.scrollTop = 0`, wait 100ms
3. Loop: read all `<tr.finder-body-row>` in DOM order
   - If Name cell ends with " – Account" (regex on em-dash variants) → set `currentAccount = {id, name}`
   - Else → emit order with `accountId/accountName` from `currentAccount`. Dedup by Order ID.
4. Advance `scrollTop += clientHeight - 200` (200px overlap so no row is skipped)
5. Wait 150ms for re-render
6. Stop when `scrollTop + clientHeight >= scroller.offsetHeight`
7. `currentAccount` persists across scroll batches → orders attached to correct parent even after the header has scrolled out of view

**Orphan handling:** order rows seen before any account header → `orphans[]` in response. The popup surfaces the count.

**App URL is hardcoded** to `http://localhost:3001`. No App URL field in the popup. Move requires a redeploy of the extension.

### Backend Routes

**`/api/imports`**
- `POST /` — extension push. Upsert orders by `matchcraft_order_id`; writes junction rows to `import_orders`.
- `GET /` — list batches (newest first).
- `GET /:id` — batch + its orders (via `import_orders` junction, not `last_import_id`).
- `GET /:id/export.csv` — per-batch CSV (UTF-8 BOM, RFC-4180 escaping).
- `DELETE /` — clear imports + orders. **Preserves sends.** Resets autoincrement counters.
- `POST /:id/send {templateId, orderIds?}` — start bulk send job. `orderIds` is an optional array for selective send. Returns `{jobId, total}`.
- `GET /:id/send/status/:jobId` — poll progress: `{sent, failed, total, done, errors[]}`.
- `POST /:id/send/retry` — retry only failed sends from this import.

**`/api/orders`**
- `GET /` — all orders with filters: `search`, `vertical`, `fulfillmentStatus`, `clientStatus`, `importId`, `importedAfter/Before`, `firstActivationAfter/Before`, `archived` (`true` = archived only, default = active only).
- `GET /verticals` — distinct business vertical values.
- `PATCH /:id/archive` — set `archived_at`.
- `PATCH /:id/unarchive` — clear `archived_at`.

**`/api/templates`**
- Standard CRUD + `POST /:id/default` + `POST /:id/preview`.
- `GET /export.json` — download all templates as JSON file.
- `POST /import.json {templates, mode}` — import from JSON. `mode=merge` (default) skips duplicates by name+kind; `mode=replace` clears the imported kinds first.

**Bulk send mechanics (`imports.js`):**
- In-memory `Map<jobId, jobState>` — single-process app, no Redis.
- Serial: 250ms delay between Apps Script calls.
- Each send → row in `sends` with full snapshot + status + Apps Script response.
- After job completes, `recomputeImportStatus(importId)` updates `imports.send_status` from the latest send per order (uses `ROW_NUMBER() OVER (PARTITION BY order_id ORDER BY id DESC)` to ignore older attempts).
- Jobs auto-GC'd 30 min after completion.

**`/api/templates`**
- Standard CRUD. `recipients_json` validated as array of strings.
- `POST /:id/default` — atomic transaction: clear all `is_default`, set this one.
- `POST /:id/preview` — render subject/body against `?sampleOrderId=` or first order in DB or stub.

**`/api/sends`**
- `GET /?search=&status=&limit=` — list with filter (status: sent/failed) and search across order id/name/account/template/recipients.
- `GET /export.csv` — full audit log CSV.

**`/api/apps-script`**
- `POST /generate-secret` — random 32-char a-z A-Z 0-9 secret.
- `POST /test-connection {recipient}` — sends a one-off test email through configured Apps Script URL.
- `GET /script` — serves the Apps Script source with the saved secret pre-substituted, ready to copy-paste.

### Email Service (`server/emailService.js`)

Six placeholders: `{{orderId}}`, `{{orderName}}`, `{{accountId}}`, `{{accountName}}`, `{{businessVertical}}`, `{{firstProvisionDate}}`. Simple `String.split(token).join(value)` replace — unknown placeholders left in place (visible).

`sendOne({url, secret, recipients, subject, body})` — uses Node 18 fetch with `redirect: 'follow'`. Returns `{ok, error?, ...}`.

### Apps Script (one-time deploy)

Full source is in `docs/apps-script.gs`. Key points:

- Sends from alias **Client Support <clientsupport@matchcraft.com>** via `GmailApp.sendEmail` with `from:` set.
- Alias must exist in Gmail → Settings → Accounts → "Send mail as" on the deploying account.
- Supports single attachment (`body.attachment`) and multiple attachments (`body.attachments[]`). Each: `{ base64, name, mime }`.
- Secret validated on every request.

Deploy: New deployment → Web app → Execute as: Me → Who has access: **Anyone**. Approve OAuth (**Gmail** scope — not just MailApp).

**Important:** Always use Deploy → **New deployment**. Editing existing deployments can leave stale access settings.

**Quotas:** Workspace Gmail 1500/day, Free Gmail 100/day. Surfaced in the Settings card.

### ⚠ Apps Script Stale-Deploy Gotcha (encountered 2026-05-10)

**Symptom:** `Test connection` returns `HTTP 403: <Access Denied page from docs.google.com>` even though the access dropdown shows "Anyone".

**Cause:** `Deploy → Manage deployments → pencil → New version → Deploy` keeps the same URL but stale access settings can stick. The URL points to a version that effectively still has restricted access.

**Fix:** Use `Deploy → New deployment` (NOT Manage deployments). That generates a fresh URL bound cleanly to the new "Anyone" access. Paste that new URL into Settings, save, retest.

This is documented in the in-app Settings setup steps.

### React UI

**Nav:** `Imports · All Orders · Email Log · Settings` — four tabs. Templates and Extension are nested under Settings sub-tabs.

**Send-status badges (HomePage):** computed from `imports.send_status`:
- `null` → `—`
- `all_sent` → green ✓ Sent
- `partial` → amber ⚠ Partial
- `failed` → red ✗ All failed

**SendModal three phases:**
1. **Pick** — template selector (default pre-selected), shows subject preview + recipients. Disabled if no recipients on template.
2. **Progress** — live counter polled every 500ms, progress bar, "don't close this window" hint.
3. **Done** — summary, errors list (max 50 shown), Retry failed button if any failed.

**Templates editor live preview:** for saved templates, hits `/preview` to get a sample order, then renders the *current editor state* (not saved state) against that sample. So you see your edits reflected without saving. New templates use a stub.

### Important: SERVER_PORT vs PORT

Server uses `process.env.SERVER_PORT` (not `PORT`) to avoid conflict with various dev tooling that injects `PORT`. The port is set in `docker-compose.yml` only (currently 3002). The `package.json` `server` script no longer hardcodes it.

### Server Serves Frontend (Docker setup)

`server/index.js` serves built React frontend from `client/dist/`:
- If `client/dist/` exists → Express serves it as static + catch-all for client-side routing
- If not → API server only (local dev fallback)
- Single URL http://localhost:3002 = both API and frontend in Docker

---

## Docker Setup

### Architecture

Single container running Express, which:
1. Serves API endpoints at `/api/*`
2. Serves the pre-built React frontend (from `client/dist/`)
3. Hosts the Chrome extension zip download (zips `extension/` folder on each request)
4. All on port 3001

### Files

**`Dockerfile`:**
```dockerfile
FROM node:18-slim
WORKDIR /app
RUN apt-get update && apt-get install -y python3 make g++ && apt-get clean
COPY package*.json ./
RUN npm install
COPY client/package*.json ./client/
RUN cd client && npm install
COPY . .
RUN cd client && npm run build       # Build React → client/dist/
EXPOSE 3002
CMD ["npm", "run", "server"]
```

**`docker-compose.yml`:**
```yaml
services:
  app:
    build: .
    ports:
      - "3002:3002"
    environment:
      - SERVER_PORT=3002
      - NODE_ENV=production
    volumes:
      - ./advance.db:/app/advance.db    # Only DB persists across rebuilds
    command: npm run server
```

> **Port note:** Changed from 3001 → 3002 because 3001 was occupied by another local app. `package.json` `server` script no longer hardcodes `SERVER_PORT` — the value comes entirely from `docker-compose.yml`.

**`.dockerignore`** — does NOT exclude `extension/` (the app needs it to ship downloads). Excludes `**/node_modules`, dist, build, .env, etc.

### Critical Lessons (from ad-copy-editor, apply here too)

1. **Use `node:18-slim`, not `node:18-alpine`** — Alpine breaks native modules (better-sqlite3) on Apple Silicon.
2. **Install Python in image** — `apt-get install python3 make g++` required for native module compilation.
3. **Install BOTH root + client dependencies separately** — root has Express/SQLite/archiver, client has React/Vite. Two `npm install` steps.
4. **`.dockerignore` MUST use `**/node_modules`** — plain `node_modules` only matches top-level. Without `**/`, host's stale `client/node_modules` gets copied into image and overwrites the fresh install.
5. **Don't mount `.:/app` as volume** — caused Vite path-resolution issues in ad-copy-editor. Mount only the database.
6. **Build frontend statically** — `npm run build` creates `client/dist/`, served via Express. Don't run Vite dev server inside Docker.

### Workflow

- **Start:** `docker-compose up`
- **Stop:** `docker-compose down`
- **After code changes:** `docker-compose up --build` (rebuilds image with new code)

---

## Current Status

### Phase 1 — DONE ✅

- Chrome extension scrapes virtualized table on Superadmin Manage / Campaigns page
- Local web app receives imports, dedupes orders by Matchcraft Order ID, surfaces orphans
- Per-batch CSV export
- Extension is downloadable from the app's Extension page
- Verified end-to-end with real Murray's Landscape data

### Phase 1.5 cleanups — DONE ✅

- Removed Source URL card from Import Detail
- Added Clear all imports button + confirm modal (preserves sends audit log)
- Captured `business_vertical` + `first_activation_date` fields
- Removed App URL field + import token from extension popup (simplified)

### Phase 2 — DONE ✅

- Templates CRUD with live preview, default template marker
- Apps Script onboarding wizard in Settings (Generate secret, copy script, Test connection)
- Bulk send via Apps Script with in-memory job tracker, serial pacing, retry-failed
- Send-status badge on Imports list
- Sent Emails page with full audit log + status filter + search + CSV export
- Audit log persists across Clear all imports (snapshot columns on `sends`)
- **Verified end-to-end with real Apps Script** — test email confirmed delivery

### v1.1 — DONE ✅

- Email sender alias: all emails sent from **Client Support <clientsupport@matchcraft.com>** via `GmailApp.sendEmail` with `from:` set (alias must be configured in Gmail → Settings → Accounts)
- Per-order status tracking: `fulfillment_status`, `fulfillment_sent_at`, `client_status`, `client_sent_at` columns on `orders`; `first_imported_at` preserved across re-imports
- Selective send: Import Detail has checkboxes; send only selected orders to Fulfillment or Client
- Redesigned Import Detail: status filter pills, per-row status columns, first_imported_at column, separate send buttons per kind
- Unified All Orders view with status filter pills replacing three separate tabs
- Nav consolidated: 6 tabs → 4 (Imports · All Orders · Email Log · Settings)
- Multiple email attachments supported in Apps Script

### v1.2 — DONE ✅

- **Send buttons require selection** — disabled until orders are checked; no accidental "send all"
- **`import_orders` junction table** — Import Detail queries via junction so re-imported orders always show in their original batch; All Orders is the deduplicated central view
- **Color-coded rows** — left border + tint by stage: teal = fulfillment sent, purple = client sent, green = both, red = failed, gray/dimmed = archived
- **Archive / unarchive** — per-order archive action; archived orders hidden by default, toggle to show; status preserved
- **Modern FilterBar** — collapsed with active-count badge, expands with side-by-side date range inputs, active chips shown inline
- **Template import/export** — Export all templates as JSON; import JSON with merge or replace mode
- **Settings persistence** — `APPS_SCRIPT_URL` + `APPS_SCRIPT_SECRET` env vars in `docker-compose.yml` seed the DB on first startup; survive any DB reset or fresh clone

### What's Live and Confirmed Working

- Email alias: **Client Support <clientsupport@matchcraft.com>** confirmed as sender
- Selective send to Fulfillment and Client with per-order status tracking
- Archive/unarchive, color coding, template import/export
- Settings seeded from env vars on fresh DB

### What's Not Tested Yet

- Production-scale bulk send (200+ orders) — only small batches tested
- The 1500/day Workspace Gmail quota — only matters at high volume

---

## Known Issues / Tech Debt

1. **`settings.import_token` column is dead** — never read or written. Harmless.
2. **No HTML email body support** — plain text only.
3. **No per-send recipient override** — recipients fixed per template; create a new template to change.
4. **No webhook from Apps Script back** — trust `{ok: true}` response; Gmail bounces not tracked.
5. **Apps Script stale-deploy gotcha** — always use Deploy → New deployment, never edit existing. See Settings setup steps in-app.
6. **`import_orders` not backfilled** — existing imports before v1.2 have no junction rows. Import Detail for those old batches will show 0 orders. A one-time migration script can fix this if needed.

---

## What To Do Next

1. **Run first production-scale selective send** — pick an import, select orders, send to Fulfillment, verify Client Support alias appears as sender.
2. **Fill in Apps Script URL + secret in `docker-compose.yml`** — ensures they survive any rebuild.
3. **Export templates to JSON** — keep a backup copy outside the DB.
4. **Test Docker on Windows** — copy project, install Docker Desktop, `docker-compose up`.

---

## Future Roadmap (Phase 3+)

### Email enhancements
- HTML email body support + rich text editor
- Per-send recipient override at send time
- CC / BCC fields on templates
- Delivery confirmation / bounce tracking via Apps Script webhook

### Workflow expansions
- Cron / scheduled sends
- Multi-template campaigns ("send Template A first, then Template B 3 days later")

### Operational
- Cloud deployment (Railway/Render — same Dockerfile, ~$5-20/month)
- Multi-user auth + isolated workspaces
- Migrate SQLite → PostgreSQL for multi-user
- Backfill `import_orders` for pre-v1.2 imports
