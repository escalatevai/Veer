import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import './styles.css';
import { api, ApiError } from './api';
import { Layout, Loading, MeContext, type Me } from './components';
import { Alerts, Dashboard, Login, Search } from './pages/core';
import { Contacts, Setup } from './pages/ops';
import { Sources } from './pages/sources';
import { AiReview } from './pages/ai';
import { Briefing } from './pages/briefing';
import { Insights } from './pages/insights';
import { Emerging } from './pages/emerging';
import { AmecDetail, AmecList } from './pages/amec';
import { Approvals } from './pages/approvals';
import { Tasks } from './pages/tasks';
import { CampaignDetail, Campaigns, PublicReport, ReportDetail, Reports } from './pages/work';

// Apply a saved light/dark choice before the first paint (CSP blocks inline scripts).
try {
  const saved = localStorage.getItem('veer:theme');
  if (saved === 'light' || saved === 'dark') document.documentElement.classList.add(saved);
  else document.documentElement.classList.add('dark');
} catch { /* storage may be unavailable */ }

function App() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const load = useCallback(() => {
    api<Me>('GET', '/auth/me').then(setMe).catch((e) => { if (e instanceof ApiError && e.status === 401) setMe(null); else setMe(null); });
  }, []);
  useEffect(load, [load]);

  // Public client report links need no session.
  if (location.pathname.startsWith('/r/')) {
    return <BrowserRouter><Routes><Route path="/r/:token" element={<PublicReport />} /></Routes></BrowserRouter>;
  }
  if (me === undefined) return <main className="main"><Loading /></main>;
  if (me === null) return <Login onDone={load} />;
  return (
    <MeContext.Provider value={{ me, reload: load }}>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="briefing" element={<Briefing />} />
            <Route path="insights" element={<Insights />} />
            <Route path="emerging" element={<Emerging />} />
            <Route path="amec" element={<AmecList />} />
            <Route path="amec/:id" element={<AmecDetail />} />
            <Route path="approvals" element={<Approvals />} />
            <Route path="tasks" element={<Tasks />} />
            <Route path="search" element={<Search />} />
            <Route path="alerts" element={<Alerts />} />
            <Route path="ai" element={<AiReview />} />
            <Route path="campaigns" element={<Campaigns />} />
            <Route path="campaigns/:id" element={<CampaignDetail />} />
            <Route path="reports" element={<Reports />} />
            <Route path="reports/:id" element={<ReportDetail />} />
            <Route path="sources" element={<Sources />} />
            <Route path="contacts" element={<Contacts />} />
            <Route path="setup" element={<Setup />} />
            <Route path="*" element={<p>Page not found.</p>} />
          </Route>
        </Routes>
      </BrowserRouter>
    </MeContext.Provider>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
