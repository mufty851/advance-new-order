const https = require('https');
const db = require('./db');

function roarRequest(body, creds) {
  const isProd = (creds.env || 'production') === 'production';
  const host = isProd ? 'roar.advertiserreports.com' : 'aws-sandbox.advertiserreports.com';
  const port = isProd ? 443 : 9801;
  const payload = JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: host, port, path: '/rip/roar/request', method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
          'RoarAuthClientId': creds.clientId,
          'RoarAuthUser': creds.user,
          'RoarAuthPassword': creds.password,
        },
      },
      res => {
        let data = '';
        res.on('data', c => { data += c; });
        res.on('end', () => {
          try { resolve(JSON.parse(data)); }
          catch (e) { reject(new Error('Invalid JSON from ROAR: ' + data.slice(0, 200))); }
        });
      }
    );
    req.on('error', reject);
    req.setTimeout(15000, () => { req.destroy(new Error('ROAR request timed out')); });
    req.write(payload);
    req.end();
  });
}

// Market name is always at order.managementHierarchy.path
function extractMarketName(order) {
  return order?.managementHierarchy?.path?.trim() || null;
}

const findOrCreateMarket = db.transaction((name) => {
  const existing = db.prepare('SELECT id FROM markets WHERE name = ?').get(name);
  if (existing) return existing.id;
  const r = db.prepare(
    `INSERT INTO markets (name, recipient_email, subject_line) VALUES (?, '', '') ON CONFLICT(name) DO NOTHING`
  ).run(name);
  if (r.changes > 0) return r.lastInsertRowid;
  return db.prepare('SELECT id FROM markets WHERE name = ?').get(name).id;
});

/**
 * For each order in orderIds, fetch its account from ROAR and populate market_id.
 * Groups by account_id so we make one API call per unique account.
 * Safe to call fire-and-forget — errors are logged, never thrown.
 */
async function pullMarketsForOrders(orderIds) {
  if (!Array.isArray(orderIds) || orderIds.length === 0) return;

  const settings = db.prepare('SELECT * FROM settings WHERE id = 1').get();
  if (!settings?.roar_client_id || !settings?.roar_user || !settings?.roar_password) return;

  const creds = {
    clientId: settings.roar_client_id,
    user: settings.roar_user,
    password: settings.roar_password,
    env: settings.roar_env || 'production',
  };

  const placeholders = orderIds.map(() => '?').join(',');
  const orders = db.prepare(
    `SELECT matchcraft_order_id, account_id FROM orders WHERE matchcraft_order_id IN (${placeholders})`
  ).all(...orderIds);

  // Group by account_id
  const byAccount = {};
  for (const o of orders) {
    if (!o.account_id) continue;
    if (!byAccount[o.account_id]) byAccount[o.account_id] = [];
    byAccount[o.account_id].push(o.matchcraft_order_id);
  }

  for (const [accountId, orderIdsForAccount] of Object.entries(byAccount)) {
    try {
      const data = await roarRequest({
        operations: [{
          operator: 'getConnectAccount',
          operands: {
            account: {
              operator: 'READ',
              id: parseInt(accountId, 10),
              orders: [{ operator: 'READ' }],
            },
          },
        }],
      }, creds);

      if (data.error) throw new Error(data.error);
      if (data.diagnostics?.some(d => d.type === 'error')) throw new Error(data.diagnostics[0].message);
      const op = data.operations?.[0];
      if (op?.diagnostics?.some(d => d.type === 'error')) throw new Error(op.diagnostics[0].message);

      const roarOrders = op?.result?.orders || [];

      for (const localOrderId of orderIdsForAccount) {
        const roarOrder = roarOrders.find(ro => String(ro.id) === String(localOrderId));
        if (!roarOrder) continue;

        const marketName = extractMarketName(roarOrder);
        if (!marketName) continue;

        const marketId = findOrCreateMarket(marketName);
        db.prepare('UPDATE orders SET market_id = ? WHERE matchcraft_order_id = ?').run(marketId, localOrderId);
      }
    } catch (e) {
      console.error(`[marketSync] account ${accountId}:`, e.message);
    }
  }
}

module.exports = { pullMarketsForOrders, roarRequest, extractMarketName };
