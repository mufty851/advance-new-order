const express = require('express');
const db = require('../db');

const ISO_FAD = `
  CASE WHEN length(o.first_activation_date) = 10
  THEN substr(o.first_activation_date, 7, 4) || '-' ||
       substr(o.first_activation_date, 1, 2) || '-' ||
       substr(o.first_activation_date, 4, 2)
  ELSE NULL END
`;

const STATUS_SELECT = `
  (SELECT status FROM sends s
   WHERE s.matchcraft_order_id = o.matchcraft_order_id AND s.kind = 'fulfillment'
   ORDER BY s.id DESC LIMIT 1) AS fulfillment_status,
  (SELECT MAX(sent_at) FROM sends s
   WHERE s.matchcraft_order_id = o.matchcraft_order_id AND s.kind = 'fulfillment' AND s.status = 'sent') AS fulfillment_sent_at,
  (SELECT status FROM sends s
   WHERE s.matchcraft_order_id = o.matchcraft_order_id AND s.kind = 'client'
   ORDER BY s.id DESC LIMIT 1) AS client_status,
  (SELECT MAX(sent_at) FROM sends s
   WHERE s.matchcraft_order_id = o.matchcraft_order_id AND s.kind = 'client' AND s.status = 'sent') AS client_sent_at
`;

function applyFilters(req, where, params) {
  if (req.query.vertical) {
    where.push('o.business_vertical = ?');
    params.push(String(req.query.vertical));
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
  if (req.query.search) {
    where.push(`(
      o.matchcraft_order_id LIKE ? OR
      o.name LIKE ? OR
      o.account_name LIKE ?
    )`);
    const like = `%${String(req.query.search)}%`;
    params.push(like, like, like);
  }
}

// /api/fulfilled — orders with at least one successful fulfillment send
const fulfilled = express.Router();
fulfilled.get('/', (req, res) => {
  const where = [
    `EXISTS (SELECT 1 FROM sends s WHERE s.matchcraft_order_id = o.matchcraft_order_id AND s.kind = 'fulfillment' AND s.status = 'sent')`,
  ];
  const params = [];
  applyFilters(req, where, params);

  // Optional sub-filter: ?clientStatus=unsent|sent|failed
  const cs = (req.query.clientStatus || '').toString();
  if (cs === 'unsent') {
    where.push(`NOT EXISTS (SELECT 1 FROM sends s WHERE s.matchcraft_order_id = o.matchcraft_order_id AND s.kind = 'client' AND s.status = 'sent')`);
  } else if (cs === 'sent') {
    where.push(`EXISTS (SELECT 1 FROM sends s WHERE s.matchcraft_order_id = o.matchcraft_order_id AND s.kind = 'client' AND s.status = 'sent')`);
  } else if (cs === 'failed') {
    // latest client send is 'failed'
    where.push(`(
      SELECT status FROM sends s
      WHERE s.matchcraft_order_id = o.matchcraft_order_id AND s.kind = 'client'
      ORDER BY s.id DESC LIMIT 1
    ) = 'failed'`);
  }

  const sql = `
    SELECT o.matchcraft_order_id, o.name, o.account_id, o.account_name,
           o.business_vertical, o.first_activation_date,
           i.imported_at,
           ${STATUS_SELECT}
    FROM orders o
    LEFT JOIN imports i ON i.id = o.last_import_id
    WHERE ${where.join(' AND ')}
    ORDER BY o.account_name ASC, o.name ASC
    LIMIT 1000
  `;

  try {
    const rows = db.prepare(sql).all(...params);
    res.json(rows);
  } catch (e) {
    console.error('GET /api/fulfilled error:', e);
    res.status(500).json({ error: e.message });
  }
});

// /api/sent-to-client — orders with at least one successful client send
const sentToClient = express.Router();
sentToClient.get('/', (req, res) => {
  const where = [
    `EXISTS (SELECT 1 FROM sends s WHERE s.matchcraft_order_id = o.matchcraft_order_id AND s.kind = 'client' AND s.status = 'sent')`,
  ];
  const params = [];
  applyFilters(req, where, params);

  const sql = `
    SELECT o.matchcraft_order_id, o.name, o.account_id, o.account_name,
           o.business_vertical, o.first_activation_date,
           i.imported_at,
           ${STATUS_SELECT}
    FROM orders o
    LEFT JOIN imports i ON i.id = o.last_import_id
    WHERE ${where.join(' AND ')}
    ORDER BY o.account_name ASC, o.name ASC
    LIMIT 1000
  `;

  try {
    const rows = db.prepare(sql).all(...params);
    res.json(rows);
  } catch (e) {
    console.error('GET /api/sent-to-client error:', e);
    res.status(500).json({ error: e.message });
  }
});

module.exports = { fulfilled, sentToClient };
