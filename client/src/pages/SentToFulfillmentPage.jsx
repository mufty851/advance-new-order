import { useEffect, useState } from 'react';
import FilterBar, { filtersToQuery } from '../components/FilterBar';
import TwoPillStatus from '../components/TwoPillStatus';
import ClientSendModal from '../components/ClientSendModal';

function formatDate(s) {
  if (!s) return '—';
  const d = new Date(s.replace(' ', 'T') + (s.includes('Z') ? '' : 'Z'));
  if (isNaN(d.getTime())) return s;
  return d.toLocaleString();
}

export default function SentToFulfillmentPage() {
  const [rows, setRows] = useState(null);
  const [filters, setFilters] = useState({});
  const [clientStatus, setClientStatus] = useState('');  // '' | 'unsent' | 'sent' | 'failed'
  const [error, setError] = useState('');
  const [clientTemplates, setClientTemplates] = useState([]);
  const [modalOrder, setModalOrder] = useState(null);

  function load() {
    const params = new URLSearchParams(filtersToQuery(filters));
    if (clientStatus) params.set('clientStatus', clientStatus);
    const url = '/api/fulfilled' + (params.toString() ? `?${params}` : '');
    setRows(null);
    setError('');
    fetch(url)
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then(setRows)
      .catch(e => setError(e.message));
  }

  useEffect(load, [filters, clientStatus]);

  useEffect(() => {
    fetch('/api/templates?kind=client')
      .then(r => r.ok ? r.json() : [])
      .then(setClientTemplates)
      .catch(() => setClientTemplates([]));
  }, []);

  return (
    <div className="max-w-7xl mx-auto px-6 py-8">
      <h1 className="text-2xl font-bold mb-2">Sent to Fulfillment</h1>
      <p className="text-sm text-gray-600 mb-6">
        Orders that have been successfully sent to fulfillment. From here, dispatch the client recommendation email with an attachment.
      </p>

      <FilterBar value={filters} onApply={setFilters} />

      <div className="flex items-center gap-3 mb-3 flex-wrap">
        <span className="text-sm text-gray-600">Client status:</span>
        {[
          { v: '', label: 'All' },
          { v: 'unsent', label: 'Awaiting send' },
          { v: 'sent', label: 'Sent ✓' },
          { v: 'failed', label: 'Failed ✗' },
        ].map(o => (
          <button
            key={o.v}
            className={`px-3 py-1 rounded-full text-xs font-medium border ${clientStatus === o.v ? 'bg-brand-600 text-white border-brand-600' : 'bg-white text-gray-700 border-gray-300'}`}
            onClick={() => setClientStatus(o.v)}
          >
            {o.label}
          </button>
        ))}
      </div>

      {error && <div className="card p-4 mb-4 bg-red-50 border-red-200 text-red-800 text-sm">{error}</div>}
      {!rows && !error && <div className="text-gray-500 text-sm">Loading…</div>}

      {rows && (
        <>
          <div className="text-xs text-gray-500 mb-3">
            {rows.length} order{rows.length === 1 ? '' : 's'}{rows.length === 1000 ? ' (showing first 1000)' : ''}
          </div>

          {rows.length === 0 ? (
            <div className="card p-8 text-center text-gray-500">No orders.</div>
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
                      <th className="text-left px-4 py-3 whitespace-nowrap">Fulfilled at</th>
                      <th className="text-left px-4 py-3">Send status</th>
                      <th className="px-4 py-3"></th>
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
                        <td className="px-4 py-3 text-gray-700 whitespace-nowrap text-xs">{formatDate(o.fulfillment_sent_at)}</td>
                        <td className="px-4 py-3">
                          <TwoPillStatus fulfillment={o.fulfillment_status} client={o.client_status} />
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            className="btn-primary text-xs py-1 px-3"
                            disabled={clientTemplates.length === 0}
                            title={clientTemplates.length === 0 ? 'Create a client template first' : 'Send to Client'}
                            onClick={() => setModalOrder(o)}
                          >
                            {o.client_status === 'sent' ? 'Resend' : 'Send to Client'}
                          </button>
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

      {modalOrder && (
        <ClientSendModal
          order={modalOrder}
          clientTemplates={clientTemplates}
          onClose={() => setModalOrder(null)}
          onSent={() => { load(); }}
        />
      )}
    </div>
  );
}
