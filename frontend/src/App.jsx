import React, { useCallback, useEffect, useState } from 'react';
import api from './api.js';
import Dashboard from './pages/Dashboard.jsx';
import CompanySetup from './pages/CompanySetup.jsx';
import Research from './pages/Research.jsx';
import Interview from './pages/Interview.jsx';
import SignalStack from './pages/SignalStack.jsx';
import Sources from './pages/Sources.jsx';
import Feed from './pages/Feed.jsx';
import Brief from './pages/Brief.jsx';
import Scheduler from './pages/Scheduler.jsx';
import Settings from './pages/Settings.jsx';
import Internal from './pages/Internal.jsx';

const NAV = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'companies', label: 'Company Setup' },
  { id: 'research', label: 'Research' },
  { id: 'interview', label: 'Interview' },
  { id: 'stack', label: 'Signal Stack' },
  { id: 'sources', label: 'Sources' },
  { id: 'feed', label: 'Feed' },
  { id: 'brief', label: 'Monday Brief' },
  { id: 'scheduler', label: 'Scheduler' },
  { id: 'internal', label: 'Internal Data' },
  { id: 'settings', label: 'Settings' },
];

export default function App() {
  const [page, setPage] = useState('dashboard');
  const [companies, setCompanies] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [loadingCompanies, setLoadingCompanies] = useState(true);

  const loadCompanies = useCallback(async () => {
    setLoadingCompanies(true);
    setLoadError(null);
    try {
      const data = await api.listCompanies();
      const list = Array.isArray(data) ? data : data.companies || [];
      setCompanies(list);
      setActiveId((prev) => {
        if (prev && list.some((c) => String(c.id) === String(prev))) return prev;
        return list.length ? list[0].id : null;
      });
    } catch (err) {
      setLoadError(err);
    } finally {
      setLoadingCompanies(false);
    }
  }, []);

  useEffect(() => {
    loadCompanies();
  }, [loadCompanies]);

  const activeCompany = companies.find((c) => String(c.id) === String(activeId)) || null;

  const go = (id) => {
    setPage(id);
    window.scrollTo(0, 0);
  };

  const shared = {
    companies,
    activeCompany,
    activeId,
    setActiveId,
    reloadCompanies: loadCompanies,
    go,
  };

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          Signal<span>Stack</span>
        </div>
        <div className="tagline">Company Intelligence &amp; Executive Briefing Engine</div>

        <div className="nav-label">Workspace</div>
        {NAV.map((item) => (
          <button
            key={item.id}
            className={`nav ${page === item.id ? 'active' : ''}`}
            onClick={() => go(item.id)}
          >
            {item.label}
          </button>
        ))}

        <div className="company-picker">
          <label htmlFor="company-select">Active company</label>
          {loadingCompanies ? (
            <div className="small" style={{ color: '#94a3b8' }}>Loading companies…</div>
          ) : companies.length === 0 ? (
            <div className="small" style={{ color: '#94a3b8' }}>
              No companies yet — add one under Company Setup.
            </div>
          ) : (
            <select
              id="company-select"
              value={activeId || ''}
              onChange={(e) => setActiveId(e.target.value)}
            >
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          {loadError && (
            <div className="small" style={{ color: '#fca5a5', marginTop: 8 }}>
              Could not reach the API ({String(loadError.message || loadError)}). Check that the
              backend is running.
            </div>
          )}
        </div>
      </aside>

      <main className="main">
        {page === 'dashboard' && <Dashboard {...shared} />}
        {page === 'companies' && <CompanySetup {...shared} />}
        {page === 'research' && <Research {...shared} />}
        {page === 'interview' && <Interview {...shared} />}
        {page === 'stack' && <SignalStack {...shared} />}
        {page === 'sources' && <Sources {...shared} />}
        {page === 'feed' && <Feed {...shared} />}
        {page === 'brief' && <Brief {...shared} />}
        {page === 'scheduler' && <Scheduler {...shared} />}
        {page === 'internal' && <Internal {...shared} />}
        {page === 'settings' && <Settings {...shared} />}
      </main>
    </div>
  );
}
