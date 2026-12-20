import React, { useEffect, useState } from 'react';
import api from '../api/axios';
import { Button, Modal } from './ui';

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_SIZE = 2 * 1024 * 1024;

export default function ClaimModal({ item, getAuthHeader, onClose, onSubmitted }) {
  const isFoundItem = item.type === 'Found';
  const kind = isFoundItem ? 'ownership' : 'found_report';
  const maxLen = isFoundItem ? 300 : 500;

  const [question, setQuestion] = useState(null);
  const [loadingQuestion, setLoadingQuestion] = useState(isFoundItem);
  const [text, setText] = useState('');
  const [proofFile, setProofFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    if (!isFoundItem) {
      setLoadingQuestion(false);
      return undefined;
    }
    const headers = getAuthHeader ? getAuthHeader() : {};
    api
      .get(`/api/items/${item._id}/verification`, { headers })
      .then(({ data }) => {
        if (active) setQuestion(data.verificationQuestion || null);
      })
      .catch(() => {
        if (active) setQuestion(null);
      })
      .finally(() => {
        if (active) setLoadingQuestion(false);
      });
    return () => {
      active = false;
    };
  }, [item._id, isFoundItem, getAuthHeader]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const trimmedLen = text.trim().length;
  const isValid = trimmedLen >= 10 && trimmedLen <= maxLen;

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) {
      setProofFile(null);
      setPreviewUrl('');
      return;
    }
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setError('Only JPEG, PNG, and WebP images are allowed.');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_IMAGE_SIZE) {
      setError('Proof image must be 2 MB or less.');
      e.target.value = '';
      return;
    }
    setError('');
    setProofFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isValid) {
      setError(`Please enter between 10 and ${maxLen} characters.`);
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('kind', kind);
      formData.append(isFoundItem ? 'answer' : 'details', text.trim());
      if (proofFile) {
        formData.append('image', proofFile);
      }
      const headers = getAuthHeader ? getAuthHeader() : {};
      await api.post(`/api/claims/item/${item._id}`, formData, { headers });
      onSubmitted?.();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to submit claim.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={isFoundItem ? `Claim "${item.itemName}"` : `Report Finding "${item.itemName}"`}
    >
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {loadingQuestion ? (
          <p className="ui-field-hint">Loading verification question...</p>
        ) : question ? (
          <div style={{ padding: 12, borderRadius: 12, background: 'var(--primary-tint)', color: 'var(--primary-tint-text)', fontSize: 13 }}>
            <strong>Verification question:</strong> {question}
          </div>
        ) : null}

        <div className="ui-field">
          <label className="ui-label" htmlFor="claim-proof-text">
            {isFoundItem ? 'Your verification answer' : 'Where and how you found it'}
          </label>
          <textarea
            id="claim-proof-text"
            className="ui-textarea"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={maxLen}
            placeholder={
              isFoundItem
                ? 'Describe unique markings, contents, or answer the verification question (10–300 chars)...'
                : 'Describe where you found this item and how the owner can verify it (10–500 chars)...'
            }
            required
          />
          <span className="ui-field-hint">{trimmedLen} / {maxLen} characters (min 10)</span>
        </div>

        <div className="ui-field">
          <label className="ui-label" htmlFor="claim-proof-file">Optional proof photo (JPG/PNG/WEBP, max 2 MB)</label>
          <input
            id="claim-proof-file"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
          />
          {previewUrl ? (
            <img src={previewUrl} alt="Proof preview" style={{ maxHeight: 150, borderRadius: 10, objectFit: 'cover' }} />
          ) : null}
        </div>

        {error ? <div className="ui-alert ui-alert--error">{error}</div> : null}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>Cancel</Button>
          <Button type="submit" disabled={submitting || !isValid}>
            {submitting ? 'Submitting...' : 'Submit Claim'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}