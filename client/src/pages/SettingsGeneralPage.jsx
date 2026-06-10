import { useCallback, useEffect, useRef, useState } from 'react';

export default function SettingsGeneralPage() {
  const [loaded, setLoaded] = useState(null);
  const importFileRef = useRef(null);
  const [confirmClearImports, setConfirmClearImports] = useState(false);
  const [clearingImports, setClearingImports] = useState(false);
  const [clearImportsMsg, setClearImportsMsg] = useState('');
  const [importResult, setImportResult] = useState(null);
  const [importing, setImporting] = useState(false);
  const [exportingOrders, setExportingOrders] = useState(false);
  const [appsScriptUrl, setAppsScriptUrl] = useState('');
  const [appsScriptSecret, setAppsScriptSecret] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [showSetup, setShowSetup] = useState(false);
  const [scriptText, setScriptText] = useState('');
  const [scriptLoading, setScriptLoading] = useState(false);
  const [testEmail, setTestEmail] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);

  useEffect(() => {
    fetch('/api/settings')
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then(s => {
        setAppsScriptUrl(s.apps_script_url || '');
        setAppsScriptSecret(s.apps_script_secret || '');
        setLoaded(s);
      })
      .catch(e => setMessage(`Load failed: ${e.message}`));
  }, []);

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    try {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apps_script_url: appsScriptUrl,
          apps_script_secret: appsScriptSecret,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const refreshed = await fetch('/api/settings').then(r => r.json());
      setAppsScriptSecret(refreshed.apps_script_secret || '');
      setLoaded(refreshed);
      setMessage('Saved.');
    } catch (e) {
      setMessage(`Save failed: ${e.message}`);
    } finally {
      setSaving(false);
    }
  }

  async function generateSecret() {
    const res = await fetch('/api/apps-script/generate-secret', { method: 'POST' });
    const json = await res.json();
    setAppsScriptSecret(json.secret);
    setMessage('Generated. Click Save to persist, then copy the script below.');
  }

  async function loadScript() {
    setScriptLoading(true);
    try {
      const res = await fetch('/api/apps-script/script');
      const text = await res.text();
      setScriptText(text);
      setShowSetup(true);
    } finally {
      setScriptLoading(false);
    }
  }

  async function copyScript() {
    try {
      await navigator.clipboard.writeText(scriptText);
      setMessage('Script copied to clipboard.');
    } catch {
      setMessage('Copy failed — select and copy manually.');
    }
  }

  async function testConnection() {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch('/api/apps-script/test-connection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipient: testEmail.trim() }),
      });
      const json = await res.json();
      setTestResult(json.ok ? { ok: true, msg: 'Sent! Check the inbox.' } : { ok: false, msg: json.error });
    } catch (e) {
      setTestResult({ ok: false, msg: e.message });
    } finally {
      setTesting(false);
    }
  }

  const clearAllImports = useCallback(async () => {
    setClearingImports(true);
    try {
      const res = await fetch('/api/imports', { method: 'DELETE' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setConfirmClearImports(false);
      setClearImportsMsg('All import entries removed. Orders are preserved.');
    } catch (e) {
      alert('Failed: ' + e.message);
    } finally {
      setClearingImports(false);
    }
  }, []);

  if (!loaded) return <div className="text-gray-500 text-sm">Loading…</div>;

  return (
    <div className="max-w-3xl">
      <div className="card p-4 mb-6 bg-amber-50 border-amber-200">
        <strong className="text-amber-900">Phase 3 update:</strong>{' '}
        <span className="text-sm text-amber-900">
          The Apps Script needs a small update to support file attachments for client emails.
          Open <em>Show setup steps + script</em> below, copy the new script, and redeploy via{' '}
          <strong>Deploy → New deployment</strong> (not Manage deployments). Paste the new URL above, save.
        </span>
      </div>

      <form onSubmit={save} className="space-y-6">
        <div className="card p-5">
          <div className="flex items-center justify-between mb-1">
            <h2 className="font-semibold">Google Apps Script</h2>
            <button type="button" className="text-xs text-brand-700 hover:underline" onClick={loadScript}>
              {scriptLoading ? 'Loading…' : 'Show setup steps + script'}
            </button>
          </div>
          <p className="text-xs text-gray-500 mb-3">
            One-time setup: deploy a tiny Apps Script web app under your Google account. The app will POST to it for each
            email to send. The script is gated by a shared secret, so even though the deployment is "Anyone with link", random
            visitors who guess the URL can't send mail.
          </p>

          <label className="label">Web App URL</label>
          <input
            className="input mb-3"
            type="text"
            placeholder="https://script.google.com/macros/s/.../exec"
            value={appsScriptUrl}
            onChange={e => setAppsScriptUrl(e.target.value)}
          />
          <label className="label">Shared secret</label>
          <div className="flex gap-2">
            <input
              className="input font-mono"
              type="text"
              placeholder="(blank — click Generate)"
              value={appsScriptSecret}
              onChange={e => setAppsScriptSecret(e.target.value)}
            />
            <button type="button" className="btn-secondary whitespace-nowrap" onClick={generateSecret}>
              Generate
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button className="btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
          {message && <span className="text-sm text-gray-700">{message}</span>}
        </div>
      </form>

      {showSetup && (
        <div className="card p-5 mt-6">
          <h2 className="font-semibold mb-3">Apps Script setup steps</h2>
          <ol className="list-decimal pl-5 space-y-2 text-sm text-gray-700 mb-4">
            <li>Open <a href="https://script.google.com" target="_blank" rel="noreferrer" className="text-brand-700 hover:underline">script.google.com</a> → New project.</li>
            <li>Replace the contents of <span className="font-mono text-xs">Code.gs</span> with the script below (copy button below). It already includes your saved secret.</li>
            <li>Click <strong>Deploy → New deployment</strong>. Type: <strong>Web app</strong>. Execute as: <strong>Me</strong>. Who has access: <strong>Anyone</strong>. Approve the OAuth scope when prompted.</li>
            <li>Copy the deployment URL → paste into the <strong>Web App URL</strong> field above → click Save.</li>
            <li>Test connection below to confirm a real email arrives.</li>
          </ol>

          <div className="flex items-center justify-between mb-2">
            <label className="label mb-0">Script (paste into Code.gs)</label>
            <button type="button" className="btn-secondary text-xs py-1" onClick={copyScript}>Copy</button>
          </div>
          <pre className="font-mono text-xs bg-gray-50 border border-gray-200 rounded p-3 overflow-x-auto whitespace-pre">{scriptText}</pre>

          <p className="text-xs text-gray-500 mt-3">
            Quotas: Workspace Gmail allows 1500 sends/day. Free Gmail allows 100/day.
          </p>
        </div>
      )}

      <div className="card p-5 mt-6">
        <h2 className="font-semibold mb-1">Order data — import / export</h2>
        <p className="text-xs text-gray-500 mb-4">
          Back up all orders to a JSON file, or restore from a previous export.
          Importing is safe: duplicate orders (matched by Order ID) are never created — only <em>last imported</em> time is updated.
        </p>
        <div className="flex flex-wrap gap-3 items-center">
          <button
            type="button"
            className="btn-secondary"
            disabled={exportingOrders}
            onClick={async () => {
              setExportingOrders(true);
              try {
                const res = await fetch('/api/orders/export');
                const blob = await res.blob();
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'orders-export.json';
                a.click();
                URL.revokeObjectURL(url);
              } finally {
                setExportingOrders(false);
              }
            }}
          >
            {exportingOrders ? 'Exporting…' : 'Export all orders'}
          </button>

          <button
            type="button"
            className="btn-secondary"
            onClick={() => { setImportResult(null); importFileRef.current?.click(); }}
          >
            Import orders from JSON
          </button>
          <input
            ref={importFileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={async e => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              setImporting(true);
              setImportResult(null);
              try {
                const text = await file.text();
                const data = JSON.parse(text);
                const res = await fetch('/api/orders/import', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(data),
                });
                const json = await res.json();
                if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
                setImportResult({ ok: true, msg: `Done — ${json.inserted} new, ${json.updated} updated (${json.total} total).` });
              } catch (err) {
                setImportResult({ ok: false, msg: err.message });
              } finally {
                setImporting(false);
              }
            }}
          />
          {importing && <span className="text-sm text-gray-500">Importing…</span>}
        </div>
        {importResult && (
          <div className={`mt-3 text-sm ${importResult.ok ? 'text-green-700' : 'text-red-700'}`}>
            {importResult.ok ? '✓ ' : '✗ '}{importResult.msg}
          </div>
        )}
      </div>

      <div className="card p-5 mt-6">
        <h2 className="font-semibold mb-1">Import entries</h2>
        <p className="text-xs text-gray-500 mb-4">
          Remove all import batch records from the Imports list. <strong>Orders are not deleted</strong> — they remain in All Orders and the Email Log.
        </p>
        <button
          type="button"
          className="btn-danger"
          onClick={() => { setClearImportsMsg(''); setConfirmClearImports(true); }}
        >
          Clear all import entries
        </button>
        {clearImportsMsg && (
          <div className="mt-3 text-sm text-green-700">✓ {clearImportsMsg}</div>
        )}
      </div>

      <div className="card p-5 mt-6">
        <h2 className="font-semibold mb-2">Test connection</h2>
        <p className="text-xs text-gray-500 mb-3">
          Sends a tiny test email through your Apps Script web app. Use this after saving the URL + secret.
        </p>
        <div className="flex gap-2">
          <input
            className="input"
            type="email"
            placeholder="your-email@vendasta.com"
            value={testEmail}
            onChange={e => setTestEmail(e.target.value)}
          />
          <button type="button" className="btn-primary whitespace-nowrap" disabled={testing || !testEmail} onClick={testConnection}>
            {testing ? 'Sending…' : 'Send test'}
          </button>
        </div>
        {testResult && (
          <div className={`mt-3 text-sm ${testResult.ok ? 'text-green-700' : 'text-red-700'}`}>
            {testResult.ok ? '✓ ' : '✗ '}{testResult.msg}
          </div>
        )}
      </div>
      {confirmClearImports && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => !clearingImports && setConfirmClearImports(false)}>
          <div className="card max-w-md w-full p-6 bg-white" onClick={e => e.stopPropagation()}>
            <h2 className="text-lg font-bold mb-2">Clear all import entries?</h2>
            <p className="text-sm text-gray-700 mb-1">This removes all import batch records from the Imports list.</p>
            <p className="text-sm text-gray-700 mb-4">
              <strong>Orders are not deleted</strong> — they remain in All Orders and the Email Log.
            </p>
            <div className="flex justify-end gap-2">
              <button className="btn-secondary" disabled={clearingImports} onClick={() => setConfirmClearImports(false)}>Cancel</button>
              <button className="btn-danger" disabled={clearingImports} onClick={clearAllImports}>
                {clearingImports ? 'Clearing…' : 'Clear all imports'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
