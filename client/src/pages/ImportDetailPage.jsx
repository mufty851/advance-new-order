import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import OrdersTable from '../components/OrdersTable';
import SendModal from '../components/SendModal';

function formatDate(s) {
  if (!s) return '—';
  const d = new Date(s.replace(' ', 'T') + (s.includes('Z') ? '' : 'Z'));
  if (isNaN(d.getTime())) return s;
  return d.toLocaleString();
}

function StatusPill({ batch }) {
  if (!batch.send_status) return null;
  if (batch.send_status === 'all_sent') {
    return <span className="pill bg-green-100 text-green-800">✓ All sent ({batch.sent_count})</span>;
  }
  if (batch.send_status === 'partial') {
    return <span className="pill bg-amber-100 text-amber-800">⚠ Partial: {batch.sent_count} sent, {batch.failed_count} failed</span>;
  }
  if (batch.send_status === 'failed') {
    return <span className="pill bg-red-100 text-red-800">✗ All failed ({batch.failed_count})</span>;
  }
  return null;
}

export default function ImportDetailPage() {
  const { id } = useParams();
  const [batch, setBatch] = useState(null);
  const [error, setError] = useState('');
  const [templates, setTemplates] = useState([]);
  const [showSendModal, setShowSendModal] = useState(false);

  function load() {
    setError('');
    fetch(`/api/imports/${id}`)
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then(setBatch)
      .catch(e => setError(e.message));
  }

  useEffect(() => {
    load();
    fetch('/api/templates').then(r => r.ok ? r.json() : []).then(setTemplates).catch(() => setTemplates([]));
  }, [id]);

  const canSend = templates.length > 0 && batch && batch.orders.length > 0;
  const sendBlockedReason = !canSend
    ? (templates.length === 0
        ? 'Create a template first.'
        : (batch && batch.orders.length === 0 ? 'No orders in this batch.' : null))
    : null;

  return (
    <div className="max-w-7xl mx-auto px-6 py-8">
      <Link to="/" className="text-brand-700 hover:underline text-sm">← Back to imports</Link>
      <div className="flex items-center justify-between mt-2 mb-4 gap-4">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold">Import #{id}</h1>
          {batch && <StatusPill batch={batch} />}
        </div>
        <div className="flex items-center gap-2">
          {batch && batch.orders.length > 0 && (
            <a
              href={`/api/imports/${id}/export.csv`}
              className="btn-secondary whitespace-nowrap"
              download
            >
              Download CSV
            </a>
          )}
          {batch && batch.orders.length > 0 && (
            <button
              className="btn-primary whitespace-nowrap"
              disabled={!canSend}
              title={sendBlockedReason || ''}
              onClick={() => setShowSendModal(true)}
            >
              Send to Fulfillment
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="card p-4 mb-4 bg-red-50 border-red-200 text-red-800 text-sm">
          {error}
        </div>
      )}

      {!batch && !error && <div className="text-gray-500 text-sm">Loading…</div>}

      {batch && (
        <>
          <div className="card p-4 mb-6 grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div>
              <div className="label">Scraped at</div>
              <div className="text-gray-700">{formatDate(batch.scraped_at)}</div>
            </div>
            <div>
              <div className="label">Imported at</div>
              <div className="text-gray-700">{formatDate(batch.imported_at)}</div>
            </div>
            <div>
              <div className="label">Last sent at</div>
              <div className="text-gray-700">{batch.last_sent_at ? formatDate(batch.last_sent_at) : '—'}</div>
            </div>
          </div>

          <div className="text-xs text-gray-500 mb-3">
            {batch.orders.length} order{batch.orders.length === 1 ? '' : 's'} in this batch
          </div>
          <OrdersTable orders={batch.orders} />
        </>
      )}

      {showSendModal && batch && (
        <SendModal
          importId={parseInt(id, 10)}
          orderCount={batch.orders.length}
          templates={templates}
          onClose={() => setShowSendModal(false)}
          onComplete={() => { load(); }}
        />
      )}
    </div>
  );
}
