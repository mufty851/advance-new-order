import { useEffect, useState } from 'react';
import OrdersTable from '../components/OrdersTable';
import FilterBar, { filtersToQuery } from '../components/FilterBar';

export default function OrdersPage() {
  const [orders, setOrders] = useState(null);
  const [search, setSearch] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [filters, setFilters] = useState({});
  const [error, setError] = useState('');

  function load() {
    const params = new URLSearchParams(filtersToQuery(filters));
    if (submittedSearch) params.set('search', submittedSearch);
    const url = '/api/orders' + (params.toString() ? `?${params}` : '');
    setOrders(null);
    setError('');
    fetch(url)
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then(setOrders)
      .catch(e => setError(e.message));
  }

  useEffect(load, [filters, submittedSearch]);

  function onSubmitSearch(e) {
    e.preventDefault();
    setSubmittedSearch(search.trim());
  }

  return (
    <div className="max-w-7xl mx-auto px-6 py-8">
      <div className="flex items-center justify-between mb-6 gap-4 flex-wrap">
        <h1 className="text-2xl font-bold whitespace-nowrap">Orders</h1>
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
            {orders.length} order{orders.length === 1 ? '' : 's'}{orders.length === 1000 ? ' (showing first 1000)' : ''}
          </div>
          <OrdersTable orders={orders} />
        </>
      )}
    </div>
  );
}
