import { BrowserRouter, Routes, Route, NavLink, Navigate, useParams } from 'react-router-dom';
import HomePage from './pages/HomePage';
import OrdersPage from './pages/OrdersPage';
import TemplatesPage from './pages/TemplatesPage';
import SentEmailsPage from './pages/SentEmailsPage';
import ExtensionPage from './pages/ExtensionPage';
import MarketsPage from './pages/MarketsPage';
import SettingsLayout from './pages/SettingsLayout';
import SettingsGeneralPage from './pages/SettingsGeneralPage';

// Redirect /imports/:id → /orders?importId=:id
function ImportDetailRedirect() {
  const { id } = useParams();
  return <Navigate to={`/orders?importId=${id}`} replace />;
}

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
          <NavLink to="/orders" className={linkClass}>All Orders</NavLink>
          <NavLink to="/sent" className={linkClass}>Email Log</NavLink>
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
            <Route path="/fulfilled" element={<Navigate to="/orders?fulfillmentStatus=sent" replace />} />
            <Route path="/sent-to-client" element={<Navigate to="/orders?clientStatus=sent" replace />} />
            <Route path="/sent" element={<SentEmailsPage />} />
            <Route path="/imports/:id" element={<ImportDetailRedirect />} />

            {/* Settings is now a layout with sub-tabs */}
            <Route path="/settings" element={<SettingsLayout />}>
              <Route index element={<SettingsGeneralPage />} />
              <Route path="markets" element={<MarketsPage />} />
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
