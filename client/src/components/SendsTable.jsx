function formatDate(s) {
  if (!s) return '—';
  const d = new Date(s.replace(' ', 'T') + (s.includes('Z') ? '' : 'Z'));
  if (isNaN(d.getTime())) return s;
  return d.toLocaleString();
}

function StatusBadge({ status }) {
  if (status === 'sent') return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800 whitespace-nowrap">✓ Sent</span>;
  if (status === 'failed') return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800 whitespace-nowrap">✗ Failed</span>;
  return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-700 whitespace-nowrap">{status || '—'}</span>;
}

function KindBadge({ kind }) {
  if (kind === 'client') return <span className="pill bg-purple-100 text-purple-800">Client</span>;
  return <span className="pill bg-blue-100 text-blue-800">Fulfillment</span>;
}

function humanSize(bytes) {
  if (bytes == null) return '';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' KB';
  return (bytes / 1024 / 1024).toFixed(1) + ' MB';
}

export default function SendsTable({ rows }) {
  if (!rows || rows.length === 0) {
    return <div className="card p-8 text-center text-gray-500">No emails sent yet.</div>;
  }

  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[900px]">
          <thead className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wide">
            <tr>
              <th className="text-left px-4 py-3 whitespace-nowrap w-36">Sent at</th>
              <th className="text-left px-4 py-3 w-24">Kind</th>
              <th className="text-left px-4 py-3 w-20">Order ID</th>
              <th className="text-left px-4 py-3">Order Name</th>
              <th className="text-left px-4 py-3">Account</th>
              <th className="text-left px-4 py-3 w-32">Template</th>
              <th className="text-left px-4 py-3">Recipients</th>
              <th className="text-left px-4 py-3 w-28">Attachment</th>
              <th className="text-left px-4 py-3 w-20">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map(r => (
              <tr key={r.id} className="hover:bg-gray-50 align-top">
                <td className="px-4 py-3 text-gray-700 whitespace-nowrap text-xs">{formatDate(r.sent_at || r.created_at)}</td>
                <td className="px-4 py-3"><KindBadge kind={r.kind} /></td>
                <td className="px-4 py-3 font-mono text-xs text-gray-700">{r.matchcraft_order_id}</td>
                <td className="px-4 py-3 text-gray-900">{r.order_name || <span className="text-gray-400">—</span>}</td>
                <td className="px-4 py-3 text-gray-700 text-xs">
                  {r.account_name || <span className="text-gray-400">—</span>}
                  {r.account_id && <span className="ml-2 text-gray-400 font-mono">#{r.account_id}</span>}
                </td>
                <td className="px-4 py-3 text-gray-700 text-xs">{r.template_name || <span className="text-gray-400">—</span>}</td>
                <td className="px-4 py-3 text-gray-700 text-xs max-w-xs truncate" title={r.recipients}>{r.recipients || <span className="text-gray-400">—</span>}</td>
                <td className="px-4 py-3 text-gray-700 text-xs">
                  {r.attachment_name ? (
                    <span title={`${r.attachment_mime || ''} · ${humanSize(r.attachment_size)}`}>
                      📎 {r.attachment_name} <span className="text-gray-400">({humanSize(r.attachment_size)})</span>
                    </span>
                  ) : (
                    <span className="text-gray-400">—</span>
                  )}
                </td>
                <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
