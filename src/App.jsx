import { useEffect, useState } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Menu } from 'lucide-react';
import Sidebar from './components/Sidebar.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Projects from './pages/Projects.jsx';
import ProjectDetail from './pages/ProjectDetail.jsx';
import Finance from './pages/Finance.jsx';
import Materials from './pages/Materials.jsx';
import Team from './pages/Team.jsx';
import Library from './pages/Library.jsx';
import Settings from './pages/Settings.jsx';
import ReportsHome from './pages/ReportsHome.jsx';
import ReportView from './pages/ReportView.jsx';
import DeleteLogs from './pages/DeleteLogs.jsx';
import Login from './pages/Login.jsx';
import { getToken } from './data/storage/apiStore.js';
import { ensureData, db } from './data/db.js';
import { useAccess, moduleOfPath } from './data/access.js';

// Sends a role to its first allowed page when it opens one it has no access to.
function Guard({ children }) {
  const access = useAccess();
  const { pathname } = useLocation();
  const module = moduleOfPath(pathname);
  if (!access.ready || !module || access.can(module)) return children;
  if (access.firstPath && access.firstPath !== pathname) return <Navigate to={access.firstPath} replace />;
  return <div className="empty"><h3>No access</h3><p>Your role has no modules switched on. Ask the admin to give you access in Settings → Roles &amp; access.</p></div>;
}

export default function App() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(null);
  const [dataVersion] = useState(0);

  // Phone / tablet: the sidebar slides in from the left and closes when a page is picked.
  const [navOpen, setNavOpen] = useState(false);
  const location = useLocation();
  useEffect(() => setNavOpen(false), [location.pathname, location.search]);
  useEffect(() => {
    document.body.classList.toggle('nav-open', navOpen);
    const esc = (e) => e.key === 'Escape' && setNavOpen(false);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [navOpen]);

  const needsLogin = db.name === 'api';
  const [loggedIn, setLoggedIn] = useState(() => !needsLogin || !!getToken());
  // An emailed reset link (?reset=…) opens the new-password screen even when already signed in.
  const [resetLink, setResetLink] = useState(() => needsLogin && new URLSearchParams(location.search).has('reset'));

  useEffect(() => {
    const out = () => { setLoggedIn(false); setReady(false); };
    window.addEventListener('bl:logout', out);
    return () => window.removeEventListener('bl:logout', out);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', 'light');
    if (!loggedIn) return;
    setError(null);
    ensureData().then(() => setReady(true)).catch((e) => setError(e.message));
  }, [loggedIn]);

  if (!loggedIn || resetLink) return <Login onDone={() => { setResetLink(false); setLoggedIn(true); }} />;

  return (
    <div className={'shell' + (navOpen ? ' nav-open' : '')}>
      <Sidebar />
      <div className="nav-backdrop" onClick={() => setNavOpen(false)} />
      <div className="main">
        <header className="mobile-bar">
          <button className="mobile-menu" onClick={() => setNavOpen(true)} aria-label="Open menu"><Menu size={22} /></button>
          <span className="co-avatar">SC</span>
          <b>Shriji Construction</b>
        </header>
        <div className="content">
          {error ? (
            <div className="empty"><h3>Could not load data</h3><p>{error}</p></div>
          ) : !ready ? (
            <div className="loading"><div className="spinner" /></div>
          ) : (
            <ErrorBoundary key={location.pathname}><Guard><Routes>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/projects" element={<Projects />} />
              <Route path="/projects/:id" element={<ProjectDetail />} />
              <Route path="/finance" element={<Finance />} />
              <Route path="/materials" element={<Materials />} />
              <Route path="/team" element={<Team />} />
              <Route path="/library" element={<Library />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/delete-logs" element={<DeleteLogs />} />
              <Route path="/reports" element={<ReportsHome />} />
              <Route path="/reports/:id" element={<ReportView key={dataVersion} />} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes></Guard></ErrorBoundary>
          )}
        </div>
      </div>
    </div>
  );
}
