# Advance New Order — Project Context

Use this document to resume work in a new chat. Paste it at the start of the conversation.

---

## What This Is

A workflow tool for the **Advance Local** Matchcraft client. Pulls orders that the Matchcraft Superadmin has filtered (typically by **Tag**), then dispatches one templated email per order to the fulfillment team and/or client. Permanent audit log of every send.

**Why scrape instead of API?** Matchcraft Tags are an internal Superadmin concept — not exposed in the public ROAR API. So a Chrome extension scrapes the table the user has already filtered manually, pushes order data to our local app.

**Why Apps Script for email?** No direct Gmail API access from our system. Google Apps Script (deployed as a web app under user's Google identity) is the workaround — calls `GmailApp.sendEmail` server-side from the alias.

**Architecture:** Chrome extension → local web app (Docker) → Google Apps Script → Gmail.

### Run Commands

```bash
cd "/Users/muftym/Desktop/Claude Projects M1-16/advance-new-order"
docker compose up --build       # First time / after code changes
docker compose up               # Subsequent runs (seconds)
docker compose down             # Stop
```

**App URL:** http://localhost:3002

**Chrome extension:** download from app's Extension page → unzip → `chrome://extensions` → Developer mode → Load unpacked → pick the unzipped folder.

> **Note:** The extension has `http://localhost:3001` hardcoded in `popup.js`. If the app runs on 3002, update that URL in the extension source and reload it via `chrome://extensions`.

---

## User

- **Name:** Muftym — mmunir@vendasta.com
- **Role:** Manages Google Search Ads through Matchcraft for the Advance Local client at Vendasta. Also runs the `ad-copy-editor` app for the Gray TV team.
- **Matchcraft Superadmin:** https://superusers.advertiserreports.com — login required, no API access for Tags
- **Apps Script account:** mmunir@vendasta.com (Workspace)
- **Preferences:** Docker for deployment, simple UIs, audit history that survives data resets

---

## Tech Stack

| Layer | Tech |
|-------|------|
| Frontend | React 18 + Vite + TailwindCSS + react-router-dom (built statically, served by Express) |
| Backend | Node.js + Express (port 3002 via `SERVER_PORT` env var) |
| Database | SQLite via `better-sqlite3` — stored in named Docker volume `app_data` at `/app/data/advance.db` |
| Email | Google Apps Script web app (one-time deploy by user) |
| Zip | `archiver` package (ships Chrome extension as download) |
| Deployment | Docker (node:18-slim base) + docker-compose with named volume |

---

## Project Structure

```
/advance-new-order/
├── Dockerfile                      # node:18-slim, builds frontend, creates /app/data, EXPOSE 3002
├── docker-compose.yml              # port 3002, named volume app_data:/app/data
├── .dockerignore
├── package.json
├── STYLE_GUIDE.md                  # Arctic Teal design system — brand color ramp, components
├── server/
│   ├── index.js                    # Express on SERVER_PORT, serves client/dist
│   ├── db.js                       # Schema + migrations + seed. DB path from DATA_DIR env var.
│   ├── emailService.js
│   └── routes/
│       ├── settings.js             # GET/PUT /api/settings
│       ├── imports.js              # POST/GET/DELETE /api/imports + bulk send + retry + direct-send
│       ├── orders.js               # GET/PATCH /api/orders + export/import JSON
│       ├── templates.js            # CRUD /api/templates + import/export JSON
│       ├── sends.js                # GET /api/sends + export CSV
│       ├── appsscript.js           # /generate-secret + /test-connection + /script
│       └── extension.js            # /api/extension/info + /download
├── client/
│   └── src/
│       ├── App.jsx                 # Router + nav. /imports/:id redirects to /orders?importId=N
│       ├── pages/
│       │   ├── HomePage.jsx        # Imports list — "View orders →" links to /orders?importId=N
│       │   ├── OrdersPage.jsx      # All Orders: checkboxes, market dropdown, send buttons, import filter banner
│       │   ├── MarketsPage.jsx     # Settings → Markets: market CRUD + inline template editor
│       │   ├── TemplatesPage.jsx   # Fulfillment editor; client templates read-only mirror (edit in Markets)
│       │   ├── SentEmailsPage.jsx
│       │   ├── ExtensionPage.jsx
│       │   ├── SettingsGeneralPage.jsx  # Apps Script config + order import/export
│       │   └── SettingsLayout.jsx  # Tabs: General | Markets | Templates | Extension
│       └── components/
│           ├── SendModal.jsx       # 3-phase modal; marketMode=true skips template picker, shows per-order routing table
│           ├── ClientSendModal.jsx # Per-order client send with attachment + vertical routing (legacy)
│           ├── FilterBar.jsx
│           ├── OrdersTable.jsx
│           ├── SendsTable.jsx
│           ├── TemplateEditor.jsx
│           └── PreviewPane.jsx
├── extension/                      # Chrome MV3 extension
└── docs/
    └── apps-script.gs
```

---

## Database Schema

```sql
CREATE TABLE settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  import_token TEXT,                 -- legacy, unused
  apps_script_url TEXT,
  apps_script_secret TEXT,
  updated_at DATETIME
);

CREATE TABLE imports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_url TEXT,
  scraped_at DATETIME,
  imported_at DATETIME,
  order_count INTEGER NOT NULL,
  orphan_count INTEGER DEFAULT 0,
  send_status TEXT,                  -- null | 'all_sent' | 'partial' | 'failed'
  last_sent_at DATETIME,
  sent_count INTEGER DEFAULT 0,
  failed_count INTEGER DEFAULT 0,
  client_send_status TEXT,
  client_sent_count INTEGER DEFAULT 0,
  client_failed_count INTEGER DEFAULT 0
);

-- Junction: which orders appeared in each import batch
CREATE TABLE import_orders (
  import_id INTEGER NOT NULL REFERENCES imports(id) ON DELETE CASCADE,
  matchcraft_order_id TEXT NOT NULL,
  PRIMARY KEY (import_id, matchcraft_order_id)
);

CREATE TABLE orders (
  matchcraft_order_id TEXT PRIMARY KEY,
  name TEXT,
  account_id TEXT,
  account_name TEXT,
  business_vertical TEXT,
  first_activation_date TEXT,
  last_import_id INTEGER,
  first_imported_at DATETIME,        -- set once on insert, never overwritten
  last_seen_at DATETIME,             -- updated every time the order is re-imported
  fulfillment_status TEXT,           -- null | 'sent' | 'failed'
  fulfillment_sent_at DATETIME,
  client_status TEXT,
  client_sent_at DATETIME,
  archived_at DATETIME,
  market_id INTEGER REFERENCES markets(id) ON DELETE SET NULL  -- assigned market for client send routing
);

CREATE TABLE markets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,         -- e.g. "Calgary"
  recipient_email TEXT NOT NULL,     -- market's dedicated inbox
  subject_line TEXT NOT NULL,        -- default subject (supports {{variables}})
  created_at DATETIME,
  updated_at DATETIME
);

CREATE TABLE templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  kind TEXT DEFAULT 'fulfillment',   -- 'fulfillment' | 'client'
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  recipients_json TEXT NOT NULL,
  vertical_routing_json TEXT,        -- per-vertical routing for legacy client templates
  is_default INTEGER DEFAULT 0,
  market_id INTEGER REFERENCES markets(id) ON DELETE SET NULL,  -- links client template to a market
  created_at DATETIME,
  updated_at DATETIME
);

CREATE TABLE sends (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  matchcraft_order_id TEXT NOT NULL,
  order_name TEXT, account_id TEXT, account_name TEXT,
  business_vertical TEXT, first_activation_date TEXT,
  template_id INTEGER, template_name TEXT,
  recipients TEXT, subject TEXT, body TEXT,
  status TEXT NOT NULL,              -- 'sent' | 'failed'
  apps_script_response TEXT,
  sent_at DATETIME, created_at DATETIME,
  source_import_id INTEGER,          -- null for direct (non-import) sends
  kind TEXT DEFAULT 'fulfillment',
  attachment_name TEXT, attachment_size INTEGER, attachment_mime TEXT,
  vertical_used TEXT
);
```

**Migration policy:** `ensureColumn()` in `db.js` adds columns idempotently on startup. Default templates seeded on first run. `APPS_SCRIPT_URL` / `APPS_SCRIPT_SECRET` env vars seed DB on first startup if empty.

---

## Key Implementation Details

### Data Persistence (Docker)

DB stored in named Docker volume `app_data` at `/app/data/advance.db`. Controlled by `DATA_DIR` env var (defaults to project root for local non-Docker runs). Volume persists across `docker compose down`, `--build` rebuilds, and reboots.

**Previous bug (fixed v1.2.1):** bind-mount `./advance.db` caused Docker to create a directory instead of file when it didn't exist, silently resetting all data.

### All Orders Page (OrdersPage.jsx)

The single interface for all order interactions:

- **Checkboxes** on every row + select-all in header. Clicking a row also toggles selection.
- **Send toolbar**: "Send N to Fulfillment" / "Send N to Client" — disabled until orders are selected.
- **Import filter banner**: when `?importId=N` is in the URL, shows batch metadata and highlights pending rows in amber. "Show all orders" clears the filter.
- **Last Imported** column shows `last_seen_at` — updated every time the order appears in any import.
- **Color coding** (left border + row tint): brand-500 = fulfillment sent, purple-500 = client sent, green-500 = both, red-500 = failed, gray = archived, amber tint = pending rows when import filter is active.
- **Import filter** uses `import_orders` junction table so all batch orders appear even if re-imported into a later batch.

### Backend Routes

**`/api/imports`**
- `POST /` — extension push. Upsert orders; writes `import_orders` junction rows; updates `last_seen_at`.
- `GET /` — list batches newest first.
- `GET /:id` — batch + its orders via junction table.
- `GET /:id/export.csv`
- `DELETE /` — clear imports + orders. Preserves sends.
- `POST /:id/send {templateId, orderIds?}` — bulk send job for import context.
- `GET /:id/send/status/:jobId`
- `POST /:id/send/retry`
- `POST /direct-send {templateId, orderIds}` — send selected orders without import context (fulfillment or legacy client).
- `GET /direct-send/status/:jobId`
- `POST /market-send {orderIds}` — client send; each order auto-resolves template from its market_id.
- `GET /market-send/status/:jobId`

**`/api/orders`**
- `GET /` — filters: `search`, `vertical`, `fulfillmentStatus`, `clientStatus`, `importId` (uses junction table), `importedAfter/Before`, `firstActivationAfter/Before`, `archived`.
- `GET /export` — download all orders as JSON.
- `POST /import` — bulk upsert from JSON array; deduplicates by matchcraft_order_id, updates `last_seen_at`.
- `GET /verticals`
- `PATCH /:id/archive` / `PATCH /:id/unarchive`
- `PATCH /:id/market {market_id}` — assign or clear a market on an order

**`/api/markets`**
- `GET /` — list all markets with linked template_id/template_name (LEFT JOIN)
- `GET /:id`
- `POST /` `PUT /:id` — create/update (name, recipient_email, subject_line)
- `DELETE /:id` — cascades market_id to NULL on orders + templates

**`/api/templates`**
- CRUD + `POST /:id/default` + `POST /:id/preview`
- `GET /export.json` + `POST /import.json {templates, mode}`

**`/api/sends`**
- `GET /` with search/status/limit filters
- `GET /export.csv`

**SendModal (`components/SendModal.jsx`)**
- Accepts `importId` (import-scoped) OR `sendUrl` + `statusUrl` (direct send from All Orders).
- Three phases: pick template → progress (500ms poll) → done with retry-failed.

### Bulk Send Mechanics

- In-memory `Map<jobId, jobState>` in `imports.js` — shared by both import-scoped and direct sends.
- Serial sends, 250ms delay between Apps Script calls.
- `recomputeImportStatus(importId)` skipped when `importId` is null (direct sends).
- Jobs GC'd 30 min after completion.

### Settings Page

- Apps Script URL + secret + onboarding wizard + test connection.
- **Order data section**: Export all orders as JSON (backup), Import from JSON (dedup — never duplicates, only updates `last_seen_at`).

### Apps Script

Full source in `docs/apps-script.gs`. Sends from alias **Client Support <clientsupport@matchcraft.com>**. Supports single + multiple attachments. Secret validated on every request. Always deploy via **New deployment** (not Manage deployments).

**Stale-deploy gotcha:** `Deploy → Manage deployments → edit` can leave stale access settings causing HTTP 403. Fix: use `Deploy → New deployment` to get a fresh URL.

---

## Docker Setup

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
RUN cd client && npm run build
RUN mkdir -p /app/data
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
      - DATA_DIR=/app/data
      - APPS_SCRIPT_URL=
      - APPS_SCRIPT_SECRET=
    volumes:
      - app_data:/app/data
    command: npm run server
volumes:
  app_data:
```

**Critical lessons:**
1. Use `node:18-slim` not Alpine — Alpine breaks native modules on Apple Silicon.
2. Install `python3 make g++` for better-sqlite3 compilation.
3. Two separate `npm install` steps (root + client).
4. `.dockerignore` must use `**/node_modules` (not just `node_modules`).
5. Named volume (`app_data`) instead of file bind-mount — avoids the directory-vs-file Docker gotcha.

---

## Current Status

### v1.5.0 — Current ✅

**Branch:** `feature/v1.5-ux-send-flow-improvements`

- **Send flow guards** — "Send to Fulfillment" blocked if any selected order already has `fulfillment_status = 'sent'`. "Send to Client" blocked if fulfillment not yet sent for any selected order (shows which orders are not ready).
- **Client send modal** — file attachment (base64, 10 MB limit, warns if no file attached before sending). Optional subject/body override for the whole batch. Per-order routing table shown before sending.
- **Orders table UI** — `align-top` for multi-line cells, consistent `py-2.5` padding. Filter pills and color legend merged into a single row of clickable color-coded pills (`COLOR_FILTERS` array).
- **Archive UX** — archived count badge on the "Archived" filter pill. In archived view, the unarchive action is a labeled `Unarchive` button instead of a bare icon.
- **Imports** — "Clear All Imports" removed from HomePage. Per-row "Remove" button on each import entry (with confirmation + toast). "Clear All Import Entries" moved to Settings → General. Both operations now only remove import records — **orders are never deleted**.
- **Backend** — `DELETE /api/imports` only wipes `import_orders` + `imports` (not orders). New `DELETE /api/imports/:id` removes a single import entry, preserving all orders.

### v1.4.0 — DONE ✅

**Branch:** `feature/v1.4-market-based-client-send`

- **Markets** — global entity (name, recipient email, subject line). Managed in Settings → Markets.
- **Market templates** — created inline from the Markets page. 1:1 per market. Auto-appear in Templates → Client as read-only mirror.
- **Order market assignment** — Market dropdown on every order row in All Orders. Saves immediately via `PATCH /api/orders/:id/market`.
- **Market-aware Send to Client** — validates market + template before allowing send. Each order routes independently to its market's inbox. Confirmation table shows order → market → template mapping before firing.
- **New endpoint** — `POST /api/imports/market-send` resolves per-order templates from `market_id`, sends independently.
- **DB** — new `markets` table; `market_id` FK on `orders` and `templates`; auto-migrated via `ensureColumn`.

### v1.3.0 — DONE ✅

**Branch:** `feature/v1.3-unified-orders-ui`

- **Unified order interface** — All Orders is the single place for order interaction. Import tiles link to `/orders?importId=N`. `/imports/:id` redirects automatically.
- **Import tracing** — filter by import shows all orders from that batch (via junction table). Import banner shows batch metadata.
- **Last Imported** column shows `last_seen_at` with date+time.
- **Checkboxes + send buttons** on All Orders — select rows, send to Fulfillment or Client. Works with or without import filter active.
- **Direct send endpoint** — `POST /api/imports/direct-send` sends selected orders without needing importId.
- **Stronger color coding** per STYLE_GUIDE.md brand ramp.
- **Order import/export** in Settings → General.

### v1.2.1 — DONE ✅

- Named Docker volume for DB persistence — data survives restarts/rebuilds.
- `DATA_DIR` env var controls DB path.
- Fixed `EXPOSE 3002` in Dockerfile.

### v1.2.0 — DONE ✅

- Send buttons require selection (no accidental send-all).
- `import_orders` junction table.
- Color-coded rows, archive/unarchive.
- Modern FilterBar, template import/export.
- Settings persistence via env vars.

### v1.1.0 — DONE ✅

- Email alias (Client Support <clientsupport@matchcraft.com>).
- Per-order status tracking.
- Selective send, redesigned Import Detail.
- Unified All Orders view, nav 6→4 tabs.

### v1.0.0 — DONE ✅

- Chrome extension scrapes virtualized Superadmin table.
- Local Docker app receives imports, dedupes orders.
- Templates CRUD, bulk send via Apps Script.
- Send audit log.

---

## Known Issues / Tech Debt

1. `settings.import_token` column is dead — never read or written. Harmless.
2. No HTML email body — plain text only.
3. No per-send recipient override at send time.
4. No webhook from Apps Script — bounces not tracked.
5. Apps Script stale-deploy gotcha — always use Deploy → New deployment.
6. `import_orders` not backfilled for pre-v1.2 imports — Import Detail for old batches shows 0 orders.
7. Extension hardcodes `localhost:3001` — needs manual edit to match app port.

---

## What To Do Next

1. **Merge `feature/v1.5-ux-send-flow-improvements` into main** after testing (includes all v1.4 + v1.5 changes).
2. **Create markets + templates** in Settings → Markets for each client market (Calgary, Edmonton, etc.).
3. **Deploy updated Apps Script** — v1.5 adds attachment support; redeploy via `Deploy → New deployment` and paste the new URL into Settings.
3. **Assign markets to existing orders** via the Market dropdown on All Orders.
4. **API-based market auto-assignment** (v1.5) — automatically assign market_id based on order data via API calls, eliminating the manual dropdown step.
5. **Fill in `APPS_SCRIPT_URL` + `APPS_SCRIPT_SECRET`** in `docker-compose.yml` so they survive rebuilds.
