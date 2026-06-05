import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

function Step({ num, children }) {
  return (
    <li className="flex gap-3 mb-3">
      <span className="flex-none w-7 h-7 rounded-full bg-brand-100 text-brand-700 flex items-center justify-center text-sm font-semibold">
        {num}
      </span>
      <div className="flex-1 text-sm text-gray-700 pt-1">{children}</div>
    </li>
  );
}

export default function ExtensionPage() {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/extension/info')
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then(setInfo)
      .catch(e => setError(e.message));
  }, []);

  return (
    <div className="max-w-3xl">
      <p className="text-sm text-gray-600 mb-6">
        Scrapes order rows from the Matchcraft Superadmin <em>Manage / Campaigns</em> page and sends them to this app.
      </p>

      <div className="card p-5 mb-6 flex items-center justify-between gap-4">
        <div>
          <div className="font-semibold">Advance New Order System</div>
          <div className="text-xs text-gray-500 mt-1">
            {info ? <>Version <span className="font-mono">{info.version}</span> · {info.files.length} files</> : (error || 'Loading…')}
          </div>
        </div>
        <a
          href="/api/extension/download"
          className="btn-primary whitespace-nowrap"
          download
        >
          Download .zip
        </a>
      </div>

      <div className="card p-5 mb-6">
        <h2 className="font-semibold mb-3">Install (one-time, ~1 minute)</h2>
        <ol>
          <Step num={1}>
            Click <strong>Download .zip</strong> above and unzip the file somewhere stable
            (e.g. <span className="font-mono text-xs">~/Documents/advance-new-order-extension</span>).
            The unzipped folder must stay where you put it — Chrome loads it from disk every time it starts.
          </Step>
          <Step num={2}>
            Open <span className="font-mono text-xs">chrome://extensions</span> in Chrome.
          </Step>
          <Step num={3}>
            Toggle <strong>Developer mode</strong> (top right corner of the page).
          </Step>
          <Step num={4}>
            Click <strong>Load unpacked</strong> and select the unzipped folder.
          </Step>
          <Step num={5}>
            Click the puzzle-piece icon in Chrome's toolbar and pin <strong>Advance New Order</strong> so it's one click away.
          </Step>
        </ol>
      </div>

      <div className="card p-5 mb-6">
        <h2 className="font-semibold mb-3">Use it</h2>
        <ol>
          <Step num={1}>
            Open Matchcraft Superadmin and go to <strong>Manage → Campaigns</strong>.
          </Step>
          <Step num={2}>
            Apply your filters (e.g. <em>Tags = No</em>, <em>Status = active</em>) and make sure
            <strong> group by account</strong> is checked. Click <strong>Search</strong>.
          </Step>
          <Step num={3}>
            Click the extension icon in your toolbar.
          </Step>
          <Step num={4}>
            Click <strong>Preview rows on this page</strong> first — it shows the headers it detected
            and the count of accounts and orders. If those numbers don't look right, stop and let me know.
          </Step>
          <Step num={5}>
            If preview looks correct, click <strong>Scrape this page → Send to App</strong>.
            The popup tells you how many orders were imported. New batches appear on the
            {' '}<Link to="/" className="text-brand-700 hover:underline">Imports</Link> page here.
          </Step>
        </ol>
      </div>

      <div className="card p-5">
        <h2 className="font-semibold mb-2">Troubleshooting</h2>
        <ul className="text-sm text-gray-700 space-y-2 list-disc pl-5">
          <li>
            <strong>Popup says "Could not reach the page":</strong> reload the Superadmin tab so the extension can re-attach,
            then try again.
          </li>
          <li>
            <strong>Preview shows 0 orders but you see rows on screen:</strong> make sure <em>group by account</em> is on
            and the search has actually finished (not still loading).
          </li>
          <li>
            <strong>"Orphans" warning:</strong> some orders were scraped without a parent account header. Usually means
            <em> group by account</em> is off. Re-enable it and re-scrape.
          </li>
          <li>
            <strong>App not running:</strong> the extension sends to <span className="font-mono text-xs">http://localhost:3001</span>.
            Make sure you've started the app with <span className="font-mono text-xs">docker-compose up</span>.
          </li>
        </ul>
      </div>
    </div>
  );
}
