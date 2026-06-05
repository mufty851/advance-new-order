import { useEffect, useState } from 'react';
import SendsTable from '../components/SendsTable';
import FilterBar, { filtersToQuery } from '../components/FilterBar';

export default function SentEmailsPage() {
  const [rows, setRows] = useState(null);
  const [search, setSearch] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [status, setStatus] = useState('');
  const [kind, setKind] = useState('');
  const [filters, setFilters] = useState({});
  const [error, setError] = useState('');

  function load() {
    const params = new URLSearchParams(filtersToQuery(filters));
    if (submittedSearch) params.set('search', submittedSearch);
    if (status) params.set('status', status);
    if (kind) params.set('kind', kind);
    const url = '/api/sends' + (params.toString() ? `?${params}` : '');
    setRows(null);
    setError('');
    fetch(url)
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then(setRows)
      .catch(e => setError(e.message));
  }

  useEffect(load, [filters, submittedSearch, status, kind]);

  return (
    <div className="max-w-7xl mx-auto px-6 py-8">
      <div className="flex items-center justify-between mb-6 gap-4 flex-wrap">
        <h1 className="text-2xl font-bold whitespace-nowrap">Sent Emails</h1>
        <a href="/api/sends/export.csv" download className="btn-primary whitespace-nowrap">Download CSV</a>
      </div>

      <div className="card p-4 mb-6 bg-brand-50 border-brand-100 text-sm text-gray-700">
        Permanent audit log. Survives <em>Clear all imports</em>. Each row snapshots order + recipient + subject + attachment at send time.
      </div>

      <form onSubmit={e => { e.preventDefault(); setSubmittedSearch(search.trim()); }} className="flex gap-2 mb-3 flex-wrap items-center">
        <input
          className="input max-w-md"
          placeholder="Search order ID, name, account, recipient…"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
        <button className="btn-primary" type="submit">Search</button>
        <select className="input max-w-[140px]" value={kind} onChange={e => setKind(e.target.value)}>
          <option value="">Both kinds</option>
          <option value="fulfillment">Fulfillment</option>
          <option value="client">Client</option>
        </select>
        <select className="input max-w-[140px]" value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">All</option>
          <option value="sent">Sent only</option>
          <option value="failed">Failed only</option>
        </select>
      </form>

      <FilterBar value={filters} onApply={setFilters} showImportedDate={false} showSentDate={true} />

      {error && (
        <div className="card p-4 mb-4 bg-red-50 border-red-200 text-red-800 text-sm">
          Failed to load: {error}
        </div>
      )}

      {!rows && !error && <div className="text-gray-500 text-sm">Loading…</div>}

      {rows && (
        <>
          <div className="text-xs text-gray-500 mb-3">
            {rows.length} send{rows.length === 1 ? '' : 's'}{rows.length === 1000 ? ' (showing first 1000)' : ''}
          </div>
          <SendsTable rows={rows} />
        </>
      )}
    </div>
  );
}
