import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

function formatDate(s) {
  if (!s) return '—';
  const d = new Date(s.replace(' ', 'T') + (s.includes('Z') ? '' : 'Z'));
  if (isNaN(d.getTime())) return s;
  return d.toLocaleString();
}

function StatusPill({ b }) {
  if (!b.send_status) return <span className="text-gray-400 text-xs">—</span>;
  if (b.send_status === 'all_sent') {
    return <span className="pill bg-green-100 text-green-800" title={`Sent: ${b.sent_count}`}>✓ Sent</span>;
  }
  if (b.send_status === 'partial') {
    return <span className="pill bg-amber-100 text-amber-800" title={`Sent: ${b.sent_count}, Failed: ${b.failed_count}`}>⚠ Partial</span>;
  }
  if (b.send_status === 'failed') {
    return <span className="pill bg-red-100 text-red-800" title={`Failed: ${b.failed_count}`}>✗ Failed</span>;
  }
  return <span className="text-gray-400 text-xs">—</span>;
}

export default function HomePage() {
  const [imports, setImports] = useState(null);
  const [error, setError] = useState('');
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [clearing, setClearing] = useState(false);

  function load() {
    setError('');
    fetch('/api/imports')
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then(setImports)
      .catch(e => setError(e.message));
  }

  useEffect(load, []);

  async function clearAll() {
    setClearing(true);
    try {
      const res = await fetch('/api/imports', { method: 'DELETE' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setConfirmingClear(false);
      load();
    } catch (e) {
      alert('Failed: ' + e.message);
    } finally {
      setClearing(false);
    }
  }

  return (
    <div className="max-w-7xl mx-auto px-6 py-8">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Imports</h1>
        <div className="flex gap-2">
          {imports && imports.length > 0 && (
            <button className="btn-danger" onClick={() => setConfirmingClear(true)}>
              Clear all imports
            </button>
          )}
          <Link to="/settings/extension" className="btn-secondary">Get the extension</Link>
        </div>
      </div>

      <div className="card p-4 mb-6 bg-brand-50 border-brand-100 flex items-start justify-between gap-4">
        <p className="text-sm text-gray-700">
          <strong>How to use:</strong> open Matchcraft Superadmin, apply your Tag filter and run the search,
          then click the <em>Advance New Order</em> Chrome extension and press <em>Scrape this page → Send to App</em>.
          Each scrape creates a new import batch below.
        </p>
      </div>

      {error && (
        <div className="card p-4 mb-4 bg-red-50 border-red-200 text-red-800 text-sm">
          Failed to load imports: {error}
        </div>
      )}

      {!imports && !error && <div className="text-gray-500 text-sm">Loading…</div>}

      {imports && imports.length === 0 && (
        <div className="card p-8 text-center text-gray-500">
          No imports yet. Use the Chrome extension to push your first batch.
        </div>
      )}

      {imports && imports.length > 0 && (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wide">
              <tr>
                <th className="text-left px-4 py-3">Import #</th>
                <th className="text-left px-4 py-3">Scraped at</th>
                <th className="text-left px-4 py-3">Imported at</th>
                <th className="text-right px-4 py-3">Orders</th>
                <th className="text-left px-4 py-3">Send status</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {imports.map(b => (
                <tr key={b.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-mono text-xs text-gray-700">#{b.id}</td>
                  <td className="px-4 py-3 text-gray-700">{formatDate(b.scraped_at)}</td>
                  <td className="px-4 py-3 text-gray-700">{formatDate(b.imported_at)}</td>
                  <td className="px-4 py-3 text-right font-medium">{b.order_count}</td>
                  <td className="px-4 py-3"><StatusPill b={b} /></td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    {b.order_count > 0 && (
                      <a
                        href={`/api/imports/${b.id}/export.csv`}
                        download
                        className="text-gray-600 hover:text-brand-700 hover:underline text-sm mr-4"
                        title="Download this batch as CSV"
                      >
                        CSV
                      </a>
                    )}
                    <Link to={`/imports/${b.id}`} className="text-brand-700 hover:underline text-sm">
                      View →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {confirmingClear && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => !clearing && setConfirmingClear(false)}>
          <div className="card max-w-md w-full p-6 bg-white" onClick={e => e.stopPropagation()}>
            <h2 className="text-lg font-bold mb-2">Clear all imports?</h2>
            <p className="text-sm text-gray-700 mb-2">
              This will permanently delete all import batches and orders.
            </p>
            <p className="text-sm text-gray-700 mb-4">
              <strong>Sent Emails history is preserved</strong> — only the imports list and the orders table are wiped.
            </p>
            <div className="flex justify-end gap-2">
              <button className="btn-secondary" disabled={clearing} onClick={() => setConfirmingClear(false)}>Cancel</button>
              <button className="btn-danger" disabled={clearing} onClick={clearAll}>
                {clearing ? 'Clearing…' : 'Clear everything'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
