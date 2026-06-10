import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import TemplateEditor from '../components/TemplateEditor';

export default function TemplatesPage() {
  const navigate = useNavigate();
  const [templates, setTemplates] = useState(null);
  const [markets, setMarkets] = useState([]);
  const [importResult, setImportResult] = useState(null);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null); // null | 'new-fulfillment' | 'new-client' | template
  const [busy, setBusy] = useState(false);

  function load() {
    setError('');
    fetch('/api/templates')
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then(setTemplates)
      .catch(e => setError(e.message));
  }
  useEffect(() => {
    load();
    fetch('/api/markets').then(r => r.ok ? r.json() : []).then(setMarkets).catch(() => {});
  }, []);

  async function makeDefault(id) {
    setBusy(true);
    try { await fetch(`/api/templates/${id}/default`, { method: 'POST' }); load(); }
    finally { setBusy(false); }
  }

  async function deleteTemplate(t) {
    if (!confirm(`Delete template "${t.name}"? This cannot be undone.`)) return;
    setBusy(true);
    try { await fetch(`/api/templates/${t.id}`, { method: 'DELETE' }); setEditing(null); load(); }
    finally { setBusy(false); }
  }

  async function handleImportFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    setImportResult(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const templates = parsed.templates || (Array.isArray(parsed) ? parsed : null);
      if (!templates) throw new Error('Invalid file: expected { templates: [...] }');
      const res = await fetch('/api/templates/import.json', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ templates, mode: 'merge' }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Import failed');
      setImportResult({ ok: true, inserted: json.inserted, skipped: json.skipped });
      load();
    } catch (err) {
      setImportResult({ ok: false, error: err.message });
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  }

  if (editing) {
    let initial = null;
    if (editing === 'new-fulfillment') initial = { kind: 'fulfillment' };
    else if (editing === 'new-client') initial = { kind: 'client' };
    else initial = editing;

    return (
      <div>
        <button onClick={() => setEditing(null)} className="text-brand-700 hover:underline text-sm mb-2">
          ← Back to templates
        </button>
        <h1 className="text-2xl font-bold mb-6">
          {initial.id ? `Edit: ${initial.name}` : (initial.kind === 'client' ? 'New client template' : 'New fulfillment template')}
        </h1>
        <TemplateEditor
          initial={initial.id ? initial : { kind: initial.kind }}
          onCancel={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }}
          onDelete={initial.id ? deleteTemplate : null}
        />
      </div>
    );
  }

  const fulfillment = (templates || []).filter(t => t.kind === 'fulfillment' || !t.kind);
  const client = (templates || []).filter(t => t.kind === 'client');
  const marketMap = Object.fromEntries(markets.map(m => [m.id, m]));

  function renderFulfillmentTable(rows) {
    if (rows.length === 0) {
      return <div className="card p-6 text-center text-gray-500 text-sm">No fulfillment templates yet.</div>;
    }
    return (
      <div className="card overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wide">
            <tr>
              <th className="text-left px-4 py-3">Name</th>
              <th className="text-left px-4 py-3">Subject</th>
              <th className="text-left px-4 py-3">Recipients</th>
              <th className="text-left px-4 py-3">Default?</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map(t => (
              <tr key={t.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 font-medium text-gray-900">{t.name}</td>
                <td className="px-4 py-3 text-gray-700 text-xs font-mono">{t.subject}</td>
                <td className="px-4 py-3 text-gray-700 text-xs">
                  {t.recipients.length === 0 ? <span className="text-amber-700">⚠ none set</span> : `${t.recipients.length} address${t.recipients.length === 1 ? '' : 'es'}`}
                </td>
                <td className="px-4 py-3">
                  {t.is_default ? (
                    <span className="pill bg-green-100 text-green-800">✓ Default</span>
                  ) : (
                    <button className="text-brand-700 hover:underline text-xs" disabled={busy} onClick={() => makeDefault(t.id)}>
                      Set as default
                    </button>
                  )}
                </td>
                <td className="px-4 py-3 text-right">
                  <button className="text-brand-700 hover:underline text-sm" onClick={() => setEditing(t)}>Edit →</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  function renderClientTable(rows) {
    if (rows.length === 0) {
      return (
        <div className="card p-6 text-center text-gray-500 text-sm">
          No client templates yet. Create them from <button className="text-brand-700 underline" onClick={() => navigate('/settings/markets')}>Settings → Markets</button>.
        </div>
      );
    }
    return (
      <div className="card overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wide">
            <tr>
              <th className="text-left px-4 py-3">Name</th>
              <th className="text-left px-4 py-3">Market</th>
              <th className="text-left px-4 py-3">Recipient</th>
              <th className="text-left px-4 py-3">Subject</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map(t => {
              const market = t.market_id ? marketMap[t.market_id] : null;
              const isMarketLinked = !!t.market_id;
              return (
                <tr key={t.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium text-gray-900">{t.name}</td>
                  <td className="px-4 py-3 text-xs">
                    {market
                      ? <span className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 bg-brand-50 border border-brand-200 rounded-full px-2 py-0.5">{market.name}</span>
                      : <span className="text-gray-400">—</span>}
                  </td>
                  <td className="px-4 py-3 text-gray-600 font-mono text-xs">
                    {market ? market.recipient_email : (t.recipients[0] || <span className="text-amber-700">⚠ none</span>)}
                  </td>
                  <td className="px-4 py-3 text-gray-600 text-xs max-w-xs truncate" title={market?.subject_line || t.subject}>
                    {market ? market.subject_line : t.subject}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {isMarketLinked ? (
                      <button
                        className="text-brand-700 hover:underline text-sm"
                        onClick={() => navigate('/settings/markets')}
                      >
                        Edit in Markets →
                      </button>
                    ) : (
                      <button className="text-brand-700 hover:underline text-sm" onClick={() => setEditing(t)}>Edit →</button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-start justify-between mb-4 gap-4 flex-wrap">
        <div className="card p-4 flex-1 bg-brand-50 border-brand-100 text-sm text-gray-700">
          <strong>Fulfillment templates</strong> have a fixed recipient list.{' '}
          <strong>Client templates</strong> route per vertical with different recipients per bucket.
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <a
            href="/api/templates/export.json"
            download
            className="btn-secondary text-sm inline-flex items-center gap-1.5"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" />
            </svg>
            Export JSON
          </a>
          <button
            className="btn-secondary text-sm inline-flex items-center gap-1.5"
            onClick={() => fileInputRef.current?.click()}
            disabled={importing}
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
            </svg>
            {importing ? 'Importing…' : 'Import JSON'}
          </button>
          <input ref={fileInputRef} type="file" accept=".json" className="hidden" onChange={handleImportFile} />
        </div>
      </div>

      {importResult && (
        <div className={`card p-3 mb-4 text-sm ${importResult.ok ? 'bg-green-50 border-green-200 text-green-800' : 'bg-red-50 border-red-200 text-red-800'}`}>
          {importResult.ok
            ? `Imported ${importResult.inserted} template${importResult.inserted === 1 ? '' : 's'}. ${importResult.skipped > 0 ? `${importResult.skipped} skipped (already exist).` : ''}`
            : `Import failed: ${importResult.error}`}
          <button className="ml-3 underline text-xs" onClick={() => setImportResult(null)}>Dismiss</button>
        </div>
      )}

      {error && <div className="card p-4 mb-4 bg-red-50 border-red-200 text-red-800 text-sm">{error}</div>}

      {!templates && !error && <div className="text-gray-500 text-sm">Loading…</div>}

      {templates && (
        <>
          <div className="flex items-center justify-between mb-2">
            <h2 className="font-semibold">Fulfillment</h2>
            <button className="btn-secondary text-sm" onClick={() => setEditing('new-fulfillment')}>+ New fulfillment template</button>
          </div>
          {renderFulfillmentTable(fulfillment)}

          <div className="flex items-center justify-between mb-2 mt-8">
            <div>
              <h2 className="font-semibold">Client</h2>
              <p className="text-xs text-gray-500 mt-0.5">Manage client templates from <button className="text-brand-700 underline" onClick={() => navigate('/settings/markets')}>Settings → Markets</button></p>
            </div>
          </div>
          {renderClientTable(client)}
        </>
      )}
    </div>
  );
}
