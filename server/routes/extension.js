const express = require('express');
const path = require('path');
const fs = require('fs');
const archiver = require('archiver');

const router = express.Router();
const EXT_DIR = path.join(__dirname, '..', '..', 'extension');

function readVersion() {
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(EXT_DIR, 'manifest.json'), 'utf8'));
    return manifest.version || '0.0.0';
  } catch {
    return '0.0.0';
  }
}

router.get('/info', (req, res) => {
  if (!fs.existsSync(EXT_DIR)) {
    return res.status(500).json({ error: 'Extension folder is not bundled with this server.' });
  }
  const files = fs.readdirSync(EXT_DIR).filter(f => !f.startsWith('.'));
  res.json({ version: readVersion(), files });
});

router.get('/download', (req, res) => {
  if (!fs.existsSync(EXT_DIR)) {
    return res.status(500).send('Extension folder is not bundled with this server.');
  }
  const version = readVersion();
  const filename = `advance-new-order-extension-v${version}.zip`;

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

  const archive = archiver('zip', { zlib: { level: 9 } });
  archive.on('error', (err) => {
    console.error('archive error:', err);
    if (!res.headersSent) res.status(500);
    res.end();
  });
  archive.pipe(res);
  // Put files at the root of the zip (not inside an "extension/" folder) so users
  // can unzip and "Load unpacked" the resulting folder directly.
  archive.directory(EXT_DIR, false, (entry) => {
    // Skip dotfiles and the README inside the zip itself (kept as install hint, but
    // keep readable so we don't strip it — left in by default).
    if (entry.name.startsWith('.')) return false;
    return entry;
  });
  archive.finalize();
});

module.exports = router;
