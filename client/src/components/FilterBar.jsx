import { useEffect, useState } from 'react';

// Shared filter bar for order/send lists. Apply-button driven (not live-on-keystroke).
//
// Props:
//   value: { vertical, importedAfter, importedBefore, firstActivationAfter, firstActivationBefore }
//   onApply: ({ vertical, importedAfter, ... }) => void
//   showImportedDate: bool (true on order lists, false on Sent Emails where we use sent-at instead)
//   showSentDate: bool (true on Sent Emails page)
//   showFirstActivation: bool (default true)
export default function FilterBar({
  value = {},
  onApply,
  showImportedDate = true,
  showFirstActivation = true,
  showSentDate = false,
}) {
  const [verticals, setVerticals] = useState([]);
  const [draft, setDraft] = useState(value);

  useEffect(() => { setDraft(value); }, [value.vertical, value.importedAfter, value.importedBefore, value.firstActivationAfter, value.firstActivationBefore, value.sentAfter, value.sentBefore]);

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
    e.preventDefault();
    onApply(draft);
  }

  function clear() {
    const empty = {};
    setDraft(empty);
    onApply(empty);
  }

  const hasAny = Object.values(draft).some(v => v != null && v !== '');

  return (
    <form onSubmit={apply} className="card p-4 mb-4 flex flex-wrap items-end gap-3">
      <div className="flex-1 min-w-[160px]">
        <label className="label">Vertical</label>
        <select className="input" value={draft.vertical || ''} onChange={e => update('vertical', e.target.value)}>
          <option value="">All</option>
          {verticals.map(v => <option key={v} value={v}>{v}</option>)}
        </select>
      </div>

      {showImportedDate && (
        <>
          <div>
            <label className="label">Imported from</label>
            <input className="input" type="date" value={draft.importedAfter || ''} onChange={e => update('importedAfter', e.target.value)} />
          </div>
          <div>
            <label className="label">Imported to</label>
            <input className="input" type="date" value={draft.importedBefore || ''} onChange={e => update('importedBefore', e.target.value)} />
          </div>
        </>
      )}

      {showFirstActivation && (
        <>
          <div>
            <label className="label">First activation from</label>
            <input className="input" type="date" value={draft.firstActivationAfter || ''} onChange={e => update('firstActivationAfter', e.target.value)} />
          </div>
          <div>
            <label className="label">First activation to</label>
            <input className="input" type="date" value={draft.firstActivationBefore || ''} onChange={e => update('firstActivationBefore', e.target.value)} />
          </div>
        </>
      )}

      {showSentDate && (
        <>
          <div>
            <label className="label">Sent from</label>
            <input className="input" type="date" value={draft.sentAfter || ''} onChange={e => update('sentAfter', e.target.value)} />
          </div>
          <div>
            <label className="label">Sent to</label>
            <input className="input" type="date" value={draft.sentBefore || ''} onChange={e => update('sentBefore', e.target.value)} />
          </div>
        </>
      )}

      <div className="flex gap-2 self-end">
        <button className="btn-primary" type="submit">Apply</button>
        {hasAny && <button className="btn-secondary" type="button" onClick={clear}>Clear</button>}
      </div>
    </form>
  );
}

// Helper: convert filter object → query string fragment
export function filtersToQuery(filters) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(filters || {})) {
    if (v != null && v !== '') params.set(k, v);
  }
  return params.toString();
}
