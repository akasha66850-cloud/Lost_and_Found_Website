import React, { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { UserButton, useClerk, useUser } from '@clerk/react';
import {
  LayoutDashboard,
  Search,
  PlusCircle,
  Package,
  ClipboardCheck,
  Inbox,
  Bell,
  Settings,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  ShieldCheck,
} from 'lucide-react';
import api from '../api/axios';
import './AppLayout.css';

const PAGE_META = {
  '/dashboard': {
    title: 'Dashboard',
    subtitle: 'Live campus lost & found analytics and recovery progress',
  },
  '/items': {
    title: 'Browse All Items',
    subtitle: 'Search reported lost and found items across campus',
  },
  '/report': {
    title: 'Report an Item',
    subtitle: 'Submit a lost or found item with photo and verification details',
  },
  '/my-items': {
    title: 'My Items',
    subtitle: 'Manage items you have posted and track incoming claims',
  },
  '/my-claims': {
    title: 'My Claims',
    subtitle: 'Track verification status, deadlines, and handover confirmations',
  },
  '/claims-on-my-items': {
    title: 'Claims on My Items',
    subtitle: 'Review proof answers, approve claims, and confirm handovers',
  },
  '/notifications': {
    title: 'Notifications',
    subtitle: 'Control which email updates you receive',
  },
  '/settings': {
    title: 'Account Settings',
    subtitle: 'Manage your campus profile and security preferences',
  },
};

export default function AppLayout({ children }) {
  const { user } = useUser();
  const { signOut } = useClerk();
  const location = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pendingClaimsCount, setPendingClaimsCount] = useState(0);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onBadgeUpdate = (e) => {
      if (typeof e.detail === 'number') setPendingClaimsCount(e.detail);
    };
    window.addEventListener('pending-claims-updated', onBadgeUpdate);

    // DashboardPage already returns pendingClaimsCount; skip extra request when landing on /dashboard
    let active = true;
    if (location.pathname !== '/dashboard') {
      api
        .get('/api/claims/received/count')
        .then((res) => {
          if (active) setPendingClaimsCount(res.data?.pendingCount || 0);
        })
        .catch(() => {});
    }

    return () => {
      active = false;
      window.removeEventListener('pending-claims-updated', onBadgeUpdate);
    };
  }, [location.pathname]);

  const meta = PAGE_META[location.pathname] || {
    title: 'Campus Lost & Found',
    subtitle: 'Item Management System',
  };

  const rawDisplayName =
    user?.firstName &&
    user?.lastName &&
    user.firstName.trim().toLowerCase() === user.lastName.trim().toLowerCase()
      ? user.firstName.trim()
      : user?.fullName ||
        user?.firstName ||
        user?.primaryEmailAddress?.emailAddress?.split('@')[0] ||
        'Campus User';
  const nameTokens = rawDisplayName.trim().split(/\s+/);
  const half = Math.floor(nameTokens.length / 2);
  const displayName =
    nameTokens.length >= 2 &&
    nameTokens.length % 2 === 0 &&
    nameTokens.slice(0, half).join(' ').toLowerCase() ===
      nameTokens.slice(half).join(' ').toLowerCase()
      ? nameTokens.slice(0, half).join(' ')
      : rawDisplayName;

  const mainMenu = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/items', label: 'Browse All Items', icon: Search },
    { to: '/report', label: 'Report an Item', icon: PlusCircle },
    { to: '/my-items', label: 'My Items', icon: Package },
    { to: '/my-claims', label: 'My Claims', icon: ClipboardCheck },
    {
      to: '/claims-on-my-items',
      label: 'Claims on My Items',
      icon: Inbox,
      badge: pendingClaimsCount,
    },
  ];

  const prefMenu = [
    { to: '/notifications', label: 'Notifications', icon: Bell },
    { to: '/settings', label: 'Account Settings', icon: Settings },
  ];

  return (
    <div className="app-shell">
      {mobileOpen ? (
        <div
          className="app-drawer-backdrop"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      ) : null}

      <aside
        className={`app-sidebar ${collapsed ? 'is-collapsed' : ''} ${
          mobileOpen ? 'is-mobile-open' : ''
        }`}
        aria-label="Primary navigation"
      >
        <div className="app-sidebar-brand">
          <NavLink to="/dashboard" className="app-brand-link">
            <div className="app-brand-logo" aria-hidden="true">
              <ShieldCheck size={18} />
            </div>
            <div className="app-brand-text">
              <span className="app-brand-title">Lost &amp; Found</span>
              <span className="app-brand-sub">Campus Portal</span>
            </div>
          </NavLink>

          <button
            type="button"
            className="app-collapse-btn"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>

          {mobileOpen ? (
            <button
              type="button"
              className="app-mobile-menu-btn"
              style={{ display: 'inline-flex', background: 'transparent', color: '#fff', borderColor: 'var(--sidebar-border)' }}
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
            >
              <X size={18} />
            </button>
          ) : null}
        </div>

        <nav className="app-sidebar-nav">
          <div>
            <p className="app-nav-group-label">Main Menu</p>
            <div className="app-nav-list">
              {mainMenu.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) => `app-nav-item ${isActive ? 'is-active' : ''}`}
                    title={collapsed ? item.label : undefined}
                  >
                    <Icon size={18} aria-hidden="true" />
                    <span className="app-nav-text">{item.label}</span>
                    {item.badge > 0 ? (
                      <span className="app-nav-badge" aria-label={`${item.badge} pending claims`}>
                        {item.badge}
                      </span>
                    ) : null}
                  </NavLink>
                );
              })}
            </div>
          </div>

          <div>
            <p className="app-nav-group-label">Preferences</p>
            <div className="app-nav-list">
              {prefMenu.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) => `app-nav-item ${isActive ? 'is-active' : ''}`}
                    title={collapsed ? item.label : undefined}
                  >
                    <Icon size={18} aria-hidden="true" />
                    <span className="app-nav-text">{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          </div>
        </nav>

        <div className="app-sidebar-footer">
          <button
            type="button"
            className="app-nav-item"
            onClick={async () => { await signOut(); window.location.hash = '#/'; window.location.reload(); }}
            title={collapsed ? 'Logout' : undefined}
          >
            <LogOut size={18} aria-hidden="true" />
            <span className="app-nav-text">Logout</span>
          </button>
        </div>
      </aside>

      <div className={`app-main-wrap ${collapsed ? 'is-collapsed' : ''}`}>
        <header className="app-topbar">
          <div className="app-topbar-left">
            <button
              type="button"
              className="app-mobile-menu-btn"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={20} />
            </button>
            <div>
              <h1 className="app-page-title">{meta.title}</h1>
              <p className="app-page-subtitle">{meta.subtitle}</p>
            </div>
          </div>

          <div className="app-topbar-right">
            <button
              type="button"
              className="app-bell-btn"
              onClick={() =>
                navigate(pendingClaimsCount > 0 ? '/claims-on-my-items' : '/notifications')
              }
              aria-label={
                pendingClaimsCount > 0
                  ? `${pendingClaimsCount} pending claims on your items`
                  : 'Notification settings'
              }
            >
              <Bell size={18} />
              {pendingClaimsCount > 0 ? (
                <span className="app-bell-dot">{pendingClaimsCount}</span>
              ) : null}
            </button>

            <div className="app-user-chip">
              <span className="app-user-name">{displayName}</span>
              <UserButton
                appearance={{
                  elements: {
                    userButtonPopoverActionButton__manageAccount: { display: 'none' },
                  },
                }}
              />
            </div>
          </div>
        </header>

        <main className="app-content">{children}</main>
      </div>
    </div>
  );
}