import { BrowserRouter, Routes, Route, NavLink, Navigate } from 'react-router-dom';
import HomePage from './pages/HomePage';
import OrdersPage from './pages/OrdersPage';
import ImportDetailPage from './pages/ImportDetailPage';
import TemplatesPage from './pages/TemplatesPage';
import SentToFulfillmentPage from './pages/SentToFulfillmentPage';
import SentToClientPage from './pages/SentToClientPage';
import SentEmailsPage from './pages/SentEmailsPage';
import ExtensionPage from './pages/ExtensionPage';
import SettingsLayout from './pages/SettingsLayout';
import SettingsGeneralPage from './pages/SettingsGeneralPage';

function Header() {
  const linkClass = ({ isActive }) =>
    `px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
      isActive ? 'bg-brand-600 text-white' : 'text-gray-700 hover:bg-gray-100'
    }`;

  return (
    <header className="bg-white border-b border-gray-200">
      <div className="max-w-7xl mx-auto px-6 py-3 flex items-center justify-between gap-6">
        <div className="flex items-center gap-3">
          <span className="font-bold text-lg text-brand-700">Advance New Order System</span>
          <span className="pill">Phase 3</span>
        </div>
        <nav className="flex gap-1 flex-wrap justify-end">
          <NavLink to="/" end className={linkClass}>Imports</NavLink>
          <NavLink to="/orders" className={linkClass}>Orders</NavLink>
          <NavLink to="/fulfilled" className={linkClass}>Sent to Fulfillment</NavLink>
          <NavLink to="/sent-to-client" className={linkClass}>Sent to Client</NavLink>
          <NavLink to="/sent" className={linkClass}>Sent</NavLink>
          <NavLink to="/settings" className={linkClass}>Settings</NavLink>
        </nav>
      </div>
    </header>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <div className="min-h-screen flex flex-col">
        <Header />
        <main className="flex-1">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/orders" element={<OrdersPage />} />
            <Route path="/fulfilled" element={<SentToFulfillmentPage />} />
            <Route path="/sent-to-client" element={<SentToClientPage />} />
            <Route path="/sent" element={<SentEmailsPage />} />
            <Route path="/imports/:id" element={<ImportDetailPage />} />

            {/* Settings is now a layout with sub-tabs */}
            <Route path="/settings" element={<SettingsLayout />}>
              <Route index element={<SettingsGeneralPage />} />
              <Route path="templates" element={<TemplatesPage />} />
              <Route path="extension" element={<ExtensionPage />} />
            </Route>

            {/* Redirects from old top-level routes */}
            <Route path="/templates" element={<Navigate to="/settings/templates" replace />} />
            <Route path="/extension" element={<Navigate to="/settings/extension" replace />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}
