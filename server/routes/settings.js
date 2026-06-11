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
    roar_client_id: row.roar_client_id || '',
    roar_user: row.roar_user || '',
    roar_password: row.roar_password ? MASK : '',
    roar_password_set: !!row.roar_password,
    roar_env: row.roar_env || 'production',
    updated_at: row.updated_at,
  });
});

router.put('/', (req, res) => {
  try {
    const { apps_script_url, apps_script_secret, roar_client_id, roar_user, roar_password, roar_env } = req.body || {};
    const current = loadRow();

    const nextAppsScriptUrl = apps_script_url === undefined
      ? current.apps_script_url
      : (apps_script_url === '' ? null : apps_script_url.trim());
    const nextAppsScriptSecret = apps_script_secret === undefined || apps_script_secret === MASK
      ? current.apps_script_secret
      : (apps_script_secret === '' ? null : apps_script_secret.trim());
    const nextRoarClientId = roar_client_id === undefined ? current.roar_client_id : (roar_client_id || null);
    const nextRoarUser = roar_user === undefined ? current.roar_user : (roar_user || null);
    const nextRoarPassword = roar_password === undefined || roar_password === MASK
      ? current.roar_password
      : (roar_password === '' ? null : roar_password);
    const nextRoarEnv = roar_env === undefined ? (current.roar_env || 'production') : (roar_env || 'production');

    db.prepare(`
      UPDATE settings
      SET apps_script_url = ?, apps_script_secret = ?,
          roar_client_id = ?, roar_user = ?, roar_password = ?, roar_env = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = 1
    `).run(nextAppsScriptUrl, nextAppsScriptSecret, nextRoarClientId, nextRoarUser, nextRoarPassword, nextRoarEnv);

    res.json({ ok: true });
  } catch (e) {
    console.error('PUT /api/settings error:', e);
    res.status(500).json({ error: e.message });
  }
});

// Reset individual tables — for testing only.
router.delete('/reset/orders', (req, res) => {
  try {
    db.exec('DELETE FROM import_orders; DELETE FROM orders; DELETE FROM imports;');
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.delete('/reset/templates', (req, res) => {
  try {
    db.exec('DELETE FROM templates;');
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.delete('/reset/sends', (req, res) => {
  try {
    db.exec('DELETE FROM sends;');
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
