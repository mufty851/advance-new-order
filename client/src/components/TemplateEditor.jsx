import { useEffect, useState } from 'react';
import PreviewPane from './PreviewPane';

const PLACEHOLDERS = [
  { token: '{{orderId}}', desc: 'Order ID (e.g. 2688184)' },
  { token: '{{orderName}}', desc: 'Order name' },
  { token: '{{accountId}}', desc: 'Account ID (e.g. 514887)' },
  { token: '{{accountName}}', desc: 'Account name' },
  { token: '{{businessVertical}}', desc: 'Vertical (e.g. Home & Garden)' },
  { token: '{{firstProvisionDate}}', desc: 'First Provision Date (e.g. 05/09/2026)' },
];

function substituteFromOrder(text, order) {
  if (!text) return '';
  return text
    .replaceAll('{{orderId}}',            order.matchcraft_order_id ?? '')
    .replaceAll('{{orderName}}',          order.name ?? '')
    .replaceAll('{{accountId}}',          order.account_id ?? '')
    .replaceAll('{{accountName}}',        order.account_name ?? '')
    .replaceAll('{{businessVertical}}',   order.business_vertical ?? '')
    .replaceAll('{{firstProvisionDate}}', order.first_activation_date ?? '');
}

const STUB_ORDER = {
  matchcraft_order_id: 'ABC123',
  name: 'Sample Order Name',
  account_id: '999999',
  account_name: 'Sample Account',
  business_vertical: 'Home & Garden',
  first_activation_date: '01/01/2026',
};

function parseRecipients(s) {
  return s.split(/[,\n;]/).map(x => x.trim()).filter(Boolean);
}

export default function TemplateEditor({ initial, onSaved, onCancel, onDelete }) {
  const isEditing = !!(initial && initial.id);
  const [kind, setKind] = useState(initial?.kind || 'fulfillment');
  const [name, setName] = useState(initial?.name || '');
  const [subject, setSubject] = useState(initial?.subject || 'New order — {{orderId}} {{orderName}}');
  const [body, setBody] = useState(initial?.body || '');
  const [recipientsInput, setRecipientsInput] = useState(
    initial?.recipients ? initial.recipients.join(', ') : ''
  );

  // For client templates: array of { bucket, subject, recipientsInput, matchesInput }
  // bucket = the user-friendly name (JSON key in vertical_routing)
  // matchesInput = comma-separated scraped vertical strings that route here
  const [verticalRows, setVerticalRows] = useState(() => {
    if (initial?.kind === 'client' && initial?.vertical_routing) {
      return Object.entries(initial.vertical_routing).map(([b, m]) => ({
        bucket: b,
        subject: m.subject || '',
        recipientsInput: (m.recipients || []).join(', '),
        matchesInput: (m.matches || []).join(', '),
      }));
    }
    return [];
  });
  const [knownVerticals, setKnownVerticals] = useState([]);
  const [sampleOrder, setSampleOrder] = useState(STUB_ORDER);
  const [previewVertical, setPreviewVertical] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  // Load known verticals + a sample order once.
  useEffect(() => {
    fetch('/api/orders/verticals').then(r => r.ok ? r.json() : []).then(setKnownVerticals).catch(() => {});
    if (isEditing) {
      fetch(`/api/templates/${initial.id}/preview`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}),
      })
        .then(r => r.ok ? r.json() : null)
        .then(p => { if (p && p.sampleOrder) setSampleOrder(p.sampleOrder); });
    }
  }, [isEditing, initial?.id]);

  function addVerticalRow() {
    setVerticalRows(rs => [...rs, { bucket: '', subject: '{{businessVertical}} | {{orderName}} | {{orderId}} | Optimization Suggestions', recipientsInput: '', matchesInput: '' }]);
  }
  function removeVerticalRow(i) {
    setVerticalRows(rs => rs.filter((_, idx) => idx !== i));
  }
  function updateVerticalRow(i, k, v) {
    setVerticalRows(rs => rs.map((r, idx) => idx === i ? { ...r, [k]: v } : r));
  }

  // Auto-pick preview bucket: find one whose matchesInput contains the sample order's vertical.
  useEffect(() => {
    if (kind !== 'client') return;
    const orderVert = (sampleOrder.business_vertical || '').toLowerCase();
    const matched = verticalRows.find(r =>
      r.matchesInput.split(/[,\n;]/).map(s => s.trim().toLowerCase()).includes(orderVert)
    );
    setPreviewVertical(matched?.bucket || verticalRows[0]?.bucket || '');
  }, [kind, sampleOrder.business_vertical, verticalRows.length]);

  // Compute live preview from current editor state.
  const preview = (() => {
    if (kind === 'fulfillment') {
      return {
        subject: substituteFromOrder(subject, sampleOrder),
        body: substituteFromOrder(body, sampleOrder),
        recipients: parseRecipients(recipientsInput),
        sampleOrder,
      };
    }
    // client
    const row = verticalRows.find(r => r.bucket === previewVertical);
    return {
      subject: row ? substituteFromOrder(row.subject, sampleOrder) : '',
      body: substituteFromOrder(body, sampleOrder),
      recipients: row ? parseRecipients(row.recipientsInput) : [],
      sampleOrder,
      previewVertical,
      mappingExists: !!row,
    };
  })();

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    try {
      const payload = {
        name: name.trim(),
        kind,
        body,
      };
      if (kind === 'fulfillment') {
        payload.subject = subject;
        payload.recipients = parseRecipients(recipientsInput);
      } else {
        const routing = {};
        for (const r of verticalRows) {
          const bucket = (r.bucket || '').trim();
          if (!bucket) continue;
          routing[bucket] = {
            subject: r.subject,
            recipients: parseRecipients(r.recipientsInput),
            matches: parseRecipients(r.matchesInput),  // same comma/newline/semi split
          };
        }
        payload.vertical_routing = routing;
      }

      const url = isEditing ? `/api/templates/${initial.id}` : '/api/templates';
      const method = isEditing ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status}: ${txt}`);
      }
      setMessage('Saved.');
      if (onSaved) onSaved();
    } catch (e) {
      setMessage(`Save failed: ${e.message}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="space-y-4">
        <div>
          <label className="label">Kind</label>
          <div className="flex gap-2">
            {['fulfillment', 'client'].map(k => (
              <button
                key={k}
                type="button"
                disabled={isEditing}  // changing kind on existing template is messy; force new template
                className={`px-4 py-2 rounded-lg text-sm font-medium border ${kind === k ? 'bg-brand-600 text-white border-brand-600' : 'bg-white text-gray-700 border-gray-300'} ${isEditing ? 'opacity-60 cursor-not-allowed' : ''}`}
                onClick={() => setKind(k)}
              >
                {k === 'fulfillment' ? 'Fulfillment' : 'Client'}
              </button>
            ))}
          </div>
          {isEditing && <div className="text-xs text-gray-500 mt-1">Kind is locked after creation. Make a new template if you need a different kind.</div>}
        </div>

        <div>
          <label className="label">Name</label>
          <input className="input" value={name} onChange={e => setName(e.target.value)} placeholder={kind === 'fulfillment' ? 'Fulfillment' : 'Client recommendation'} />
        </div>

        {kind === 'fulfillment' && (
          <>
            <div>
              <label className="label">Subject</label>
              <input className="input font-mono text-sm" value={subject} onChange={e => setSubject(e.target.value)} />
            </div>
            <div>
              <label className="label">Recipients (shared across all sends)</label>
              <input className="input" value={recipientsInput} onChange={e => setRecipientsInput(e.target.value)} placeholder="fulfillment@vendasta.com, ops@vendasta.com" />
              <div className="text-xs text-gray-500 mt-1">Comma-separated.</div>
            </div>
          </>
        )}

        <div>
          <label className="label">Body (shared)</label>
          <textarea
            className="input font-mono text-sm"
            rows={kind === 'client' ? 8 : 12}
            value={body}
            onChange={e => setBody(e.target.value)}
            placeholder={kind === 'client'
              ? 'Hi, your recommendation for {{orderName}} is attached…'
              : 'Hi team,\n\nPlease pick up: {{orderId}} {{orderName}}…'}
          />
        </div>

        {kind === 'client' && (
          <div className="card p-4 bg-gray-50">
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-semibold text-sm">Per-bucket routing</h3>
              <button type="button" className="btn-secondary text-xs py-1" onClick={addVerticalRow}>+ Add bucket</button>
            </div>
            <p className="text-xs text-gray-500 mb-3">
              Each bucket = a logical client team (e.g. "Advance Travel"). Set its subject, recipients, and the
              scraped <strong>Vertical</strong> values that should auto-route to it. Body is shared across all buckets.
              When sending, you can also override the bucket manually.
            </p>

            {verticalRows.length === 0 && (
              <div className="text-xs text-gray-500 italic">No buckets configured yet. Click + Add bucket.</div>
            )}

            <div className="space-y-4">
              {verticalRows.map((r, i) => (
                <div key={i} className="bg-white p-3 rounded border border-gray-200 space-y-2">
                  <div className="flex gap-2 items-center">
                    <input
                      className="input flex-1 font-medium"
                      value={r.bucket}
                      onChange={e => updateVerticalRow(i, 'bucket', e.target.value)}
                      placeholder="Bucket name (e.g. Advance Travel)"
                    />
                    <button type="button" className="text-red-700 hover:underline text-xs whitespace-nowrap" onClick={() => removeVerticalRow(i)}>Remove</button>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-600 block mb-1">Subject</label>
                    <input
                      className="input font-mono text-sm"
                      value={r.subject}
                      onChange={e => updateVerticalRow(i, 'subject', e.target.value)}
                      placeholder="{{businessVertical}} | {{orderName}} | {{orderId}} | Optimization Suggestions"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-600 block mb-1">Recipients</label>
                    <input
                      className="input"
                      value={r.recipientsInput}
                      onChange={e => updateVerticalRow(i, 'recipientsInput', e.target.value)}
                      placeholder="client-team@example.com, ops@example.com"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-600 block mb-1">
                      Matches these scraped verticals
                    </label>
                    <input
                      className="input"
                      value={r.matchesInput}
                      onChange={e => updateVerticalRow(i, 'matchesInput', e.target.value)}
                      placeholder="Travel, Tourism, Vacation"
                    />
                    <div className="text-xs text-gray-500 mt-1">
                      Comma-separated. The exact strings shown in Matchcraft's <em>Vertical</em> column. Case-insensitive match.
                      {knownVerticals.length > 0 && (
                        <> Known verticals from imports: <span className="font-mono text-[10px]">{knownVerticals.join(' · ')}</span></>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {verticalRows.length > 0 && (
              <div className="mt-3">
                <label className="label">Preview as bucket:</label>
                <select className="input max-w-xs" value={previewVertical} onChange={e => setPreviewVertical(e.target.value)}>
                  {verticalRows.map((r, i) => r.bucket && <option key={i} value={r.bucket}>{r.bucket}</option>)}
                </select>
              </div>
            )}
          </div>
        )}

        <details className="card p-3 bg-gray-50 text-xs">
          <summary className="cursor-pointer font-semibold text-gray-700">Available placeholders</summary>
          <table className="mt-2 w-full">
            <tbody>
              {PLACEHOLDERS.map(p => (
                <tr key={p.token}>
                  <td className="font-mono py-1 pr-3 text-brand-700">{p.token}</td>
                  <td className="text-gray-600">{p.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>

        <div className="flex items-center gap-3">
          <button className="btn-primary" disabled={saving}>{saving ? 'Saving…' : (isEditing ? 'Save' : 'Create template')}</button>
          {onCancel && <button type="button" className="btn-secondary" onClick={onCancel}>Cancel</button>}
          {isEditing && onDelete && (
            <button type="button" className="btn-danger ml-auto" onClick={() => onDelete(initial)}>
              Delete
            </button>
          )}
          {message && <span className="text-sm text-gray-700">{message}</span>}
        </div>
      </div>

      <div>
        <PreviewPane {...preview} />
        {kind === 'client' && preview && !preview.mappingExists && (
          <div className="card p-3 mt-3 bg-amber-50 border-amber-200 text-xs text-amber-800">
            No vertical selected for preview. Pick one above or add a vertical mapping.
          </div>
        )}
      </div>
    </form>
  );
}
