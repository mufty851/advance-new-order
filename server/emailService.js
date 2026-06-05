// Helpers shared between the bulk-send route and the apps-script test-connection route.

const PLACEHOLDER_KEYS = {
  '{{orderId}}':            (o) => o.matchcraft_order_id,
  '{{orderName}}':          (o) => o.name,
  '{{accountId}}':          (o) => o.account_id,
  '{{accountName}}':        (o) => o.account_name,
  '{{businessVertical}}':   (o) => o.business_vertical,
  '{{firstProvisionDate}}': (o) => o.first_activation_date,
};

function renderTemplate(text, order) {
  if (!text) return '';
  let out = text;
  for (const [token, getter] of Object.entries(PLACEHOLDER_KEYS)) {
    const v = getter(order);
    out = out.split(token).join(v == null ? '' : String(v));
  }
  return out;
}

function recipientsArray(json) {
  if (!json) return [];
  try {
    const arr = JSON.parse(json);
    return Array.isArray(arr)
      ? arr.map(s => String(s || '').trim()).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

async function sendOne({ url, secret, recipients, subject, body, attachment }) {
  if (!url) return { ok: false, error: 'Apps Script URL not configured' };
  if (!secret) return { ok: false, error: 'Apps Script secret not configured' };

  const payload = { secret, recipients, subject, body };
  if (attachment && attachment.base64) {
    payload.attachment = {
      name: attachment.name,
      mime: attachment.mime || 'application/octet-stream',
      base64: attachment.base64,
    };
  }

  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      redirect: 'follow',
    });
  } catch (e) {
    return { ok: false, error: `Network error: ${e.message}` };
  }

  const text = await res.text().catch(() => '');
  if (!res.ok) {
    return { ok: false, error: `HTTP ${res.status}: ${text.slice(0, 500)}` };
  }
  // Apps Script returns JSON via ContentService.
  try {
    const json = JSON.parse(text);
    if (json && json.ok) return { ok: true, ...json };
    return { ok: false, error: (json && json.error) || 'Apps Script returned ok=false' };
  } catch {
    // If the response wasn't JSON, treat as a hard failure with the raw text as the error.
    return { ok: false, error: `Non-JSON response: ${text.slice(0, 500)}` };
  }
}

module.exports = { renderTemplate, recipientsArray, sendOne, PLACEHOLDER_KEYS };
