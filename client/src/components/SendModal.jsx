import { useEffect, useState } from 'react';

// Three phases: 'pick' (template picker + confirm), 'progress' (live counter), 'done' (summary).
// Pass importId for import-scoped sends, OR sendUrl+statusUrl for direct order sends.
// marketMode=true skips the template picker — each order uses its own market's template.
export default function SendModal({ importId, sendUrl, statusUrl, orderCount, orderIds, sendKind, templates, marketMode, marketSummary, onClose, onComplete }) {
  const defaultTemplate = templates.find(t => t.is_default) || templates[0];
  const [phase, setPhase] = useState('pick');
  const [templateId, setTemplateId] = useState(defaultTemplate?.id || '');
  const [error, setError] = useState('');
  const [job, setJob] = useState(null);
  const [retrying, setRetrying] = useState(false);

  const tmpl = templates.find(t => t.id === templateId);
  const recipients = tmpl?.recipients || [];

  async function start(retry = false) {
    setError('');
    setRetrying(retry);
    try {
      const url = sendUrl
        ? sendUrl
        : (retry ? `/api/imports/${importId}/send/retry` : `/api/imports/${importId}/send`);
      const body = (sendUrl || !retry)
        ? { ...(marketMode ? {} : { templateId }), ...(orderIds && orderIds.length ? { orderIds } : {}) }
        : {};
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok || !json.jobId) {
        throw new Error(json.error || 'Failed to start job');
      }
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
        if (json.done) {
          setPhase('done');
          if (onComplete) onComplete();
          return;
        }
      } catch (e) {
        // poll errors are usually transient; keep trying
      }
      setTimeout(tick, 500);
    };
    tick();
    return () => { cancelled = true; };
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => phase === 'progress' ? null : onClose()}>
      <div className="card max-w-lg w-full p-6 bg-white" onClick={e => e.stopPropagation()}>
        {phase === 'pick' && !marketMode && (
          <>
            <h2 className="text-lg font-bold mb-2">
              Send to {sendKind === 'client' ? 'Client' : 'Fulfillment'}
            </h2>
            <p className="text-sm text-gray-600 mb-4">
              Sending will fire <strong>{orderCount}</strong> separate email{orderCount === 1 ? '' : 's'} —
              one per order. The subject and body are rendered per order using the chosen template.
            </p>

            <label className="label">Template</label>
            <select className="input mb-3" value={templateId} onChange={e => setTemplateId(parseInt(e.target.value, 10))}>
              {templates.map(t => (
                <option key={t.id} value={t.id}>
                  {t.name} {t.is_default ? '(default)' : ''}
                </option>
              ))}
            </select>

            <div className="card p-3 bg-gray-50 mb-4 text-sm">
              <div className="text-xs text-gray-500 mb-1">Subject template</div>
              <div className="font-mono text-xs text-gray-700 mb-2">{tmpl?.subject}</div>
              <div className="text-xs text-gray-500 mb-1">Recipients</div>
              {recipients.length > 0 ? (
                <div className="text-gray-700">{recipients.join(', ')}</div>
              ) : (
                <div className="text-amber-700 text-xs">⚠ No recipients set on this template. Edit it first.</div>
              )}
            </div>

            {error && <div className="text-red-700 text-sm mb-3">{error}</div>}

            <div className="flex justify-end gap-2">
              <button className="btn-secondary" onClick={onClose}>Cancel</button>
              <button
                className="btn-primary"
                disabled={!templateId || recipients.length === 0}
                onClick={() => start(false)}
              >
                Send {orderCount} email{orderCount === 1 ? '' : 's'}
              </button>
            </div>
          </>
        )}

        {phase === 'pick' && marketMode && (
          <>
            <h2 className="text-lg font-bold mb-2">Send to Client — Market Mode</h2>
            <p className="text-sm text-gray-600 mb-3">
              Each order will be sent to its own market's inbox using that market's template.
              <strong> {orderCount} email{orderCount === 1 ? '' : 's'}</strong> will be fired.
            </p>
            {marketSummary && marketSummary.length > 0 && (
              <div className="rounded-lg border border-gray-200 overflow-hidden mb-4 max-h-60 overflow-y-auto">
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
            {error && <div className="text-red-700 text-sm mb-3">{error}</div>}
            <div className="flex justify-end gap-2">
              <button className="btn-secondary" onClick={onClose}>Cancel</button>
              <button className="btn-primary" onClick={() => start(false)}>
                Send {orderCount} email{orderCount === 1 ? '' : 's'}
              </button>
            </div>
          </>
        )}

        {phase === 'progress' && job && (
          <>
            <h2 className="text-lg font-bold mb-2">Sending…</h2>
            <p className="text-sm text-gray-600 mb-4">
              {job.sent + job.failed} of {job.total} processed. {job.failed > 0 && <span className="text-red-600">{job.failed} failed.</span>}
            </p>
            <div className="w-full bg-gray-200 rounded-full h-2 mb-4 overflow-hidden">
              <div
                className="bg-brand-600 h-2 transition-all"
                style={{ width: `${Math.round(((job.sent + job.failed) / Math.max(1, job.total)) * 100)}%` }}
              />
            </div>
            <div className="text-xs text-gray-500">Don't close this window until it finishes.</div>
          </>
        )}

        {phase === 'done' && job && (
          <>
            <h2 className="text-lg font-bold mb-2">
              {job.failed === 0 ? '✓ Done' : '⚠ Done with errors'}
            </h2>
            <div className="text-sm text-gray-700 mb-4">
              <strong>{job.sent}</strong> sent · <strong className={job.failed > 0 ? 'text-red-600' : 'text-gray-700'}>{job.failed}</strong> failed
              {' '}· {job.total} total
            </div>

            {job.errors && job.errors.length > 0 && (
              <div className="card p-3 bg-red-50 border-red-200 mb-4 max-h-48 overflow-auto">
                <div className="text-xs font-semibold text-red-800 mb-2">Errors:</div>
                <ul className="text-xs text-red-800 space-y-1">
                  {job.errors.map((e, i) => (
                    <li key={i}>
                      <span className="font-mono">{e.orderId}</span>: {e.error}
                    </li>
                  ))}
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
