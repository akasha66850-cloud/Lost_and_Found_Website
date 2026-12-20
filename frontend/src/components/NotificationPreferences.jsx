import React, { useState, useEffect } from 'react';
import api from '../api/axios';

function NotificationPreferences() {
  const [enabled, setEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .get('/api/users/me/preferences')
      .then(({ data }) => {
        if (active) setEnabled(data.emailNotifications !== false);
      })
      .catch(() => {
        if (active) setError('Could not load email preference.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleToggle = async () => {
    const prev = enabled;
    const next = !prev;
    setEnabled(next);
    setSaving(true);
    setNotice('');
    setError('');

    try {
      const { data } = await api.patch('/api/users/me/preferences', {
        emailNotifications: next,
      });
      setEnabled(data.emailNotifications !== false);
      setNotice(next ? 'Email notifications enabled.' : 'Email notifications paused.');
      setTimeout(() => setNotice(''), 2500);
    } catch (err) {
      setEnabled(prev);
      setError(err.response?.data?.message || 'Failed to save preference.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="section-card prefs-card">
      <div className="prefs-row">
        <div>
          <div className="prefs-title">Email notifications</div>
          <div className="prefs-subtitle">Receive claim &amp; handover updates</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          className={`toggle-switch ${enabled ? 'toggle-switch-on' : ''}`}
          onClick={handleToggle}
          disabled={loading || saving}
        >
          <span className="toggle-knob" />
        </button>
      </div>
      {notice && <div className="prefs-msg prefs-msg-ok">{notice}</div>}
      {error && <div className="prefs-msg prefs-msg-err">⚠️ {error}</div>}
    </div>
  );
}

export default NotificationPreferences;
