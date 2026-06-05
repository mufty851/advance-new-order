import { useEffect, useState } from 'react';

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const out = String(reader.result || '');
      const i = out.indexOf(',');
      resolve(i >= 0 ? out.slice(i + 1) : out);
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

function autoMatchBucket(routing, vertical) {
  if (!routing || !vertical) return null;
  const v = vertical.toLowerCase();
  for (const [name, m] of Object.entries(routing)) {
    const matches = Array.isArray(m.matches) ? m.matches : [];
    if (matches.some(x => x.toLowerCase() === v)) return name;
  }
  return null;
}

export default function ClientSendModal({ order, clientTemplates, onClose, onSent }) {
  const defaultTemplate = clientTemplates.find(t => t.is_default) || clientTemplates[0];
  const [templateId, setTemplateId] = useState(defaultTemplate?.id || '');
  const [bucket, setBucket] = useState('');
  const [autoMatched, setAutoMatched] = useState(false);
  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const tmpl = clientTemplates.find(t => t.id === templateId);
  const routing = tmpl?.vertical_routing || {};
  const buckets = Object.keys(routing);
  const mapping = bucket ? routing[bucket] : null;
  const hasMapping = !!mapping && Array.isArray(mapping.recipients) && mapping.recipients.length > 0;

  // When template changes (or modal opens), auto-match a bucket from the order's vertical.
  useEffect(() => {
    if (!tmpl) { setBucket(''); setAutoMatched(false); return; }
    const auto = autoMatchBucket(routing, order.business_vertical || '');
    if (auto) {
      setBucket(auto);
      setAutoMatched(true);
    } else {
      setBucket(buckets[0] || '');
      setAutoMatched(false);
    }
  }, [tmpl?.id]);

  function onFileChange(e) {
    setFileError('');
    const f = e.target.files?.[0];
    if (!f) { setFile(null); return; }
    if (f.size > MAX_ATTACHMENT_BYTES) {
      setFile(null);
      setFileError(`File too large: ${(f.size/1024/1024).toFixed(2)} MB. Max 10 MB.`);
      return;
    }
    setFile(f);
  }

  async function send() {
    setSending(true);
    setError('');
    try {
      if (!file) throw new Error('Attachment required.');
      const base64 = await readFileAsBase64(file);
      const res = await fetch('/api/sends/client', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: order.matchcraft_order_id,
          templateId,
          bucket,
          attachment: { name: file.name, mime: file.type || 'application/octet-stream', base64 },
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || `HTTP ${res.status}`);
      if (onSent) onSent();
      onClose();
    } catch (e) {
      setError(e.message);
    } finally {
      setSending(false);
    }
  }

  function renderSubjectPreview() {
    if (!mapping) return '';
    return (mapping.subject || '')
      .replaceAll('{{orderId}}', order.matchcraft_order_id)
      .replaceAll('{{orderName}}', order.name || '')
      .replaceAll('{{accountName}}', order.account_name || '')
      .replaceAll('{{accountId}}', order.account_id || '')
      .replaceAll('{{businessVertical}}', order.business_vertical || '')
      .replaceAll('{{firstProvisionDate}}', order.first_activation_date || '');
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => !sending && onClose()}>
      <div className="card max-w-lg w-full p-6 bg-white" onClick={e => e.stopPropagation()}>
        <h2 className="text-lg font-bold mb-1">Send to Client</h2>
        <p className="text-sm text-gray-600 mb-4">
          Order <span className="font-mono">{order.matchcraft_order_id}</span> — {order.name}
          {order.business_vertical && (
            <span className="ml-2 text-xs text-gray-500">(scraped vertical: <em>{order.business_vertical}</em>)</span>
          )}
        </p>

        {clientTemplates.length === 0 ? (
          <div className="card p-3 bg-amber-50 border-amber-200 text-sm text-amber-800 mb-4">
            No client templates exist. Create one under Settings → Templates.
          </div>
        ) : (
          <>
            <label className="label">Template</label>
            <select className="input mb-3" value={templateId} onChange={e => setTemplateId(parseInt(e.target.value, 10))}>
              {clientTemplates.map(t => <option key={t.id} value={t.id}>{t.name}{t.is_default ? ' (default)' : ''}</option>)}
            </select>

            <label className="label">Client bucket</label>
            <select className="input mb-1" value={bucket} onChange={e => { setBucket(e.target.value); setAutoMatched(false); }}>
              <option value="">— pick a bucket —</option>
              {buckets.map(b => <option key={b} value={b}>{b}</option>)}
            </select>
            <div className="text-xs text-gray-500 mb-3">
              {autoMatched && bucket
                ? <>Auto-matched from vertical "{order.business_vertical}" → <strong>{bucket}</strong></>
                : (order.business_vertical
                    ? <>No automatic match for vertical "{order.business_vertical}". Pick manually, or add it under Settings → Templates → matches.</>
                    : <>Order has no vertical. Pick manually.</>
                  )}
            </div>

            {!hasMapping && bucket && (
              <div className="card p-3 bg-red-50 border-red-200 text-sm text-red-800 mb-3">
                ⚠ Bucket "<strong>{bucket}</strong>" has no recipients configured. Edit the template first.
              </div>
            )}

            {hasMapping && (
              <div className="card p-3 bg-gray-50 text-sm mb-3">
                <div className="text-xs text-gray-500 mb-1">Recipients</div>
                <div className="text-gray-800 mb-2">{mapping.recipients.join(', ')}</div>
                <div className="text-xs text-gray-500 mb-1">Subject (preview)</div>
                <div className="font-mono text-xs text-gray-800">{renderSubjectPreview()}</div>
              </div>
            )}

            <label className="label">Attachment (required, max 10 MB)</label>
            <input type="file" className="block w-full text-sm" onChange={onFileChange} />
            {file && <div className="text-xs text-gray-500 mt-1">{file.name} ({(file.size/1024).toFixed(0)} KB)</div>}
            {fileError && <div className="text-xs text-red-700 mt-1">{fileError}</div>}

            {error && <div className="text-red-700 text-sm mt-3">{error}</div>}

            <div className="flex justify-end gap-2 mt-4">
              <button className="btn-secondary" disabled={sending} onClick={onClose}>Cancel</button>
              <button
                className="btn-primary"
                disabled={sending || !file || !hasMapping || !templateId}
                onClick={send}
              >
                {sending ? 'Sending…' : 'Send email'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
