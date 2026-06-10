import { NavLink, Outlet } from 'react-router-dom';

export default function SettingsLayout() {
  const tabClass = ({ isActive }) =>
    `px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
      isActive
        ? 'border-brand-600 text-brand-700'
        : 'border-transparent text-gray-600 hover:text-gray-900 hover:border-gray-300'
    }`;

  return (
    <div className="max-w-7xl mx-auto px-6 py-8">
      <h1 className="text-2xl font-bold mb-4">Settings</h1>
      <nav className="border-b border-gray-200 mb-6 flex gap-1">
        <NavLink to="/settings" end className={tabClass}>General</NavLink>
        <NavLink to="/settings/markets" className={tabClass}>Markets</NavLink>
        <NavLink to="/settings/templates" className={tabClass}>Templates</NavLink>
        <NavLink to="/settings/extension" className={tabClass}>Extension</NavLink>
      </nav>
      <Outlet />
    </div>
  );
}
