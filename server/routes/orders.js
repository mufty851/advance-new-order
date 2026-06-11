const express = require('express');
const router = express.Router();
const db = require('../db');
const { pullMarketsForOrders, roarRequest, extractMarketName } = require('../marketSync');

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
    // Use the junction table so all orders from this import batch appear,
    // even if they've since been re-imported into a later batch.
    where.push('EXISTS (SELECT 1 FROM import_orders io WHERE io.import_id = ? AND io.matchcraft_order_id = o.matchcraft_order_id)');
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
           o.archived_at, o.market_id,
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

// Export all orders as JSON
router.get('/export', (req, res) => {
  try {
    const rows = db.prepare(`
      SELECT o.matchcraft_order_id, o.name, o.account_id, o.account_name,
             o.business_vertical, o.first_activation_date,
             o.first_imported_at, o.last_seen_at,
             o.fulfillment_status, o.fulfillment_sent_at,
             o.client_status, o.client_sent_at,
             o.archived_at
      FROM orders o
      ORDER BY o.last_seen_at DESC
    `).all();
    res.setHeader('Content-Disposition', 'attachment; filename="orders-export.json"');
    res.setHeader('Content-Type', 'application/json');
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Import orders from JSON — deduplicates by matchcraft_order_id, updates last_seen_at
router.post('/import', (req, res) => {
  const orders = Array.isArray(req.body) ? req.body : null;
  if (!orders) return res.status(400).json({ error: 'Body must be a JSON array of orders' });

  const stmt = db.prepare(`
    INSERT INTO orders (matchcraft_order_id, name, account_id, account_name,
      business_vertical, first_activation_date, first_imported_at, last_seen_at)
    VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP), CURRENT_TIMESTAMP)
    ON CONFLICT(matchcraft_order_id) DO UPDATE SET
      name = COALESCE(excluded.name, name),
      account_id = COALESCE(excluded.account_id, account_id),
      account_name = COALESCE(excluded.account_name, account_name),
      business_vertical = COALESCE(excluded.business_vertical, business_vertical),
      first_activation_date = COALESCE(excluded.first_activation_date, first_activation_date),
      last_seen_at = CURRENT_TIMESTAMP
  `);

  let inserted = 0, updated = 0;
  const tx = db.transaction(() => {
    for (const o of orders) {
      const id = String(o.matchcraft_order_id || o.id || '').trim();
      if (!id) continue;
      const exists = db.prepare('SELECT 1 FROM orders WHERE matchcraft_order_id = ?').get(id);
      stmt.run(id, o.name || null, o.account_id || null, o.account_name || null,
        o.business_vertical || null, o.first_activation_date || null, o.first_imported_at || null);
      if (exists) updated++; else inserted++;
    }
  });

  try {
    tx();
    res.json({ ok: true, inserted, updated, total: inserted + updated });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Debug: fetch a single account from ROAR and return the raw result so you can
// see what fields are available (including the market/organization field name).
router.post('/roar-debug', async (req, res) => {
  const { accountId } = req.body || {};
  if (!accountId) return res.status(400).json({ error: 'accountId required' });
  const settings = db.prepare('SELECT * FROM settings WHERE id = 1').get();
  if (!settings?.roar_client_id) return res.status(400).json({ error: 'ROAR credentials not configured' });
  const creds = { clientId: settings.roar_client_id, user: settings.roar_user, password: settings.roar_password, env: settings.roar_env || 'production' };
  try {
    const data = await roarRequest({
      operations: [{ operator: 'getConnectAccount', operands: { account: { operator: 'READ', id: parseInt(accountId, 10), orders: [{ operator: 'READ' }] } } }]
    }, creds);
    res.json(data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Manually re-sync market names for a set of orders (same logic as auto-sync on import).
router.post('/pull-markets', async (req, res) => {
  const { orderIds } = req.body || {};
  if (!Array.isArray(orderIds) || orderIds.length === 0) {
    return res.status(400).json({ error: 'orderIds must be a non-empty array' });
  }
  const settings = db.prepare('SELECT * FROM settings WHERE id = 1').get();
  if (!settings?.roar_client_id || !settings?.roar_user || !settings?.roar_password) {
    return res.status(400).json({ error: 'ROAR API credentials not configured. Go to Settings → General to add them.' });
  }
  try {
    await pullMarketsForOrders(orderIds);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.patch('/:id/market', (req, res) => {
  const id = String(req.params.id);
  const marketId = req.body.market_id != null ? Number(req.body.market_id) || null : null;
  try {
    const r = db.prepare(`UPDATE orders SET market_id = ? WHERE matchcraft_order_id = ?`).run(marketId, id);
    if (r.changes === 0) return res.status(404).json({ error: 'Order not found' });
    res.json({ ok: true });
  } catch (e) {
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
