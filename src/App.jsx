import { useEffect, useState } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import Sidebar from './components/Sidebar.jsx';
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

export default function App() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(null);
  const [dataVersion] = useState(0);

  const needsLogin = db.name === 'api';
  const [loggedIn, setLoggedIn] = useState(() => !needsLogin || !!getToken());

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

  if (!loggedIn) return <Login onDone={() => setLoggedIn(true)} />;

  return (
    <div className="shell">
      <Sidebar />
      <div className="main">
        <div className="content">
          {error ? (
            <div className="empty"><h3>Could not load data</h3><p>{error}</p></div>
          ) : !ready ? (
            <div className="loading"><div className="spinner" /></div>
          ) : (
            <Routes>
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
            </Routes>
          )}
        </div>
      </div>
    </div>
  );
}
