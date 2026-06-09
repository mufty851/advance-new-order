# Release Notes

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
