const express = require('express');
const router = express.Router();
const db = require('../db');
const { renderTemplate, sendOne, recipientsArray } = require('../emailService');
const { pullMarketsForOrders } = require('../marketSync');

// ─────────────────────────────────────────────────────────────────────────────
// Imports basics: POST (extension push), GET list, GET detail, CSV export, DELETE all.
// ─────────────────────────────────────────────────────────────────────────────

router.post('/', (req, res) => {
  const body = req.body || {};
  const sourceUrl = typeof body.sourceUrl === 'string' ? body.sourceUrl : '';
  const scrapedAt = typeof body.scrapedAt === 'string' ? body.scrapedAt : new Date().toISOString();
  const orders = Array.isArray(body.orders) ? body.orders : null;

  if (!orders) {
    return res.status(400).json({ error: 'Body must include `orders` array' });
  }

  const cleaned = [];
  const orphans = [];
  for (const o of orders) {
    if (!o || o.id == null) continue;
    const id = String(o.id).trim();
    if (!id) continue;
    const row = {
      id,
      name: o.name != null ? String(o.name).trim() : '',
      accountId: o.accountId != null ? String(o.accountId).trim() : '',
      accountName: o.accountName != null ? String(o.accountName).trim() : '',
      vertical: o.vertical != null ? String(o.vertical).trim() : '',
      firstActivationDate: o.firstActivationDate != null ? String(o.firstActivationDate).trim() : '',
    };
    if (!row.accountId && !row.accountName) {
      orphans.push({ id: row.id, name: row.name });
      continue;
    }
    cleaned.push(row);
  }

  const tx = db.transaction(() => {
    const result = db.prepare(`
      INSERT INTO imports (source_url, scraped_at, order_count, orphan_count)
      VALUES (?, ?, ?, ?)
    `).run(sourceUrl, scrapedAt, cleaned.length, orphans.length);
    const importId = result.lastInsertRowid;

    const upsert = db.prepare(`
      INSERT INTO orders (
        matchcraft_order_id, name, account_id, account_name,
        business_vertical, first_activation_date,
        last_import_id, first_imported_at, last_seen_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      ON CONFLICT(matchcraft_order_id) DO UPDATE SET
        name = excluded.name,
        account_id = excluded.account_id,
        account_name = excluded.account_name,
        business_vertical = excluded.business_vertical,
        first_activation_date = excluded.first_activation_date,
        last_import_id = excluded.last_import_id,
        last_seen_at = CURRENT_TIMESTAMP
    `);

    const linkStmt = db.prepare(`
      INSERT OR IGNORE INTO import_orders (import_id, matchcraft_order_id) VALUES (?, ?)
    `);

    let inserted = 0;
    let updated = 0;
    const existsStmt = db.prepare('SELECT 1 FROM orders WHERE matchcraft_order_id = ?');
    for (const o of cleaned) {
      const existed = existsStmt.get(o.id);
      upsert.run(
        o.id, o.name, o.accountId, o.accountName,
        o.vertical, o.firstActivationDate,
        importId
      );
      linkStmt.run(importId, o.id);
      if (existed) updated++; else inserted++;
    }

    return { importId, inserted, updated };
  });

  try {
    const { importId, inserted, updated } = tx();
    res.json({
      importId,
      ordersReceived: cleaned.length,
      ordersInserted: inserted,
      ordersUpdated: updated,
      orphanCount: orphans.length,
      orphans: orphans.slice(0, 20),
    });
    // Fire-and-forget: populate market_id for all imported orders in the background.
    // Only runs if ROAR credentials are configured in Settings.
    pullMarketsForOrders(cleaned.map(o => o.id)).catch(() => {});
  } catch (e) {
    console.error('POST /api/imports error:', e);
    res.status(500).json({ error: e.message });
  }
});

router.get('/', (req, res) => {
  const rows = db.prepare(`
    SELECT id, source_url, scraped_at, imported_at, order_count, orphan_count,
           send_status, last_sent_at, sent_count, failed_count
    FROM imports
    ORDER BY id DESC
    LIMIT 200
  `).all();
  res.json(rows);
});

// DELETE /api/imports — removes ALL import entries only (orders are preserved).
// Used from Settings page. Resets import autoincrement counter.
router.delete('/', (req, res) => {
  try {
    db.transaction(() => {
      db.exec('DELETE FROM import_orders');
      db.exec('DELETE FROM imports');
      db.exec("DELETE FROM sqlite_sequence WHERE name = 'imports'");
    })();
    res.json({ ok: true });
  } catch (e) {
    console.error('DELETE /api/imports error:', e);
    res.status(500).json({ error: e.message });
  }
});

// DELETE /api/imports/:id — removes a single import entry only (orders are preserved).
router.delete('/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid id' });
  try {
    const r = db.prepare('DELETE FROM imports WHERE id = ?').run(id);
    if (r.changes === 0) return res.status(404).json({ error: 'Import not found' });
    db.prepare('DELETE FROM import_orders WHERE import_id = ?').run(id);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid id' });

  const batch = db.prepare(`
    SELECT id, source_url, scraped_at, imported_at, order_count, orphan_count,
           send_status, last_sent_at, sent_count, failed_count
    FROM imports WHERE id = ?
  `).get(id);
  if (!batch) return res.status(404).json({ error: 'Import not found' });

  const orders = db.prepare(`
    SELECT o.matchcraft_order_id, o.name, o.account_id, o.account_name,
           o.business_vertical, o.first_activation_date,
           o.last_import_id, o.first_imported_at, o.last_seen_at,
           o.fulfillment_status, o.fulfillment_sent_at,
           o.client_status, o.client_sent_at,
           o.archived_at
    FROM orders o
    JOIN import_orders io ON io.matchcraft_order_id = o.matchcraft_order_id
    WHERE io.import_id = ?
    ORDER BY o.account_name ASC, o.name ASC
  `).all(id);

  res.json({ ...batch, orders });
});

router.get('/:id/export.csv', (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isFinite(id)) return res.status(400).send('Invalid id');

  const batch = db.prepare('SELECT id, scraped_at FROM imports WHERE id = ?').get(id);
  if (!batch) return res.status(404).send('Import not found');

  const rows = db.prepare(`
    SELECT matchcraft_order_id, name, account_id, account_name,
           business_vertical, first_activation_date
    FROM orders
    WHERE last_import_id = ?
    ORDER BY account_name ASC, name ASC
  `).all(id);

  const HEADERS = [
    'Order ID', 'Order Name', 'Account ID', 'Account Name',
    'Business Vertical', 'First Provision Date',
  ];
  const escapeCell = (v) => {
    const s = (v == null ? '' : String(v));
    if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const lines = [HEADERS.map(escapeCell).join(',')];
  for (const r of rows) {
    lines.push([
      r.matchcraft_order_id, r.name, r.account_id, r.account_name,
      r.business_vertical, r.first_activation_date,
    ].map(escapeCell).join(','));
  }
  const body = '﻿' + lines.join('\r\n') + '\r\n';

  const datePart = (batch.scraped_at || '').slice(0, 10) || 'unknown';
  const filename = `import-${batch.id}-${datePart}.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(body);
});

// ─────────────────────────────────────────────────────────────────────────────
// Bulk-send: in-memory job tracker.
// We're a single-process app. Jobs are kept in a Map keyed by jobId. Each job:
//   { id, importId, total, sent, failed, done, errors: [{orderId, error}], cancelled }
// Client POSTs /:id/send → gets {jobId} back → polls /:id/send/status/:jobId.
// ─────────────────────────────────────────────────────────────────────────────

const jobs = new Map();
let jobSeq = 0;

function getAppsScriptConfig() {
  const row = db.prepare('SELECT apps_script_url, apps_script_secret FROM settings WHERE id = 1').get();
  return {
    url: row && row.apps_script_url ? row.apps_script_url : null,
    secret: row && row.apps_script_secret ? row.apps_script_secret : null,
  };
}

function recomputeImportStatus(importId) {
  if (!importId) return;
  // Update imports.{send_status, last_sent_at, sent_count, failed_count} based on
  // the union of `sends` rows tagged with source_import_id = importId AND the
  // import's own order count.
  const orderCount = db.prepare('SELECT order_count FROM imports WHERE id = ?').get(importId);
  if (!orderCount) return;

  const counts = db.prepare(`
    SELECT
      SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END) AS sent,
      SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed,
      MAX(sent_at) AS last_sent_at
    FROM (
      SELECT matchcraft_order_id, status, sent_at,
             ROW_NUMBER() OVER (PARTITION BY matchcraft_order_id ORDER BY id DESC) AS rn
      FROM sends
      WHERE source_import_id = ?
    )
    WHERE rn = 1
  `).get(importId);

  const sent = counts && counts.sent ? counts.sent : 0;
  const failed = counts && counts.failed ? counts.failed : 0;
  let status = null;
  if (sent === 0 && failed === 0) status = null;
  else if (failed === 0 && sent >= orderCount.order_count) status = 'all_sent';
  else if (sent === 0) status = 'failed';
  else status = 'partial';

  db.prepare(`
    UPDATE imports
    SET send_status = ?, last_sent_at = ?, sent_count = ?, failed_count = ?
    WHERE id = ?
  `).run(status, counts ? counts.last_sent_at : null, sent, failed, importId);
}

async function runSendJob(job, importId, templateId, ordersToSend) {
  const cfg = getAppsScriptConfig();
  const template = db.prepare('SELECT * FROM templates WHERE id = ?').get(templateId);
  if (!template) {
    job.done = true;
    job.errors.push({ orderId: '*', error: `Template ${templateId} not found` });
    return;
  }

  const recipients = recipientsArray(template.recipients_json);
  if (recipients.length === 0) {
    job.done = true;
    job.errors.push({ orderId: '*', error: `Template "${template.name}" has no recipients configured` });
    return;
  }

  const insertSend = db.prepare(`
    INSERT INTO sends (
      matchcraft_order_id, order_name, account_id, account_name,
      business_vertical, first_activation_date,
      template_id, template_name, recipients, subject, body,
      status, apps_script_response, sent_at, source_import_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const order of ordersToSend) {
    if (job.cancelled) break;

    const subject = renderTemplate(template.subject, order);
    const body = renderTemplate(template.body, order);

    let status = 'failed';
    let response = '';
    let sentAt = null;

    try {
      const r = await sendOne({
        url: cfg.url,
        secret: cfg.secret,
        recipients,
        subject,
        body,
      });
      if (r.ok) {
        status = 'sent';
        sentAt = new Date().toISOString();
      } else {
        status = 'failed';
        job.errors.push({ orderId: order.matchcraft_order_id, error: r.error || 'unknown error' });
      }
      response = JSON.stringify(r);
    } catch (e) {
      status = 'failed';
      response = String(e && e.message || e);
      job.errors.push({ orderId: order.matchcraft_order_id, error: response });
    }

    try {
      insertSend.run(
        order.matchcraft_order_id, order.name, order.account_id, order.account_name,
        order.business_vertical, order.first_activation_date,
        template.id, template.name, recipients.join(','), subject, body,
        status, response, sentAt, importId
      );
    } catch (e) {
      console.error('insert sends row failed:', e);
    }

    // Update per-order status column based on template kind.
    try {
      const kind = template.kind || 'fulfillment';
      if (kind === 'fulfillment') {
        db.prepare(`UPDATE orders SET fulfillment_status = ?, fulfillment_sent_at = ? WHERE matchcraft_order_id = ?`)
          .run(status, sentAt || new Date().toISOString(), order.matchcraft_order_id);
      } else {
        db.prepare(`UPDATE orders SET client_status = ?, client_sent_at = ? WHERE matchcraft_order_id = ?`)
          .run(status, sentAt || new Date().toISOString(), order.matchcraft_order_id);
      }
    } catch (e) {
      console.error('update order status failed:', e);
    }

    if (status === 'sent') job.sent++;
    else job.failed++;

    // small inter-call delay so we don't hammer Apps Script
    await new Promise(r => setTimeout(r, 250));
  }

  recomputeImportStatus(importId);
  job.done = true;
}

router.post('/:id/send', (req, res) => {
  const importId = parseInt(req.params.id, 10);
  if (!Number.isFinite(importId)) return res.status(400).json({ error: 'Invalid id' });

  const templateId = parseInt(req.body && req.body.templateId, 10);
  if (!Number.isFinite(templateId)) return res.status(400).json({ error: 'templateId required' });

  const cfg = getAppsScriptConfig();
  if (!cfg.url || !cfg.secret) {
    return res.status(400).json({
      error: 'Apps Script URL or secret not configured. Open Settings to set them up.',
    });
  }

  // Optional: selective send — array of matchcraft_order_ids to send.
  const selectedIds = Array.isArray(req.body && req.body.orderIds) ? req.body.orderIds : null;

  let orders;
  if (selectedIds && selectedIds.length > 0) {
    const placeholders = selectedIds.map(() => '?').join(',');
    orders = db.prepare(`
      SELECT o.matchcraft_order_id, o.name, o.account_id, o.account_name,
             o.business_vertical, o.first_activation_date
      FROM orders o
      JOIN import_orders io ON io.matchcraft_order_id = o.matchcraft_order_id
      WHERE io.import_id = ? AND o.matchcraft_order_id IN (${placeholders})
      ORDER BY o.account_name ASC, o.name ASC
    `).all(importId, ...selectedIds);
  } else {
    orders = db.prepare(`
      SELECT o.matchcraft_order_id, o.name, o.account_id, o.account_name,
             o.business_vertical, o.first_activation_date
      FROM orders o
      JOIN import_orders io ON io.matchcraft_order_id = o.matchcraft_order_id
      WHERE io.import_id = ?
      ORDER BY o.account_name ASC, o.name ASC
    `).all(importId);
  }

  if (orders.length === 0) {
    return res.status(400).json({ error: 'No orders in this import to send.' });
  }

  const jobId = ++jobSeq;
  const job = {
    id: jobId, importId, templateId,
    total: orders.length, sent: 0, failed: 0,
    errors: [], done: false, cancelled: false,
    startedAt: new Date().toISOString(),
  };
  jobs.set(jobId, job);
  runSendJob(job, importId, templateId, orders).catch(e => {
    console.error('send job error:', e);
    job.done = true;
    job.errors.push({ orderId: '*', error: String(e && e.message || e) });
  });

  res.json({ jobId, total: orders.length });
});

router.post('/:id/send/retry', (req, res) => {
  const importId = parseInt(req.params.id, 10);
  if (!Number.isFinite(importId)) return res.status(400).json({ error: 'Invalid id' });

  const cfg = getAppsScriptConfig();
  if (!cfg.url || !cfg.secret) {
    return res.status(400).json({ error: 'Apps Script URL or secret not configured.' });
  }

  // Find orders whose latest send for this import was 'failed'.
  const failedOrderRows = db.prepare(`
    SELECT s.matchcraft_order_id, s.order_name, s.account_id, s.account_name,
           s.business_vertical, s.first_activation_date, s.template_id
    FROM sends s
    JOIN (
      SELECT matchcraft_order_id, MAX(id) AS max_id
      FROM sends
      WHERE source_import_id = ?
      GROUP BY matchcraft_order_id
    ) latest ON latest.max_id = s.id
    WHERE s.status = 'failed'
  `).all(importId);

  if (failedOrderRows.length === 0) {
    return res.json({ jobId: null, total: 0, message: 'No failed sends to retry.' });
  }

  // Use the same template the row was originally sent with (first row's template).
  const templateId = failedOrderRows[0].template_id;
  if (!templateId) {
    return res.status(400).json({ error: 'Original send had no template_id; cannot retry.' });
  }

  // Map snapshot rows back to current order shape (use snapshot fields directly).
  const orders = failedOrderRows.map(r => ({
    matchcraft_order_id: r.matchcraft_order_id,
    name: r.order_name,
    account_id: r.account_id,
    account_name: r.account_name,
    business_vertical: r.business_vertical,
    first_activation_date: r.first_activation_date,
  }));

  const jobId = ++jobSeq;
  const job = {
    id: jobId, importId, templateId,
    total: orders.length, sent: 0, failed: 0,
    errors: [], done: false, cancelled: false,
    startedAt: new Date().toISOString(),
  };
  jobs.set(jobId, job);
  runSendJob(job, importId, templateId, orders).catch(e => {
    console.error('retry job error:', e);
    job.done = true;
    job.errors.push({ orderId: '*', error: String(e && e.message || e) });
  });

  res.json({ jobId, total: orders.length });
});

router.get('/:id/send/status/:jobId', (req, res) => {
  const jobId = parseInt(req.params.jobId, 10);
  const job = jobs.get(jobId);
  if (!job) return res.status(404).json({ error: 'Job not found' });
  res.json({
    jobId: job.id,
    importId: job.importId,
    total: job.total,
    sent: job.sent,
    failed: job.failed,
    done: job.done,
    errors: job.errors.slice(0, 50),
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Market-based client send — each order uses the template linked to its market.
// POST /api/imports/market-send  { orderIds: [...] }
// GET  /api/imports/market-send/status/:jobId
// ─────────────────────────────────────────────────────────────────────────────

router.post('/market-send', (req, res) => {
  const orderIds = Array.isArray(req.body && req.body.orderIds) ? req.body.orderIds : null;
  if (!orderIds || orderIds.length === 0) return res.status(400).json({ error: 'orderIds required' });
  const attachment = (req.body.attachment && req.body.attachment.base64 && req.body.attachment.name) ? req.body.attachment : null;
  const subjectOverride = (req.body.subjectOverride && String(req.body.subjectOverride).trim()) || null;
  const bodyOverride = (req.body.bodyOverride && String(req.body.bodyOverride).trim()) || null;

  const cfg = getAppsScriptConfig();
  if (!cfg.url || !cfg.secret) {
    return res.status(400).json({ error: 'Apps Script URL or secret not configured. Open Settings to set them up.' });
  }

  const placeholders = orderIds.map(() => '?').join(',');
  const orders = db.prepare(`
    SELECT o.matchcraft_order_id, o.name, o.account_id, o.account_name,
           o.business_vertical, o.first_activation_date, o.market_id,
           t.id AS template_id, t.name AS template_name,
           t.subject AS template_subject, t.body AS template_body,
           t.recipients_json AS template_recipients_json
    FROM orders o
    LEFT JOIN templates t ON t.market_id = o.market_id AND t.kind = 'client'
    WHERE o.matchcraft_order_id IN (${placeholders})
    ORDER BY o.account_name ASC, o.name ASC
  `).all(...orderIds);

  if (orders.length === 0) return res.status(400).json({ error: 'No matching orders found.' });

  // Validate all orders have a market + template before starting
  const missing = orders.filter(o => !o.market_id || !o.template_id);
  if (missing.length > 0) {
    return res.status(400).json({ error: `${missing.length} order(s) are missing a market or client template.` });
  }

  const jobId = ++jobSeq;
  const job = {
    id: jobId, importId: null, templateId: null,
    total: orders.length, sent: 0, failed: 0,
    errors: [], done: false, cancelled: false,
    startedAt: new Date().toISOString(),
  };
  jobs.set(jobId, job);

  // Run per-order sends asynchronously with per-order template
  (async () => {
    const insertSend = db.prepare(`
      INSERT INTO sends (
        matchcraft_order_id, order_name, account_id, account_name,
        business_vertical, first_activation_date,
        template_id, template_name, recipients, subject, body,
        status, apps_script_response, sent_at, source_import_id, kind
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'client')
    `);

    for (const order of orders) {
      if (job.cancelled) break;
      const recipients = recipientsArray(order.template_recipients_json);
      const subject = subjectOverride ? renderTemplate(subjectOverride, order) : renderTemplate(order.template_subject, order);
      const body = bodyOverride ? renderTemplate(bodyOverride, order) : renderTemplate(order.template_body, order);

      let status = 'failed';
      let response = '';
      let sentAt = null;

      try {
        const sendPayload = { url: cfg.url, secret: cfg.secret, recipients, subject, body };
        if (attachment) sendPayload.attachment = attachment;
        const r = await sendOne(sendPayload);
        if (r.ok) { status = 'sent'; sentAt = new Date().toISOString(); }
        else { job.errors.push({ orderId: order.matchcraft_order_id, error: r.error || 'unknown error' }); }
        response = JSON.stringify(r);
      } catch (e) {
        status = 'failed';
        response = String(e && e.message || e);
        job.errors.push({ orderId: order.matchcraft_order_id, error: response });
      }

      try {
        insertSend.run(
          order.matchcraft_order_id, order.name, order.account_id, order.account_name,
          order.business_vertical, order.first_activation_date,
          order.template_id, order.template_name, recipients.join(','), subject, body,
          status, response, sentAt, null
        );
      } catch (e) { console.error('market-send insert row failed:', e); }

      try {
        db.prepare(`UPDATE orders SET client_status = ?, client_sent_at = ? WHERE matchcraft_order_id = ?`)
          .run(status, sentAt, order.matchcraft_order_id);
      } catch (e) { console.error('market-send status update failed:', e); }

      if (status === 'sent') job.sent++; else job.failed++;
    }
    job.done = true;
  })().catch(e => {
    console.error('market-send job error:', e);
    job.done = true;
    job.errors.push({ orderId: '*', error: String(e && e.message || e) });
  });

  res.json({ jobId, total: orders.length });
});

router.get('/market-send/status/:jobId', (req, res) => {
  const jobId = parseInt(req.params.jobId, 10);
  const job = jobs.get(jobId);
  if (!job) return res.status(404).json({ error: 'Job not found' });
  res.json({ jobId: job.id, total: job.total, sent: job.sent, failed: job.failed, done: job.done, errors: job.errors.slice(0, 50) });
});

// ─────────────────────────────────────────────────────────────────────────────
// Direct order send — works without an importId (used by All Orders page).
// POST /api/imports/direct-send  { orderIds: [...], templateId, kind }
// GET  /api/imports/direct-send/status/:jobId
// ─────────────────────────────────────────────────────────────────────────────

router.post('/direct-send', (req, res) => {
  const templateId = parseInt(req.body && req.body.templateId, 10);
  if (!Number.isFinite(templateId)) return res.status(400).json({ error: 'templateId required' });

  const orderIds = Array.isArray(req.body && req.body.orderIds) ? req.body.orderIds : null;
  if (!orderIds || orderIds.length === 0) return res.status(400).json({ error: 'orderIds required' });

  const cfg = getAppsScriptConfig();
  if (!cfg.url || !cfg.secret) {
    return res.status(400).json({ error: 'Apps Script URL or secret not configured. Open Settings to set them up.' });
  }

  const placeholders = orderIds.map(() => '?').join(',');
  const orders = db.prepare(`
    SELECT matchcraft_order_id, name, account_id, account_name,
           business_vertical, first_activation_date
    FROM orders
    WHERE matchcraft_order_id IN (${placeholders})
    ORDER BY account_name ASC, name ASC
  `).all(...orderIds);

  if (orders.length === 0) return res.status(400).json({ error: 'No matching orders found.' });

  const jobId = ++jobSeq;
  const job = {
    id: jobId, importId: null, templateId,
    total: orders.length, sent: 0, failed: 0,
    errors: [], done: false, cancelled: false,
    startedAt: new Date().toISOString(),
  };
  jobs.set(jobId, job);
  runSendJob(job, null, templateId, orders).catch(e => {
    console.error('direct-send job error:', e);
    job.done = true;
    job.errors.push({ orderId: '*', error: String(e && e.message || e) });
  });

  res.json({ jobId, total: orders.length });
});

router.get('/direct-send/status/:jobId', (req, res) => {
  const jobId = parseInt(req.params.jobId, 10);
  const job = jobs.get(jobId);
  if (!job) return res.status(404).json({ error: 'Job not found' });
  res.json({ jobId: job.id, total: job.total, sent: job.sent, failed: job.failed, done: job.done, errors: job.errors.slice(0, 50) });
});

// Periodically GC done jobs older than ~30 minutes so the map doesn't grow.
setInterval(() => {
  const cutoff = Date.now() - 30 * 60 * 1000;
  for (const [id, j] of jobs) {
    if (j.done && new Date(j.startedAt).getTime() < cutoff) jobs.delete(id);
  }
}, 5 * 60 * 1000).unref?.();

module.exports = router;
