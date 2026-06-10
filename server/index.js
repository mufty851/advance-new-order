const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const app = express();
app.use(cors());
app.use(express.json({ limit: '25mb' }));  // accommodates base64-encoded attachments up to ~15MB raw

app.use('/api/settings', require('./routes/settings'));
app.use('/api/imports', require('./routes/imports'));
app.use('/api/orders', require('./routes/orders'));
app.use('/api/templates', require('./routes/templates'));
app.use('/api/markets', require('./routes/markets'));
app.use('/api/sends', require('./routes/sends'));
app.use('/api/apps-script', require('./routes/appsscript'));
app.use('/api/extension', require('./routes/extension'));

const { fulfilled, sentToClient } = require('./routes/fulfilled');
app.use('/api/fulfilled', fulfilled);
app.use('/api/sent-to-client', sentToClient);

app.get('/api/health', (req, res) => res.json({ ok: true }));

const clientDistPath = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath));
  app.get('*', (req, res) => {
    res.sendFile(path.join(clientDistPath, 'index.html'));
  });
}

const PORT = process.env.SERVER_PORT || 3001;
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
