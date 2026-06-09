import { useEffect, useState } from 'react';

export default function FilterBar({
  value = {},
  onApply,
  showImportedDate = true,
  showFirstActivation = true,
  showSentDate = false,
}) {
  const [verticals, setVerticals] = useState([]);
  const [draft, setDraft] = useState(value);
  const [open, setOpen] = useState(false);

  useEffect(() => { setDraft(value); }, [
    value.vertical, value.importedAfter, value.importedBefore,
    value.firstActivationAfter, value.firstActivationBefore,
    value.sentAfter, value.sentBefore,
  ]);

  useEffect(() => {
    fetch('/api/orders/verticals')
      .then(r => r.ok ? r.json() : [])
      .then(setVerticals)
      .catch(() => setVerticals([]));
  }, []);

  function update(k, v) {
    setDraft(d => ({ ...d, [k]: v || undefined }));
  }

  function apply(e) {
    e && e.preventDefault();
    onApply(draft);
    setOpen(false);
  }

  function clear() {
    const empty = {};
    setDraft(empty);
    onApply(empty);
    setOpen(false);
  }

  const activeCount = Object.values(value).filter(v => v != null && v !== '').length;
  const hasAny = Object.values(draft).some(v => v != null && v !== '');

  // Date range display helper
  function rangeLabel(from, to, label) {
    if (from && to) return `${label}: ${from} – ${to}`;
    if (from) return `${label}: from ${from}`;
    if (to) return `${label}: to ${to}`;
    return null;
  }

  const activeSummary = [
    value.vertical ? `Vertical: ${value.vertical}` : null,
    showImportedDate ? rangeLabel(value.importedAfter, value.importedBefore, 'Imported') : null,
    showFirstActivation ? rangeLabel(value.firstActivationAfter, value.firstActivationBefore, 'Activated') : null,
    showSentDate ? rangeLabel(value.sentAfter, value.sentBefore, 'Sent') : null,
  ].filter(Boolean);

  return (
    <div className="mb-4">
      {/* Trigger row */}
      <div className="flex items-center gap-2 flex-wrap">
        <button
          type="button"
          onClick={() => setOpen(o => !o)}
          className={`inline-flex items-center gap-2 text-sm font-medium px-3 py-2 rounded-lg border transition-colors ${
            activeCount > 0
              ? 'bg-brand-50 border-brand-300 text-brand-700'
              : 'bg-white border-brand-200 text-gray-600 hover:border-brand-300 hover:text-brand-700'
          }`}
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 4.5h14.25M3 9h9.75M3 13.5h5.25" />
          </svg>
          Filters
          {activeCount > 0 && (
            <span className="inline-flex items-center justify-center h-5 w-5 rounded-full bg-brand-600 text-white text-xs font-bold">
              {activeCount}
            </span>
          )}
          <svg className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        </button>

        {/* Active filter chips */}
        {activeSummary.map((s, i) => (
          <span key={i} className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full bg-brand-100 text-brand-700 border border-brand-200">
            {s}
          </span>
        ))}
        {activeCount > 0 && (
          <button type="button" onClick={clear} className="text-xs text-gray-400 hover:text-red-600 transition-colors ml-1">
            Clear all
          </button>
        )}
      </div>

      {/* Expandable panel */}
      {open && (
        <form onSubmit={apply} className="mt-2 card p-4 border-brand-200 shadow-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">

            {/* Vertical */}
            <div>
              <label className="label">Vertical</label>
              <select className="input" value={draft.vertical || ''} onChange={e => update('vertical', e.target.value)}>
                <option value="">All verticals</option>
                {verticals.map(v => <option key={v} value={v}>{v}</option>)}
              </select>
            </div>

            {/* Imported date range */}
            {showImportedDate && (
              <div className="sm:col-span-2 lg:col-span-1">
                <label className="label">Imported date range</label>
                <div className="flex items-center gap-2">
                  <input
                    className="input"
                    type="date"
                    value={draft.importedAfter || ''}
                    onChange={e => update('importedAfter', e.target.value)}
                  />
                  <span className="text-gray-400 text-xs shrink-0">to</span>
                  <input
                    className="input"
                    type="date"
                    value={draft.importedBefore || ''}
                    onChange={e => update('importedBefore', e.target.value)}
                  />
                </div>
              </div>
            )}

            {/* First activation range */}
            {showFirstActivation && (
              <div className="sm:col-span-2 lg:col-span-1">
                <label className="label">First activation range</label>
                <div className="flex items-center gap-2">
                  <input
                    className="input"
                    type="date"
                    value={draft.firstActivationAfter || ''}
                    onChange={e => update('firstActivationAfter', e.target.value)}
                  />
                  <span className="text-gray-400 text-xs shrink-0">to</span>
                  <input
                    className="input"
                    type="date"
                    value={draft.firstActivationBefore || ''}
                    onChange={e => update('firstActivationBefore', e.target.value)}
                  />
                </div>
              </div>
            )}

            {/* Sent date range */}
            {showSentDate && (
              <div className="sm:col-span-2 lg:col-span-1">
                <label className="label">Sent date range</label>
                <div className="flex items-center gap-2">
                  <input
                    className="input"
                    type="date"
                    value={draft.sentAfter || ''}
                    onChange={e => update('sentAfter', e.target.value)}
                  />
                  <span className="text-gray-400 text-xs shrink-0">to</span>
                  <input
                    className="input"
                    type="date"
                    value={draft.sentBefore || ''}
                    onChange={e => update('sentBefore', e.target.value)}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 mt-4 pt-3 border-t border-brand-100">
            {hasAny && (
              <button type="button" className="btn-secondary" onClick={clear}>Clear</button>
            )}
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
            <button type="submit" className="btn-primary">Apply filters</button>
          </div>
        </form>
      )}
    </div>
  );
}

export function filtersToQuery(filters) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(filters || {})) {
    if (v != null && v !== '') params.set(k, v);
  }
  return params.toString();
}
