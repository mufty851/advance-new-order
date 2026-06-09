const express = require('express');
const router = express.Router();
const db = require('../db');

const ALLOWED_SORT = new Set([
  'name', 'account_id', 'account_name',
  'business_vertical', 'first_activation_date',
  'last_seen_at', 'matchcraft_order_id',
  'first_imported_at', 'fulfillment_status', 'client_status',
]);

// MM/DD/YYYY → YYYY-MM-DD as a SQL fragment for date filtering.
// Returns NULL when the value doesn't match the expected format.
const ISO_FAD = `
  CASE WHEN length(o.first_activation_date) = 10
  THEN substr(o.first_activation_date, 7, 4) || '-' ||
       substr(o.first_activation_date, 1, 2) || '-' ||
       substr(o.first_activation_date, 4, 2)
  ELSE NULL END
`;

// Use direct columns maintained on orders table for status.
const STATUS_SELECT = `
  o.fulfillment_status,
  o.fulfillment_sent_at,
  o.client_status,
  o.client_sent_at
`;

router.get('/verticals', (req, res) => {
  try {
    const rows = db.prepare(`
      SELECT DISTINCT business_vertical
      FROM orders
      WHERE business_vertical IS NOT NULL AND business_vertical != ''
      ORDER BY business_vertical ASC
    `).all();
    res.json(rows.map(r => r.business_vertical));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/', (req, res) => {
  const search = (req.query.search || '').toString().trim();
  const sortRaw = (req.query.sort || 'last_seen_at').toString();
  const dirRaw = (req.query.dir || 'desc').toString().toLowerCase();
  const sort = ALLOWED_SORT.has(sortRaw) ? sortRaw : 'last_seen_at';
  const dir = dirRaw === 'asc' ? 'ASC' : 'DESC';

  const where = [];
  const params = [];

  if (req.query.vertical) {
    where.push('o.business_vertical = ?');
    params.push(String(req.query.vertical));
  }
  // fulfillmentStatus: 'sent' | 'failed' | 'not_sent' (null rows)
  if (req.query.fulfillmentStatus) {
    if (req.query.fulfillmentStatus === 'not_sent') {
      where.push('(o.fulfillment_status IS NULL)');
    } else {
      where.push('o.fulfillment_status = ?');
      params.push(String(req.query.fulfillmentStatus));
    }
  }
  if (req.query.clientStatus) {
    if (req.query.clientStatus === 'not_sent') {
      where.push('(o.client_status IS NULL)');
    } else {
      where.push('o.client_status = ?');
      params.push(String(req.query.clientStatus));
    }
  }
  if (req.query.importId) {
    where.push('o.last_import_id = ?');
    params.push(parseInt(req.query.importId, 10));
  }
  // archived: 'true' = only archived, 'false' or missing = only active (default)
  if (req.query.archived === 'true') {
    where.push('o.archived_at IS NOT NULL');
  } else {
    where.push('o.archived_at IS NULL');
  }
  if (req.query.importedAfter) {
    where.push('i.imported_at >= ?');
    params.push(String(req.query.importedAfter));
  }
  if (req.query.importedBefore) {
    where.push('i.imported_at <= ?');
    params.push(String(req.query.importedBefore) + ' 23:59:59');
  }
  if (req.query.firstActivationAfter) {
    where.push(`${ISO_FAD} >= ?`);
    params.push(String(req.query.firstActivationAfter));
  }
  if (req.query.firstActivationBefore) {
    where.push(`${ISO_FAD} <= ?`);
    params.push(String(req.query.firstActivationBefore));
  }
  if (search) {
    where.push(`(
      o.matchcraft_order_id LIKE ? OR
      o.name LIKE ? OR
      o.account_id LIKE ? OR
      o.account_name LIKE ? OR
      o.business_vertical LIKE ?
    )`);
    const like = `%${search}%`;
    params.push(like, like, like, like, like);
  }

  const sql = `
    SELECT o.matchcraft_order_id, o.name, o.account_id, o.account_name,
           o.business_vertical, o.first_activation_date,
           o.last_import_id, o.first_imported_at, o.last_seen_at,
           o.archived_at,
           i.imported_at,
           ${STATUS_SELECT}
    FROM orders o
    LEFT JOIN imports i ON i.id = o.last_import_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY o.${sort} ${dir}
    LIMIT 1000
  `;

  try {
    const rows = db.prepare(sql).all(...params);
    res.json(rows);
  } catch (e) {
    console.error('GET /api/orders error:', e);
    res.status(500).json({ error: e.message });
  }
});

router.patch('/:id/archive', (req, res) => {
  const id = String(req.params.id);
  try {
    const r = db.prepare(`UPDATE orders SET archived_at = CURRENT_TIMESTAMP WHERE matchcraft_order_id = ? AND archived_at IS NULL`).run(id);
    if (r.changes === 0) return res.status(404).json({ error: 'Not found or already archived' });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.patch('/:id/unarchive', (req, res) => {
  const id = String(req.params.id);
  try {
    const r = db.prepare(`UPDATE orders SET archived_at = NULL WHERE matchcraft_order_id = ?`).run(id);
    if (r.changes === 0) return res.status(404).json({ error: 'Not found' });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
