import React, { useState, useEffect, useCallback, useRef } from 'react';
import axios from 'axios';
import api, { setAuthTokenGetter } from '../api/axios';
import { useAuth, useUser, UserButton } from '@clerk/react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import ClaimModal from './ClaimModal';
import MyClaims from './MyClaims';
import ClaimsOnMyItems from './ClaimsOnMyItems';
import NotificationPreferences from './NotificationPreferences';

// â”€â”€ Helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const getAuthHeader = () => ({});

const formatDate = (dateStr) => {
  if (!dateStr) return 'â€”';
  return new Date(dateStr).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

// â”€â”€ Empty add-item form â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const EMPTY_FORM = {
  itemName: '',
  description: '',
  type: 'Lost',
  location: '',
  date: '',
  contactInfo: '',
  verificationQuestion: '',
  verificationAnswer: '',
  handoverPoint: '',
};
const STATUS_LABELS = { open: 'Open', claimed: 'Claimed', returned: 'Returned' };

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_SIZE = 2 * 1024 * 1024; // 2 MB

const validateImageFile = (file) => {
  if (!file) return '';
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return 'Only JPEG, PNG, and WebP images are allowed.';
  }
  if (file.size > MAX_IMAGE_SIZE) {
    return 'Image size must be 2 MB or less.';
  }
  return '';
};

const buildItemFormData = (fields, imageFile, removeImage) => {
  const formData = new FormData();
  Object.entries(fields).forEach(([key, value]) => {
    formData.append(key, value ?? '');
  });
  if (imageFile) {
    formData.append('image', imageFile);
  } else if (removeImage) {
    formData.append('removeImage', 'true');
  }
  return formData;
};


// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
//  ItemCard â€” displays a single lost/found item
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
function ItemCard({ item, currentUserId, isLoggedIn, onDelete, onUpdate, onClaimClick }) {
  const [editing, setEditing] = useState(false);
  const [editData, setEditData] = useState({
    itemName: item.itemName,
    description: item.description,
    type: item.type,
    location: item.location,
    date: item.date ? item.date.slice(0, 10) : '',
    contactInfo: item.contactInfo,
  });
  const [editError, setEditError] = useState('');
  const [saving, setSaving] = useState(false);
  const [editImageFile, setEditImageFile] = useState(null);
  const [editPreviewUrl, setEditPreviewUrl] = useState('');
  const [removeImage, setRemoveImage] = useState(false);

  useEffect(() => {
    return () => {
      if (editPreviewUrl) URL.revokeObjectURL(editPreviewUrl);
    };
  }, [editPreviewUrl]);

  const itemStatus = item.status || 'open';
  const isOwner =
    item.postedBy && item.postedBy._id === currentUserId;

  const handleEditChange = (e) => {
    setEditData({ ...editData, [e.target.name]: e.target.value });
    setEditError('');
  };

  const resetEditImageState = () => {
    setEditImageFile(null);
    setEditPreviewUrl('');
    setRemoveImage(false);
    setEditError('');
  };

  const handleEditFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const err = validateImageFile(file);
    if (err) {
      setEditError(err);
      e.target.value = '';
      setEditImageFile(null);
      setEditPreviewUrl('');
      return;
    }
    setEditError('');
    setRemoveImage(false);
    setEditImageFile(file);
    setEditPreviewUrl(URL.createObjectURL(file));
  };

  const handleRemoveExistingImage = () => {
    setRemoveImage(true);
    setEditImageFile(null);
    setEditPreviewUrl('');
    setEditError('');
  };

  const handleSave = async () => {
    const imgErr = validateImageFile(editImageFile);
    if (imgErr) {
      setEditError(imgErr);
      return;
    }
    setSaving(true);
    setEditError('');
    try {
      const formData = buildItemFormData(editData, editImageFile, removeImage);
      const { data } = await api.put(
        `/api/items/${item._id}`,
        formData,
        { headers: getAuthHeader() }
      );
      onUpdate(data);
      setEditing(false);
      resetEditImageState();
    } catch (err) {
      setEditError(err.response?.data?.message || 'Failed to update item.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`Delete "${item.itemName}"? This cannot be undone.`)) return;
    try {
      await api.delete(`/api/items/${item._id}`, {
        headers: getAuthHeader(),
      });
      onDelete(item._id);
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to delete item.');
    }
  };

  return (
    <div className="item-card">
      {item.image?.url ? (
        <img
          className="item-image"
          src={item.image.url}
          alt={item.itemName}
          loading="lazy"
        />
      ) : (
        <div className="item-image-placeholder">No image</div>
      )}

      {/* Header */}
      <div className="item-card-header">
        <h3 className="item-name">{item.itemName}</h3>
        <div className="badge-group">
          <span className={`badge badge-status-${itemStatus}`}>
            {STATUS_LABELS[itemStatus] || 'Open'}
          </span>
          <span className={`badge badge-${item.type.toLowerCase()}`}>
            {item.type === 'Lost' ? '❗' : '✅'} {item.type}
          </span>
        </div>
      </div>

      {/* Description */}
      <p className="item-description">{item.description}</p>

      {/* Meta */}
      <div className="item-meta">
        <div className="meta-row">
          <span className="meta-icon">ðŸ“</span>
          <span className="meta-label">Location:</span>
          <span className="meta-value">{item.location}</span>
        </div>
        <div className="meta-row">
          <span className="meta-icon">ðŸ“…</span>
          <span className="meta-label">Date:</span>
          <span className="meta-value">{formatDate(item.date)}</span>
        </div>
        <div className="meta-row">
          <span className="meta-icon">ðŸ“ž</span>
          <span className="meta-label">Contact:</span>
          <span className="meta-value">{item.contactInfo}</span>
        </div>
        {item.postedBy && (
          <div className="meta-row">
            <span className="meta-icon">ðŸ‘¤</span>
            <span className="meta-label">Posted by:</span>
            <span className="meta-value">{item.postedBy.name}</span>
          </div>
        )}
      </div>

      {/* Owner Actions */}
      {isOwner && (
        <div className="item-actions">
          {itemStatus === 'open' && (
            <button
              id={`edit-btn-${item._id}`}
              className="btn btn-edit btn-sm"
              onClick={() => { setEditing((prev) => !prev); resetEditImageState(); }}
            >
              {editing ? '✕ Cancel' : '✏️ Edit'}
            </button>
          )}
          <button
            id={`delete-btn-${item._id}`}
            className="btn btn-danger btn-sm"
            onClick={handleDelete}
          >
            🗑️ Delete
          </button>
        </div>
      )}

      {/* Claim / Found Report Action */}
      {!isOwner && isLoggedIn && itemStatus === 'open' && (
        <div className="item-actions">
          <button
            id={`claim-btn-${item._id}`}
            className="btn btn-primary btn-sm"
            onClick={() => onClaimClick(item)}
          >
            {item.type === 'Found' ? 'This is mine' : 'I found this'}
          </button>
        </div>
      )}

      {/* Inline Edit Form */}
      {editing && (
        <div className="edit-form">
          {editError && (
            <div className="alert alert-error" style={{ marginBottom: '8px' }}>
              âš ï¸ {editError}
            </div>
          )}
          <input
            type="text"
            name="itemName"
            placeholder="Item Name"
            value={editData.itemName}
            onChange={handleEditChange}
          />
          <textarea
            name="description"
            placeholder="Description"
            value={editData.description}
            onChange={handleEditChange}
          />
          <select name="type" value={editData.type} onChange={handleEditChange}>
            <option value="Lost">Lost</option>
            <option value="Found">Found</option>
          </select>
          <input
            type="text"
            name="location"
            placeholder="Location"
            value={editData.location}
            onChange={handleEditChange}
          />
          <input
            type="date"
            name="date"
            value={editData.date}
            onChange={handleEditChange}
          />
          <input
            type="text"
            name="contactInfo"
            placeholder="Contact Info"
            value={editData.contactInfo}
            onChange={handleEditChange}
          />
          <div className="edit-image-section">
            {editPreviewUrl ? (
              <div className="image-preview-wrap">
                <img className="image-preview" src={editPreviewUrl} alt="New preview" />
              </div>
            ) : item.image?.url && !removeImage ? (
              <div className="image-preview-wrap">
                <img className="image-preview" src={item.image.url} alt={item.itemName} />
              </div>
            ) : null}
            <div className="edit-image-controls">
              <label className="btn btn-outline btn-sm file-replace-label">
                {item.image?.url && !removeImage ? 'Replace Image' : 'Add Image'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleEditFileChange}
                  disabled={saving}
                  hidden
                />
              </label>
              {((item.image?.url && !removeImage) || editPreviewUrl) && (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={handleRemoveExistingImage}
                  disabled={saving}
                >
                  Remove image
                </button>
              )}
            </div>
          </div>
          <div className="edit-form-actions">
            <button
              id={`save-btn-${item._id}`}
              className="btn btn-success btn-sm"
              onClick={handleSave}
              disabled={saving}
            >
              {saving ? 'â³ Savingâ€¦' : 'ðŸ’¾ Save Changes'}
            </button>
            <button
              className="btn btn-outline btn-sm"
              onClick={() => { setEditing(false); resetEditImageState(); }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
//  Dashboard
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
function Dashboard() {
  const navigate = useNavigate();

  // â”€â”€ Auth guard â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const { user: clerkUser } = useUser();
  const [currentUser, setCurrentUser] = useState(null);
  const token = Boolean(isSignedIn);

  useEffect(() => {
    setAuthTokenGetter(getToken);
  }, [getToken]);

  useEffect(() => {
    if (isLoaded && !isSignedIn) {
      navigate('/', { replace: true });
    }
  }, [isLoaded, isSignedIn, navigate]);

  useEffect(() => {
    if (!isSignedIn) return;
    api
      .get('/api/users/me')
      .then(({ data }) => setCurrentUser(data))
      .catch(() => {});
  }, [isSignedIn]);

  // â”€â”€ State â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const [searchParams, setSearchParams] = useSearchParams();
  const [items, setItems] = useState([]);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loadingItems, setLoadingItems] = useState(true);
  const [itemsError, setItemsError] = useState('');
  const itemsSectionRef = useRef(null);
  const abortControllerRef = useRef(null);

  const PAGE_LIMIT = 10;
  const page = Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10) || 1);
  const urlSearch = searchParams.get('q') || '';
  const typeFilter = searchParams.get('type') || '';
  const statusFilter = searchParams.get('status') || '';
  const urlLocation = searchParams.get('location') || '';
  const dateFrom = searchParams.get('dateFrom') || '';
  const dateTo = searchParams.get('dateTo') || '';
  const sortOrder = searchParams.get('sort') || 'newest';

  const [searchInput, setSearchInput] = useState(urlSearch);
  const [locationInput, setLocationInput] = useState(urlLocation);

  // Keep text inputs synced on browser back/forward navigation
  useEffect(() => {
    setSearchInput(urlSearch);
  }, [urlSearch]);

  useEffect(() => {
    setLocationInput(urlLocation);
  }, [urlLocation]);

  const updateFilters = useCallback(
    (updates, resetPage = true) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        Object.entries(updates).forEach(([k, v]) => {
          if (v === '' || v === null || v === undefined || (k === 'sort' && v === 'newest') || (k === 'page' && Number(v) === 1)) {
            next.delete(k);
          } else {
            next.set(k, String(v));
          }
        });
        if (resetPage) next.delete('page');
        return next;
      }, { replace: true });
    },
    [setSearchParams]
  );

  // Debounce search and location inputs (~400ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput.trim() !== urlSearch) {
        updateFilters({ q: searchInput.trim() });
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [searchInput, urlSearch, updateFilters]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (locationInput.trim() !== urlLocation) {
        updateFilters({ location: locationInput.trim() });
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [locationInput, urlLocation, updateFilters]);

  const [form, setForm] = useState(EMPTY_FORM);
  const [imageFile, setImageFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const fileInputRef = useRef(null);
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);



  const [activeTab, setActiveTab] = useState('items'); // 'items' | 'mine' | 'received'
  const [claimModalItem, setClaimModalItem] = useState(null);
  const [myClaims, setMyClaims] = useState([]);
  const [receivedClaims, setReceivedClaims] = useState([]);
  const [loadingClaims, setLoadingClaims] = useState(false);
  const [claimActionBusy, setClaimActionBusy] = useState({});
  const [claimNotice, setClaimNotice] = useState('');
  const [claimError, setClaimError] = useState('');

  // â”€â”€ Fetch all items â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  // Cancel any previous in-flight list/search request so stale responses never overwrite newer state
  const fetchItems = useCallback(async () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLoadingItems(true);
    setItemsError('');
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('limit', String(PAGE_LIMIT));
      if (typeFilter) params.set('type', typeFilter);
      if (statusFilter) params.set('status', statusFilter);
      if (urlLocation) params.set('location', urlLocation);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      if (sortOrder && sortOrder !== 'newest') params.set('sort', sortOrder);

      let endpoint = `/api/items`;
      if (urlSearch) {
        params.set('name', urlSearch);
        endpoint = `/api/items/search`;
      }

      const { data } = await api.get(`${endpoint}?${params.toString()}`, {
        signal: controller.signal,
      });

      setItems(data.items || []);
      setTotalItems(data.total ?? 0);
      setTotalPages(Math.max(1, data.pages ?? 1));
    } catch (err) {
      if (axios.isCancel(err) || err.name === 'CanceledError' || err.code === 'ERR_CANCELED') {
        return;
      }
      setItemsError(err.response?.data?.message || 'Failed to load items.');
    } finally {
      if (abortControllerRef.current === controller) {
        setLoadingItems(false);
      }
    }
  }, [page, urlSearch, typeFilter, statusFilter, urlLocation, dateFrom, dateTo, sortOrder]);

  const fetchMyClaims = useCallback(async () => {
    if (!token) return;
    try {
      const { data } = await api.get(`/api/claims/mine`, {
        headers: getAuthHeader(),
      });
      setMyClaims(data);
    } catch (err) {
      setClaimError(err.response?.data?.message || 'Failed to load your claims.');
    }
  }, [token]);

  const fetchReceivedClaims = useCallback(async () => {
    if (!token) return;
    try {
      const { data } = await api.get(`/api/claims/received`, {
        headers: getAuthHeader(),
      });
      setReceivedClaims(data);
    } catch (err) {
      setClaimError(err.response?.data?.message || 'Failed to load received claims.');
    }
  }, [token]);

  const refreshAllClaimData = useCallback(async () => {
    setLoadingClaims(true);
    await Promise.all([fetchItems(), fetchMyClaims(), fetchReceivedClaims()]);
    setLoadingClaims(false);
  }, [fetchItems, fetchMyClaims, fetchReceivedClaims]);

  useEffect(() => {
    fetchItems();
    if (token) {
      fetchMyClaims();
      fetchReceivedClaims();
    }
  }, [fetchItems, fetchMyClaims, fetchReceivedClaims, token]);

  const showClaimNotice = (msg) => {
    setClaimError('');
    setClaimNotice(msg);
    setTimeout(() => setClaimNotice(''), 3500);
  };

  const handleClaimSubmitted = async () => {
    setClaimModalItem(null);
    await refreshAllClaimData();
    showClaimNotice('Claim submitted! The item owner will review your proof.');
  };

  const handleCancelClaim = async (claimId) => {
    setClaimActionBusy((prev) => ({ ...prev, [claimId]: true }));
    setClaimError('');
    try {
      await api.patch(
        `/api/claims/${claimId}/cancel`,
        {},
        { headers: getAuthHeader() }
      );
      await refreshAllClaimData();
      showClaimNotice('Claim cancelled.');
    } catch (err) {
      setClaimError(err.response?.data?.message || 'Failed to cancel claim.');
    } finally {
      setClaimActionBusy((prev) => ({ ...prev, [claimId]: false }));
    }
  };

  const handleReviewClaim = async (claimId, action, noteText = '') => {
    setClaimActionBusy((prev) => ({ ...prev, [claimId]: true }));
    setClaimError('');
    try {
      const note = String(noteText || '').trim();
      await api.patch(
        `/api/claims/${claimId}/${action}`,
        note ? { responseNote: note } : {},
        { headers: getAuthHeader() }
      );
      await refreshAllClaimData();
      showClaimNotice(
        action === 'approve'
          ? 'Claim approved! Other pending claims remain in queue.'
          : 'Claim rejected.'
      );
    } catch (err) {
      setClaimError(err.response?.data?.message || `Failed to ${action} claim.`);
    } finally {
      setClaimActionBusy((prev) => ({ ...prev, [claimId]: false }));
    }
  };

  const handleConfirmHandover = async (claimId) => {
    setClaimActionBusy((prev) => ({ ...prev, [claimId]: true }));
    setClaimError('');
    try {
      const { data } = await api.patch(
        `/api/claims/${claimId}/confirm-handover`,
        {},
        { headers: getAuthHeader() }
      );
      await refreshAllClaimData();
      showClaimNotice(
        data.claim?.status === 'completed'
          ? 'Handover completed and item marked as returned!'
          : 'Your handover confirmation has been recorded.'
      );
    } catch (err) {
      setClaimError(err.response?.data?.message || 'Failed to confirm handover.');
    } finally {
      setClaimActionBusy((prev) => ({ ...prev, [claimId]: false }));
    }
  };

  const handleFailHandover = async (claimId, reason = '') => {
    setClaimActionBusy((prev) => ({ ...prev, [claimId]: true }));
    setClaimError('');
    try {
      await api.patch(
        `/api/claims/${claimId}/fail`,
        reason?.trim() ? { reason: reason.trim() } : {},
        { headers: getAuthHeader() }
      );
      await refreshAllClaimData();
      showClaimNotice('Handover marked as failed and item reopened.');
    } catch (err) {
      setClaimError(err.response?.data?.message || 'Failed to mark handover as failed.');
    } finally {
      setClaimActionBusy((prev) => ({ ...prev, [claimId]: false }));
    }
  };

  // â”€â”€ Add item â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleFormChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    setFormError('');
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) {
      setImageFile(null);
      setPreviewUrl('');
      return;
    }
    const err = validateImageFile(file);
    if (err) {
      setFormError(err);
      e.target.value = '';
      setImageFile(null);
      setPreviewUrl('');
      return;
    }
    setFormError('');
    setImageFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleClearImage = () => {
    setImageFile(null);
    setPreviewUrl('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleAddItem = async (e) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');

    const imgErr = validateImageFile(imageFile);
    if (imgErr) {
      setFormError(imgErr);
      return;
    }

    setSubmitting(true);

    try {
      const formData = buildItemFormData(form, imageFile, false);
      const { data } = await api.post(`/api/items`, formData, {
        headers: getAuthHeader(),
      });
      setItems((prev) => [data, ...prev]);
      setTotalItems((n) => n + 1);
      setForm(EMPTY_FORM);
      handleClearImage();
      setFormSuccess('Item posted successfully!');
      setTimeout(() => setFormSuccess(''), 3000);
    } catch (err) {
      setFormError(err.response?.data?.message || 'Failed to post item.');
    } finally {
      setSubmitting(false);
    }
  };

  // â”€â”€ Search â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const hasActiveFilters = Boolean(
    urlSearch || typeFilter || statusFilter || urlLocation || dateFrom || dateTo || sortOrder !== 'newest'
  );

  const handleClearFilters = () => {
    setSearchInput('');
    setLocationInput('');
    setSearchParams({}, { replace: true });
  };

  const handlePageChange = (newPage) => {
    if (newPage < 1 || newPage > totalPages || loadingItems) return;
    updateFilters({ page: newPage }, false);
    itemsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // â”€â”€ Item updates from cards â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleItemUpdate = (updatedItem) => {
    setItems((prev) =>
      prev.map((it) => (it._id === updatedItem._id ? updatedItem : it))
    );
  };

  const handleItemDelete = (deletedId) => {
    setItems((prev) => prev.filter((it) => it._id !== deletedId));
    setTotalItems((n) => Math.max(0, n - 1));
  };

  // â”€â”€ Logout â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    navigate('/', { replace: true });
  };

  // â”€â”€ Derived stats â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const lostCount = items.filter((it) => it.type === 'Lost').length;
  const foundCount = items.filter((it) => it.type === 'Found').length;

  if (!token) return null;

  return (
    <div className="dashboard">
      {/* â”€â”€ Header â”€â”€ */}
      <header className="dashboard-header">
        <div className="header-inner">
          <div className="header-brand">
            <div className="header-icon">ðŸ”</div>
            <div>
              <div className="header-title">Lost &amp; Found</div>
              <div className="header-subtitle">Campus Item Management Portal</div>
            </div>
          </div>

          <div className="header-right">
            {(currentUser?.name || clerkUser?.firstName) && (
              <span className="welcome-text">
                Hello, <strong>{currentUser?.name || clerkUser?.firstName}</strong>
              </span>
            )}
            <UserButton
              afterSignOutUrl="#/"
              appearance={{
                elements: {
                  userButtonPopoverActionButton__manageAccount: { display: 'none' },
                },
              }}
            />
          </div>
        </div>
      </header>

      {/* â”€â”€ Main Content â”€â”€ */}
      <main className="dashboard-content">
        {/* â”€â”€ Left Column: Add Item Form â”€â”€ */}
        <aside>
          <div className="section-card">
            <h2 className="section-title">
              <span>ðŸ“¦</span> Report an Item
            </h2>

            {formError && <div className="alert alert-error">âš ï¸ {formError}</div>}
            {formSuccess && <div className="alert alert-success">âœ… {formSuccess}</div>}

            <form onSubmit={handleAddItem} noValidate>
              <div className="form-group">
                <label htmlFor="item-name">Item Name</label>
                <input
                  id="item-name"
                  type="text"
                  name="itemName"
                  placeholder="e.g. Blue Water Bottle"
                  value={form.itemName}
                  onChange={handleFormChange}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="item-desc">Description</label>
                <textarea
                  id="item-desc"
                  name="description"
                  placeholder="Describe the item in detailâ€¦"
                  value={form.description}
                  onChange={handleFormChange}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="item-type">Type</label>
                <select
                  id="item-type"
                  name="type"
                  value={form.type}
                  onChange={handleFormChange}
                  required
                >
                  <option value="Lost">Lost</option>
                  <option value="Found">Found</option>
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="item-location">Location</label>
                <input
                  id="item-location"
                  type="text"
                  name="location"
                  placeholder="e.g. Library, Block B"
                  value={form.location}
                  onChange={handleFormChange}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="item-date">Date</label>
                <input
                  id="item-date"
                  type="date"
                  name="date"
                  value={form.date}
                  onChange={handleFormChange}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="item-contact">Contact Info</label>
                <input
                  id="item-contact"
                  type="text"
                  name="contactInfo"
                  placeholder="Phone / email / room no."
                  value={form.contactInfo}
                  onChange={handleFormChange}
                  required
                />
              </div>

              {form.type === 'Found' && (
                <div className="found-verification-fields">
                  <div className="form-group">
                    <label htmlFor="item-v-question">
                      Verification Question (optional, private until signed-in user claims)
                    </label>
                    <input
                      id="item-v-question"
                      type="text"
                      name="verificationQuestion"
                      placeholder="e.g. What sticker is inside the wallet?"
                      maxLength={200}
                      value={form.verificationQuestion}
                      onChange={handleFormChange}
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="item-v-answer">
                      Expected Answer (private — only you see this)
                    </label>
                    <input
                      id="item-v-answer"
                      type="text"
                      name="verificationAnswer"
                      placeholder="e.g. Blue university sticker"
                      maxLength={200}
                      value={form.verificationAnswer}
                      onChange={handleFormChange}
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="item-handover-point">
                      Handover Point (shared only after you approve a claim)
                    </label>
                    <input
                      id="item-handover-point"
                      type="text"
                      name="handoverPoint"
                      placeholder="e.g. Security desk, Block A"
                      maxLength={100}
                      value={form.handoverPoint}
                      onChange={handleFormChange}
                    />
                  </div>
                </div>
              )}

              <div className="form-group">
                <label htmlFor="item-image">Image (optional, JPEG/PNG/WebP, max 2 MB)</label>
                <input
                  ref={fileInputRef}
                  id="item-image"
                  className="file-input"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileChange}
                  disabled={submitting}
                />
                {previewUrl && (
                  <div className="image-preview-wrap">
                    <img className="image-preview" src={previewUrl} alt="Selected preview" />
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={handleClearImage}
                      disabled={submitting}
                    >
                      Remove
                    </button>
                  </div>
                )}
              </div>

              <button
                id="add-item-btn"
                type="submit"
                className="btn btn-primary"
                disabled={submitting}
              >
                {submitting ? 'â³ Postingâ€¦' : 'âž• Post Item'}
              </button>
            </form>
          </div>
          <NotificationPreferences />
        </aside>

        {/* â”€â”€ Right Column: Search + Items â”€â”€ */}
        <div className="right-column">
          {/* Navigation Tabs */}
          <div className="tabs-bar">
            <button
              type="button"
              className={`tab-btn ${activeTab === 'items' ? 'tab-btn-active' : ''}`}
              onClick={() => setActiveTab('items')}
            >
              All Items ({totalItems})
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'mine' ? 'tab-btn-active' : ''}`}
              onClick={() => setActiveTab('mine')}
            >
              My Claims ({myClaims.length})
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'received' ? 'tab-btn-active' : ''}`}
              onClick={() => setActiveTab('received')}
            >
              Claims on My Items ({receivedClaims.filter((c) => c.status === 'pending').length})
            </button>
          </div>

          {claimNotice && <div className="alert alert-success">✅ {claimNotice}</div>}
          {claimError && <div className="alert alert-error">⚠️ {claimError}</div>}

          {activeTab === 'items' && (
            <>
          {/* Filter Bar */}
          <div className="section-card">
            <div className="filter-header">
              <h2 className="section-title" style={{ marginBottom: 0 }}>
                <span>🔎</span> Filter &amp; Search Items
              </h2>
              {hasActiveFilters && (
                <button
                  type="button"
                  id="clear-filters-btn"
                  className="btn btn-outline btn-sm"
                  onClick={handleClearFilters}
                >
                  ✕ Clear filters
                </button>
              )}
            </div>

            <div className="filter-grid">
              <div className="filter-field filter-field-wide">
                <label htmlFor="search-input">Search</label>
                <input
                  id="search-input"
                  type="text"
                  placeholder="Search by name or description…"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                />
              </div>

              <div className="filter-field">
                <label htmlFor="filter-type">Type</label>
                <select
                  id="filter-type"
                  value={typeFilter}
                  onChange={(e) => updateFilters({ type: e.target.value })}
                >
                  <option value="">All</option>
                  <option value="lost">Lost</option>
                  <option value="found">Found</option>
                </select>
              </div>

              <div className="filter-field">
                <label htmlFor="filter-status">Status</label>
                <select
                  id="filter-status"
                  value={statusFilter}
                  onChange={(e) => updateFilters({ status: e.target.value })}
                >
                  <option value="">All</option>
                  <option value="open">Open</option>
                  <option value="claimed">Claimed</option>
                  <option value="returned">Returned</option>
                </select>
              </div>

              <div className="filter-field">
                <label htmlFor="filter-location">Location</label>
                <input
                  id="filter-location"
                  type="text"
                  placeholder="e.g. Library"
                  value={locationInput}
                  onChange={(e) => setLocationInput(e.target.value)}
                />
              </div>

              <div className="filter-field">
                <label htmlFor="filter-date-from">From Date</label>
                <input
                  id="filter-date-from"
                  type="date"
                  value={dateFrom}
                  onChange={(e) => updateFilters({ dateFrom: e.target.value })}
                />
              </div>

              <div className="filter-field">
                <label htmlFor="filter-date-to">To Date</label>
                <input
                  id="filter-date-to"
                  type="date"
                  value={dateTo}
                  onChange={(e) => updateFilters({ dateTo: e.target.value })}
                />
              </div>

              <div className="filter-field">
                <label htmlFor="filter-sort">Sort</label>
                <select
                  id="filter-sort"
                  value={sortOrder}
                  onChange={(e) => updateFilters({ sort: e.target.value })}
                >
                  <option value="newest">Newest</option>
                  <option value="oldest">Oldest</option>
                </select>
              </div>
            </div>
          </div>

          {/* Items list */}
          <div className="section-card" ref={itemsSectionRef}>
            <div className="items-list-header">
              <div className="section-title" style={{ marginBottom: 0 }}>
                <span>📋</span>
                {hasActiveFilters ? `Matching Items (${totalItems})` : `All Items (${totalItems})`}
              </div>
              {loadingItems && items.length > 0 && (
                <span className="loading-inline">Updating…</span>
              )}
            </div>

            {/* Stats for current page */}
            <div className="stats-strip" style={{ marginTop: '12px' }}>
              <div className="stat-chip">
                Total matching: <span className="count">{totalItems}</span>
              </div>
              <div className="stat-chip">
                ❗ Lost (page): <span className="count">{lostCount}</span>
              </div>
              <div className="stat-chip">
                ✅ Found (page): <span className="count">{foundCount}</span>
              </div>
            </div>

            {/* Error with Retry */}
            {itemsError && (
              <div className="alert alert-error error-retry-row">
                <span>⚠️ {itemsError}</span>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={fetchItems}
                >
                  Retry
                </button>
              </div>
            )}

            {/* Loading / Empty / Grid */}
            {loadingItems && items.length === 0 ? (
              <div className="spinner-wrap">
                <div className="spinner" />
                <span>Loading items…</span>
              </div>
            ) : items.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon">{hasActiveFilters ? '🔍' : '📭'}</div>
                <h3>
                  {hasActiveFilters ? 'No items match your filters' : 'No items yet'}
                </h3>
                <p>
                  {hasActiveFilters
                    ? 'Try adjusting or clearing your filters.'
                    : 'Be the first to report a lost or found item!'}
                </p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    style={{ marginTop: '12px' }}
                    onClick={handleClearFilters}
                  >
                    Clear filters
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className={`items-grid ${loadingItems ? 'items-grid-loading' : ''}`}>
                  {items.map((item) => (
                    <ItemCard
                      key={item._id}
                      item={item}
                      currentUserId={currentUser?.id}
                      isLoggedIn={Boolean(token)}
                      onDelete={handleItemDelete}
                      onUpdate={handleItemUpdate}
                      onClaimClick={(it) => setClaimModalItem(it)}
                    />
                  ))}
                </div>

                {/* Pagination Controls */}
                <div className="pagination-bar">
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => handlePageChange(page - 1)}
                    disabled={page <= 1 || loadingItems}
                  >
                    ← Previous
                  </button>
                  <span className="pagination-info">
                    Page <strong>{page}</strong> of <strong>{totalPages}</strong> · {totalItems} total
                  </span>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => handlePageChange(page + 1)}
                    disabled={page >= totalPages || loadingItems}
                  >
                    Next →
                  </button>
                </div>
              </>
            )}
          </div>
            </>
          )}

          {activeTab === 'mine' && (
            <MyClaims
              claims={myClaims}
              loading={loadingClaims}
              busyMap={claimActionBusy}
              onCancel={handleCancelClaim}
              onConfirmHandover={handleConfirmHandover}
              onFailHandover={handleFailHandover}
            />
          )}

          {activeTab === 'received' && (
            <ClaimsOnMyItems
              claims={receivedClaims}
              loading={loadingClaims}
              busyMap={claimActionBusy}
              onReview={handleReviewClaim}
              onConfirmHandover={handleConfirmHandover}
              onFailHandover={handleFailHandover}
            />
          )}
        </div>
      </main>

      {claimModalItem && (
        <ClaimModal
          item={claimModalItem}
          getAuthHeader={getAuthHeader}
          onClose={() => setClaimModalItem(null)}
          onSubmitted={handleClaimSubmitted}
        />
      )}
    </div>
  );
}

export default Dashboard;
