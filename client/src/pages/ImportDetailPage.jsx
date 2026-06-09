import { useEffect, useState, useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import SendModal from '../components/SendModal';

function formatDate(s) {
  if (!s) return '—';
  const d = new Date(s.replace(' ', 'T') + (s.includes('Z') ? '' : 'Z'));
  if (isNaN(d.getTime())) return s;
  return d.toLocaleString();
}

function FulfillmentPill({ status }) {
  if (!status) return <span className="text-gray-400 text-xs">Not sent</span>;
  if (status === 'sent') return <span className="inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full bg-green-50 text-green-700 border border-green-200">Sent</span>;
  if (status === 'failed') return <span className="inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">Failed</span>;
  return <span className="text-gray-400 text-xs">{status}</span>;
}

function ClientPill({ status }) {
  if (!status) return <span className="text-gray-400 text-xs">Not sent</span>;
  if (status === 'sent') return <span className="inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-200">Sent</span>;
  if (status === 'failed') return <span className="inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">Failed</span>;
  return <span className="text-gray-400 text-xs">{status}</span>;
}

const FILTER_OPTIONS = [
  { value: 'all', label: 'All orders' },
  { value: 'fulfillment_not_sent', label: 'Not sent to fulfillment' },
  { value: 'fulfillment_sent', label: 'Sent to fulfillment' },
  { value: 'fulfillment_failed', label: 'Fulfillment failed' },
  { value: 'client_not_sent', label: 'Not sent to client' },
  { value: 'client_sent', label: 'Sent to client' },
  { value: 'client_failed', label: 'Client failed' },
];

function applyFilter(orders, filter) {
  switch (filter) {
    case 'fulfillment_not_sent': return orders.filter(o => !o.fulfillment_status);
    case 'fulfillment_sent':     return orders.filter(o => o.fulfillment_status === 'sent');
    case 'fulfillment_failed':   return orders.filter(o => o.fulfillment_status === 'failed');
    case 'client_not_sent':      return orders.filter(o => !o.client_status);
    case 'client_sent':          return orders.filter(o => o.client_status === 'sent');
    case 'client_failed':        return orders.filter(o => o.client_status === 'failed');
    default:                     return orders;
  }
}

export default function ImportDetailPage() {
  const { id } = useParams();
  const [batch, setBatch] = useState(null);
  const [error, setError] = useState('');
  const [templates, setTemplates] = useState([]);

  // Selection state
  const [selected, setSelected] = useState(new Set());

  // Filter / search
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');

  // Send modal
  const [sendModal, setSendModal] = useState(null); // null | { orderIds, count, kind }

  function load() {
    setError('');
    fetch(`/api/imports/${id}`)
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then(data => {
        setBatch(data);
        setSelected(new Set());
      })
      .catch(e => setError(e.message));
  }

  useEffect(() => {
    load();
    fetch('/api/templates').then(r => r.ok ? r.json() : []).then(setTemplates).catch(() => setTemplates([]));
  }, [id]);

  // Derived: filtered + searched orders
  const filteredOrders = useMemo(() => {
    if (!batch) return [];
    let rows = applyFilter(batch.orders, filter);
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      rows = rows.filter(o =>
        (o.matchcraft_order_id || '').toLowerCase().includes(q) ||
        (o.name || '').toLowerCase().includes(q) ||
        (o.account_name || '').toLowerCase().includes(q) ||
        (o.business_vertical || '').toLowerCase().includes(q)
      );
    }
    return rows;
  }, [batch, filter, search]);

  // Status counts for the summary bar
  const stats = useMemo(() => {
    if (!batch) return {};
    const orders = batch.orders;
    return {
      total: orders.length,
      fulfillmentSent: orders.filter(o => o.fulfillment_status === 'sent').length,
      fulfillmentFailed: orders.filter(o => o.fulfillment_status === 'failed').length,
      fulfillmentNotSent: orders.filter(o => !o.fulfillment_status).length,
      clientSent: orders.filter(o => o.client_status === 'sent').length,
      clientFailed: orders.filter(o => o.client_status === 'failed').length,
      clientNotSent: orders.filter(o => !o.client_status).length,
    };
  }, [batch]);

  const allVisibleSelected = filteredOrders.length > 0 && filteredOrders.every(o => selected.has(o.matchcraft_order_id));
  const someSelected = selected.size > 0;

  function toggleAll() {
    if (allVisibleSelected) {
      const next = new Set(selected);
      filteredOrders.forEach(o => next.delete(o.matchcraft_order_id));
      setSelected(next);
    } else {
      const next = new Set(selected);
      filteredOrders.forEach(o => next.add(o.matchcraft_order_id));
      setSelected(next);
    }
  }

  function toggleOne(orderId) {
    const next = new Set(selected);
    if (next.has(orderId)) next.delete(orderId);
    else next.add(orderId);
    setSelected(next);
  }

  const fulfillmentTemplates = templates.filter(t => !t.kind || t.kind === 'fulfillment');
  const clientTemplates = templates.filter(t => t.kind === 'client');

  function openSendModal(kind) {
    if (!someSelected) return;
    const ids = Array.from(selected);
    setSendModal({ orderIds: ids, count: ids.length, kind });
  }

  return (
    <div className="max-w-7xl mx-auto px-6 py-8">
      <Link to="/" className="text-brand-700 hover:underline text-sm">← Back to imports</Link>

      <div className="flex items-center justify-between mt-2 mb-4 gap-4">
        <h1 className="text-2xl font-bold text-gray-900">Import #{id}</h1>
        {batch && batch.orders.length > 0 && (
          <a href={`/api/imports/${id}/export.csv`} className="btn-secondary whitespace-nowrap" download>
            Download CSV
          </a>
        )}
      </div>

      {error && (
        <div className="card p-4 mb-4 bg-red-50 border-red-200 text-red-800 text-sm">{error}</div>
      )}

      {!batch && !error && <div className="text-gray-500 text-sm">Loading…</div>}

      {batch && (
        <>
          {/* Meta row */}
          <div className="card p-4 mb-4 grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
            <div>
              <div className="label">Scraped at</div>
              <div className="text-gray-700">{formatDate(batch.scraped_at)}</div>
            </div>
            <div>
              <div className="label">Imported at</div>
              <div className="text-gray-700">{formatDate(batch.imported_at)}</div>
            </div>
            <div>
              <div className="label">Orders</div>
              <div className="text-gray-700 font-medium">{batch.order_count}</div>
            </div>
            <div>
              <div className="label">Orphans</div>
              <div className="text-gray-700">{batch.orphan_count ?? 0}</div>
            </div>
          </div>

          {/* Status summary pills — clickable to filter */}
          <div className="flex flex-wrap gap-2 mb-4">
            <button
              onClick={() => setFilter('all')}
              className={`inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full border transition-colors ${filter === 'all' ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-600 border-gray-200 hover:border-gray-400'}`}
            >
              All · {stats.total}
            </button>
            <button
              onClick={() => setFilter('fulfillment_not_sent')}
              className={`inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full border transition-colors ${filter === 'fulfillment_not_sent' ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-500 border-gray-200 hover:border-gray-400'}`}
            >
              Fulfillment pending · {stats.fulfillmentNotSent}
            </button>
            <button
              onClick={() => setFilter('fulfillment_sent')}
              className={`inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full border transition-colors ${filter === 'fulfillment_sent' ? 'bg-green-700 text-white border-green-700' : 'bg-green-50 text-green-700 border-green-200 hover:border-green-400'}`}
            >
              Fulfillment sent · {stats.fulfillmentSent}
            </button>
            {stats.fulfillmentFailed > 0 && (
              <button
                onClick={() => setFilter('fulfillment_failed')}
                className={`inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full border transition-colors ${filter === 'fulfillment_failed' ? 'bg-red-700 text-white border-red-700' : 'bg-red-50 text-red-700 border-red-200 hover:border-red-400'}`}
              >
                Fulfillment failed · {stats.fulfillmentFailed}
              </button>
            )}
            <button
              onClick={() => setFilter('client_not_sent')}
              className={`inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full border transition-colors ${filter === 'client_not_sent' ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-500 border-gray-200 hover:border-gray-400'}`}
            >
              Client pending · {stats.clientNotSent}
            </button>
            <button
              onClick={() => setFilter('client_sent')}
              className={`inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full border transition-colors ${filter === 'client_sent' ? 'bg-brand-600 text-white border-brand-600' : 'bg-brand-50 text-brand-700 border-brand-200 hover:border-brand-400'}`}
            >
              Client sent · {stats.clientSent}
            </button>
            {stats.clientFailed > 0 && (
              <button
                onClick={() => setFilter('client_failed')}
                className={`inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full border transition-colors ${filter === 'client_failed' ? 'bg-red-700 text-white border-red-700' : 'bg-red-50 text-red-700 border-red-200 hover:border-red-400'}`}
              >
                Client failed · {stats.clientFailed}
              </button>
            )}
          </div>

          {/* Search + action bar */}
          <div className="flex flex-wrap gap-2 items-center mb-3">
            <input
              type="text"
              className="input max-w-xs"
              placeholder="Search orders…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            <span className="text-xs text-gray-500 ml-1">
              {filteredOrders.length} order{filteredOrders.length === 1 ? '' : 's'} shown
              {someSelected && ` · ${selected.size} selected`}
            </span>
            <div className="ml-auto flex gap-2">
              {someSelected && (
                <button className="btn-secondary text-xs py-1.5" onClick={() => setSelected(new Set())}>
                  Clear selection
                </button>
              )}
              <button
                className="btn-secondary whitespace-nowrap"
                disabled={!someSelected || fulfillmentTemplates.length === 0}
                title={!someSelected ? 'Select orders to send' : fulfillmentTemplates.length === 0 ? 'No fulfillment template configured' : ''}
                onClick={() => openSendModal('fulfillment')}
              >
                Send {someSelected ? selected.size : 0} to Fulfillment
              </button>
              <button
                className="btn-primary whitespace-nowrap"
                disabled={!someSelected || clientTemplates.length === 0}
                title={!someSelected ? 'Select orders to send' : clientTemplates.length === 0 ? 'No client template configured' : ''}
                onClick={() => openSendModal('client')}
              >
                Send {someSelected ? selected.size : 0} to Client
              </button>
            </div>
          </div>

          {/* Orders table */}
          <div className="card overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-brand-100 text-brand-700 text-xs font-semibold uppercase tracking-wide">
                <tr>
                  <th className="px-3 py-3 w-8">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleAll}
                      className="rounded border-brand-300 text-brand-600 focus:ring-brand-400"
                    />
                  </th>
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
                {filteredOrders.length === 0 && (
                  <tr>
                    <td colSpan={9} className="text-center text-gray-400 py-10 text-sm">
                      No orders match the current filter.
                    </td>
                  </tr>
                )}
                {filteredOrders.map(o => {
                  const fs = o.fulfillment_status, cs = o.client_status;
                  const rowBg = selected.has(o.matchcraft_order_id)
                    ? 'bg-brand-100'
                    : o.archived_at ? 'bg-gray-50 opacity-60'
                    : (fs === 'failed' || cs === 'failed') ? 'bg-red-50'
                    : (fs === 'sent' && cs === 'sent') ? 'bg-green-50'
                    : fs === 'sent' ? 'bg-brand-50'
                    : cs === 'sent' ? 'bg-purple-50'
                    : 'bg-white';
                  const leftBar = o.archived_at ? 'border-l-4 border-gray-300'
                    : (fs === 'failed' || cs === 'failed') ? 'border-l-4 border-red-400'
                    : (fs === 'sent' && cs === 'sent') ? 'border-l-4 border-green-400'
                    : fs === 'sent' ? 'border-l-4 border-brand-400'
                    : cs === 'sent' ? 'border-l-4 border-purple-300'
                    : 'border-l-4 border-transparent';
                  return (
                  <tr
                    key={o.matchcraft_order_id}
                    className={`cursor-pointer ${rowBg} ${leftBar} transition-colors`}
                    onClick={() => toggleOne(o.matchcraft_order_id)}
                  >
                    <td className="px-3 py-3" onClick={e => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={selected.has(o.matchcraft_order_id)}
                        onChange={() => toggleOne(o.matchcraft_order_id)}
                        className="rounded border-brand-300 text-brand-600 focus:ring-brand-400"
                      />
                    </td>
                    <td className="px-3 py-3 font-mono text-xs text-gray-600 whitespace-nowrap">{o.matchcraft_order_id}</td>
                    <td className="px-3 py-3 font-medium text-gray-900">{o.name || '—'}</td>
                    <td className="px-3 py-3 text-gray-700">
                      <div>{o.account_name || '—'}</div>
                      {o.account_id && <div className="text-xs text-gray-400 font-mono">#{o.account_id}</div>}
                    </td>
                    <td className="px-3 py-3 text-gray-700">
                      {o.business_vertical ? (
                        <span className="inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full bg-brand-100 text-brand-700">
                          {o.business_vertical}
                        </span>
                      ) : '—'}
                    </td>
                    <td className="px-3 py-3 text-gray-600 text-xs whitespace-nowrap">{o.first_activation_date || '—'}</td>
                    <td className="px-3 py-3 text-gray-600 text-xs whitespace-nowrap">{formatDate(o.first_imported_at)}</td>
                    <td className="px-3 py-3">
                      <div><FulfillmentPill status={o.fulfillment_status} /></div>
                      {o.fulfillment_sent_at && (
                        <div className="text-xs text-gray-400 mt-0.5">{formatDate(o.fulfillment_sent_at)}</div>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <div><ClientPill status={o.client_status} /></div>
                      {o.client_sent_at && (
                        <div className="text-xs text-gray-400 mt-0.5">{formatDate(o.client_sent_at)}</div>
                      )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {sendModal && (
        <SendModal
          importId={parseInt(id, 10)}
          orderCount={sendModal.count}
          orderIds={sendModal.orderIds}
          sendKind={sendModal.kind}
          templates={sendModal.kind === 'fulfillment' ? fulfillmentTemplates : clientTemplates}
          onClose={() => setSendModal(null)}
          onComplete={() => { setSendModal(null); load(); }}
        />
      )}
    </div>
  );
}
