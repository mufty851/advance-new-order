import { useEffect, useState } from 'react';
import FilterBar, { filtersToQuery } from '../components/FilterBar';
import TwoPillStatus from '../components/TwoPillStatus';

function formatDate(s) {
  if (!s) return '—';
  const d = new Date(s.replace(' ', 'T') + (s.includes('Z') ? '' : 'Z'));
  if (isNaN(d.getTime())) return s;
  return d.toLocaleString();
}

export default function SentToClientPage() {
  const [rows, setRows] = useState(null);
  const [filters, setFilters] = useState({});
  const [error, setError] = useState('');

  useEffect(() => {
    const url = '/api/sent-to-client' + (filtersToQuery(filters) ? `?${filtersToQuery(filters)}` : '');
    setRows(null);
    setError('');
    fetch(url)
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then(setRows)
      .catch(e => setError(e.message));
  }, [filters]);

  return (
    <div className="max-w-7xl mx-auto px-6 py-8">
      <h1 className="text-2xl font-bold mb-2">Sent to Client</h1>
      <p className="text-sm text-gray-600 mb-6">
        Orders that have been successfully sent to the client (recommendation email delivered).
        Read-only view — see <em>Sent</em> tab for full per-email audit detail.
      </p>

      <FilterBar value={filters} onApply={setFilters} />

      {error && <div className="card p-4 mb-4 bg-red-50 border-red-200 text-red-800 text-sm">{error}</div>}
      {!rows && !error && <div className="text-gray-500 text-sm">Loading…</div>}

      {rows && (
        <>
          <div className="text-xs text-gray-500 mb-3">
            {rows.length} order{rows.length === 1 ? '' : 's'}{rows.length === 1000 ? ' (showing first 1000)' : ''}
          </div>

          {rows.length === 0 ? (
            <div className="card p-8 text-center text-gray-500">No orders sent to client yet.</div>
          ) : (
            <div className="card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wide">
                    <tr>
                      <th className="text-left px-4 py-3">Order ID</th>
                      <th className="text-left px-4 py-3">Order name</th>
                      <th className="text-left px-4 py-3">Account</th>
                      <th className="text-left px-4 py-3">Vertical</th>
                      <th className="text-left px-4 py-3 whitespace-nowrap">Sent to client at</th>
                      <th className="text-left px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {rows.map(o => (
                      <tr key={o.matchcraft_order_id} className="hover:bg-gray-50">
                        <td className="px-4 py-3 font-mono text-xs text-gray-700">{o.matchcraft_order_id}</td>
                        <td className="px-4 py-3 text-gray-900">{o.name || <span className="text-gray-400">—</span>}</td>
                        <td className="px-4 py-3 text-gray-700 text-xs">
                          {o.account_name || <span className="text-gray-400">—</span>}
                          {o.account_id && <span className="ml-2 text-gray-400 font-mono">#{o.account_id}</span>}
                        </td>
                        <td className="px-4 py-3 text-gray-700">{o.business_vertical || <span className="text-gray-400">—</span>}</td>
                        <td className="px-4 py-3 text-gray-700 whitespace-nowrap text-xs">{formatDate(o.client_sent_at)}</td>
                        <td className="px-4 py-3">
                          <TwoPillStatus fulfillment={o.fulfillment_status} client={o.client_status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
