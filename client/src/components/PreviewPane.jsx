export default function PreviewPane({ subject, body, recipients, sampleOrder }) {
  return (
    <div className="card p-4 bg-gray-50">
      <div className="text-xs text-gray-500 uppercase tracking-wide mb-2">Preview</div>
      {sampleOrder && (
        <div className="text-xs text-gray-500 mb-3">
          Rendered against order <span className="font-mono">{sampleOrder.matchcraft_order_id}</span>
          {sampleOrder.name && ` (${sampleOrder.name})`}
        </div>
      )}
      <div className="space-y-3 text-sm">
        <div>
          <div className="text-xs font-semibold text-gray-600 mb-1">Recipients</div>
          {recipients && recipients.length > 0 ? (
            <div className="text-gray-700">{recipients.join(', ')}</div>
          ) : (
            <div className="text-amber-700 text-xs">⚠ No recipients set — add at least one to send.</div>
          )}
        </div>
        <div>
          <div className="text-xs font-semibold text-gray-600 mb-1">Subject</div>
          <div className="text-gray-900 font-medium">{subject || <span className="text-gray-400">—</span>}</div>
        </div>
        <div>
          <div className="text-xs font-semibold text-gray-600 mb-1">Body</div>
          <pre className="whitespace-pre-wrap text-gray-700 font-mono text-xs bg-white p-3 rounded border border-gray-200">
            {body || '—'}
          </pre>
        </div>
      </div>
    </div>
  );
}
