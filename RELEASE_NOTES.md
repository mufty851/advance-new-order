# Release Notes

---

## v1.6.0 — MatchCraft ROAR API integration, auto market sync, layout fixes

**Branch:** `feature/v1.5-ux-send-flow-improvements`
**Date:** 2026-06-11

### What's new

#### Auto market sync from MatchCraft
Market names are now pulled automatically from the MatchCraft platform every time orders are imported — no manual steps required.

- When the extension pushes orders to `/api/imports`, the server immediately fires a background job that calls the ROAR Connect API for each unique account in the batch.
- For each order, the market is read from `order.managementHierarchy.path` in the ROAR response.
- If a market name is new, it is automatically created in the Markets table. The order's Market field is then set.
- If the API cannot find a market (order not in ROAR, credentials not set, API error), the Market field is left blank — no crash, no partial data.
- One ROAR API call per unique account ID — efficient even for large import batches.

#### ROAR API credentials in Settings
A new **MatchCraft ROAR API** section in **Settings → General** stores:
- Client ID, API user email, API password, and environment (Production / Sandbox)
- Credentials are saved to the database and persist across restarts — same as the Apps Script credentials.

#### ROAR API test panel
A **Test ROAR connection** panel in Settings lets you enter any Account ID and see the raw JSON response from MatchCraft. Useful for verifying credentials and inspecting the API response structure before your first real import.

#### Reset buttons for testing
A new **Reset data** section in Settings → General provides three individual reset buttons — each behind a confirmation modal:
- **Reset all orders** — clears orders, imports, and import_order link records
- **Reset templates** — clears all email templates
- **Reset email log** — clears all sent email records

#### Layout fixes
- **Orders table:** Market column widened (`w-44`), dropdown no longer truncates long market names. Page container widened to `max-w-[1400px]` so all columns fit without crowding.
- **Email Log:** Table now has `min-w-[900px]` — scrolls horizontally on narrow screens instead of squishing. Column widths are explicit. Status badges use `whitespace-nowrap` so "✓ Sent" never wraps.

### How to deploy

```bash
docker compose up --build
```

No Apps Script changes required for this release.

---

## v1.5.0 — Send flow improvements, file attachments, imports UX

**Branch:** `feature/v1.5-ux-send-flow-improvements`
**Date:** 2026-06-10

### What's new

#### Send flow guards
- **Send to Fulfillment** is now blocked if any selected order has already been sent to fulfillment — prevents accidental duplicates. An alert lists the already-sent orders.
- **Send to Client** is blocked if fulfillment has not yet been sent for any selected order. The alert lists which orders are not ready so you can resolve them before retrying.

#### File attachments on client sends
The "Send to Client" modal now includes a file picker. Attach your recommendation PDF or any file up to 10 MB — it is base64-encoded in the browser and forwarded through Apps Script as a Gmail attachment.

If you try to send without a file, a yellow warning banner appears with two choices: **Go back and attach** or **Send anyway** (for cases where no attachment is needed).

> **Requires Apps Script redeploy** — the updated script in `docs/apps-script.gs` adds attachment handling. Use `Deploy → New deployment` to get a fresh URL.

#### Editable subject / body before sending
The client send modal has a collapsible **Edit message before sending** section. Leave it blank to use each market's default template. Fill it in to override the subject and/or body for the entire batch.

#### Orders table UI polish
- Unified filter pills row — the old separate status filter row and color legend have been merged into a single row of clickable color-coded pills.
- Table alignment fixed: multi-line cells use `align-top`, single-line cells use `align-middle`. Consistent `py-2.5` row padding.

#### Archive UX improvements
- The **Archived** filter pill now shows a live count badge so you know at a glance how many orders are archived.
- In archived view, the unarchive action is a labeled **Unarchive** button (not just a small icon) — easier to spot and click.

#### Imports refactoring
- **Removed:** "Clear All Imports" button from the Imports (Home) page.
- **Added:** Per-row **Remove** button on each import entry. Click to remove just that import batch record — a confirmation dialog explains that orders are not deleted. A toast notification confirms the deletion.
- **Moved:** "Clear All Import Entries" is now in **Settings → General** under a dedicated section, with a confirmation modal.
- **Fixed:** Both clear operations now only remove import records (`imports` + `import_orders` tables). **Orders are never deleted** — they remain in All Orders and the Email Log.

### How to deploy

```bash
docker compose up --build
```

Redeploy Apps Script via `Deploy → New deployment` if you want attachment support, then update the URL in Settings.

---

## v1.4.0 — Market-based client send flow

**Branch:** `feature/v1.4-market-based-client-send`
**Date:** 2026-06-10

### What's new

#### Markets — global inbox management
A new **Settings → Markets** tab is the single place to manage all client market configurations. Each market has:
- **Name** (e.g. "Calgary", "Edmonton")
- **Recipient email** — the market's dedicated inbox
- **Subject line** — default subject for that market (supports template variables)
- **Template status** — ✓ Ready badge when a client template exists, ✗ Missing badge when not

Markets are global — shared across all orders and clients.

#### Market templates created directly from the Markets page
Each market row has a **Create Template** / **Edit Template** action that opens an inline template editor without leaving the page. The template body supports all standard variables (`{{orderId}}`, `{{orderName}}`, etc.). Recipient and subject are inherited from the market config — no duplication.

Templates created here automatically appear in **Settings → Templates → Client** with their market badge, recipient, and subject visible at a glance. Client templates are now read-only in the Templates view — editing redirects to Markets.

#### Orders gain a Market column
The All Orders table has a new **Market** column with a per-row dropdown populated from the global markets list. Selecting a market saves immediately. Orders with no market assigned show `— None —`.

#### Send to Client is now market-aware
When clicking **Send N to Client** with orders selected:
1. **Missing market** — if any selected order has no market assigned, the send is blocked with a list of the offending orders. Assign markets and retry.
2. **Missing template** — if any order's market has no client template, the send is blocked with the market names that need a template.
3. **All clear** — a confirmation dialog shows each order mapped to its market and template before sending. Each order fires independently to its own market's inbox using that market's template body. No shared template picker.

Multi-order sends route N separate emails to N potentially different inboxes.

### How to deploy

```bash
docker compose up --build
```

Schema migrations run automatically. No manual steps needed.

---

## v1.3.0 — Unified order interface, import tracing, last imported date, order backup

**Branch:** `feature/v1.3-unified-orders-ui`
**Date:** 2026-06-10

### What's new

#### Import tiles now open All Orders (not a separate page)
Clicking "View orders →" on any import in the Imports list navigates to **All Orders** filtered to that import batch (`/orders?importId=N`). The `/imports/:id` URL also redirects there automatically — no separate Import Detail page.

A teal banner at the top shows which import is active, when it was imported, and how many orders it contained. Click "Show all orders" to clear the filter.

#### All orders from an import are tracked correctly
The import filter now uses the `import_orders` junction table instead of `last_import_id`. This means: if an order was in Import #2 and later re-imported in Import #5, it still appears when you filter to Import #2 — even though its "last import" pointer has moved on.

#### "Last Imported" replaces "First Imported" column
The All Orders table now shows **Last Imported** (`last_seen_at`) — the most recent time each order appeared in any import batch. This updates automatically whenever the same order is scraped again. First imported is still stored in the database but removed from the default view.

Import numbers are shown under each order ID so you can always see which import last touched an order.

#### Stronger color coding (per style guide)
Left-border indicators now use the full brand ramp (`brand-500`, `purple-500`, `green-500`, `red-500`) instead of the lighter `*-300`/`*-400` variants — clearly visible even on small screens.

When filtering by an import, pending rows are tinted amber so new orders stand out from previously sent ones.

#### Order import / export in Settings
A new **Order data** section on the Settings → General page:
- **Export all orders** — downloads a `orders-export.json` file with every order in the database (backup / migration).
- **Import orders from JSON** — upload a previously exported file. Deduplication is automatic: orders already in the database are never duplicated; only `last_seen_at` is updated for existing rows.

#### Selection and send (restored and improved)
- Every row has a **checkbox**; clicking anywhere on the row also toggles selection.
- **Select all** checkbox in the table header selects/deselects all visible rows.
- Selection count shown inline ("3 selected") with a "Clear selection" shortcut.
- **"Send N to Fulfillment"** and **"Send N to Client"** toolbar buttons — disabled with a tooltip until at least one order is selected.
- Sends work whether or not an import filter is active (new `POST /api/imports/direct-send` endpoint handles the non-import case).

### How to deploy

```bash
docker compose up --build
```

---

## v1.2.1 — Docker data persistence fix

**Branch:** `fix/docker-data-persistence`
**Date:** 2026-06-10

### What's fixed

#### All data now survives container restarts and rebuilds

Previously, `advance.db` was bind-mounted from the host (`./advance.db:/app/advance.db`). If that file didn't exist when you first ran `docker compose up`, Docker silently created it as a **directory**, which corrupted the SQLite open and caused a fresh empty database on every restart.

All data — orders, imports, templates, email log, and settings — is now stored in a named Docker volume (`app_data`) at `/app/data/advance.db` inside the container. Named volumes are managed by Docker itself and persist indefinitely across:

- `docker compose down` + `docker compose up`
- `docker compose up --build` (image rebuild)
- Machine reboots

The `DATA_DIR` environment variable controls the path (defaults to the project root for local non-Docker runs, `/app/data` in Docker).

### How to migrate existing data

If you have an existing `advance.db` file on the host that you want to keep:

```bash
# Copy your existing DB into the new named volume
docker compose up -d          # start once to create the volume
docker compose stop
docker run --rm \
  -v "$(pwd)/advance.db":/src/advance.db \
  -v advance-new-order_app_data:/app/data \
  node:18-slim \
  cp /src/advance.db /app/data/advance.db
docker compose up
```

For a fresh install, just run `docker compose up --build` — no extra steps.

---

## v1.2.0 — Order UX Polish, Archive, Color Coding, Template Import/Export, Settings Persistence

**Branch:** `feature/v1.2-order-ux-polish`
**Date:** 2026-06-09

### What's new

#### Send buttons — selection required
- "Send to Fulfillment" and "Send to Client" buttons are now **disabled until orders are selected**. There is no longer a "send all" fallback. Select the orders you want, then send.

#### Central order database — no overlap
- A new `import_orders` junction table tracks which orders appeared in each scrape batch. This means:
  - **All Orders** is the deduplicated master list — each order ID appears exactly once.
  - **Import Detail** shows all orders that were in that specific scrape, even after those orders are re-imported into a later batch (previously they would disappear from the old import).
  - Re-importing the same order updates `last_seen_at` only — `first_imported_at` is never overwritten.

#### Color-coded rows
Orders are visually staged by left-border color and background tint — consistent across Import Detail and All Orders:

| Stage | Color |
|---|---|
| Both sent | Green |
| Fulfillment sent | Teal |
| Client sent | Purple |
| Any failed | Red |
| Archived | Gray, dimmed |
| Pending | White |

#### Archive / unarchive
- Archive button (box icon) on every order row in All Orders.
- Archived orders are hidden by default — click **Show archived** pill to reveal.
- Archiving preserves all status columns; the order can be unarchived at any time.

#### Modern filter UI
- FilterBar is now collapsed by default with an active-count badge.
- Expands to a card with date ranges shown inline (from / to side by side).
- Active filters appear as dismissible chips below the trigger.

#### Template import / export
- **Export:** Download all templates as a JSON file from the Templates page header.
- **Import:** Upload a previously exported JSON file. Merge mode (default) skips templates that already exist by name+kind. Replace mode clears templates of the imported kinds first.
- Use this to back up and restore templates across machines or after a DB reset.

#### Settings persistence across rebuilds
- `APPS_SCRIPT_URL` and `APPS_SCRIPT_SECRET` can now be set as environment variables in `docker-compose.yml`.
- On startup, if these env vars are present and the DB settings row is empty, the values are seeded automatically.
- **One-time action:** After configuring the URL and secret in Settings, copy those values into `docker-compose.yml` — they will survive any future DB reset or fresh clone.

### How to deploy

```bash
docker-compose up --build
```

No manual DB migration needed — all new columns and tables are created automatically on startup.

---

## v1.1.1 — GmailApp alias confirmed working

**Date:** 2026-06-09

Apps Script alias detection simplified — always uses `GmailApp.sendEmail` with `from: clientsupport@matchcraft.com` directly. Removed the silent fallback to MailApp that caused the alias to be bypassed when the Gmail OAuth scope wasn't yet authorized.

---

## v1.1.0 — Import UX Overhaul + Email Alias + Per-Order Status Tracking

**Branch:** `feature/v1.1-import-ux-email-alias`
**Date:** 2026-06-09

### What's new

#### Email sender alias
- Emails are now sent from **Client Support <clientsupport@matchcraft.com>** instead of the bare Gmail account.
- The updated Apps Script (`docs/apps-script.gs`) detects the alias automatically via `GmailApp.getAliases()` and switches to `GmailApp.sendEmail` with `from: 'clientsupport@matchcraft.com'`. If the alias is not found (e.g. first run before it's added in Gmail Settings), it falls back to `MailApp` transparently.
- **One-time action required:** After deploying the new script, make sure `clientsupport@matchcraft.com` is added as an alias in Gmail → Settings → Accounts → Send mail as.

#### Per-order status tracking
- The database now tracks per-order fulfillment and client email status directly on the `orders` table: `fulfillment_status`, `fulfillment_sent_at`, `client_status`, `client_sent_at`.
- `first_imported_at` is also stored so you can see exactly when an order first entered the system (vs. the most recent import time).
- Status is written immediately after each send attempt — no need to cross-reference the sends log to know where each order stands.
- Migration is fully automatic: existing databases pick up the new columns on first startup.

#### Selective send
- Import Detail now has a **checkbox on every row**. Select specific orders and press "Send X to Fulfillment" or "Send X to Client" to send only those orders.
- If no rows are checked, the action sends all visible (filtered) orders — same as before.
- The API (`POST /api/imports/:id/send`) accepts an optional `orderIds` array; unspecified means send all.

#### Redesigned Import Detail page
- **Status filter pills** at the top: All · Fulfillment pending · Fulfillment sent · Fulfillment failed · Client pending · Client sent · Client failed. Counts are live.
- **Inline search** to narrow the visible rows while a filter is active.
- **Per-row status columns**: Fulfillment and Client columns each show a color-coded pill (Sent / Failed / Not sent) and the timestamp of the last send.
- **First Imported** column shows `first_imported_at` — distinguishes a genuinely new order from one that was re-scraped into a later import.
- Two separate send buttons: **Send to Fulfillment** (uses fulfillment-kind templates) and **Send to Client** (uses client-kind templates).

#### Unified All Orders view
- The **Orders** page is now a single unified table of all orders across all imports.
- Quick-filter pills: All · Fulfillment pending · Fulfillment sent · Client pending · Client sent.
- Per-row Fulfillment and Client status columns with timestamps.
- URL params (`?fulfillmentStatus=sent`, `?clientStatus=not_sent`) are respected — old "Sent to Fulfillment" and "Sent to Client" nav links redirect here.

#### Navigation consolidation
- Nav reduced from 6 tabs → 4: **Imports · All Orders · Email Log · Settings**
- "Sent to Fulfillment" and "Sent to Client" tabs removed; their views are now filter states on All Orders.

### How to deploy

```bash
docker-compose up --build
```

After starting:
1. Open Settings → Apps Script → copy the new script source → replace your existing `Code.gs` on script.google.com → **Deploy → New deployment**.
2. Paste the new URL into Settings → Apps Script Web App URL → Save.
3. Click Test connection to verify the alias appears as the sender.

### Migration notes

- Existing `advance.db` data is fully preserved. New columns are added automatically at startup.
- All previous send history in the `sends` table remains intact; per-order status columns (`fulfillment_status` etc.) will be `NULL` for orders sent before this version. They populate going forward on each new send.

---

## v1.0.0 — Phase 2 Complete

**Date:** 2026-06-05

Initial tagged release. Includes:

- Chrome extension scrapes virtualized Matchcraft Superadmin table (tag-filtered)
- Local web app (Docker) receives import batches, deduplicates orders by Matchcraft Order ID
- Per-import CSV export
- Templates CRUD with live preview and default marker
- Bulk send via Google Apps Script → Gmail
- In-memory job tracker with real-time progress polling and retry-failed
- Sent Emails audit log (persists across Clear All Imports)
- Send-status badges on Imports list
- Settings page with Apps Script onboarding wizard (generate secret, copy script, test connection)
- Extension downloadable from the app's Extension page
- Verified end-to-end with real Advance Local data and real Apps Script email delivery
