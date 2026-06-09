import { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import FilterBar, { filtersToQuery } from '../components/FilterBar';

function formatDate(s) {
  if (!s) return '—';
  const d = new Date(s.replace(' ', 'T') + (s.includes('Z') ? '' : 'Z'));
  if (isNaN(d.getTime())) return s;
  return d.toLocaleString();
}

function StatusBadge({ label, status, onClick, active }) {
  const colorMap = {
    sent: 'bg-green-50 text-green-700 border-green-200 hover:border-green-400',
    failed: 'bg-red-50 text-red-700 border-red-200 hover:border-red-400',
    not_sent: 'bg-white text-gray-500 border-gray-200 hover:border-gray-400',
    client_sent: 'bg-brand-50 text-brand-700 border-brand-200 hover:border-brand-400',
  };
  const activeMap = {
    sent: 'bg-green-700 text-white border-green-700',
    failed: 'bg-red-700 text-white border-red-700',
    not_sent: 'bg-gray-900 text-white border-gray-900',
    client_sent: 'bg-brand-600 text-white border-brand-600',
  };
  const base = 'inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full border cursor-default';
  if (!status) return <span className={`${base} bg-white text-gray-300 border-gray-100`}>—</span>;
  const key = label === 'Client' && status === 'sent' ? 'client_sent' : status;
  return (
    <button
      onClick={onClick}
      className={`inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full border transition-colors ${active ? activeMap[key] || activeMap['not_sent'] : colorMap[key] || colorMap['not_sent']}`}
    >
      {status === 'sent' ? 'Sent' : status === 'failed' ? 'Failed' : 'Pending'}
    </button>
  );
}

const STATUS_FILTERS = [
  { label: 'All', fulfillmentStatus: '', clientStatus: '' },
  { label: 'Fulfillment pending', fulfillmentStatus: 'not_sent', clientStatus: '' },
  { label: 'Fulfillment sent', fulfillmentStatus: 'sent', clientStatus: '' },
  { label: 'Client pending', fulfillmentStatus: '', clientStatus: 'not_sent' },
  { label: 'Client sent', fulfillmentStatus: '', clientStatus: 'client_sent_alias' },
];

export default function OrdersPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [orders, setOrders] = useState(null);
  const [search, setSearch] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [filters, setFilters] = useState({});
  const [error, setError] = useState('');

  // Status filter pills — read initial value from URL params
  const [fulfillmentStatus, setFulfillmentStatus] = useState(searchParams.get('fulfillmentStatus') || '');
  const [clientStatus, setClientStatus] = useState(searchParams.get('clientStatus') || '');

  const load = useCallback(() => {
    const params = new URLSearchParams(filtersToQuery(filters));
    if (submittedSearch) params.set('search', submittedSearch);
    if (fulfillmentStatus) params.set('fulfillmentStatus', fulfillmentStatus);
    if (clientStatus) params.set('clientStatus', clientStatus);
    const url = '/api/orders' + (params.toString() ? `?${params}` : '');
    setOrders(null);
    setError('');
    fetch(url)
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then(setOrders)
      .catch(e => setError(e.message));
  }, [filters, submittedSearch, fulfillmentStatus, clientStatus]);

  useEffect(load, [load]);

  function onSubmitSearch(e) {
    e.preventDefault();
    setSubmittedSearch(search.trim());
  }

  function setStatusFilter(fs, cs) {
    setFulfillmentStatus(fs);
    setClientStatus(cs);
  }

  // Determine active quick-filter pill
  const activePill =
    !fulfillmentStatus && !clientStatus ? 'All' :
    fulfillmentStatus === 'not_sent' ? 'Fulfillment pending' :
    fulfillmentStatus === 'sent' ? 'Fulfillment sent' :
    clientStatus === 'not_sent' ? 'Client pending' :
    clientStatus === 'sent' ? 'Client sent' : '';

  return (
    <div className="max-w-7xl mx-auto px-6 py-8">
      <div className="flex items-center justify-between mb-4 gap-4 flex-wrap">
        <h1 className="text-2xl font-bold text-gray-900 whitespace-nowrap">All Orders</h1>
        <form onSubmit={onSubmitSearch} className="flex gap-2 flex-1 max-w-lg">
          <input
            className="input"
            placeholder="Search order ID, name, account, vertical…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          <button className="btn-primary" type="submit">Search</button>
          {submittedSearch && (
            <button type="button" className="btn-secondary" onClick={() => { setSearch(''); setSubmittedSearch(''); }}>
              Clear
            </button>
          )}
        </form>
      </div>

      {/* Quick status filter pills */}
      <div className="flex flex-wrap gap-2 mb-4">
        {[
          { label: 'All', fs: '', cs: '' },
          { label: 'Fulfillment pending', fs: 'not_sent', cs: '' },
          { label: 'Fulfillment sent', fs: 'sent', cs: '' },
          { label: 'Client pending', fs: '', cs: 'not_sent' },
          { label: 'Client sent', fs: '', cs: 'sent' },
        ].map(p => (
          <button
            key={p.label}
            onClick={() => setStatusFilter(p.fs, p.cs)}
            className={`text-xs font-medium px-3 py-1.5 rounded-full border transition-colors ${
              activePill === p.label
                ? 'bg-brand-600 text-white border-brand-600'
                : 'bg-white text-gray-600 border-gray-200 hover:border-brand-300 hover:text-brand-700'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      <FilterBar value={filters} onApply={setFilters} />

      {error && (
        <div className="card p-4 mb-4 bg-red-50 border-red-200 text-red-800 text-sm">
          Failed to load orders: {error}
        </div>
      )}

      {!orders && !error && <div className="text-gray-500 text-sm">Loading…</div>}

      {orders && (
        <>
          <div className="text-xs text-gray-500 mb-3">
            {orders.length} order{orders.length === 1 ? '' : 's'}{orders.length === 1000 ? ' (showing first 1,000)' : ''}
          </div>

          <div className="card overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-brand-100 text-brand-700 text-xs font-semibold uppercase tracking-wide">
                <tr>
                  <th className="text-left px-3 py-3">Order ID</th>
                  <th className="text-left px-3 py-3">Order Name</th>
                  <th className="text-left px-3 py-3">Account</th>
                  <th className="text-left px-3 py-3">Vertical</th>
                  <th className="text-left px-3 py-3">First Activation</th>
                  <th className="text-left px-3 py-3">First Imported</th>
                  <th className="text-left px-3 py-3">Fulfillment</th>
                  <th className="text-left px-3 py-3">Client</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-100">
                {orders.length === 0 && (
                  <tr>
                    <td colSpan={8} className="text-center text-gray-400 py-10 text-sm">
                      No orders found.
                    </td>
                  </tr>
                )}
                {orders.map(o => (
                  <tr key={o.matchcraft_order_id} className="bg-white hover:bg-brand-50">
                    <td className="px-3 py-3 font-mono text-xs text-gray-600 whitespace-nowrap">{o.matchcraft_order_id}</td>
                    <td className="px-3 py-3 font-medium text-gray-900">{o.name || '—'}</td>
                    <td className="px-3 py-3 text-gray-700">
                      <div>{o.account_name || '—'}</div>
                      {o.account_id && <div className="text-xs text-gray-400 font-mono">#{o.account_id}</div>}
                    </td>
                    <td className="px-3 py-3">
                      {o.business_vertical ? (
                        <span className="inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full bg-brand-100 text-brand-700">
                          {o.business_vertical}
                        </span>
                      ) : <span className="text-gray-400">—</span>}
                    </td>
                    <td className="px-3 py-3 text-gray-600 text-xs whitespace-nowrap">{o.first_activation_date || '—'}</td>
                    <td className="px-3 py-3 text-gray-600 text-xs whitespace-nowrap">{formatDate(o.first_imported_at || o.imported_at)}</td>
                    <td className="px-3 py-3">
                      <StatusBadge
                        label="Fulfillment"
                        status={o.fulfillment_status || 'not_sent'}
                        active={false}
                      />
                      {o.fulfillment_sent_at && (
                        <div className="text-xs text-gray-400 mt-0.5">{formatDate(o.fulfillment_sent_at)}</div>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <StatusBadge
                        label="Client"
                        status={o.client_status || 'not_sent'}
                        active={false}
                      />
                      {o.client_sent_at && (
                        <div className="text-xs text-gray-400 mt-0.5">{formatDate(o.client_sent_at)}</div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
