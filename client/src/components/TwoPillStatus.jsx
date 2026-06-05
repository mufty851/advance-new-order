function Pill({ status, label }) {
  const cls = status === 'sent'
    ? 'bg-green-100 text-green-800'
    : status === 'failed'
    ? 'bg-red-100 text-red-800'
    : 'bg-gray-100 text-gray-500';
  const glyph = status === 'sent' ? '✓' : status === 'failed' ? '✗' : '—';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${cls}`} title={`${label}: ${status || 'not sent'}`}>
      {glyph} {label}
    </span>
  );
}

export default function TwoPillStatus({ fulfillment, client }) {
  return (
    <div className="flex flex-col gap-1 items-start">
      <Pill status={fulfillment} label="F" />
      <Pill status={client} label="C" />
    </div>
  );
}
