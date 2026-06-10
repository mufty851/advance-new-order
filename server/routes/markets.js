const express = require('express');
const router = express.Router();
const db = require('../db');

function rowToApi(r) {
  return {
    id: r.id,
    name: r.name,
    recipient_email: r.recipient_email,
    subject_line: r.subject_line,
    template_id: r.template_id || null,
    template_name: r.template_name || null,
    created_at: r.created_at,
    updated_at: r.updated_at,
  };
}

// GET /api/markets — list all markets with their linked template (if any)
router.get('/', (req, res) => {
  const rows = db.prepare(`
    SELECT m.*, t.id AS template_id, t.name AS template_name
    FROM markets m
    LEFT JOIN templates t ON t.market_id = m.id AND t.kind = 'client'
    ORDER BY m.name ASC
  `).all();
  res.json(rows.map(rowToApi));
});

// GET /api/markets/:id
router.get('/:id', (req, res) => {
  const row = db.prepare(`
    SELECT m.*, t.id AS template_id, t.name AS template_name
    FROM markets m
    LEFT JOIN templates t ON t.market_id = m.id AND t.kind = 'client'
    WHERE m.id = ?
  `).get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Market not found' });
  res.json(rowToApi(row));
});

// POST /api/markets — create
router.post('/', (req, res) => {
  const { name, recipient_email, subject_line } = req.body;
  if (!name || !recipient_email || !subject_line) {
    return res.status(400).json({ error: 'name, recipient_email, and subject_line are required' });
  }
  try {
    const result = db.prepare(`
      INSERT INTO markets (name, recipient_email, subject_line)
      VALUES (?, ?, ?)
    `).run(name.trim(), recipient_email.trim(), subject_line.trim());
    const row = db.prepare(`
      SELECT m.*, t.id AS template_id, t.name AS template_name
      FROM markets m
      LEFT JOIN templates t ON t.market_id = m.id AND t.kind = 'client'
      WHERE m.id = ?
    `).get(result.lastInsertRowid);
    res.status(201).json(rowToApi(row));
  } catch (e) {
    if (e.message.includes('UNIQUE')) return res.status(409).json({ error: 'A market with that name already exists' });
    throw e;
  }
});

// PUT /api/markets/:id — update market fields
router.put('/:id', (req, res) => {
  const { name, recipient_email, subject_line } = req.body;
  if (!name || !recipient_email || !subject_line) {
    return res.status(400).json({ error: 'name, recipient_email, and subject_line are required' });
  }
  const existing = db.prepare('SELECT id FROM markets WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Market not found' });
  try {
    db.prepare(`
      UPDATE markets SET name = ?, recipient_email = ?, subject_line = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(name.trim(), recipient_email.trim(), subject_line.trim(), req.params.id);
    const row = db.prepare(`
      SELECT m.*, t.id AS template_id, t.name AS template_name
      FROM markets m
      LEFT JOIN templates t ON t.market_id = m.id AND t.kind = 'client'
      WHERE m.id = ?
    `).get(req.params.id);
    res.json(rowToApi(row));
  } catch (e) {
    if (e.message.includes('UNIQUE')) return res.status(409).json({ error: 'A market with that name already exists' });
    throw e;
  }
});

// DELETE /api/markets/:id
router.delete('/:id', (req, res) => {
  const existing = db.prepare('SELECT id FROM markets WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Market not found' });
  // Unlink template and orders first (market_id → null via ON DELETE SET NULL handles orders/templates)
  db.prepare('DELETE FROM markets WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

module.exports = router;
