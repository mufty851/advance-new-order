import { useRef, useState } from 'react';

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB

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

function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

// Three phases: 'pick', 'progress', 'done'.
// marketMode=true: show per-order routing table, file attachment picker, editable subject/body.
export default function SendModal({
  importId, sendUrl, statusUrl,
  orderCount, orderIds, sendKind, templates,
  marketMode, marketSummary,
  onClose, onComplete,
}) {
  const defaultTemplate = templates.find(t => t.is_default) || templates[0];
  const [phase, setPhase] = useState('pick');
  const [templateId, setTemplateId] = useState(defaultTemplate?.id || '');
  const [error, setError] = useState('');
  const [job, setJob] = useState(null);
  const [retrying, setRetrying] = useState(false);

  // Attachment state (market mode)
  const fileInputRef = useRef(null);
  const [attachedFile, setAttachedFile] = useState(null); // { name, size, mime, base64 }
  const [attachError, setAttachError] = useState('');
  const [noFileWarning, setNoFileWarning] = useState(false);

  // Editable message (market mode) — each order uses its market's subject/body by default
  // We allow editing a global override subject/body that will be used for all orders in this batch.
  // If blank, the per-market template is used.
  const [subjectOverride, setSubjectOverride] = useState('');
  const [bodyOverride, setBodyOverride] = useState('');
  const [showMessageEditor, setShowMessageEditor] = useState(false);

  const tmpl = templates.find(t => t.id === templateId);
  const recipients = tmpl?.recipients || [];

  async function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setAttachError('');
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setAttachError(`File too large (${formatBytes(file.size)}). Max 10 MB.`);
      e.target.value = '';
      return;
    }
    try {
      const base64 = await readFileAsBase64(file);
      setAttachedFile({ name: file.name, size: file.size, mime: file.type || 'application/octet-stream', base64 });
      setNoFileWarning(false);
    } catch {
      setAttachError('Failed to read file.');
    }
    e.target.value = '';
  }

  async function start(retry = false) {
    setError('');
    setRetrying(retry);
    try {
      const url = sendUrl
        ? sendUrl
        : (retry ? `/api/imports/${importId}/send/retry` : `/api/imports/${importId}/send`);

      let body;
      if (marketMode) {
        body = { orderIds: orderIds && orderIds.length ? orderIds : undefined };
        if (attachedFile) body.attachment = { base64: attachedFile.base64, name: attachedFile.name, mime: attachedFile.mime };
        if (subjectOverride.trim()) body.subjectOverride = subjectOverride.trim();
        if (bodyOverride.trim()) body.bodyOverride = bodyOverride.trim();
      } else {
        body = (sendUrl || !retry) ? { templateId, ...(orderIds && orderIds.length ? { orderIds } : {}) } : {};
      }

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok || !json.jobId) throw new Error(json.error || 'Failed to start job');
      setPhase('progress');
      setJob({ jobId: json.jobId, total: json.total, sent: 0, failed: 0, done: false, errors: [] });
      pollStatus(json.jobId);
    } catch (e) {
      setError(e.message);
      setRetrying(false);
    }
  }

  function pollStatus(jobId) {
    let cancelled = false;
    const tick = async () => {
      if (cancelled) return;
      try {
        const res = await fetch(statusUrl ? `${statusUrl}/${jobId}` : `/api/imports/${importId}/send/status/${jobId}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        setJob(json);
        if (json.done) { setPhase('done'); if (onComplete) onComplete(); return; }
      } catch { /* transient — keep polling */ }
      setTimeout(tick, 500);
    };
    tick();
    return () => { cancelled = true; };
  }

  function handleSendClick() {
    if (marketMode && !attachedFile && !noFileWarning) {
      setNoFileWarning(true); // show warning, wait for confirm
      return;
    }
    setNoFileWarning(false);
    start(false);
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => phase === 'progress' ? null : onClose()}>
      <div className="card max-w-xl w-full p-6 bg-white max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>

        {/* ── Pick phase — standard fulfillment ── */}
        {phase === 'pick' && !marketMode && (
          <>
            <h2 className="text-lg font-bold mb-2">Send to Fulfillment</h2>
            <p className="text-sm text-gray-600 mb-4">
              Sending will fire <strong>{orderCount}</strong> separate email{orderCount === 1 ? '' : 's'} — one per order.
            </p>
            <label className="label">Template</label>
            <select className="input mb-3" value={templateId} onChange={e => setTemplateId(parseInt(e.target.value, 10))}>
              {templates.map(t => <option key={t.id} value={t.id}>{t.name}{t.is_default ? ' (default)' : ''}</option>)}
            </select>
            <div className="card p-3 bg-gray-50 mb-4 text-sm">
              <div className="text-xs text-gray-500 mb-1">Subject template</div>
              <div className="font-mono text-xs text-gray-700 mb-2">{tmpl?.subject}</div>
              <div className="text-xs text-gray-500 mb-1">Recipients</div>
              {recipients.length > 0
                ? <div className="text-gray-700">{recipients.join(', ')}</div>
                : <div className="text-amber-700 text-xs">⚠ No recipients set on this template.</div>}
            </div>
            {error && <div className="text-red-700 text-sm mb-3">{error}</div>}
            <div className="flex justify-end gap-2">
              <button className="btn-secondary" onClick={onClose}>Cancel</button>
              <button className="btn-primary" disabled={!templateId || recipients.length === 0} onClick={() => start(false)}>
                Send {orderCount} email{orderCount === 1 ? '' : 's'}
              </button>
            </div>
          </>
        )}

        {/* ── Pick phase — market (client) mode ── */}
        {phase === 'pick' && marketMode && (
          <>
            <h2 className="text-lg font-bold mb-1">Send to Client</h2>
            <p className="text-sm text-gray-600 mb-4">
              Each order will be sent to its market's inbox using that market's template.{' '}
              <strong>{orderCount} email{orderCount === 1 ? '' : 's'}</strong> will be fired.
            </p>

            {/* Per-order routing summary */}
            {marketSummary && marketSummary.length > 0 && (
              <div className="rounded-lg border border-gray-200 overflow-hidden mb-4 max-h-44 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="bg-gray-50 border-b border-gray-200">
                    <tr>
                      <th className="text-left px-3 py-2 text-gray-500 font-medium">Order</th>
                      <th className="text-left px-3 py-2 text-gray-500 font-medium">Market</th>
                      <th className="text-left px-3 py-2 text-gray-500 font-medium">Template</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {marketSummary.map((row, i) => (
                      <tr key={i}>
                        <td className="px-3 py-2 text-gray-700 truncate max-w-[140px]">{row.orderName}</td>
                        <td className="px-3 py-2">
                          <span className="inline-flex items-center text-xs font-medium text-brand-700 bg-brand-50 border border-brand-200 rounded-full px-2 py-0.5">{row.marketName}</span>
                        </td>
                        <td className="px-3 py-2 text-gray-500">{row.templateName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Attachment */}
            <div className="mb-4">
              <div className="flex items-center justify-between mb-1">
                <label className="label mb-0">Attach recommendation file</label>
                <span className="text-xs text-gray-400">Max 10 MB</span>
              </div>
              {attachedFile ? (
                <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-brand-200 bg-brand-50 text-sm">
                  <svg className="h-4 w-4 text-brand-600 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M18.375 12.739l-7.693 7.693a4.5 4.5 0 01-6.364-6.364l10.94-10.94A3 3 0 1119.5 7.372L8.552 18.32m.009-.01l-.01.01m5.699-9.941l-7.81 7.81a1.5 1.5 0 002.112 2.13" />
                  </svg>
                  <span className="text-gray-800 font-medium truncate flex-1">{attachedFile.name}</span>
                  <span className="text-gray-500 text-xs flex-shrink-0">{formatBytes(attachedFile.size)}</span>
                  <button onClick={() => setAttachedFile(null)} className="text-gray-400 hover:text-red-600 flex-shrink-0">✕</button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full px-3 py-2 rounded-lg border-2 border-dashed border-gray-300 text-sm text-gray-500 hover:border-brand-400 hover:text-brand-600 transition-colors text-left"
                >
                  Click to attach a file…
                </button>
              )}
              <input ref={fileInputRef} type="file" className="hidden" onChange={handleFileChange} />
              {attachError && <p className="text-xs text-red-600 mt-1">{attachError}</p>}
            </div>

            {/* No-file warning banner */}
            {noFileWarning && !attachedFile && (
              <div className="mb-4 px-3 py-3 rounded-lg border border-amber-300 bg-amber-50 text-sm text-amber-800">
                <strong>No file attached.</strong> The client will receive the email without a recommendation file.
                <div className="flex gap-2 mt-2">
                  <button
                    className="text-xs font-medium px-3 py-1.5 rounded-lg bg-amber-100 border border-amber-300 hover:bg-amber-200 transition-colors"
                    onClick={() => setNoFileWarning(false)}
                  >
                    Go back and attach
                  </button>
                  <button
                    className="text-xs font-medium px-3 py-1.5 rounded-lg bg-amber-700 text-white hover:bg-amber-800 transition-colors"
                    onClick={() => { setNoFileWarning(false); start(false); }}
                  >
                    Send anyway
                  </button>
                </div>
              </div>
            )}

            {/* Optional message editor */}
            <div className="mb-4">
              <button
                type="button"
                className="text-xs text-brand-600 hover:underline font-medium"
                onClick={() => setShowMessageEditor(v => !v)}
              >
                {showMessageEditor ? '▾ Hide message editor' : '▸ Edit message before sending (optional)'}
              </button>
              {showMessageEditor && (
                <div className="mt-3 space-y-3">
                  <p className="text-xs text-gray-500">Leave blank to use each market's default template. These fields override subject/body for all orders in this batch.</p>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Subject override</label>
                    <input
                      className="input w-full text-sm"
                      placeholder="Leave blank to use market template subject…"
                      value={subjectOverride}
                      onChange={e => setSubjectOverride(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Body override</label>
                    <textarea
                      className="input w-full font-mono text-sm"
                      rows={6}
                      placeholder="Leave blank to use market template body…"
                      value={bodyOverride}
                      onChange={e => setBodyOverride(e.target.value)}
                    />
                  </div>
                </div>
              )}
            </div>

            {error && <div className="text-red-700 text-sm mb-3">{error}</div>}
            <div className="flex justify-end gap-2">
              <button className="btn-secondary" onClick={onClose}>Cancel</button>
              <button className="btn-primary" onClick={handleSendClick}>
                Send {orderCount} email{orderCount === 1 ? '' : 's'}
              </button>
            </div>
          </>
        )}

        {/* ── Progress ── */}
        {phase === 'progress' && job && (
          <>
            <h2 className="text-lg font-bold mb-2">Sending…</h2>
            <p className="text-sm text-gray-600 mb-4">
              {job.sent + job.failed} of {job.total} processed.{job.failed > 0 && <span className="text-red-600"> {job.failed} failed.</span>}
            </p>
            <div className="w-full bg-gray-200 rounded-full h-2 mb-4 overflow-hidden">
              <div className="bg-brand-600 h-2 transition-all" style={{ width: `${Math.round(((job.sent + job.failed) / Math.max(1, job.total)) * 100)}%` }} />
            </div>
            <div className="text-xs text-gray-500">Don't close this window until it finishes.</div>
          </>
        )}

        {/* ── Done ── */}
        {phase === 'done' && job && (
          <>
            <h2 className="text-lg font-bold mb-2">{job.failed === 0 ? '✓ Done' : '⚠ Done with errors'}</h2>
            <div className="text-sm text-gray-700 mb-4">
              <strong>{job.sent}</strong> sent · <strong className={job.failed > 0 ? 'text-red-600' : ''}>{job.failed}</strong> failed · {job.total} total
            </div>
            {job.errors && job.errors.length > 0 && (
              <div className="card p-3 bg-red-50 border-red-200 mb-4 max-h-48 overflow-auto">
                <div className="text-xs font-semibold text-red-800 mb-2">Errors:</div>
                <ul className="text-xs text-red-800 space-y-1">
                  {job.errors.map((e, i) => <li key={i}><span className="font-mono">{e.orderId}</span>: {e.error}</li>)}
                </ul>
              </div>
            )}
            <div className="flex justify-end gap-2">
              {job.failed > 0 && (
                <button className="btn-secondary" disabled={retrying} onClick={() => start(true)}>
                  {retrying ? 'Retrying…' : `Retry ${job.failed} failed`}
                </button>
              )}
              <button className="btn-primary" onClick={onClose}>Close</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
