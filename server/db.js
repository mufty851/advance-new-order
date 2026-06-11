const Database = require('better-sqlite3');
const path = require('path');

const dataDir = process.env.DATA_DIR || path.join(__dirname, '..');
const db = new Database(path.join(dataDir, 'advance.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    import_token TEXT,
    apps_script_url TEXT,
    apps_script_secret TEXT,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);
db.prepare('INSERT OR IGNORE INTO settings (id) VALUES (1)').run();

db.exec(`
  CREATE TABLE IF NOT EXISTS imports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_url TEXT,
    scraped_at DATETIME,
    imported_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    order_count INTEGER NOT NULL,
    orphan_count INTEGER DEFAULT 0,
    send_status TEXT,
    last_sent_at DATETIME,
    sent_count INTEGER DEFAULT 0,
    failed_count INTEGER DEFAULT 0
  );
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS orders (
    matchcraft_order_id TEXT PRIMARY KEY,
    name TEXT,
    account_id TEXT,
    account_name TEXT,
    business_vertical TEXT,
    first_activation_date TEXT,
    last_import_id INTEGER REFERENCES imports(id),
    first_imported_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    last_seen_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    fulfillment_status TEXT,
    fulfillment_sent_at DATETIME,
    client_status TEXT,
    client_sent_at DATETIME,
    archived_at DATETIME
  );
`);

// Junction table: tracks which orders appeared in each import scrape.
// This decouples "which import contained this order" from the current
// last_import_id pointer, so Import Detail always shows its original orders
// even after those orders get re-imported into a later batch.
db.exec(`
  CREATE TABLE IF NOT EXISTS import_orders (
    import_id INTEGER NOT NULL REFERENCES imports(id) ON DELETE CASCADE,
    matchcraft_order_id TEXT NOT NULL REFERENCES orders(matchcraft_order_id) ON DELETE CASCADE,
    PRIMARY KEY (import_id, matchcraft_order_id)
  );
`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_import_orders_import ON import_orders(import_id)`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_import_orders_order ON import_orders(matchcraft_order_id)`);

db.exec(`
  CREATE TABLE IF NOT EXISTS templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    recipients_json TEXT NOT NULL,
    is_default INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

// Sends table — fully self-contained audit log. Snapshots order + template details
// at send time so rows survive `Clear all imports` (which wipes imports + orders).
db.exec(`
  CREATE TABLE IF NOT EXISTS sends (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    matchcraft_order_id TEXT NOT NULL,
    order_name TEXT,
    account_id TEXT,
    account_name TEXT,
    business_vertical TEXT,
    first_activation_date TEXT,
    template_id INTEGER,
    template_name TEXT,
    recipients TEXT,
    subject TEXT,
    body TEXT,
    status TEXT NOT NULL,
    apps_script_response TEXT,
    sent_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    source_import_id INTEGER,
    kind TEXT DEFAULT 'fulfillment',
    attachment_name TEXT,
    attachment_size INTEGER,
    attachment_mime TEXT,
    vertical_used TEXT
  );
`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_sends_order_id ON sends(matchcraft_order_id)`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_sends_source_import ON sends(source_import_id)`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_sends_status ON sends(status)`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_sends_kind ON sends(kind)`);

db.exec(`
  CREATE TABLE IF NOT EXISTS markets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    recipient_email TEXT NOT NULL,
    subject_line TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

// Migrations: additive ALTER TABLE for installs that predate any later columns.
function ensureColumn(table, col, type) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some(c => c.name === col)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`);
  }
}
try {
  ensureColumn('orders', 'account_id', 'TEXT');
  ensureColumn('orders', 'account_name', 'TEXT');
  ensureColumn('orders', 'business_vertical', 'TEXT');
  ensureColumn('orders', 'first_activation_date', 'TEXT');
  ensureColumn('orders', 'first_imported_at', 'DATETIME');
  ensureColumn('orders', 'fulfillment_status', 'TEXT');
  ensureColumn('orders', 'fulfillment_sent_at', 'DATETIME');
  ensureColumn('orders', 'client_status', 'TEXT');
  ensureColumn('orders', 'client_sent_at', 'DATETIME');
  ensureColumn('orders', 'archived_at', 'DATETIME');
  ensureColumn('imports', 'orphan_count', 'INTEGER DEFAULT 0');
  ensureColumn('imports', 'send_status', 'TEXT');
  ensureColumn('imports', 'last_sent_at', 'DATETIME');
  ensureColumn('imports', 'sent_count', 'INTEGER DEFAULT 0');
  ensureColumn('imports', 'failed_count', 'INTEGER DEFAULT 0');
  ensureColumn('imports', 'client_send_status', 'TEXT');
  ensureColumn('imports', 'client_sent_count', 'INTEGER DEFAULT 0');
  ensureColumn('imports', 'client_failed_count', 'INTEGER DEFAULT 0');
  ensureColumn('templates', 'is_default', 'INTEGER DEFAULT 0');
  ensureColumn('templates', 'kind', "TEXT DEFAULT 'fulfillment'");
  ensureColumn('templates', 'vertical_routing_json', 'TEXT');
  ensureColumn('sends', 'kind', "TEXT DEFAULT 'fulfillment'");
  ensureColumn('sends', 'attachment_name', 'TEXT');
  ensureColumn('sends', 'attachment_size', 'INTEGER');
  ensureColumn('sends', 'attachment_mime', 'TEXT');
  ensureColumn('sends', 'vertical_used', 'TEXT');
  ensureColumn('orders', 'market_id', 'INTEGER REFERENCES markets(id) ON DELETE SET NULL');
  ensureColumn('templates', 'market_id', 'INTEGER REFERENCES markets(id) ON DELETE SET NULL');
  ensureColumn('settings', 'roar_client_id', 'TEXT');
  ensureColumn('settings', 'roar_user', 'TEXT');
  ensureColumn('settings', 'roar_password', 'TEXT');
  ensureColumn('settings', 'roar_env', "TEXT DEFAULT 'production'");
} catch (e) {
  console.error('schema migration warning (non-fatal):', e.message);
}

// Seed default templates on first run only (when there are no templates at all).
try {
  const count = db.prepare('SELECT COUNT(*) c FROM templates').get().c;
  if (count === 0) {
    // ── Fulfillment ─────────────────────────────────────────────────────────
    const fSubject = 'New order to fulfill — {{orderId}} {{orderName}}';
    const fBody = [
      'Hi team,',
      '',
      'Please pick up the following order for fulfillment:',
      '',
      '  Order ID:    {{orderId}}',
      '  Order name:  {{orderName}}',
      '  Account:     {{accountName}} (#{{accountId}})',
      '  Vertical:    {{businessVertical}}',
      '  Activated:   {{firstProvisionDate}}',
      '',
      'Thanks.',
    ].join('\n');
    db.prepare(`
      INSERT INTO templates (name, kind, subject, body, recipients_json, is_default)
      VALUES (?, 'fulfillment', ?, ?, ?, 1)
    `).run('Fulfillment', fSubject, fBody, JSON.stringify([]));

    // ── Client recommendation (4 default buckets) ───────────────────────────
    const cSubject = '{{businessVertical}} | {{orderName}} | {{orderId}} | Optimization Suggestions';
    const cBody = [
      'Hi,',
      '',
      'Please find attached the optimization recommendations for {{orderName}} (Order ID: {{orderId}}).',
      '',
      '  Account:    {{accountName}}',
      '  Vertical:   {{businessVertical}}',
      '  Activated:  {{firstProvisionDate}}',
      '',
      'Let us know if you have any questions.',
      '',
      'Thanks.',
    ].join('\n');
    const clientRouting = {
      'Advance Regional':   { subject: cSubject, recipients: ['mmunir@vendasta.com'],  matches: [] },
      'Advance Travel':     { subject: cSubject, recipients: ['mufty.851@gmail.com'],  matches: [] },
      'Advance Education':  { subject: cSubject, recipients: ['mmunir@vendasta.com'],  matches: [] },
      'Advance Healthcare': { subject: cSubject, recipients: ['mmunir@vendasta.com'],  matches: [] },
    };
    db.prepare(`
      INSERT INTO templates (name, kind, subject, body, recipients_json, vertical_routing_json, is_default)
      VALUES (?, 'client', ?, ?, '[]', ?, 1)
    `).run('Client Recommendation', cSubject, cBody, JSON.stringify(clientRouting));

    console.log('Seeded default Fulfillment template + Client Recommendation template (4 buckets, matches empty — fill in via Settings → Templates).');
  }
} catch (e) {
  console.error('default template seed warning (non-fatal):', e.message);
}

// Seed Apps Script settings from environment variables if the DB row is empty.
// This lets you persist the URL + secret across fresh DB files by setting
// APPS_SCRIPT_URL and APPS_SCRIPT_SECRET in docker-compose.yml (or a .env file).
try {
  const envUrl    = process.env.APPS_SCRIPT_URL    || '';
  const envSecret = process.env.APPS_SCRIPT_SECRET || '';
  if (envUrl || envSecret) {
    const row = db.prepare('SELECT apps_script_url, apps_script_secret FROM settings WHERE id = 1').get();
    const needsUrl    = envUrl    && !row.apps_script_url;
    const needsSecret = envSecret && !row.apps_script_secret;
    if (needsUrl || needsSecret) {
      db.prepare(`
        UPDATE settings SET
          apps_script_url    = COALESCE(CASE WHEN ? != '' AND apps_script_url IS NULL    THEN ? ELSE apps_script_url    END, apps_script_url),
          apps_script_secret = COALESCE(CASE WHEN ? != '' AND apps_script_secret IS NULL THEN ? ELSE apps_script_secret END, apps_script_secret),
          updated_at = CURRENT_TIMESTAMP
        WHERE id = 1
      `).run(envUrl, envUrl, envSecret, envSecret);
      console.log('Apps Script settings seeded from environment variables.');
    }
  }
} catch (e) {
  console.error('env-var settings seed warning (non-fatal):', e.message);
}

module.exports = db;
