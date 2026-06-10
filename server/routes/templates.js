const express = require('express');
const router = express.Router();
const db = require('../db');
const { renderTemplate, recipientsArray } = require('../emailService');

const VALID_KINDS = new Set(['fulfillment', 'client']);

function rowToApi(r) {
  let routing = null;
  if (r.vertical_routing_json) {
    try { routing = JSON.parse(r.vertical_routing_json); } catch { routing = null; }
  }
  return {
    id: r.id,
    name: r.name,
    kind: r.kind || 'fulfillment',
    subject: r.subject,
    body: r.body,
    recipients: recipientsArray(r.recipients_json),
    vertical_routing: routing,
    is_default: !!r.is_default,
    market_id: r.market_id || null,
    created_at: r.created_at,
    updated_at: r.updated_at,
  };
}

router.get('/', (req, res) => {
  const kind = (req.query.kind || '').toString();
  let sql = `
    SELECT id, name, kind, subject, body, recipients_json, vertical_routing_json,
           is_default, market_id, created_at, updated_at
    FROM templates
  `;
  const params = [];
  if (VALID_KINDS.has(kind)) {
    sql += ' WHERE kind = ?';
    params.push(kind);
  }
  sql += ' ORDER BY is_default DESC, name ASC';
  const rows = db.prepare(sql).all(...params);
  res.json(rows.map(rowToApi));
});

// ── Export / Import (must be before /:id to avoid param collision) ────────────

router.get('/export.json', (req, res) => {
  const kind = (req.query.kind || '').toString();
  let sql = `SELECT id, name, kind, subject, body, recipients_json, vertical_routing_json, is_default, market_id FROM templates`;
  const params = [];
  if (VALID_KINDS.has(kind)) { sql += ' WHERE kind = ?'; params.push(kind); }
  sql += ' ORDER BY kind ASC, is_default DESC, name ASC';
  const rows = db.prepare(sql).all(...params);
  const exportData = {
    exported_at: new Date().toISOString(),
    version: 1,
    templates: rows.map(r => ({
      name: r.name,
      kind: r.kind || 'fulfillment',
      subject: r.subject,
      body: r.body,
      recipients: JSON.parse(r.recipients_json || '[]'),
      vertical_routing: r.vertical_routing_json ? JSON.parse(r.vertical_routing_json) : null,
      is_default: !!r.is_default,
    })),
  };
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="templates-export-${new Date().toISOString().slice(0,10)}.json"`);
  res.json(exportData);
});

router.post('/import.json', (req, res) => {
  const mode = (req.body && req.body.mode) || 'merge';
  const templates = req.body && req.body.templates;
  if (!Array.isArray(templates) || templates.length === 0) {
    return res.status(400).json({ error: 'body.templates must be a non-empty array' });
  }
  try {
    const results = db.transaction(() => {
      const inserted = [];
      const skipped = [];
      const kindsInImport = new Set(templates.map(t => t.kind || 'fulfillment').filter(k => VALID_KINDS.has(k)));
      if (mode === 'replace') {
        for (const k of kindsInImport) db.prepare('DELETE FROM templates WHERE kind = ?').run(k);
      }
      for (const t of templates) {
        const kind = VALID_KINDS.has(t.kind) ? t.kind : 'fulfillment';
        const name = String(t.name || '').trim();
        if (!name) { skipped.push({ name, reason: 'missing name' }); continue; }
        if (mode === 'merge') {
          const exists = db.prepare('SELECT id FROM templates WHERE name = ? AND kind = ?').get(name, kind);
          if (exists) { skipped.push({ name, reason: 'already exists' }); continue; }
        }
        const subject = String(t.subject || '').trim();
        const body = String(t.body || '');
        const recipientsJson = JSON.stringify(Array.isArray(t.recipients) ? t.recipients : []);
        const routingJson = t.vertical_routing ? JSON.stringify(t.vertical_routing) : null;
        db.prepare(`INSERT INTO templates (name, kind, subject, body, recipients_json, vertical_routing_json, is_default) VALUES (?, ?, ?, ?, ?, ?, 0)`)
          .run(name, kind, subject, body, recipientsJson, routingJson);
        inserted.push(name);
      }
      return { inserted, skipped };
    })();
    res.json({ ok: true, inserted: results.inserted.length, skipped: results.skipped.length, details: results });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────

router.get('/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid id' });
  const row = db.prepare('SELECT * FROM templates WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ error: 'Not found' });
  res.json(rowToApi(row));
});

function validateInput(b) {
  if (!b || typeof b !== 'object') return 'Body required';
  if (!b.name || !String(b.name).trim()) return 'name required';
  if (!b.body || !String(b.body)) return 'body required';
  const kind = b.kind || 'fulfillment';
  if (!VALID_KINDS.has(kind)) return `invalid kind: ${kind}`;

  if (kind === 'fulfillment') {
    if (!b.subject || !String(b.subject).trim()) return 'subject required';
    if (!Array.isArray(b.recipients)) return 'recipients must be an array';
    for (const r of b.recipients) {
      if (typeof r !== 'string') return 'recipients must be strings';
    }
  } else if (kind === 'client') {
    // Market-linked client templates use the market's subject/recipients — no vertical_routing needed.
    if (b.market_id) return null;
    // Legacy vertical-routing client templates:
    if (!b.vertical_routing || typeof b.vertical_routing !== 'object') {
      return 'client templates require vertical_routing object (or a market_id)';
    }
    for (const [bucket, m] of Object.entries(b.vertical_routing)) {
      if (!m || typeof m !== 'object') return `vertical_routing[${bucket}] must be an object`;
      if (!m.subject || !String(m.subject).trim()) return `vertical_routing[${bucket}] missing subject`;
      if (!Array.isArray(m.recipients)) return `vertical_routing[${bucket}] recipients must be an array`;
      for (const r of m.recipients) {
        if (typeof r !== 'string') return `vertical_routing[${bucket}] recipients must be strings`;
      }
      // matches is optional but if present must be an array of strings
      if (m.matches != null) {
        if (!Array.isArray(m.matches)) return `vertical_routing[${bucket}] matches must be an array`;
        for (const x of m.matches) {
          if (typeof x !== 'string') return `vertical_routing[${bucket}] matches must be strings`;
        }
      }
    }
  }
  return null;
}

function buildInsertFields(b) {
  const kind = b.kind || 'fulfillment';
  const name = String(b.name).trim();
  const body = String(b.body);
  let subject = '';
  let recipientsJson = '[]';
  let routingJson = null;

  if (kind === 'fulfillment') {
    subject = String(b.subject).trim();
    recipientsJson = JSON.stringify(b.recipients.map(s => String(s).trim()).filter(Boolean));
  } else if (kind === 'client') {
    if (b.market_id) {
      // Market-linked: subject + recipients stored directly (mirrored from market for send-time convenience)
      subject = String(b.subject || '').trim();
      recipientsJson = JSON.stringify(
        Array.isArray(b.recipients)
          ? b.recipients.map(s => String(s).trim()).filter(Boolean)
          : []
      );
    } else {
      // Legacy vertical-routing
      const firstKey = Object.keys(b.vertical_routing)[0];
      subject = firstKey ? String(b.vertical_routing[firstKey].subject || '').trim() : '';
      const cleaned = {};
      for (const [bucket, m] of Object.entries(b.vertical_routing)) {
        cleaned[bucket] = {
          subject: String(m.subject).trim(),
          recipients: m.recipients.map(s => String(s).trim()).filter(Boolean),
          matches: Array.isArray(m.matches)
            ? m.matches.map(s => String(s).trim()).filter(Boolean)
            : [],
        };
      }
      routingJson = JSON.stringify(cleaned);
    }
  }
  return { kind, name, subject, body, recipientsJson, routingJson, marketId: b.market_id || null };
}

router.post('/', (req, res) => {
  const err = validateInput(req.body);
  if (err) return res.status(400).json({ error: err });
  const f = buildInsertFields(req.body);
  try {
    const result = db.prepare(`
      INSERT INTO templates (name, kind, subject, body, recipients_json, vertical_routing_json, market_id, is_default)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0)
    `).run(f.name, f.kind, f.subject, f.body, f.recipientsJson, f.routingJson, f.marketId);
    res.json({ id: result.lastInsertRowid, ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.put('/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid id' });
  const err = validateInput(req.body);
  if (err) return res.status(400).json({ error: err });
  const f = buildInsertFields(req.body);
  try {
    const result = db.prepare(`
      UPDATE templates
      SET name = ?, kind = ?, subject = ?, body = ?, recipients_json = ?, vertical_routing_json = ?,
          market_id = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(f.name, f.kind, f.subject, f.body, f.recipientsJson, f.routingJson, f.marketId, id);
    if (result.changes === 0) return res.status(404).json({ error: 'Not found' });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.delete('/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid id' });
  try {
    const row = db.prepare('SELECT is_default, kind FROM templates WHERE id = ?').get(id);
    if (!row) return res.status(404).json({ error: 'Not found' });
    db.prepare('DELETE FROM templates WHERE id = ?').run(id);
    if (row.is_default) {
      const next = db.prepare('SELECT id FROM templates WHERE kind = ? ORDER BY id ASC LIMIT 1').get(row.kind);
      if (next) db.prepare('UPDATE templates SET is_default = 1 WHERE id = ?').run(next.id);
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/:id/default', (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid id' });
  try {
    const row = db.prepare('SELECT kind FROM templates WHERE id = ?').get(id);
    if (!row) return res.status(404).json({ error: 'Not found' });
    db.transaction(() => {
      // Per-kind default: only clear defaults of the same kind, then set this one.
      db.prepare('UPDATE templates SET is_default = 0 WHERE kind = ?').run(row.kind);
      db.prepare('UPDATE templates SET is_default = 1 WHERE id = ?').run(id);
    })();
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/:id/preview', (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid id' });
  const tmpl = db.prepare('SELECT * FROM templates WHERE id = ?').get(id);
  if (!tmpl) return res.status(404).json({ error: 'Not found' });

  // Sample order: explicit ID, else last imported, else stub.
  let order = null;
  const sampleOrderId = req.body && req.body.sampleOrderId;
  if (sampleOrderId) {
    order = db.prepare(`
      SELECT matchcraft_order_id, name, account_id, account_name, business_vertical, first_activation_date
      FROM orders WHERE matchcraft_order_id = ?
    `).get(String(sampleOrderId));
  }
  if (!order) {
    order = db.prepare(`
      SELECT matchcraft_order_id, name, account_id, account_name, business_vertical, first_activation_date
      FROM orders ORDER BY last_seen_at DESC LIMIT 1
    `).get();
  }
  if (!order) {
    order = {
      matchcraft_order_id: 'ABC123',
      name: 'Sample Order Name',
      account_id: '999999',
      account_name: 'Sample Account',
      business_vertical: 'Home & Garden',
      first_activation_date: '01/01/2026',
    };
  }

  if (tmpl.kind === 'client') {
    let routing = {};
    try { routing = tmpl.vertical_routing_json ? JSON.parse(tmpl.vertical_routing_json) : {}; } catch {}
    const explicitBucket = req.body && req.body.bucket ? String(req.body.bucket) : null;
    const vert = (req.body && req.body.vertical) || order.business_vertical || '';

    // Resolve bucket: explicit override OR find bucket whose matches[] contains the vertical
    let bucketName = null;
    if (explicitBucket && routing[explicitBucket]) {
      bucketName = explicitBucket;
    } else if (vert) {
      for (const [name, m] of Object.entries(routing)) {
        const matches = Array.isArray(m.matches) ? m.matches : [];
        if (matches.some(x => x.toLowerCase() === vert.toLowerCase())) {
          bucketName = name;
          break;
        }
      }
    }
    const mapping = bucketName ? routing[bucketName] : null;
    return res.json({
      kind: 'client',
      vertical_used: vert,
      bucket_used: bucketName,
      auto_matched: !!(bucketName && !explicitBucket),
      mapping_exists: !!mapping,
      subject: mapping ? renderTemplate(mapping.subject, order) : '',
      body: renderTemplate(tmpl.body, order),
      recipients: mapping ? mapping.recipients : [],
      sampleOrder: order,
      buckets_available: Object.keys(routing),
    });
  }

  res.json({
    kind: 'fulfillment',
    subject: renderTemplate(tmpl.subject, order),
    body: renderTemplate(tmpl.body, order),
    recipients: recipientsArray(tmpl.recipients_json),
    sampleOrder: order,
  });
});

module.exports = router;
