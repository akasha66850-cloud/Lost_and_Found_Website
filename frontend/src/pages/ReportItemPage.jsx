import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ShieldAlert, Save, PlusCircle } from 'lucide-react';
import api from '../api/axios';
import { useToast } from '../context/ToastContext';
import { Button, Card } from '../components/ui';
import ImageCapture from '../components/ImageCapture';
import './ReportItemPage.css';

const EMPTY_FORM = {
  itemName: '',
  description: '',
  type: 'Lost',
  location: '',
  date: new Date().toISOString().split('T')[0],
  contactInfo: '',
  verificationQuestion: '',
  verificationAnswer: '',
  handoverPoint: '',
};

export default function ReportItemPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const editingItem = location.state?.editItem || null;
  const isEditing = Boolean(editingItem);

  const [form, setForm] = useState(EMPTY_FORM);
  const [imageFile, setImageFile] = useState(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!editingItem) {
      setForm(EMPTY_FORM);
      setImageFile(null);
      setRemoveImage(false);
      return;
    }
    setForm({
      itemName: editingItem.itemName || '',
      description: editingItem.description || '',
      type: editingItem.type || 'Lost',
      location: editingItem.location || '',
      date: editingItem.date ? new Date(editingItem.date).toISOString().split('T')[0] : '',
      contactInfo: editingItem.contactInfo || '',
      verificationQuestion: editingItem.verificationQuestion || '',
      verificationAnswer: '',
      handoverPoint: editingItem.handoverPoint || '',
    });
    setImageFile(null);
    setRemoveImage(false);
  }, [editingItem]);

  const handleChange = (field) => (e) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (form.itemName.trim().length < 2 || form.itemName.trim().length > 100) {
      setError('Item name must be between 2 and 100 characters.');
      return;
    }
    if (form.description.trim().length < 3 || form.description.trim().length > 1000) {
      setError('Description must be between 3 and 1000 characters.');
      return;
    }
    if (!form.location.trim() || form.location.trim().length > 100) {
      setError('Location is required (max 100 characters).');
      return;
    }
    if (!form.date) {
      setError('Date is required.');
      return;
    }
    if (!form.contactInfo.trim()) {
      setError('Contact info is required.');
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('itemName', form.itemName.trim());
      formData.append('description', form.description.trim());
      formData.append('type', form.type);
      formData.append('location', form.location.trim());
      formData.append('date', form.date);
      formData.append('contactInfo', form.contactInfo.trim());

      if (form.type === 'Found') {
        if (form.verificationQuestion.trim()) formData.append('verificationQuestion', form.verificationQuestion.trim());
        if (form.verificationAnswer.trim()) formData.append('verificationAnswer', form.verificationAnswer.trim());
        if (form.handoverPoint.trim()) formData.append('handoverPoint', form.handoverPoint.trim());
      }

      if (imageFile) {
        formData.append('image', imageFile);
      } else if (isEditing && removeImage) {
        formData.append('removeImage', 'true');
      }

      if (isEditing) {
        await api.put(`/api/items/${editingItem._id}`, formData);
        showToast('Item updated successfully.', 'success');
      } else {
        await api.post('/api/items', formData);
        showToast('Item reported successfully.', 'success');
      }
      navigate('/my-items');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save item.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card className="report-card">
      <div className="ui-card-header">
        <div>
          <h2 className="ui-card-title">{isEditing ? 'Edit Item' : 'Report Lost or Found Item'}</h2>
          <p className="ui-card-subtitle">
            {isEditing ? 'Update your item details or replace its photo.' : 'Provide clear details so the rightful owner or finder can verify it.'}
          </p>
        </div>
      </div>

      <form className="report-form" onSubmit={handleSubmit} noValidate>
        {error ? <div className="ui-alert ui-alert--error">{error}</div> : null}

        <div className="ui-field">
          <span className="ui-label">Report Type</span>
          <div className="report-type-toggle">
            <button type="button" className={`report-type-btn ${form.type === 'Lost' ? 'is-lost' : ''}`} onClick={() => setForm((p) => ({ ...p, type: 'Lost' }))}>
              Lost Item
            </button>
            <button type="button" className={`report-type-btn ${form.type === 'Found' ? 'is-found' : ''}`} onClick={() => setForm((p) => ({ ...p, type: 'Found' }))}>
              Found Item
            </button>
          </div>
        </div>

        <div className="ui-field">
          <label className="ui-label" htmlFor="report-name">Item Name</label>
          <input id="report-name" className="ui-input" placeholder="e.g. Blue HydroFlask Bottle" value={form.itemName} onChange={handleChange('itemName')} maxLength={100} required />
        </div>

        <div className="ui-field">
          <label className="ui-label" htmlFor="report-desc">Description</label>
          <textarea id="report-desc" className="ui-textarea" placeholder="Describe color, brand, scratches, or unique markings..." value={form.description} onChange={handleChange('description')} maxLength={1000} required />
        </div>

        <div className="report-grid-2">
          <div className="ui-field">
            <label className="ui-label" htmlFor="report-location">Location</label>
            <input id="report-location" className="ui-input" placeholder="e.g. Main Library, 2nd Floor" value={form.location} onChange={handleChange('location')} maxLength={100} required />
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="report-date">Date</label>
            <input id="report-date" type="date" className="ui-input" value={form.date} onChange={handleChange('date')} required />
          </div>
        </div>

        <div className="ui-field">
          <label className="ui-label" htmlFor="report-contact">Contact Info</label>
          <input id="report-contact" className="ui-input" placeholder="Campus email or phone number (shared only after claim approval)" value={form.contactInfo} onChange={handleChange('contactInfo')} required />
        </div>

        {form.type === 'Found' ? (
          <div className="report-found-box">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
              <ShieldAlert size={16} color="var(--primary)" />
              <span>Private Verification &amp; Handover (Found items only)</span>
            </div>
            <p className="ui-field-hint" style={{ margin: 0 }}>
              Your verification answer stays strictly private and is only shown to you alongside claimants&apos; answers when reviewing claims.
            </p>
            <div className="ui-field">
              <label className="ui-label" htmlFor="report-vq">Verification Question (optional)</label>
              <input id="report-vq" className="ui-input" placeholder="e.g. What sticker or wallpaper is on the item?" value={form.verificationQuestion} onChange={handleChange('verificationQuestion')} maxLength={200} />
            </div>
            <div className="report-grid-2">
              <div className="ui-field">
                <label className="ui-label" htmlFor="report-va">Expected Answer (private)</label>
                <input id="report-va" className="ui-input" placeholder={isEditing ? 'Leave blank to keep existing answer' : 'e.g. NASA sticker on lid'} value={form.verificationAnswer} onChange={handleChange('verificationAnswer')} maxLength={200} />
              </div>
              <div className="ui-field">
                <label className="ui-label" htmlFor="report-hp">Handover Point (optional)</label>
                <input id="report-hp" className="ui-input" placeholder="e.g. Security Desk, Block A" value={form.handoverPoint} onChange={handleChange('handoverPoint')} maxLength={100} />
              </div>
            </div>
          </div>
        ) : null}

        <ImageCapture
          file={imageFile}
          existingUrl={editingItem?.image?.url}
          removeExisting={removeImage}
          onFileSelect={(f) => { setImageFile(f); setRemoveImage(false); }}
          onRemove={() => { setImageFile(null); setRemoveImage(true); }}
        />

        <div className="report-actions">
          <Button variant="secondary" onClick={() => navigate(-1)} disabled={submitting}>Cancel</Button>
          <Button type="submit" disabled={submitting}>
            {isEditing ? <Save size={16} /> : <PlusCircle size={16} />}
            {submitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Submit Report'}
          </Button>
        </div>
      </form>
    </Card>
  );
}