const express = require('express');
const router = express.Router();
const db = require('../db');
const { sendOne } = require('../emailService');

// Random 32-char secret using a-z A-Z 0-9. Cryptographically random.
router.post('/generate-secret', (req, res) => {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const buf = require('crypto').randomBytes(32);
  let out = '';
  for (let i = 0; i < 32; i++) out += alphabet[buf[i] % alphabet.length];
  res.json({ secret: out });
});

// POST { recipient } — sends a one-off "Test connection" email to verify URL+secret work.
router.post('/test-connection', async (req, res) => {
  const cfg = db.prepare('SELECT apps_script_url, apps_script_secret FROM settings WHERE id = 1').get();
  if (!cfg.apps_script_url || !cfg.apps_script_secret) {
    return res.status(400).json({ ok: false, error: 'Save Apps Script URL + secret first.' });
  }

  const recipient = req.body && req.body.recipient ? String(req.body.recipient).trim() : '';
  if (!recipient) {
    return res.status(400).json({ ok: false, error: 'Recipient email required.' });
  }

  try {
    const r = await sendOne({
      url: cfg.apps_script_url,
      secret: cfg.apps_script_secret,
      recipients: [recipient],
      subject: 'Advance New Order — Test connection',
      body:
        'If you received this email, your Apps Script web app is correctly wired up.\n\n' +
        'You can now use the Send to Fulfillment button on Import Detail pages.',
    });
    if (r.ok) return res.json({ ok: true });
    return res.status(502).json({ ok: false, error: r.error || 'Apps Script returned ok=false' });
  } catch (e) {
    return res.status(500).json({ ok: false, error: e.message });
  }
});

// Returns the script source for the current settings, with the secret pre-substituted so
// the user can copy-paste straight into script.google.com without further edits.
router.get('/script', (req, res) => {
  const cfg = db.prepare('SELECT apps_script_secret FROM settings WHERE id = 1').get();
  const secret = cfg.apps_script_secret || 'PASTE_THE_SAME_SECRET_HERE';
  const script = `// advance-new-order-system — Apps Script web app (Phase 3: attachments)
// Deploy: Deploy → New deployment → Web app → Execute as: Me, Who has access: Anyone
// Then paste the resulting URL into the app's Settings page along with the SAME SECRET below.

const SECRET = ${JSON.stringify(secret)};

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    if (body.secret !== SECRET) {
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: 'unauthorized' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var opts = {
      to: (body.recipients || []).join(','),
      subject: body.subject,
      body: body.body,
    };
    if (body.attachment && body.attachment.base64 && body.attachment.name) {
      opts.attachments = [Utilities.newBlob(
        Utilities.base64Decode(body.attachment.base64),
        body.attachment.mime || 'application/octet-stream',
        body.attachment.name
      )];
    }
    MailApp.sendEmail(opts);
    return ContentService
      .createTextOutput(JSON.stringify({ ok: true }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
`;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.send(script);
});

module.exports = router;
