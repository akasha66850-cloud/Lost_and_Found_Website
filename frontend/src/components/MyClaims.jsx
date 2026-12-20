import React, { useState } from 'react';

const STATUS_LABELS = { open: 'Open', claimed: 'Claimed', returned: 'Returned' };

const formatCountdown = (targetDate) => {
  if (!targetDate) return null;
  const diffMs = new Date(targetDate).getTime() - Date.now();
  if (diffMs <= 0) return 'Expired';
  const days = Math.floor(diffMs / (24 * 60 * 60 * 1000));
  const hours = Math.floor((diffMs % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
  return days > 0 ? `${days}d ${hours}h left` : `${hours}h left`;
};

function MyClaims({
  claims,
  loading,
  busyMap,
  onCancel,
  onConfirmHandover,
  onFailHandover,
}) {
  const [failReasons, setFailReasons] = useState({});

  if (loading) {
    return (
      <div className="section-card">
        <div className="spinner-wrap">
          <div className="spinner" />
          <span>Loading claims…</span>
        </div>
      </div>
    );
  }

  return (
    <div className="section-card">
      <h2 className="section-title" style={{ marginBottom: '12px' }}>
        My Claims
      </h2>

      {claims.length === 0 ? (
        <div className="empty-state">
          <h3>No claims submitted yet</h3>
          <p>Browse open items and click &quot;This is mine&quot; or &quot;I found this&quot;.</p>
        </div>
      ) : (
        <div className="claims-list">
          {claims.map((claim) => {
            const isFoundItem = claim.kind !== 'found_report';
            const proofText = claim.answer || claim.details || claim.message;
            const expiryTarget =
              claim.status === 'pending'
                ? claim.expiresAt
                : claim.status === 'approved'
                ? claim.handover?.expiresAt
                : null;
            const countdown = formatCountdown(expiryTarget);

            // Claimant is receiver on Found items, holder on Lost items
            const myConfirmed = isFoundItem
              ? Boolean(claim.handover?.claimantConfirmedAt)
              : Boolean(claim.handover?.holderConfirmedAt);
            const otherConfirmed = isFoundItem
              ? Boolean(claim.handover?.holderConfirmedAt)
              : Boolean(claim.handover?.claimantConfirmedAt);

            return (
              <div key={claim._id} className="claim-card">
                <div className="claim-card-header">
                  <div>
                    <strong>{claim.item?.itemName || 'Deleted item'}</strong>
                    {claim.item && (
                      <span className="claim-item-meta">
                        {' '}· {claim.item.type} · {STATUS_LABELS[claim.item.status || 'open']}
                      </span>
                    )}
                  </div>
                  <div className="badge-group">
                    {countdown && <span className="countdown-chip">⏳ {countdown}</span>}
                    <span className={`badge badge-claim-${claim.status}`}>{claim.status}</span>
                  </div>
                </div>

                <p className="claim-message">
                  <strong>{isFoundItem ? 'Your answer:' : 'Your details:'}</strong> {proofText}
                </p>

                {claim.proofImage?.url && (
                  <img
                    className="claim-proof-thumb"
                    src={claim.proofImage.url}
                    alt="Proof attachment"
                    loading="lazy"
                  />
                )}

                {claim.responseNote && (
                  <p className="claim-note">
                    <strong>Note:</strong> {claim.responseNote}
                  </p>
                )}

                {Array.isArray(claim.history) && claim.history.length > 0 && (
                  <div className="claim-timeline">
                    {claim.history.map((h, idx) => (
                      <span key={idx} className="timeline-step">
                        {h.status} ({new Date(h.at).toLocaleDateString()})
                        {idx < claim.history.length - 1 ? ' → ' : ''}
                      </span>
                    ))}
                  </div>
                )}

                {(claim.status === 'approved' || claim.status === 'completed') && claim.item && (
                  <div className="handover-box">
                    <div className="handover-contact">
                      <strong>Owner Contact:</strong>{' '}
                      {claim.item.ownerContact?.name || 'Owner'} (
                      {claim.item.ownerContact?.email || claim.item.contactInfo})
                      {claim.item.contactInfo && claim.item.ownerContact?.email && (
                        <span> · {claim.item.contactInfo}</span>
                      )}
                      {claim.item.handoverPoint && (
                        <div>
                          <strong>Handover Point:</strong> {claim.item.handoverPoint}
                        </div>
                      )}
                    </div>

                    {claim.status === 'approved' && (
                      <div className="handover-controls">
                        <div className="handover-status-text">
                          Your confirmation: {myConfirmed ? '✅ Confirmed' : '⏳ Pending'} · Other
                          party: {otherConfirmed ? '✅ Confirmed' : '⏳ Pending'}
                        </div>
                        <input
                          type="text"
                          className="claim-note-input"
                          placeholder="Optional reason if handover failed..."
                          maxLength={300}
                          value={failReasons[claim._id] || ''}
                          onChange={(e) =>
                            setFailReasons((prev) => ({ ...prev, [claim._id]: e.target.value }))
                          }
                          disabled={Boolean(busyMap[claim._id])}
                        />
                        <div className="claim-actions">
                          <button
                            type="button"
                            className="btn btn-success btn-sm"
                            onClick={() => onConfirmHandover(claim._id)}
                            disabled={myConfirmed || Boolean(busyMap[claim._id])}
                          >
                            {myConfirmed
                              ? 'Confirmed'
                              : isFoundItem
                              ? 'I received it'
                              : 'I handed it over'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => onFailHandover(claim._id, failReasons[claim._id])}
                            disabled={Boolean(busyMap[claim._id])}
                          >
                            Handover failed
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {claim.status === 'pending' && (
                  <div className="claim-actions">
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => onCancel(claim._id)}
                      disabled={Boolean(busyMap[claim._id])}
                    >
                      {busyMap[claim._id] ? 'Cancelling…' : 'Cancel'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default MyClaims;
