const express = require('express');
const router = express.Router();
const db = require('../db');

const MASK = '••••••••';

function loadRow() {
  return db.prepare('SELECT * FROM settings WHERE id = 1').get();
}

router.get('/', (req, res) => {
  const row = loadRow();
  res.json({
    apps_script_url: row.apps_script_url || '',
    apps_script_secret: row.apps_script_secret ? MASK : '',
    apps_script_secret_set: !!row.apps_script_secret,
    updated_at: row.updated_at,
  });
});

router.put('/', (req, res) => {
  try {
    const { apps_script_url, apps_script_secret } = req.body || {};
    const current = loadRow();

    const nextAppsScriptUrl = apps_script_url === undefined
      ? current.apps_script_url
      : (apps_script_url === '' ? null : apps_script_url.trim());
    const nextAppsScriptSecret = apps_script_secret === undefined || apps_script_secret === MASK
      ? current.apps_script_secret
      : (apps_script_secret === '' ? null : apps_script_secret.trim());

    db.prepare(`
      UPDATE settings
      SET apps_script_url = ?, apps_script_secret = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = 1
    `).run(nextAppsScriptUrl, nextAppsScriptSecret);

    res.json({ ok: true });
  } catch (e) {
    console.error('PUT /api/settings error:', e);
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
