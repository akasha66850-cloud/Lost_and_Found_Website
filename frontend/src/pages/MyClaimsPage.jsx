import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardCheck, CheckCircle2, XCircle, Mail, MapPin } from 'lucide-react';
import api from '../api/axios';
import { useToast } from '../context/ToastContext';
import { Badge, Button, Card, EmptyState, Skeleton } from '../components/ui';
import './ClaimsPages.css';

const formatCountdown = (iso) => {
  if (!iso) return '—';
  const diff = new Date(iso).getTime() - Date.now();
  if (diff <= 0) return 'Expired';
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hrs = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  return days > 0 ? `${days}d ${hrs}h left` : `${hrs}h left`;
};

export default function MyClaimsPage() {
  const { showToast } = useToast();
  const [claims, setClaims] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  const loadClaims = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/api/claims/mine');
      setClaims(res.data || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load your claims.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadClaims();
  }, [loadClaims]);

  const runAction = async (id, action, successMsg) => {
    setBusyId(id);
    try {
      await api.patch(`/api/claims/${id}/${action}`, action === 'fail' ? { reason: 'Handover failed by claimant' } : {});
      showToast(successMsg, 'success');
      loadClaims();
    } catch (err) {
      showToast(err.response?.data?.message || 'Action failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <Card>
        <Skeleton height={24} width="35%" style={{ marginBottom: 16 }} />
        <Skeleton height={180} />
      </Card>
    );
  }

  if (error) {
    return (
      <div className="ui-alert ui-alert--error">
        <span>{error}</span>
        <Button variant="secondary" size="sm" onClick={loadClaims}>Retry</Button>
      </div>
    );
  }

  if (claims.length === 0) {
    return (
      <EmptyState
        icon={ClipboardCheck}
        title="No claims submitted yet"
        description="Browse open lost & found items to claim an item or report finding one."
        action={<Link to="/items"><Button>Browse All Items</Button></Link>}
      />
    );
  }

  const renderActions = (c) => {
    const isBusy = busyId === c._id;
    const isFoundItem = c.item?.type === 'Found';
    const myConfirmed = isFoundItem
      ? Boolean(c.handover?.claimantConfirmedAt)
      : Boolean(c.handover?.holderConfirmedAt);

    if (c.status === 'pending') {
      return (
        <Button variant="danger" size="sm" disabled={isBusy} onClick={() => runAction(c._id, 'cancel', 'Claim cancelled.')}>
          <XCircle size={14} /> Cancel
        </Button>
      );
    }

    if (c.status === 'approved') {
      return (
        <div className="claims-actions-row">
          {!myConfirmed ? (
            <Button variant="success" size="sm" disabled={isBusy} onClick={() => runAction(c._id, 'confirm-handover', 'Handover confirmed!')}>
              <CheckCircle2 size={14} /> {isFoundItem ? 'I received it' : 'Confirm handover'}
            </Button>
          ) : (
            <Badge tone="approved">You confirmed</Badge>
          )}
          <Button variant="danger" size="sm" disabled={isBusy} onClick={() => runAction(c._id, 'fail', 'Handover marked as failed.')}>
            Handover failed
          </Button>
        </div>
      );
    }

    return <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>No action needed</span>;
  };

  return (
    <div className="claims-stack">
      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <div className="claims-table-wrap">
          <table className="claims-table">
            <thead>
              <tr>
                <th>Item</th>
                <th>Type</th>
                <th>Status</th>
                <th>Submitted</th>
                <th>Verification / Contact</th>
                <th>Handover &amp; Deadline</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {claims.map((c) => (
                <tr key={c._id}>
                  <td>
                    <strong>{c.item?.itemName || 'Deleted item'}</strong>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{c.item?.location || ''}</div>
                  </td>
                  <td><Badge tone="neutral">{c.kind === 'found_report' ? 'Found Report' : 'Ownership'}</Badge></td>
                  <td><Badge tone={c.status}>{c.status}</Badge></td>
                  <td style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                    {new Date(c.createdAt).toLocaleDateString()}
                  </td>
                  <td style={{ maxWidth: 240, fontSize: 13 }}>
                    <div style={{ color: 'var(--text-secondary)' }}>{c.answer || c.details || c.message}</div>
                    {c.ownerContact ? (
                      <div style={{ marginTop: 6, padding: '6px 8px', borderRadius: 8, background: 'var(--found-bg)', color: 'var(--found-text)', fontSize: 12 }}>
                        <div><Mail size={12} style={{ verticalAlign: 'middle' }} /> {c.ownerContact.name} ({c.ownerContact.email})</div>
                        {c.ownerContact.handoverPoint ? (
                          <div><MapPin size={12} style={{ verticalAlign: 'middle' }} /> {c.ownerContact.handoverPoint}</div>
                        ) : null}
                      </div>
                    ) : null}
                    {c.responseNote ? (
                      <div style={{ marginTop: 4, fontSize: 12, color: 'var(--text-muted)' }}>Note: {c.responseNote}</div>
                    ) : null}
                  </td>
                  <td style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    {c.status === 'approved' ? (
                      <>
                        <div>Holder: {c.handover?.holderConfirmedAt ? 'Confirmed' : 'Waiting'}</div>
                        <div>Claimant: {c.handover?.claimantConfirmedAt ? 'Confirmed' : 'Waiting'}</div>
                        <strong>{formatCountdown(c.handover?.expiresAt)}</strong>
                      </>
                    ) : c.status === 'pending' ? (
                      <span>Expires: {formatCountdown(c.expiresAt)}</span>
                    ) : (
                      <span>—</span>
                    )}
                  </td>
                  <td>{renderActions(c)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="claims-mobile-list">
        {claims.map((c) => (
          <Card key={c._id} className="claims-group-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <strong>{c.item?.itemName || 'Deleted item'}</strong>
              <Badge tone={c.status}>{c.status}</Badge>
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{c.answer || c.details || c.message}</div>
            {c.ownerContact ? (
              <div style={{ padding: 10, borderRadius: 10, background: 'var(--found-bg)', color: 'var(--found-text)', fontSize: 12 }}>
                <div><strong>Contact:</strong> {c.ownerContact.name} ({c.ownerContact.email})</div>
                {c.ownerContact.handoverPoint ? <div><strong>Handover:</strong> {c.ownerContact.handoverPoint}</div> : null}
              </div>
            ) : null}
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Submitted {new Date(c.createdAt).toLocaleDateString()} · {c.status === 'approved' ? formatCountdown(c.handover?.expiresAt) : formatCountdown(c.expiresAt)}
            </div>
            {renderActions(c)}
          </Card>
        ))}
      </div>
    </div>
  );
}