import TwoPillStatus from './TwoPillStatus';

export default function OrdersTable({ orders, showStatus = true }) {
  if (!orders || orders.length === 0) {
    return (
      <div className="card p-8 text-center text-gray-500">No orders.</div>
    );
  }

  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wide">
            <tr>
              <th className="text-left px-4 py-3">Order ID</th>
              <th className="text-left px-4 py-3">Order name</th>
              <th className="text-left px-4 py-3">Account</th>
              <th className="text-left px-4 py-3">Vertical</th>
              <th className="text-left px-4 py-3 whitespace-nowrap">First Provision Date</th>
              {showStatus && <th className="text-left px-4 py-3 whitespace-nowrap">Send Status</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {orders.map(o => (
              <tr key={o.matchcraft_order_id} className="hover:bg-gray-50">
                <td className="px-4 py-3 font-mono text-xs text-gray-700">{o.matchcraft_order_id}</td>
                <td className="px-4 py-3 text-gray-900">{o.name || <span className="text-gray-400">—</span>}</td>
                <td className="px-4 py-3 text-gray-700">
                  {o.account_name || <span className="text-gray-400">—</span>}
                  {o.account_id && (
                    <span className="ml-2 text-xs text-gray-400 font-mono">#{o.account_id}</span>
                  )}
                </td>
                <td className="px-4 py-3 text-gray-700">{o.business_vertical || <span className="text-gray-400">—</span>}</td>
                <td className="px-4 py-3 text-gray-700 whitespace-nowrap">{o.first_activation_date || <span className="text-gray-400">—</span>}</td>
                {showStatus && (
                  <td className="px-4 py-3">
                    <TwoPillStatus fulfillment={o.fulfillment_status} client={o.client_status} />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
