import React, { useCallback, useEffect, useState } from 'react';
import { useClerk, useUser } from '@clerk/react';
import { User, Shield, LogOut, Save } from 'lucide-react';
import api from '../api/axios';
import { useToast } from '../context/ToastContext';
import { Badge, Button, Card, Skeleton } from '../components/ui';

export default function AccountSettingsPage() {
  const { user: clerkUser } = useUser();
  const { openUserProfile, signOut } = useClerk();
  const { showToast } = useToast();

  const [profile, setProfile] = useState(null);
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/api/users/me');
      setProfile(res.data);
      setName(res.data?.name || '');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load profile.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handleSaveName = async (e) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2 || trimmed.length > 50) {
      showToast('Name must be between 2 and 50 characters.', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await api.patch('/api/users/me', { name: trimmed });
      setProfile(res.data);
      setName(res.data.name);
      showToast('Profile name updated.', 'success');
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to update name.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Card style={{ maxWidth: 680 }}>
        <Skeleton height={24} width="35%" style={{ marginBottom: 16 }} />
        <Skeleton height={140} />
      </Card>
    );
  }

  if (error) {
    return (
      <div className="ui-alert ui-alert--error">
        <span>{error}</span>
        <Button variant="secondary" size="sm" onClick={loadProfile}>Retry</Button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 680 }}>
      <Card>
        <div className="ui-card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {clerkUser?.imageUrl ? (
              <img
                src={clerkUser.imageUrl}
                alt={profile?.name || 'Avatar'}
                style={{ width: 48, height: 48, borderRadius: 999, objectFit: 'cover' }}
              />
            ) : (
              <div className="ui-stat-icon ui-stat-icon--violet"><User size={20} /></div>
            )}
            <div>
              <h2 className="ui-card-title">{profile?.name}</h2>
              <p className="ui-card-subtitle">{profile?.email}</p>
            </div>
          </div>
          <Badge tone="open">Verified Account</Badge>
        </div>

        <form onSubmit={handleSaveName} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="ui-field">
            <label className="ui-label" htmlFor="settings-name">Display Name</label>
            <input
              id="settings-name"
              className="ui-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              minLength={2}
              maxLength={50}
              required
            />
            <span className="ui-field-hint">Shown on your posted items and handover communications.</span>
          </div>

          <div className="ui-field">
            <label className="ui-label" htmlFor="settings-email">Email Address</label>
            <input id="settings-email" className="ui-input" value={profile?.email || ''} disabled />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button type="submit" disabled={saving}>
              <Save size={15} /> {saving ? 'Saving...' : 'Save Name'}
            </Button>
          </div>
        </form>
      </Card>

      <Card>
        <div className="ui-card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Shield size={18} color="var(--primary)" />
            <div>
              <h2 className="ui-card-title">Security &amp; Session</h2>
              <p className="ui-card-subtitle">Manage your password, connected emails, and active sessions via Clerk</p>
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <Button variant="secondary" onClick={() => openUserProfile()}>
            <Shield size={15} /> Manage Account
          </Button>
          <Button variant="danger" onClick={() => signOut({ redirectUrl: '/#/' })}>
            <LogOut size={15} /> Sign Out
          </Button>
        </div>
      </Card>
    </div>
  );
}