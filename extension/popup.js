const APP_URL = 'http://localhost:3002';

const $ = (id) => document.getElementById(id);

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function showMsg(kind, text) {
  const el = $('msg');
  el.textContent = text;
  el.className = `status ${kind}`;
  el.style.display = 'block';
}

function clearMsg() {
  const el = $('msg');
  el.textContent = '';
  el.style.display = 'none';
}

async function askContentToScrape() {
  const tab = await getActiveTab();
  if (!tab || !tab.id) throw new Error('No active tab.');
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tab.id, { type: 'scrape' }, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(
          'Could not reach the page. Make sure you are on the Matchcraft Superadmin Manage / Campaigns page, then reload it so the Advance New Order System extension can attach. ' +
          chrome.runtime.lastError.message
        ));
        return;
      }
      if (!response) {
        reject(new Error('No response from content script.'));
        return;
      }
      resolve(response);
    });
  });
}

$('preview').addEventListener('click', async () => {
  clearMsg();
  $('preview').disabled = true;
  try {
    const r = await askContentToScrape();
    if (!r.ok) {
      showMsg('err', r.error || 'Scrape failed.');
      $('rowPreview').textContent = '';
      return;
    }
    const headers = r.diagnostics?.headers?.join(' | ') || '(unknown)';
    const mapped = r.diagnostics?.mappedColumns
      ? Object.entries(r.diagnostics.mappedColumns).map(([k, v]) => `${k}=${v}`).join(', ')
      : '(none)';
    const accountHeaders = r.diagnostics?.accountHeadersSeen ?? 0;
    const orphans = r.orphans?.length ?? 0;
    const orphanLine = orphans > 0
      ? `<div style="color:#991b1b;margin-top:4px"><strong>Orphans (no parent account):</strong> ${orphans}</div>`
      : '';
    showMsg('info', `${r.orders.length} orders across ${accountHeaders} account(s) detected.`);
    $('rowPreview').innerHTML =
      `<div><strong>Headers:</strong> ${headers}</div>` +
      `<div><strong>Mapped:</strong> ${mapped}</div>` +
      `<div><strong>Steps:</strong> ${r.diagnostics?.steps ?? '?'}</div>` +
      orphanLine +
      (r.orders.length ? `<div style="margin-top:6px"><strong>First order:</strong> ${JSON.stringify(r.orders[0])}</div>` : '');
  } catch (e) {
    showMsg('err', e.message);
  } finally {
    $('preview').disabled = false;
  }
});

$('send').addEventListener('click', async () => {
  clearMsg();
  $('send').disabled = true;
  try {
    const r = await askContentToScrape();
    if (!r.ok) {
      showMsg('err', r.error || 'Scrape failed.');
      return;
    }
    if (!r.orders.length && !(r.orphans && r.orphans.length)) {
      showMsg('err', 'No order rows detected on this page. Run "Preview" to see what the scraper found.');
      return;
    }

    const payload = {
      sourceUrl: r.sourceUrl,
      scrapedAt: r.scrapedAt,
      orders: [
        ...r.orders,
        ...(r.orphans || []).map(o => ({ id: o.id, name: o.name })),
      ],
    };

    const res = await fetch(`${APP_URL}/api/imports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status}: ${text || res.statusText}`);
    }
    const json = await res.json();
    const orphanLine = (json.orphanCount > 0)
      ? `\n⚠ ${json.orphanCount} orphan(s) had no parent account — check group-by-account is enabled.`
      : '';
    showMsg('ok',
      `Sent ${json.ordersReceived} orders → import #${json.importId}.\n` +
      `New: ${json.ordersInserted}, updated: ${json.ordersUpdated}.` +
      orphanLine
    );
  } catch (e) {
    showMsg('err', e.message);
  } finally {
    $('send').disabled = false;
  }
});
