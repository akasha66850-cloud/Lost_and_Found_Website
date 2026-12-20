import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Package, Pencil, Trash2, MapPin, Calendar, ImageOff, PlusCircle } from 'lucide-react';
import api from '../api/axios';
import { useToast } from '../context/ToastContext';
import { Badge, Button, Card, ConfirmDialog, EmptyState, Skeleton } from '../components/ui';

export default function MyItemsPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadMine = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/api/items/mine');
      setItems(res.data || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load your items.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMine();
  }, [loadMine]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/api/items/${deleteTarget._id}`);
      showToast('Item deleted.', 'success');
      setDeleteTarget(null);
      loadMine();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to delete item.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="browse-grid">
        {[1, 2, 3].map((n) => (
          <Card key={n}>
            <Skeleton height={160} style={{ marginBottom: 14 }} />
            <Skeleton height={20} width="65%" />
          </Card>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="ui-alert ui-alert--error">
        <span>{error}</span>
        <Button variant="secondary" size="sm" onClick={loadMine}>Retry</Button>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <EmptyState
        icon={Package}
        title="You haven't reported any items yet"
        description="Post a lost or found item to track claims and handovers here."
        action={<Link to="/report"><Button><PlusCircle size={16} /> Report an Item</Button></Link>}
      />
    );
  }

  return (
    <>
      <div className="browse-grid">
        {items.map((item) => {
          const status = item.status || 'open';
          const canEdit = status === 'open';
          return (
            <Card key={item._id} className="browse-card">
              <div className="browse-card-media">
                {item.image?.url ? (
                  <img src={item.image.url} alt={item.itemName} loading="lazy" />
                ) : (
                  <div className="browse-card-placeholder"><ImageOff size={24} /><span>No image</span></div>
                )}
              </div>
              <div className="browse-card-body">
                <div className="browse-card-badges">
                  <Badge tone={item.type === 'Lost' ? 'lost' : 'found'}>{item.type}</Badge>
                  <Badge tone={status}>{status}</Badge>
                  <Badge tone={item.pendingClaimsCount > 0 ? 'pending' : 'neutral'}>
                    {item.claimsReceivedCount || 0} claims ({item.pendingClaimsCount || 0} pending)
                  </Badge>
                </div>
                <h3 className="browse-card-title">{item.itemName}</h3>
                <p className="browse-card-desc">{item.description}</p>
                <div className="browse-card-meta">
                  <span className="browse-card-meta-row"><MapPin size={13} /> {item.location}</span>
                  <span className="browse-card-meta-row"><Calendar size={13} /> {new Date(item.date).toLocaleDateString()}</span>
                </div>
              </div>
              <div className="browse-card-footer">
                {canEdit ? (
                  <Button variant="secondary" size="sm" onClick={() => navigate('/report', { state: { editItem: item } })}>
                    <Pencil size={14} /> Edit
                  </Button>
                ) : (
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Locked while {status}</span>
                )}
                <Button variant="danger" size="sm" onClick={() => setDeleteTarget(item)}>
                  <Trash2 size={14} /> Delete
                </Button>
              </div>
            </Card>
          );
        })}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        loading={deleting}
        title="Delete item"
        message={`Delete "${deleteTarget?.itemName}"? This also removes its claims and uploaded image.`}
        confirmLabel="Delete item"
      />
    </>
  );
}