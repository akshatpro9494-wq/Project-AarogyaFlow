import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AarogyaProvider } from './context/AarogyaContext';
import { LayoutShell } from './components/LayoutShell';

const OverviewPage = lazy(() => import('./pages/OverviewPage'));
const DiscoverCarePage = lazy(() => import('./pages/DiscoverCarePage'));
const HospitalsPage = lazy(() => import('./pages/HospitalsPage'));
const PatientQueueAndMessagesPage = lazy(() => import('./pages/PatientQueueAndMessagesPage'));
const WorkspacesPage = lazy(() => import('./pages/WorkspacesPage'));
const SimulationLabPage = lazy(() => import('./pages/SimulationLabPage'));
const EmergencyPage = lazy(() => import('./pages/EmergencyPage'));
const GovernancePage = lazy(() => import('./pages/GovernancePage'));

function RouteLoader() {
  return (
    <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
      Loading AarogyaFlow workspace...
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AarogyaProvider>
          <LayoutShell>
            <Suspense fallback={<RouteLoader />}>
              <Routes>
                <Route path="/" element={<OverviewPage />} />
                <Route path="/discover" element={<DiscoverCarePage />} />
                <Route path="/hospitals" element={<HospitalsPage />} />
                <Route path="/queue" element={<PatientQueueAndMessagesPage />} />
                <Route path="/workspaces" element={<WorkspacesPage />} />
                <Route path="/simulation" element={<SimulationLabPage />} />
                <Route path="/emergency" element={<EmergencyPage />} />
                <Route path="/governance" element={<GovernancePage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </LayoutShell>
        </AarogyaProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
