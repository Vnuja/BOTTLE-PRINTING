import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import GlobalSearch from './GlobalSearch.jsx';

const NAV = [
  { to: '/', label: 'Dashboard', icon: '▦', end: true },
  { to: '/purchases', label: 'Purchases', icon: '🧾' },
  { to: '/batches', label: 'Inventory Batches', icon: '🧪' },
  { to: '/orders', label: 'Production Orders', icon: '📦' },
  { to: '/masters', label: 'Suppliers & Types', icon: '🏭' },
  { to: '/settings', label: 'Settings', icon: '⚙' },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const [theme, setTheme] = useState(document.documentElement.dataset.theme || 'light');
  const [menu, setMenu] = useState(false);
  const loc = useLocation();

  useEffect(() => setMenu(false), [loc.pathname]);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('onefine_theme', next);
    setTheme(next);
  };

  return (
    <div className="shell">
      <aside className={`sidebar ${menu ? 'open' : ''}`}>
        <div className="brand">
          <span className="brand-mark">O</span>
          <div>
            <strong>ONEFINE</strong>
            <small>Bottle Inventory &amp; Production</small>
          </div>
        </div>
        <nav>
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <span className="nav-icon">{n.icon}</span>
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot muted">Module 01 · Bottle System</div>
      </aside>
      {menu && <div className="scrim" onClick={() => setMenu(false)} />}

      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setMenu(true)} aria-label="Open menu">☰</button>
          <GlobalSearch />
          <div className="row gap topbar-right">
            <button className="icon-btn" onClick={toggleTheme} title="Toggle theme" aria-label="Toggle dark/light theme">
              {theme === 'dark' ? '☀' : '☾'}
            </button>
            <div className="user-chip">
              <span className="avatar">{user.name?.[0]?.toUpperCase()}</span>
              <span className="user-meta">
                <strong>{user.name}</strong>
                <small className="muted">{user.role}</small>
              </span>
            </div>
            <button className="btn btn-sm" onClick={logout}>Sign out</button>
          </div>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
