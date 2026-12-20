import React, { useCallback, useEffect, useState } from 'react';
import { Bell, Mail } from 'lucide-react';
import api from '../api/axios';
import { useToast } from '../context/ToastContext';
import { Button, Card, Skeleton } from '../components/ui';

const PREF_ITEMS = [
  {
    key: 'claimReceived',
    title: 'New claim on my item',
    desc: 'Receive an email when someone submits a claim or found report on an item you posted.',
  },
  {
    key: 'claimDecision',
    title: 'Claim decision & hold updates',
    desc: 'Get notified when your claim is approved, rejected, or placed on hold.',
  },
  {
    key: 'handoverReminder',
    title: 'Handover reminders & status',
    desc: 'Receive reminders before the 7-day handover deadline and completion/failure alerts.',
  },
  {
    key: 'matchingItems',
    title: 'Matching items alerts',
    desc: 'Get notified when newly reported items match your open lost or found posts.',
  },
];

export default function NotificationsPage() {
  const { showToast } = useToast();
  const [master, setMaster] = useState(true);
  const [prefs, setPrefs] = useState({
    claimReceived: true,
    claimDecision: true,
    handoverReminder: true,
    matchingItems: true,
  });
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState(null);
  const [error, setError] = useState('');

  const loadPrefs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/api/users/me/preferences');
      setMaster(res.data?.emailNotifications !== false);
      if (res.data?.preferences) setPrefs(res.data.preferences);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load notification preferences.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPrefs();
  }, [loadPrefs]);

  const toggleMaster = async () => {
    const next = !master;
    const prev = master;
    setMaster(next);
    setSavingKey('master');
    try {
      await api.patch('/api/users/me/preferences', { emailNotifications: next });
      showToast(next ? 'Email notifications enabled.' : 'Email notifications paused.', 'success');
    } catch (err) {
      setMaster(prev);
      showToast(err.response?.data?.message || 'Could not update preference.', 'error');
    } finally {
      setSavingKey(null);
    }
  };

  const toggleSub = async (key) => {
    const nextVal = !prefs[key];
    const prevPrefs = { ...prefs };
    setPrefs((p) => ({ ...p, [key]: nextVal }));
    setSavingKey(key);
    try {
      await api.patch('/api/users/me/preferences', { preferences: { [key]: nextVal } });
      showToast('Notification preference saved.', 'success');
    } catch (err) {
      setPrefs(prevPrefs);
      showToast(err.response?.data?.message || 'Could not update preference.', 'error');
    } finally {
      setSavingKey(null);
    }
  };

  if (loading) {
    return (
      <Card style={{ maxWidth: 720 }}>
        <Skeleton height={24} width="40%" style={{ marginBottom: 16 }} />
        <Skeleton height={160} />
      </Card>
    );
  }

  if (error) {
    return (
      <div className="ui-alert ui-alert--error">
        <span>{error}</span>
        <Button variant="secondary" size="sm" onClick={loadPrefs}>Retry</Button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 720 }}>
      <Card>
        <div className="ui-card-header" style={{ marginBottom: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div className="ui-stat-icon ui-stat-icon--violet"><Mail size={18} /></div>
            <div>
              <h2 className="ui-card-title">Email Notifications</h2>
              <p className="ui-card-subtitle">Master switch for all outgoing emails from Lost &amp; Found</p>
            </div>
          </div>
          <Button variant={master ? 'primary' : 'secondary'} size="sm" disabled={savingKey === 'master'} onClick={toggleMaster}>
            {master ? 'Enabled' : 'Disabled'}
          </Button>
        </div>
      </Card>

      <Card>
        <div className="ui-card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Bell size={18} color="var(--primary)" />
            <div>
              <h2 className="ui-card-title">Notification Categories</h2>
              <p className="ui-card-subtitle">Fine-tune which workflow events trigger an email</p>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {PREF_ITEMS.map((item) => {
            const enabled = Boolean(prefs[item.key]);
            return (
              <div
                key={item.key}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 16,
                  padding: 14,
                  borderRadius: 12,
                  border: '1px solid var(--border-color)',
                  background: 'var(--bg-subtle)',
                  opacity: master ? 1 : 0.6,
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{item.title}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>{item.desc}</div>
                </div>
                <Button
                  variant={enabled ? 'primary' : 'secondary'}
                  size="sm"
                  disabled={!master || savingKey === item.key}
                  onClick={() => toggleSub(item.key)}
                >
                  {enabled ? 'On' : 'Off'}
                </Button>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}