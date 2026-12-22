import React, { useEffect } from 'react';
import { HashRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { ClerkProvider, useAuth } from '@clerk/react';
import AuthPage from './components/AuthPage';
import AppLayout from './components/AppLayout';
import DashboardPage from './pages/DashboardPage';
import BrowseItemsPage from './pages/BrowseItemsPage';
import ReportItemPage from './pages/ReportItemPage';
import MyItemsPage from './pages/MyItemsPage';
import MyClaimsPage from './pages/MyClaimsPage';
import ClaimsOnMyItemsPage from './pages/ClaimsOnMyItemsPage';
import NotificationsPage from './pages/NotificationsPage';
import AccountSettingsPage from './pages/AccountSettingsPage';
import { ToastProvider } from './context/ToastContext';
import { setAuthTokenGetter } from './api/axios';

const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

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
    </AppLayout>
  );
}

function AuthGate() {
  const { isLoaded, isSignedIn } = useAuth();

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
    <Routes>
      <Route path="/" element={<AuthPage initialMode="signin" />} />
      <Route path="/register" element={<AuthPage initialMode="signup" />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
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
    <ClerkProvider publishableKey={PUBLISHABLE_KEY} afterSignOutUrl="/#/">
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