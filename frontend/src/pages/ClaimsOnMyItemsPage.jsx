import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Inbox, CheckCircle2, XCircle, Clock } from 'lucide-react';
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
  return days > 0 ? `${days}d ${hrs}h remaining` : `${hrs}h remaining`;
};

export default function ClaimsOnMyItemsPage() {
  const { showToast } = useToast();
  const [claims, setClaims] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notes, setNotes] = useState({});
  const [busyId, setBusyId] = useState(null);

  const loadReceived = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/api/claims/received');
      setClaims(res.data || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load incoming claims.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReceived();
  }, [loadReceived]);

  const handleAction = async (claimId, action, body = {}, msg) => {
    setBusyId(claimId);
    try {
      await api.patch(`/api/claims/${claimId}/${action}`, body);
      showToast(msg, 'success');
      loadReceived();
    } catch (err) {
      showToast(err.response?.data?.message || 'Action failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const { groupedActive, completedList } = useMemo(() => {
    const activeMap = new Map();
    const completed = [];
    for (const c of claims) {
      if (c.status === 'completed') {
        completed.push(c);
        continue;
      }
      if (c.status === 'pending' || c.status === 'approved') {
        const key = c.item?._id || 'unknown';
        if (!activeMap.has(key)) activeMap.set(key, { item: c.item, claims: [] });
        activeMap.get(key).claims.push(c);
      }
    }
    return { groupedActive: Array.from(activeMap.values()), completedList: completed };
  }, [claims]);

  if (loading) {
    return (
      <div className="claims-stack">
        <Card><Skeleton height={140} /></Card>
        <Card><Skeleton height={140} /></Card>
      </div>
    );
  }

  if (error) {
    return (
      <div className="ui-alert ui-alert--error">
        <span>{error}</span>
        <Button variant="secondary" size="sm" onClick={loadReceived}>Retry</Button>
      </div>
    );
  }

  if (groupedActive.length === 0 && completedList.length === 0) {
    return (
      <EmptyState
        icon={Inbox}
        title="No claims received yet"
        description="When someone claims one of your posted items, their verification details will appear here."
      />
    );
  }

  return (
    <div className="claims-stack">
      {groupedActive.map(({ item, claims: itemClaims }) => (
        <Card key={item?._id || 'item'} className="claims-group-card">
          <div className="ui-card-header" style={{ marginBottom: 4 }}>
            <div>
              <h2 className="ui-card-title">{item?.itemName || 'Item'}</h2>
              <p className="ui-card-subtitle">{item?.type} · {item?.location}</p>
            </div>
            <Badge tone={item?.status || 'open'}>{item?.status || 'open'}</Badge>
          </div>

          {itemClaims.map((c) => {
            const isBusy = busyId === c._id;
            const isFoundItem = item?.type === 'Found';
            const myConfirmed = isFoundItem
              ? Boolean(c.handover?.holderConfirmedAt)
              : Boolean(c.handover?.claimantConfirmedAt);
            const otherConfirmed = isFoundItem
              ? Boolean(c.handover?.claimantConfirmedAt)
              : Boolean(c.handover?.holderConfirmedAt);

            return (
              <div key={c._id} className="claims-queue-item">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <strong>{c.claimant?.name || 'Campus User'}</strong>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)', marginLeft: 8 }}>
                      Account age: {c.claimant?.accountAgeDays ?? 0}d · Completed returns: {c.claimant?.completedReturns ?? 0}
                    </span>
                  </div>
                  <Badge tone={c.status}>{c.status}</Badge>
                </div>

                <div className="claims-compare-grid">
                  <div className="claims-answer-box">
                    <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 4 }}>
                      Claimant&apos;s Answer
                    </div>
                    <div>{c.answer || c.details || c.message}</div>
                  </div>
                  <div className="claims-answer-box">
                    <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 4 }}>
                      Your Expected Answer
                    </div>
                    <div>{c.expectedAnswer || 'No private verification answer set'}</div>
                  </div>
                </div>

                {c.proofImage?.url ? (
                  <div>
                    <img src={c.proofImage.url} alt="Proof" style={{ maxHeight: 160, borderRadius: 10, border: '1px solid var(--border-color)' }} />
                  </div>
                ) : null}

                {c.status === 'pending' ? (
                  <>
                    <input
                      className="ui-input"
                      placeholder="Optional response note (e.g. Meet at Security Desk at 3 PM)"
                      value={notes[c._id] || ''}
                      onChange={(e) => setNotes((p) => ({ ...p, [c._id]: e.target.value }))}
                      maxLength={300}
                    />
                    <div className="claims-actions-row">
                      <Button
                        variant="success"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => handleAction(c._id, 'approve', { responseNote: notes[c._id] || '' }, 'Claim approved! Handover started.')}
                      >
                        <CheckCircle2 size={14} /> Approve
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => handleAction(c._id, 'reject', { responseNote: notes[c._id] || '' }, 'Claim rejected.')}
                      >
                        <XCircle size={14} /> Reject
                      </Button>
                    </div>
                  </>
                ) : null}

                {c.status === 'approved' ? (
                  <div className="claims-handover-box">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <strong style={{ fontSize: 13 }}>Handover in progress</strong>
                      <span style={{ fontSize: 12, fontWeight: 600 }}><Clock size={12} style={{ verticalAlign: 'middle' }} /> {formatCountdown(c.handover?.expiresAt)}</span>
                    </div>
                    <div style={{ fontSize: 13 }}>
                      Your confirmation: <strong>{myConfirmed ? 'Confirmed' : 'Pending'}</strong> · Claimant&apos;s confirmation: <strong>{otherConfirmed ? 'Confirmed' : 'Pending'}</strong>
                    </div>
                    {c.claimantContact?.email ? (
                      <div style={{ fontSize: 13 }}>
                        Claimant contact: <strong>{c.claimantContact.name}</strong> ({c.claimantContact.email})
                      </div>
                    ) : null}
                    <div className="claims-actions-row">
                      {!myConfirmed ? (
                        <Button
                          variant="success"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => handleAction(c._id, 'confirm-handover', {}, 'Handover confirmed!')}
                        >
                          <CheckCircle2 size={14} /> Confirm handover
                        </Button>
                      ) : null}
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => handleAction(c._id, 'fail', { reason: 'Handover failed by owner' }, 'Handover marked as failed and item reopened.')}
                      >
                        Mark handover failed
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </Card>
      ))}

      {completedList.length > 0 ? (
        <Card className="claims-group-card">
          <h2 className="ui-card-title">Recently Completed Handovers</h2>
          {completedList.map((c) => (
            <div key={c._id} className="claims-queue-item" style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <strong>{c.item?.itemName || 'Item'}</strong>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Handed over with {c.claimant?.name || 'Campus User'} · {new Date(c.updatedAt || c.createdAt).toLocaleDateString()}
                </div>
              </div>
              <Badge tone="completed">Completed</Badge>
            </div>
          ))}
        </Card>
      ) : null}
    </div>
  );
}