import React, { Suspense, lazy, useEffect } from 'react';
import { HashRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { ClerkProvider, useAuth } from '@clerk/react';
import AppLayout from './components/AppLayout';
import { ToastProvider } from './context/ToastContext';
import { setAuthTokenGetter } from './api/axios';

const AuthPage = lazy(() => import('./components/AuthPage'));
const loadDashboardPage = () => import('./pages/DashboardPage');
const DashboardPage = lazy(loadDashboardPage);
const BrowseItemsPage = lazy(() => import('./pages/BrowseItemsPage'));
const ReportItemPage = lazy(() => import('./pages/ReportItemPage'));
const MyItemsPage = lazy(() => import('./pages/MyItemsPage'));
const MyClaimsPage = lazy(() => import('./pages/MyClaimsPage'));
const ClaimsOnMyItemsPage = lazy(() => import('./pages/ClaimsOnMyItemsPage'));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage'));
const AccountSettingsPage = lazy(() => import('./pages/AccountSettingsPage'));

const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

function PageFallback({ label = 'Loading...' }) {
  return (
    <div
      style={{
        minHeight: '45vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'var(--text-secondary)',
        fontWeight: 600,
      }}
    >
      {label}
    </div>
  );
}

function ClerkTokenBridge() {
  const { getToken } = useAuth();
  useEffect(() => {
    setAuthTokenGetter(() => getToken());
  }, [getToken]);
  return null;
}

function ProtectedShell() {
  return (
    <AppLayout>
      <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/items" element={<BrowseItemsPage />} />
          <Route path="/report" element={<ReportItemPage />} />
          <Route path="/my-items" element={<MyItemsPage />} />
          <Route path="/my-claims" element={<MyClaimsPage />} />
          <Route path="/claims-on-my-items" element={<ClaimsOnMyItemsPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/settings" element={<AccountSettingsPage />} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </Suspense>
    </AppLayout>
  );
}

function AuthGate() {
  const { isLoaded, isSignedIn } = useAuth();

  useEffect(() => {
    if (isSignedIn) loadDashboardPage();
  }, [isSignedIn]);

  if (!isLoaded) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--bg-canvas)',
          color: 'var(--text-secondary)',
          fontWeight: 600,
        }}
      >
        Loading Campus Portal...
      </div>
    );
  }


  if (isSignedIn) {
    return <ProtectedShell />;
  }

  return (
    <Suspense fallback={<PageFallback label="Loading sign in..." />}>
      <Routes>
        <Route path="/" element={<AuthPage initialMode="signin" />} />
        <Route path="/register" element={<AuthPage initialMode="signup" />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

function App() {
  if (!PUBLISHABLE_KEY) {
    return (
      <div style={{ padding: 40, textAlign: 'center' }}>
        Missing <code>VITE_CLERK_PUBLISHABLE_KEY</code> in <code>frontend/.env</code>.
      </div>
    );
  }

  return (
    <ClerkProvider publishableKey={PUBLISHABLE_KEY} afterSignOutUrl="/">
      <ClerkTokenBridge />
      <ToastProvider>
        <Router>
          <AuthGate />
        </Router>
      </ToastProvider>
    </ClerkProvider>
  );
}

export default App;