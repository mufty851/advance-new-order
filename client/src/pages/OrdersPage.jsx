import { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import FilterBar, { filtersToQuery } from '../components/FilterBar';
import SendModal from '../components/SendModal';

function formatDate(s) {
  if (!s) return '—';
  const d = new Date(s.replace(' ', 'T') + (s.includes('Z') ? '' : 'Z'));
  if (isNaN(d.getTime())) return s;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatDateTime(s) {
  if (!s) return '—';
  const d = new Date(s.replace(' ', 'T') + (s.includes('Z') ? '' : 'Z'));
  if (isNaN(d.getTime())) return s;
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function rowStyle(o, isHighlighted) {
  if (o.archived_at) return { row: 'bg-gray-50 opacity-60', bar: 'border-l-4 border-gray-300' };
  const fs = o.fulfillment_status;
  const cs = o.client_status;
  if (fs === 'failed' || cs === 'failed') return { row: isHighlighted ? 'bg-red-100' : 'bg-red-50', bar: 'border-l-4 border-red-500' };
  if (fs === 'sent' && cs === 'sent') return { row: isHighlighted ? 'bg-green-100' : 'bg-green-50', bar: 'border-l-4 border-green-500' };
  if (fs === 'sent') return { row: isHighlighted ? 'bg-brand-100' : 'bg-brand-50', bar: 'border-l-4 border-brand-500' };
  if (cs === 'sent') return { row: isHighlighted ? 'bg-purple-100' : 'bg-purple-50', bar: 'border-l-4 border-purple-500' };
  return { row: isHighlighted ? 'bg-amber-50' : 'bg-white', bar: 'border-l-4 border-transparent' };
}

function StatusPill({ status, kind }) {
  if (!status || status === 'not_sent') return <span className="text-gray-400 text-xs">Pending</span>;
  if (status === 'sent') {
    const cls = kind === 'client' ? 'bg-purple-50 text-purple-700 border-purple-200' : 'bg-brand-50 text-brand-700 border-brand-200';
    return <span className={`inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full border ${cls}`}>Sent</span>;
  }
  if (status === 'failed') return <span className="inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full border bg-red-50 text-red-700 border-red-200">Failed</span>;
  return <span className="text-gray-400 text-xs">{status}</span>;
}

// Merged clickable legend + filter pills
const COLOR_FILTERS = [
  { label: 'Fulfillment sent', fs: 'sent', cs: '', bar: 'bg-brand-500', bg: 'bg-brand-50' },
  { label: 'Client sent',      fs: '',     cs: 'sent', bar: 'bg-purple-500', bg: 'bg-purple-50' },
  { label: 'Both sent',        fs: 'sent', cs: 'sent', bar: 'bg-green-500',  bg: 'bg-green-50' },
  { label: 'Failed',           fs: '',     cs: '',      bar: 'bg-red-500',    bg: 'bg-red-50',    isFailed: true },
  { label: 'Archived',         fs: '',     cs: '',      bar: 'bg-gray-300',   bg: 'bg-gray-100',  isArchived: true },
];

export default function OrdersPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const importId = searchParams.get('importId') ? parseInt(searchParams.get('importId'), 10) : null;

  const [orders, setOrders] = useState(null);
  const [importInfo, setImportInfo] = useState(null);
  const [archivedCount, setArchivedCount] = useState(0);
  const [search, setSearch] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [filters, setFilters] = useState({});
  const [error, setError] = useState('');
  const [fulfillmentStatus, setFulfillmentStatus] = useState(searchParams.get('fulfillmentStatus') || '');
  const [clientStatus, setClientStatus] = useState(searchParams.get('clientStatus') || '');
  const [showArchived, setShowArchived] = useState(false);
  const [archiving, setArchiving] = useState(null);
  const [selected, setSelected] = useState(new Set());
  const [templates, setTemplates] = useState([]);
  const [markets, setMarkets] = useState([]);
  const [sendModal, setSendModal] = useState(null);

  useEffect(() => {
    fetch('/api/templates').then(r => r.ok ? r.json() : []).then(setTemplates).catch(() => {});
    fetch('/api/markets').then(r => r.ok ? r.json() : []).then(setMarkets).catch(() => {});
  }, []);

  useEffect(() => {
    if (!importId) { setImportInfo(null); return; }
    fetch(`/api/imports/${importId}`).then(r => r.ok ? r.json() : null).then(setImportInfo).catch(() => setImportInfo(null));
  }, [importId]);

  // Keep archived count fresh whenever non-archived view reloads
  function refreshArchivedCount() {
    fetch('/api/orders?archived=true&_count=1')
      .then(r => r.ok ? r.json() : [])
      .then(rows => setArchivedCount(Array.isArray(rows) ? rows.length : 0))
      .catch(() => {});
  }

  const load = useCallback(() => {
    const params = new URLSearchParams(filtersToQuery(filters));
    if (submittedSearch) params.set('search', submittedSearch);
    if (fulfillmentStatus) params.set('fulfillmentStatus', fulfillmentStatus);
    if (clientStatus) params.set('clientStatus', clientStatus);
    if (showArchived) params.set('archived', 'true');
    if (importId) params.set('importId', importId);
    const url = '/api/orders' + (params.toString() ? `?${params}` : '');
    setOrders(null);
    setError('');
    fetch(url)
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then(rows => { setOrders(rows); setSelected(new Set()); })
      .catch(e => setError(e.message));
    if (!showArchived) refreshArchivedCount();
  }, [filters, submittedSearch, fulfillmentStatus, clientStatus, showArchived, importId]);

  useEffect(load, [load]);

  function onSubmitSearch(e) {
    e.preventDefault();
    setSubmittedSearch(search.trim());
  }

  function clearImportFilter() {
    const next = new URLSearchParams(searchParams);
    next.delete('importId');
    setSearchParams(next);
  }

  function handleColorFilter(f) {
    if (f.isArchived) { setShowArchived(a => !a); setFulfillmentStatus(''); setClientStatus(''); return; }
    if (f.isFailed) { setFulfillmentStatus('failed'); setClientStatus(''); return; }
    // If clicking the active filter — reset to All
    if (fulfillmentStatus === f.fs && clientStatus === f.cs) { setFulfillmentStatus(''); setClientStatus(''); }
    else { setFulfillmentStatus(f.fs); setClientStatus(f.cs); }
  }

  function isFilterActive(f) {
    if (f.isArchived) return showArchived;
    if (f.isFailed) return fulfillmentStatus === 'failed' || clientStatus === 'failed';
    return fulfillmentStatus === f.fs && clientStatus === f.cs && !showArchived;
  }

  const fulfillmentTemplates = templates.filter(t => (t.kind || 'fulfillment') === 'fulfillment');
  const clientTemplates = templates.filter(t => t.kind === 'client');
  const someSelected = selected.size > 0;
  const allVisibleSelected = orders && orders.length > 0 && orders.every(o => selected.has(o.matchcraft_order_id));
  const marketMap = Object.fromEntries(markets.map(m => [m.id, m]));

  function toggleSelectAll() {
    if (!orders) return;
    if (allVisibleSelected) {
      const next = new Set(selected); orders.forEach(o => next.delete(o.matchcraft_order_id)); setSelected(next);
    } else {
      const next = new Set(selected); orders.forEach(o => next.add(o.matchcraft_order_id)); setSelected(next);
    }
  }

  function toggleOne(id) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id); else next.add(id);
    setSelected(next);
  }

  async function toggleArchive(order) {
    const id = order.matchcraft_order_id;
    setArchiving(id);
    try {
      const action = order.archived_at ? 'unarchive' : 'archive';
      await fetch(`/api/orders/${encodeURIComponent(id)}/${action}`, { method: 'PATCH' });
      load();
    } catch (e) {
      alert('Failed: ' + e.message);
    } finally {
      setArchiving(null);
    }
  }

  async function assignMarket(orderId, marketId) {
    await fetch(`/api/orders/${encodeURIComponent(orderId)}/market`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ market_id: marketId || null }),
    });
    load();
  }

  // Send flow guards
  function canSendFulfillment(selectedOrders) {
    // Block if any order already sent to fulfillment
    return selectedOrders.filter(o => o.fulfillment_status === 'sent');
  }
  function canSendClient(selectedOrders) {
    // Block if any order not yet sent to fulfillment, or already sent to client
    const notFulfilled = selectedOrders.filter(o => o.fulfillment_status !== 'sent');
    const alreadySent = selectedOrders.filter(o => o.client_status === 'sent');
    return { notFulfilled, alreadySent };
  }

  function handleSendFulfillment() {
    if (!someSelected || !orders) return;
    const selectedOrders = orders.filter(o => selected.has(o.matchcraft_order_id));
    const alreadySent = canSendFulfillment(selectedOrders);
    if (alreadySent.length > 0) {
      alert(`${alreadySent.length} order${alreadySent.length > 1 ? 's have' : ' has'} already been sent to Fulfillment:\n\n${alreadySent.map(o => `• ${o.name || o.matchcraft_order_id}`).join('\n')}\n\nDeselect them to avoid duplicates.`);
      return;
    }
    setSendModal({ kind: 'fulfillment' });
  }

  function handleSendClient() {
    if (!someSelected || !orders) return;
    const selectedOrders = orders.filter(o => selected.has(o.matchcraft_order_id));
    const { notFulfilled, alreadySent } = canSendClient(selectedOrders);
    if (alreadySent.length > 0) {
      alert(`${alreadySent.length} order${alreadySent.length > 1 ? 's have' : ' has'} already been sent to the Client:\n\n${alreadySent.map(o => `• ${o.name || o.matchcraft_order_id}`).join('\n')}\n\nDeselect them or they will be skipped.`);
      return;
    }
    if (notFulfilled.length > 0) {
      alert(`${notFulfilled.length} order${notFulfilled.length > 1 ? 's have' : ' has'} not been sent to Fulfillment yet:\n\n${notFulfilled.map(o => `• ${o.name || o.matchcraft_order_id}`).join('\n')}\n\nSend to Fulfillment first, then send to Client once the recommendation file is ready.`);
      return;
    }
    // Market validation
    const noMarket = selectedOrders.filter(o => !o.market_id);
    if (noMarket.length > 0) {
      alert(`${noMarket.length} order${noMarket.length > 1 ? 's' : ''} have no market assigned:\n\n${noMarket.map(o => `• ${o.name || o.matchcraft_order_id}`).join('\n')}\n\nAssign a market using the Market dropdown, then try again.`);
      return;
    }
    const noTemplate = selectedOrders.filter(o => { const m = marketMap[o.market_id]; return !m || !m.template_id; });
    if (noTemplate.length > 0) {
      const names = [...new Set(noTemplate.map(o => marketMap[o.market_id]?.name || `Market #${o.market_id}`))];
      alert(`No client template for:\n\n${names.map(n => `• ${n}`).join('\n')}\n\nCreate a template in Settings → Markets.`);
      return;
    }
    setSendModal({ kind: 'client', selectedOrders });
  }

  // Determine if toolbar send buttons should be disabled
  const selectedOrders = orders ? orders.filter(o => selected.has(o.matchcraft_order_id)) : [];
  const fulfillmentBtnTitle = !someSelected ? 'Select orders first'
    : fulfillmentTemplates.length === 0 ? 'No fulfillment template configured'
    : selectedOrders.some(o => o.fulfillment_status === 'sent') ? 'One or more selected orders already sent to Fulfillment'
    : '';
  const clientBtnTitle = !someSelected ? 'Select orders first'
    : selectedOrders.some(o => o.client_status === 'sent') ? 'One or more selected orders already sent to Client'
    : selectedOrders.some(o => o.fulfillment_status !== 'sent') ? 'All orders must be sent to Fulfillment first'
    : '';

  return (
    <div className="max-w-7xl mx-auto px-6 py-8">
      {/* Header */}
      <div className="flex items-center justify-between mb-4 gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">All Orders</h1>
          <p className="text-xs text-gray-500 mt-0.5">Central order database — each order appears once regardless of how many times it's been imported.</p>
        </div>
        <form onSubmit={onSubmitSearch} className="flex gap-2 flex-1 max-w-sm">
          <input className="input" placeholder="Search orders…" value={search} onChange={e => setSearch(e.target.value)} />
          <button className="btn-primary" type="submit">Search</button>
          {submittedSearch && (
            <button type="button" className="btn-secondary" onClick={() => { setSearch(''); setSubmittedSearch(''); }}>✕</button>
          )}
        </form>
      </div>

      {/* Import filter banner */}
      {importId && (
        <div className="mb-4 px-4 py-3 rounded-xl border border-brand-200 bg-brand-50 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center text-xs font-semibold px-2.5 py-1 rounded-full bg-brand-600 text-white">Import #{importId}</span>
            {importInfo
              ? <span className="text-sm text-gray-700">Imported {formatDateTime(importInfo.imported_at)} — <strong>{importInfo.order_count}</strong> order{importInfo.order_count === 1 ? '' : 's'} in this batch</span>
              : <span className="text-sm text-gray-500">Showing orders from this import batch</span>}
          </div>
          <button onClick={clearImportFilter} className="text-xs text-brand-700 hover:underline font-medium whitespace-nowrap">Show all orders</button>
        </div>
      )}

      {/* Merged color-coded filter pills + legend */}
      <div className="flex flex-wrap items-center gap-2 mb-3">
        {/* All pill */}
        <button
          onClick={() => { setFulfillmentStatus(''); setClientStatus(''); setShowArchived(false); }}
          className={`text-xs font-medium px-3 py-1.5 rounded-full border transition-colors ${
            !fulfillmentStatus && !clientStatus && !showArchived
              ? 'bg-brand-600 text-white border-brand-600'
              : 'bg-white text-gray-600 border-gray-200 hover:border-brand-300 hover:text-brand-700'
          }`}
        >
          All
        </button>

        {COLOR_FILTERS.map(f => {
          const active = isFilterActive(f);
          return (
            <button
              key={f.label}
              onClick={() => handleColorFilter(f)}
              className={`inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full border transition-colors ${
                active
                  ? 'border-gray-400 bg-gray-100 text-gray-800 shadow-sm'
                  : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300 hover:text-gray-800'
              }`}
            >
              <span className={`w-2.5 h-2.5 rounded-sm ${f.bar} inline-block flex-shrink-0`}></span>
              {f.label}
              {f.isArchived && archivedCount > 0 && (
                <span className={`ml-0.5 px-1.5 py-0.5 rounded-full text-xs font-semibold ${active ? 'bg-gray-700 text-white' : 'bg-gray-200 text-gray-600'}`}>
                  {archivedCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <FilterBar value={filters} onApply={setFilters} />

      {error && <div className="card p-4 mb-4 bg-red-50 border-red-200 text-red-800 text-sm">Failed to load orders: {error}</div>}
      {!orders && !error && <div className="text-gray-500 text-sm">Loading…</div>}

      {orders && (
        <>
          {/* Toolbar */}
          <div className="flex items-center justify-between mb-2 gap-3 flex-wrap">
            <span className="text-xs text-gray-500">
              {orders.length} order{orders.length === 1 ? '' : 's'}{orders.length === 1000 ? ' (first 1,000 shown)' : ''}
              {someSelected && <span className="ml-2 text-brand-700 font-medium">· {selected.size} selected</span>}
            </span>
            <div className="flex gap-2 items-center flex-wrap">
              {someSelected && (
                <button className="btn-secondary text-xs py-1.5" onClick={() => setSelected(new Set())}>Clear selection</button>
              )}
              <button
                className="btn-secondary text-xs py-1.5"
                disabled={!someSelected || !!fulfillmentBtnTitle}
                title={fulfillmentBtnTitle}
                onClick={handleSendFulfillment}
              >
                Send {someSelected ? selected.size : 0} to Fulfillment
              </button>
              <button
                className="btn-primary text-xs py-1.5"
                disabled={!someSelected || !!clientBtnTitle}
                title={clientBtnTitle}
                onClick={handleSendClient}
              >
                Send {someSelected ? selected.size : 0} to Client
              </button>
            </div>
          </div>

          {/* Table */}
          <div className="card overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-brand-100 text-brand-700 text-xs font-semibold uppercase tracking-wide">
                <tr>
                  <th className="px-3 py-3 w-8">
                    <input type="checkbox" checked={allVisibleSelected} onChange={toggleSelectAll}
                      className="rounded border-brand-300 text-brand-600 focus:ring-brand-400" />
                  </th>
                  <th className="text-left px-3 py-3 min-w-[160px]">Order</th>
                  <th className="text-left px-3 py-3 min-w-[140px]">Account</th>
                  <th className="text-left px-3 py-3 min-w-[120px]">Vertical</th>
                  <th className="text-left px-3 py-3 w-24">Activated</th>
                  <th className="text-left px-3 py-3 w-36">Last Imported</th>
                  <th className="text-left px-3 py-3 w-32">Market</th>
                  <th className="text-left px-3 py-3 w-28">Fulfillment</th>
                  <th className="text-left px-3 py-3 w-28">Client</th>
                  <th className="px-3 py-3 w-16 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-100">
                {orders.length === 0 && (
                  <tr><td colSpan={10} className="text-center text-gray-400 py-12 text-sm">No orders found.</td></tr>
                )}
                {orders.map(o => {
                  const isSelected = selected.has(o.matchcraft_order_id);
                  const { row, bar } = rowStyle(o, !!importId);
                  const fulfSent = o.fulfillment_status === 'sent';
                  const clientSent = o.client_status === 'sent';
                  return (
                    <tr
                      key={o.matchcraft_order_id}
                      className={`${isSelected ? 'bg-brand-50' : row} ${bar} transition-colors cursor-pointer`}
                      onClick={() => toggleOne(o.matchcraft_order_id)}
                    >
                      {/* Checkbox */}
                      <td className="px-3 py-2.5" onClick={e => e.stopPropagation()}>
                        <input type="checkbox" checked={isSelected} onChange={() => toggleOne(o.matchcraft_order_id)}
                          className="rounded border-brand-300 text-brand-600 focus:ring-brand-400" />
                      </td>

                      {/* Order */}
                      <td className="px-3 py-2.5 align-top">
                        <div className="font-medium text-gray-900 leading-snug">{o.name || '—'}</div>
                        <div className="font-mono text-xs text-gray-400 mt-0.5">{o.matchcraft_order_id}</div>
                        {o.last_import_id && <div className="text-xs text-gray-400">Import #{o.last_import_id}</div>}
                      </td>

                      {/* Account */}
                      <td className="px-3 py-2.5 align-top">
                        <div className="text-gray-800 leading-snug">{o.account_name || '—'}</div>
                        {o.account_id && <div className="text-xs text-gray-400 font-mono mt-0.5">#{o.account_id}</div>}
                      </td>

                      {/* Vertical */}
                      <td className="px-3 py-2.5 align-middle">
                        {o.business_vertical
                          ? <span className="inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full bg-brand-100 text-brand-700 whitespace-nowrap">{o.business_vertical}</span>
                          : <span className="text-gray-400 text-xs">—</span>}
                      </td>

                      {/* Activated */}
                      <td className="px-3 py-2.5 text-gray-600 text-xs whitespace-nowrap align-middle">
                        {o.first_activation_date || '—'}
                      </td>

                      {/* Last Imported */}
                      <td className="px-3 py-2.5 text-gray-500 text-xs whitespace-nowrap align-middle">
                        {formatDateTime(o.last_seen_at || o.imported_at)}
                      </td>

                      {/* Market */}
                      <td className="px-3 py-2.5 align-middle" onClick={e => e.stopPropagation()}>
                        <select
                          className="text-xs border border-gray-200 rounded-lg px-2 py-1 bg-white text-gray-700 focus:outline-none focus:ring-1 focus:ring-brand-400 w-full max-w-[120px]"
                          value={o.market_id || ''}
                          onChange={e => assignMarket(o.matchcraft_order_id, e.target.value ? parseInt(e.target.value) : null)}
                        >
                          <option value="">— None —</option>
                          {markets.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                        </select>
                      </td>

                      {/* Fulfillment */}
                      <td className="px-3 py-2.5 align-middle">
                        <StatusPill status={o.fulfillment_status || 'not_sent'} kind="fulfillment" />
                        {o.fulfillment_sent_at && <div className="text-xs text-gray-400 mt-0.5">{formatDate(o.fulfillment_sent_at)}</div>}
                      </td>

                      {/* Client */}
                      <td className="px-3 py-2.5 align-middle">
                        {!fulfSent
                          ? <span className="text-xs text-gray-300 italic">Awaiting fulfillment</span>
                          : <>
                              <StatusPill status={o.client_status || 'not_sent'} kind="client" />
                              {o.client_sent_at && <div className="text-xs text-gray-400 mt-0.5">{formatDate(o.client_sent_at)}</div>}
                            </>
                        }
                      </td>

                      {/* Actions */}
                      <td className="px-3 py-2.5 text-right align-middle" onClick={e => e.stopPropagation()}>
                        {o.archived_at ? (
                          <button
                            onClick={() => toggleArchive(o)}
                            disabled={archiving === o.matchcraft_order_id}
                            className="group inline-flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-lg bg-gray-200 text-gray-700 hover:bg-brand-600 hover:text-white transition-colors"
                            title="Unarchive this order"
                          >
                            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5m6 4.125l2.25 2.25m0 0l2.25-2.25M12 13.875V7.5m-9-3h18M3.375 4.5h17.25" />
                            </svg>
                            <span>Unarchive</span>
                          </button>
                        ) : (
                          <button
                            onClick={() => toggleArchive(o)}
                            disabled={archiving === o.matchcraft_order_id}
                            title="Archive"
                            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors"
                          >
                            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5m8.25 3v6.75m0 0l-3-3m3 3l3-3M3.375 4.5h17.25" />
                            </svg>
                          </button>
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
          sendUrl={sendModal.kind === 'client' ? '/api/imports/market-send' : '/api/imports/direct-send'}
          statusUrl={sendModal.kind === 'client' ? '/api/imports/market-send/status' : '/api/imports/direct-send/status'}
          orderIds={Array.from(selected)}
          orderCount={selected.size}
          sendKind={sendModal.kind}
          templates={sendModal.kind === 'fulfillment' ? fulfillmentTemplates : clientTemplates}
          marketMode={sendModal.kind === 'client'}
          marketSummary={sendModal.kind === 'client' ? (sendModal.selectedOrders || []).map(o => ({
            orderName: o.name || o.matchcraft_order_id,
            marketName: marketMap[o.market_id]?.name || '—',
            templateName: marketMap[o.market_id]?.template_name || '—',
          })) : null}
          onClose={() => setSendModal(null)}
          onComplete={() => { setSendModal(null); setSelected(new Set()); load(); }}
        />
      )}
    </div>
  );
}
