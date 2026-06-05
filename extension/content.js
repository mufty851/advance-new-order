// Content script — scrapes the Matchcraft Superadmin Manage / Campaigns search-results table.
//
// Target host: superusers.advertiserreports.com (#manage/campaigns)
// DOM (locked from devtools snapshot):
//   <table class="finder-head-table">
//     <thead>
//       <tr style="visibility: hidden;"> ... </tr>
//       <tr> ... merged group cells (Campaigns / Options / Current / blank) ... </tr>
//       <tr class="finder-head-row">
//         <th class="finder-head-cell">Name</th>
//         <th class="finder-head-cell">ID</th>
//         ... (~21 cells in column order)
//       </tr>
//     </thead>
//   </table>
//   <div class="finder-body" tabindex="-1" style="height: 1080px;">  <!-- viewport, scrollable -->
//     <div class="finder-body-scroller" style="padding-top: ...; height: <total>;">
//       <table class="finder-body-table">
//         <thead><tr style="visibility: hidden;">...</tr></thead>
//         <tbody>
//           <tr class="finder-body-row"> ... <td class="finder-body-cell"> ... </tr>
//           ...
//         </tbody>
//       </table>
//     </div>
//   </div>
//
// Account-header rows are plain `<tr class="finder-body-row">` whose Name cell text ends with
// "- Account". They appear in DOM order before the orders that belong to them. They scroll
// away with the rest (not sticky), and the body is virtualized — only ~30-50 rows rendered
// at a time. We walk top-to-bottom monotonically with overlap so every account header is
// captured before its child orders, and a `currentAccount` variable persists across scroll
// steps so orders stay attached to the right parent even after the header has unloaded.

const ACCOUNT_HEADER_RE = /\s*[-–—]\s*Account\s*$/i;
const SCROLL_OVERLAP_PX = 200;        // ~8 rows of overlap between scroll batches
const SCROLL_SETTLE_MS = 150;         // wait for re-render after scroll
const HARD_SCROLL_LIMIT = 2000;       // safety: never run more than this many scroll steps

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function normalizeHeader(text) {
  return (text || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function findHeaderTable() {
  return document.querySelector('table.finder-head-table');
}

function findBodyViewport() {
  return document.querySelector('div.finder-body');
}

function findBodyScroller() {
  return document.querySelector('div.finder-body div.finder-body-scroller');
}

function buildHeaderMap(headerTable) {
  // The actual column-name row has class "finder-head-row".
  const row = headerTable.querySelector('tr.finder-head-row');
  if (!row) return { headers: [], map: {} };
  const cells = Array.from(row.querySelectorAll('th.finder-head-cell, td.finder-head-cell'));
  const headers = cells.map(c => normalizeHeader(c.innerText));
  const map = {};
  headers.forEach((h, i) => {
    if (h === 'name' && map.name == null) map.name = i;
    if (h === 'id' && map.id == null) map.id = i;
    if (h === 'xref id' && map.xrefId == null) map.xrefId = i;
    if (h === 'vertical' && map.vertical == null) map.vertical = i;
    if (h === 'first activation date' && map.firstActivationDate == null) map.firstActivationDate = i;
  });
  return { headers, map };
}

function readVisibleRows() {
  // Only the body table — never the head/spacer tables.
  return Array.from(document.querySelectorAll(
    'div.finder-body div.finder-body-scroller table.finder-body-table tbody tr.finder-body-row'
  ));
}

function cellText(tr, idx) {
  if (idx == null) return '';
  const tds = tr.querySelectorAll('td.finder-body-cell');
  if (!tds[idx]) return '';
  return tds[idx].innerText.replace(/\s+/g, ' ').trim();
}

function isAccountHeaderRow(nameText) {
  return ACCOUNT_HEADER_RE.test(nameText);
}

function cleanAccountName(text) {
  return text.replace(ACCOUNT_HEADER_RE, '').trim();
}

async function scrollAndCollect(headerMap) {
  const viewport = findBodyViewport();
  const scroller = findBodyScroller();
  if (!viewport || !scroller) {
    return {
      ok: false,
      error: 'Could not locate .finder-body / .finder-body-scroller. The Manage / Campaigns table may not be loaded.',
      orders: [], orphans: [], diagnostics: { steps: 0 },
    };
  }

  const seenOrderIds = new Set();
  const orders = [];
  const orphans = [];
  let currentAccount = null;
  let accountHeadersSeen = 0;
  let steps = 0;

  // Always start from the top so we never miss the first account header.
  viewport.scrollTop = 0;
  await sleep(SCROLL_SETTLE_MS);

  while (steps < HARD_SCROLL_LIMIT) {
    steps++;

    const rows = readVisibleRows();
    for (const tr of rows) {
      const nameText = cellText(tr, headerMap.name);
      const idText = cellText(tr, headerMap.id);
      if (!nameText && !idText) continue;

      if (isAccountHeaderRow(nameText)) {
        const accountName = cleanAccountName(nameText);
        // Only update if this is a different account than the one we're already in.
        // (Reading the same header again across overlapping batches is fine.)
        if (!currentAccount || currentAccount.id !== idText || currentAccount.name !== accountName) {
          currentAccount = { id: idText, name: accountName };
          accountHeadersSeen++;
        }
        continue;
      }

      if (!idText) continue;
      if (seenOrderIds.has(idText)) continue;
      seenOrderIds.add(idText);

      if (currentAccount) {
        orders.push({
          id: idText,
          name: nameText,
          accountId: currentAccount.id,
          accountName: currentAccount.name,
          vertical: cellText(tr, headerMap.vertical),
          firstActivationDate: cellText(tr, headerMap.firstActivationDate),
        });
      } else {
        orphans.push({ id: idText, name: nameText });
      }
    }

    const total = scroller.offsetHeight || scroller.scrollHeight || 0;
    const visibleBottom = viewport.scrollTop + viewport.clientHeight;
    if (visibleBottom >= total - 1) break;

    const nextTop = viewport.scrollTop + Math.max(1, viewport.clientHeight - SCROLL_OVERLAP_PX);
    viewport.scrollTop = nextTop;
    if (viewport.scrollTop === nextTop) {
      // No movement (already at bottom or scroll blocked) — bail.
      // Re-check from the new position once before exiting.
      await sleep(SCROLL_SETTLE_MS);
      const finalRows = readVisibleRows();
      if (finalRows.length === rows.length) break;
    }
    await sleep(SCROLL_SETTLE_MS);
  }

  return {
    ok: true, orders, orphans,
    diagnostics: { steps, accountHeadersSeen, ordersCollected: orders.length, orphanCount: orphans.length },
  };
}

async function scrapeOrders() {
  const headerTable = findHeaderTable();
  if (!headerTable) {
    return {
      ok: false,
      error: 'Could not locate .finder-head-table. Make sure the Manage / Campaigns search has been run.',
      orders: [], orphans: [],
    };
  }
  const { headers, map } = buildHeaderMap(headerTable);
  if (map.name == null || map.id == null) {
    return {
      ok: false,
      error: `Required columns missing. Headers seen: ${headers.join(' | ')}`,
      orders: [], orphans: [],
    };
  }

  const result = await scrollAndCollect(map);
  if (!result.ok) return result;

  return {
    ok: true,
    orders: result.orders,
    orphans: result.orphans,
    sourceUrl: location.href,
    scrapedAt: new Date().toISOString(),
    diagnostics: {
      headers,
      mappedColumns: map,
      ...result.diagnostics,
    },
  };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === 'scrape') {
    scrapeOrders()
      .then(sendResponse)
      .catch(e => sendResponse({ ok: false, error: String(e && e.message || e), orders: [], orphans: [] }));
    return true;
  }
});
