import React, { useState } from 'react';

const STATUS_LABELS = { open: 'Open', claimed: 'Claimed', returned: 'Returned' };

function ClaimsOnMyItems({
  claims,
  loading,
  busyMap,
  onReview,
  onConfirmHandover,
  onFailHandover,
}) {
  const [notes, setNotes] = useState({});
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

  const grouped = Object.values(
    claims.reduce((acc, claim) => {
      const it = claim.item;
      if (!it) return acc;
      if (!acc[it._id]) acc[it._id] = { item: it, claims: [] };
      acc[it._id].claims.push(claim);
      return acc;
    }, {})
  );

  return (
    <div className="section-card">
      <h2 className="section-title" style={{ marginBottom: '12px' }}>
        Claims on My Items
      </h2>

      {grouped.length === 0 ? (
        <div className="empty-state">
          <h3>No claims received yet</h3>
          <p>When someone responds to one of your items, their proof will appear here.</p>
        </div>
      ) : (
        <div className="claims-list">
          {grouped.map(({ item: grpItem, claims: grpClaims }) => {
            const grpStatus = grpItem.status || 'open';
            const isFoundItem = grpItem.type === 'Found';

            return (
              <div key={grpItem._id} className="claim-group">
                <div className="claim-group-header">
                  <div>
                    <strong>{grpItem.itemName}</strong>
                    <span className="claim-item-meta"> · {grpItem.type}</span>
                    {grpItem.handoverPoint && (
                      <span className="claim-item-meta"> · 📍 {grpItem.handoverPoint}</span>
                    )}
                  </div>
                  <span className={`badge badge-status-${grpStatus}`}>
                    {STATUS_LABELS[grpStatus] || 'Open'}
                  </span>
                </div>

                <div className="claims-list">
                  {grpClaims.map((claim) => {
                    const proofText = claim.answer || claim.details || claim.message;
                    // Owner is holder on Found items, receiver on Lost items
                    const ownerConfirmed = isFoundItem
                      ? Boolean(claim.handover?.holderConfirmedAt)
                      : Boolean(claim.handover?.claimantConfirmedAt);
                    const otherConfirmed = isFoundItem
                      ? Boolean(claim.handover?.claimantConfirmedAt)
                      : Boolean(claim.handover?.holderConfirmedAt);

                    return (
                      <div key={claim._id} className="claim-card">
                        <div className="claim-card-header">
                          <div>
                            <strong>{claim.claimant?.name || 'User'}</strong>
                            <span className="trust-signals">
                              {' '}· Account {claim.claimant?.accountAgeDays ?? 0}d old ·{' '}
                              {claim.claimant?.completedReturns ?? 0} completed returns
                            </span>
                            {claim.claimant?.email && (
                              <span className="claim-item-meta"> · {claim.claimant.email}</span>
                            )}
                          </div>
                          <span className={`badge badge-claim-${claim.status}`}>{claim.status}</span>
                        </div>

                        {isFoundItem && grpItem.expectedAnswer ? (
                          <div className="answer-compare-grid">
                            <div className="answer-col">
                              <span className="answer-label">Claimant&apos;s Answer</span>
                              <p>{proofText}</p>
                            </div>
                            <div className="answer-col">
                              <span className="answer-label">Your Expected Answer</span>
                              <p>{grpItem.expectedAnswer}</p>
                            </div>
                          </div>
                        ) : (
                          <p className="claim-message">{proofText}</p>
                        )}

                        {claim.proofImage?.url && (
                          <img
                            className="claim-proof-thumb"
                            src={claim.proofImage.url}
                            alt="Claimant proof"
                            loading="lazy"
                          />
                        )}

                        {claim.responseNote && (
                          <p className="claim-note">
                            <strong>Note:</strong> {claim.responseNote}
                          </p>
                        )}

                        {claim.status === 'pending' && (
                          <div className="claim-review-controls">
                            <input
                              type="text"
                              className="claim-note-input"
                              placeholder="Optional response note (max 300 chars)..."
                              maxLength={300}
                              value={notes[claim._id] || ''}
                              onChange={(e) =>
                                setNotes((prev) => ({ ...prev, [claim._id]: e.target.value }))
                              }
                              disabled={Boolean(busyMap[claim._id])}
                            />
                            <div className="claim-actions">
                              <button
                                type="button"
                                className="btn btn-success btn-sm"
                                onClick={() => onReview(claim._id, 'approve', notes[claim._id])}
                                disabled={Boolean(busyMap[claim._id]) || grpStatus !== 'open'}
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() => onReview(claim._id, 'reject', notes[claim._id])}
                                disabled={Boolean(busyMap[claim._id])}
                              >
                                Reject
                              </button>
                            </div>
                          </div>
                        )}

                        {claim.status === 'approved' && (
                          <div className="handover-box">
                            <div className="handover-status-text">
                              Your confirmation: {ownerConfirmed ? '✅ Confirmed' : '⏳ Pending'} ·
                              Other party: {otherConfirmed ? '✅ Confirmed' : '⏳ Pending'}
                            </div>
                            <input
                              type="text"
                              className="claim-note-input"
                              placeholder="Optional reason if handover failed..."
                              maxLength={300}
                              value={failReasons[claim._id] || ''}
                              onChange={(e) =>
                                setFailReasons((prev) => ({
                                  ...prev,
                                  [claim._id]: e.target.value,
                                }))
                              }
                              disabled={Boolean(busyMap[claim._id])}
                            />
                            <div className="claim-actions">
                              <button
                                type="button"
                                className="btn btn-success btn-sm"
                                onClick={() => onConfirmHandover(claim._id)}
                                disabled={ownerConfirmed || Boolean(busyMap[claim._id])}
                              >
                                {ownerConfirmed
                                  ? 'Confirmed'
                                  : isFoundItem
                                  ? 'I handed it over'
                                  : 'I received it'}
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
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default ClaimsOnMyItems;
