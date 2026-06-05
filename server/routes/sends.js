const express = require('express');
const router = express.Router();
const db = require('../db');
const { renderTemplate, sendOne } = require('../emailService');

const ALLOWED_STATUS = new Set(['sent', 'failed']);
const ALLOWED_KIND = new Set(['fulfillment', 'client']);
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;  // 10 MB raw

const ISO_FAD = `
  CASE WHEN length(s.first_activation_date) = 10
  THEN substr(s.first_activation_date, 7, 4) || '-' ||
       substr(s.first_activation_date, 1, 2) || '-' ||
       substr(s.first_activation_date, 4, 2)
  ELSE NULL END
`;

router.get('/', (req, res) => {
  const search = (req.query.search || '').toString().trim();
  const status = (req.query.status || '').toString().trim();
  const kind = (req.query.kind || '').toString().trim();
  const limitRaw = parseInt(req.query.limit, 10);
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 && limitRaw <= 5000 ? limitRaw : 1000;

  const where = [];
  const params = [];
  if (status && ALLOWED_STATUS.has(status)) {
    where.push('s.status = ?');
    params.push(status);
  }
  if (kind && ALLOWED_KIND.has(kind)) {
    where.push('s.kind = ?');
    params.push(kind);
  }
  if (req.query.vertical) {
    where.push('s.business_vertical = ?');
    params.push(String(req.query.vertical));
  }
  if (req.query.firstActivationAfter) {
    where.push(`${ISO_FAD} >= ?`);
    params.push(String(req.query.firstActivationAfter));
  }
  if (req.query.firstActivationBefore) {
    where.push(`${ISO_FAD} <= ?`);
    params.push(String(req.query.firstActivationBefore));
  }
  if (req.query.sentAfter) {
    where.push('(s.sent_at >= ? OR (s.sent_at IS NULL AND s.created_at >= ?))');
    params.push(String(req.query.sentAfter), String(req.query.sentAfter));
  }
  if (req.query.sentBefore) {
    where.push('(s.sent_at <= ? OR (s.sent_at IS NULL AND s.created_at <= ?))');
    const eod = String(req.query.sentBefore) + ' 23:59:59';
    params.push(eod, eod);
  }
  if (search) {
    where.push(`(
      s.matchcraft_order_id LIKE ? OR
      s.order_name LIKE ? OR
      s.account_name LIKE ? OR
      s.template_name LIKE ? OR
      s.recipients LIKE ?
    )`);
    const like = `%${search}%`;
    params.push(like, like, like, like, like);
  }

  const sql = `
    SELECT s.id, s.matchcraft_order_id, s.order_name, s.account_id, s.account_name,
           s.business_vertical, s.first_activation_date,
           s.template_id, s.template_name, s.recipients, s.subject,
           s.status, s.apps_script_response, s.sent_at, s.created_at, s.source_import_id,
           s.kind, s.attachment_name, s.attachment_size, s.attachment_mime, s.vertical_used
    FROM sends s
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY s.id DESC
    LIMIT ?
  `;
  params.push(limit);

  try {
    const rows = db.prepare(sql).all(...params);
    res.json(rows);
  } catch (e) {
    console.error('GET /api/sends error:', e);
    res.status(500).json({ error: e.message });
  }
});

router.get('/export.csv', (req, res) => {
  const rows = db.prepare(`
    SELECT created_at, sent_at, kind, matchcraft_order_id, order_name, account_id, account_name,
           business_vertical, vertical_used,
           template_name, recipients, subject, status, apps_script_response,
           attachment_name, attachment_size, source_import_id
    FROM sends
    ORDER BY id DESC
  `).all();

  const HEADERS = [
    'Created at', 'Sent at', 'Kind', 'Order ID', 'Order Name',
    'Account ID', 'Account Name', 'Vertical', 'Vertical Used',
    'Template', 'Recipients', 'Subject', 'Status', 'Apps Script Response',
    'Attachment', 'Attachment Size', 'Source Import',
  ];
  const escapeCell = (v) => {
    const s = (v == null ? '' : String(v));
    if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const lines = [HEADERS.map(escapeCell).join(',')];
  for (const r of rows) {
    lines.push([
      r.created_at, r.sent_at, r.kind, r.matchcraft_order_id, r.order_name,
      r.account_id, r.account_name, r.business_vertical, r.vertical_used,
      r.template_name, r.recipients, r.subject, r.status, r.apps_script_response,
      r.attachment_name, r.attachment_size, r.source_import_id,
    ].map(escapeCell).join(','));
  }
  const body = '﻿' + lines.join('\r\n') + '\r\n';

  const datePart = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="sent-emails-${datePart}.csv"`);
  res.send(body);
});

// POST /api/sends/client — single client send with required attachment.
// Body: { orderId, templateId, bucket?, attachment: {name, mime, base64} }
//   bucket: explicit bucket name override. If absent, server auto-resolves by
//           finding the bucket whose `matches[]` contains the order's vertical.
router.post('/client', async (req, res) => {
  const body = req.body || {};
  const orderId = body.orderId != null ? String(body.orderId).trim() : '';
  const templateId = parseInt(body.templateId, 10);
  const bucketOverride = body.bucket != null ? String(body.bucket).trim() : '';
  const attachment = body.attachment || null;

  if (!orderId) return res.status(400).json({ ok: false, error: 'orderId required' });
  if (!Number.isFinite(templateId)) return res.status(400).json({ ok: false, error: 'templateId required' });
  if (!attachment || !attachment.base64 || !attachment.name) {
    return res.status(400).json({ ok: false, error: 'attachment with name + base64 required' });
  }

  // Decode + size-check the attachment.
  let attBuf;
  try {
    attBuf = Buffer.from(attachment.base64, 'base64');
  } catch (e) {
    return res.status(400).json({ ok: false, error: 'attachment base64 invalid' });
  }
  if (attBuf.length > MAX_ATTACHMENT_BYTES) {
    return res.status(400).json({
      ok: false,
      error: `Attachment too large: ${(attBuf.length / 1024 / 1024).toFixed(2)} MB. Max is 10 MB.`,
    });
  }
  const attMime = attachment.mime ? String(attachment.mime) : 'application/octet-stream';

  // Load order + template.
  const order = db.prepare(`
    SELECT matchcraft_order_id, name, account_id, account_name,
           business_vertical, first_activation_date, last_import_id
    FROM orders WHERE matchcraft_order_id = ?
  `).get(orderId);
  if (!order) return res.status(404).json({ ok: false, error: 'Order not found' });

  const template = db.prepare('SELECT * FROM templates WHERE id = ?').get(templateId);
  if (!template) return res.status(404).json({ ok: false, error: 'Template not found' });
  if (template.kind !== 'client') {
    return res.status(400).json({ ok: false, error: 'Template is not a client template' });
  }

  // Parse routing.
  let routing = {};
  try {
    routing = template.vertical_routing_json ? JSON.parse(template.vertical_routing_json) : {};
  } catch {
    routing = {};
  }
  const buckets = Object.keys(routing);

  // Resolve bucket: explicit override > auto-match by vertical.
  let bucketName = null;
  const orderVertical = order.business_vertical || '';
  if (bucketOverride) {
    if (!routing[bucketOverride]) {
      return res.status(400).json({
        ok: false,
        error: `Bucket "${bucketOverride}" not found on template "${template.name}". Available: ${buckets.join(', ') || '(none)'}.`,
      });
    }
    bucketName = bucketOverride;
  } else if (orderVertical) {
    for (const [name, m] of Object.entries(routing)) {
      const matches = Array.isArray(m.matches) ? m.matches : [];
      if (matches.some(x => x.toLowerCase() === orderVertical.toLowerCase())) {
        bucketName = name;
        break;
      }
    }
  }

  if (!bucketName) {
    return res.status(400).json({
      ok: false,
      error: `No bucket auto-matched the order's vertical "${orderVertical}" on template "${template.name}". Pick a bucket explicitly. Available: ${buckets.join(', ') || '(none)'}.`,
    });
  }

  const mapping = routing[bucketName];
  if (!Array.isArray(mapping.recipients) || mapping.recipients.length === 0) {
    return res.status(400).json({
      ok: false,
      error: `Bucket "${bucketName}" has no recipients configured. Edit the template first.`,
    });
  }

  const subjectRaw = mapping.subject || template.subject || '';
  const subject = renderTemplate(subjectRaw, order);
  const renderedBody = renderTemplate(template.body || '', order);
  const recipients = mapping.recipients.map(s => String(s).trim()).filter(Boolean);
  const verticalUsed = bucketName;  // record bucket in audit; original scrape vertical stays in business_vertical

  // Apps Script config.
  const cfg = db.prepare('SELECT apps_script_url, apps_script_secret FROM settings WHERE id = 1').get();
  if (!cfg.apps_script_url || !cfg.apps_script_secret) {
    return res.status(400).json({ ok: false, error: 'Apps Script URL or secret not configured. Open Settings.' });
  }

  // Send.
  let result;
  try {
    result = await sendOne({
      url: cfg.apps_script_url,
      secret: cfg.apps_script_secret,
      recipients,
      subject,
      body: renderedBody,
      attachment: { name: attachment.name, mime: attMime, base64: attachment.base64 },
    });
  } catch (e) {
    result = { ok: false, error: String(e && e.message || e) };
  }

  // Record send row.
  const status = result.ok ? 'sent' : 'failed';
  const sentAt = result.ok ? new Date().toISOString() : null;
  db.prepare(`
    INSERT INTO sends (
      matchcraft_order_id, order_name, account_id, account_name,
      business_vertical, first_activation_date,
      template_id, template_name, recipients, subject, body,
      status, apps_script_response, sent_at, source_import_id,
      kind, attachment_name, attachment_size, attachment_mime, vertical_used
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    order.matchcraft_order_id, order.name, order.account_id, order.account_name,
    order.business_vertical, order.first_activation_date,
    template.id, template.name, recipients.join(','), subject, renderedBody,
    status, JSON.stringify(result), sentAt, order.last_import_id,
    'client', attachment.name, attBuf.length, attMime, verticalUsed
  );

  if (result.ok) {
    res.json({ ok: true, status: 'sent' });
  } else {
    res.status(502).json({ ok: false, status: 'failed', error: result.error });
  }
});

module.exports = router;
