import { useEffect, useState } from 'react';

const API = '/api/markets';
const TPL_API = '/api/templates';

const emptyMarket = { name: '', recipient_email: '', subject_line: '' };

export default function MarketsPage() {
  const [markets, setMarkets] = useState([]);
  const [loading, setLoading] = useState(true);

  // Market edit modal
  const [marketModal, setMarketModal] = useState(null); // null | { mode: 'create'|'edit', data }
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Template editor modal
  const [tplModal, setTplModal] = useState(null); // null | { marketId, marketName, template | null }
  const [tplSaving, setTplSaving] = useState(false);
  const [tplError, setTplError] = useState('');

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState(null);

  async function load() {
    setLoading(true);
    const r = await fetch(API);
    setMarkets(await r.json());
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  // ── Market CRUD ────────────────────────────────────────────────────────────

  function openCreate() {
    setError('');
    setMarketModal({ mode: 'create', data: { ...emptyMarket } });
  }

  function openEdit(m) {
    setError('');
    setMarketModal({ mode: 'edit', data: { id: m.id, name: m.name, recipient_email: m.recipient_email, subject_line: m.subject_line } });
  }

  async function saveMarket(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    const { mode, data } = marketModal;
    const url = mode === 'create' ? API : `${API}/${data.id}`;
    const method = mode === 'create' ? 'POST' : 'PUT';
    const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    const json = await r.json();
    setSaving(false);
    if (!r.ok) { setError(json.error || 'Save failed'); return; }
    setMarketModal(null);
    load();
  }

  async function deleteMarket(id) {
    await fetch(`${API}/${id}`, { method: 'DELETE' });
    setDeleteTarget(null);
    load();
  }

  // ── Template CRUD ──────────────────────────────────────────────────────────

  async function openTemplateEditor(market) {
    setTplError('');
    if (market.template_id) {
      const r = await fetch(`${TPL_API}/${market.template_id}`);
      const tpl = await r.json();
      setTplModal({ marketId: market.id, marketName: market.name, recipientEmail: market.recipient_email, subjectLine: market.subject_line, template: tpl });
    } else {
      setTplModal({
        marketId: market.id,
        marketName: market.name,
        recipientEmail: market.recipient_email,
        subjectLine: market.subject_line,
        template: { name: `${market.name} — Client Template`, body: '' },
      });
    }
  }

  async function saveTemplate(e) {
    e.preventDefault();
    setTplSaving(true);
    setTplError('');
    const { marketId, template } = tplModal;
    const isNew = !template.id;
    const payload = {
      name: tplModal.template.name,
      kind: 'client',
      market_id: marketId,
      subject: tplModal.subjectLine,
      body: tplModal.template.body,
      recipients: [tplModal.recipientEmail],
    };
    const url = isNew ? TPL_API : `${TPL_API}/${template.id}`;
    const method = isNew ? 'POST' : 'PUT';
    const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const json = await r.json();
    setTplSaving(false);
    if (!r.ok) { setTplError(json.error || 'Save failed'); return; }
    setTplModal(null);
    load();
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  if (loading) return <p className="text-sm text-gray-500">Loading markets…</p>;

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-lg font-semibold">Markets</h2>
          <p className="text-sm text-gray-500 mt-0.5">Each market has its own recipient inbox and client email template.</p>
        </div>
        <button onClick={openCreate} className="btn-primary text-sm px-3 py-1.5">+ Add Market</button>
      </div>

      {markets.length === 0 ? (
        <div className="rounded-lg border border-dashed border-gray-300 p-10 text-center text-sm text-gray-400">
          No markets yet. Add one to get started.
        </div>
      ) : (
        <div className="rounded-lg border border-gray-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-4 py-3 text-left font-medium text-gray-600">Market</th>
                <th className="px-4 py-3 text-left font-medium text-gray-600">Recipient Email</th>
                <th className="px-4 py-3 text-left font-medium text-gray-600">Subject Line</th>
                <th className="px-4 py-3 text-left font-medium text-gray-600">Template</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {markets.map(m => (
                <tr key={m.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium text-gray-900">{m.name}</td>
                  <td className="px-4 py-3 text-gray-600 font-mono text-xs">{m.recipient_email}</td>
                  <td className="px-4 py-3 text-gray-600 max-w-xs truncate" title={m.subject_line}>{m.subject_line}</td>
                  <td className="px-4 py-3">
                    {m.template_id ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-green-700 bg-green-50 border border-green-200 rounded-full px-2 py-0.5">
                        ✓ Ready
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5">
                        ✗ Missing
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2 justify-end">
                      <button
                        onClick={() => openTemplateEditor(m)}
                        className="text-xs text-brand-600 hover:text-brand-800 font-medium"
                      >
                        {m.template_id ? 'Edit Template' : 'Create Template'}
                      </button>
                      <span className="text-gray-300">|</span>
                      <button onClick={() => openEdit(m)} className="text-xs text-gray-500 hover:text-gray-800">Edit</button>
                      <span className="text-gray-300">|</span>
                      <button onClick={() => setDeleteTarget(m)} className="text-xs text-red-500 hover:text-red-700">Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ── Market create/edit modal ── */}
      {marketModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6">
            <h3 className="text-base font-semibold mb-4">
              {marketModal.mode === 'create' ? 'Add Market' : 'Edit Market'}
            </h3>
            <form onSubmit={saveMarket} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Market Name</label>
                <input
                  className="input w-full"
                  placeholder="e.g. Calgary"
                  value={marketModal.data.name}
                  onChange={e => setMarketModal(p => ({ ...p, data: { ...p.data, name: e.target.value } }))}
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Recipient Email</label>
                <input
                  type="email"
                  className="input w-full"
                  placeholder="market@client.com"
                  value={marketModal.data.recipient_email}
                  onChange={e => setMarketModal(p => ({ ...p, data: { ...p.data, recipient_email: e.target.value } }))}
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Subject Line</label>
                <input
                  className="input w-full"
                  placeholder="e.g. Your Calgary Order Update — {{orderId}}"
                  value={marketModal.data.subject_line}
                  onChange={e => setMarketModal(p => ({ ...p, data: { ...p.data, subject_line: e.target.value } }))}
                  required
                />
                <p className="text-xs text-gray-400 mt-1">Supports template variables: {`{{orderId}}, {{orderName}}, {{accountName}}`}</p>
              </div>
              {error && <p className="text-sm text-red-600">{error}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setMarketModal(null)} className="btn-secondary text-sm px-3 py-1.5">Cancel</button>
                <button type="submit" disabled={saving} className="btn-primary text-sm px-3 py-1.5">
                  {saving ? 'Saving…' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Template editor modal ── */}
      {tplModal && (
        <div className="fixed inset-0 bg-black/40 flex items-start justify-center z-50 overflow-y-auto py-8">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold">
                {tplModal.template?.id ? 'Edit Template' : 'Create Template'} — {tplModal.marketName}
              </h3>
              <button onClick={() => setTplModal(null)} className="text-gray-400 hover:text-gray-700 text-lg leading-none">✕</button>
            </div>
            <p className="text-xs text-gray-500 mb-4">
              Recipient and subject are inherited from the market. Edit them on the market row.
            </p>
            <div className="mb-3 grid grid-cols-2 gap-3 p-3 bg-gray-50 rounded-lg text-xs text-gray-600">
              <div><span className="font-medium">To:</span> {tplModal.recipientEmail}</div>
              <div className="truncate"><span className="font-medium">Subject:</span> {tplModal.subjectLine}</div>
            </div>
            {tplError && <p className="text-sm text-red-600 mb-3">{tplError}</p>}
            <form onSubmit={saveTemplate} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Template Name</label>
                <input
                  className="input w-full"
                  value={tplModal.template.name}
                  onChange={e => setTplModal(p => ({ ...p, template: { ...p.template, name: e.target.value } }))}
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Email Body</label>
                <textarea
                  className="input w-full font-mono text-sm"
                  rows={12}
                  value={tplModal.template.body}
                  onChange={e => setTplModal(p => ({ ...p, template: { ...p.template, body: e.target.value } }))}
                  placeholder={'Hi,\n\nPlease find the details for order {{orderId}} — {{orderName}}.\n\nThanks.'}
                  required
                />
                <p className="text-xs text-gray-400 mt-1">
                  Variables: {`{{orderId}}, {{orderName}}, {{accountName}}, {{accountId}}, {{businessVertical}}, {{firstProvisionDate}}`}
                </p>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setTplModal(null)} className="btn-secondary text-sm px-3 py-1.5">Cancel</button>
                <button type="submit" disabled={tplSaving} className="btn-primary text-sm px-3 py-1.5">
                  {tplSaving ? 'Saving…' : tplModal.template?.id ? 'Save Template' : 'Create Template'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Delete confirm ── */}
      {deleteTarget && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-sm p-6 text-center">
            <p className="font-semibold mb-1">Delete "{deleteTarget.name}"?</p>
            <p className="text-sm text-gray-500 mb-4">
              This will unlink the template and remove the market from all orders. This cannot be undone.
            </p>
            <div className="flex justify-center gap-3">
              <button onClick={() => setDeleteTarget(null)} className="btn-secondary text-sm px-3 py-1.5">Cancel</button>
              <button onClick={() => deleteMarket(deleteTarget.id)} className="bg-red-600 hover:bg-red-700 text-white text-sm font-medium px-3 py-1.5 rounded-lg">Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
