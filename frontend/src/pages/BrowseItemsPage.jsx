import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, MapPin, Calendar, ImageOff, Eye, HandHeart, RotateCcw } from 'lucide-react';
import api from '../api/axios';
import { useToast } from '../context/ToastContext';
import { Badge, Button, Card, EmptyState, Modal, Skeleton } from '../components/ui';
import ClaimModal from '../components/ClaimModal';
import './BrowseItemsPage.css';

const PAGE_SIZE = 9;

export default function BrowseItemsPage() {
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const listTopRef = useRef(null);

  const [currentUserId, setCurrentUserId] = useState(null);
  const [searchInput, setSearchInput] = useState(searchParams.get('q') || '');
  const [locationInput, setLocationInput] = useState(searchParams.get('location') || '');
  const [debouncedSearch, setDebouncedSearch] = useState(searchParams.get('q') || '');
  const [debouncedLocation, setDebouncedLocation] = useState(searchParams.get('location') || '');

  const typeFilter = searchParams.get('type') || 'all';
  const statusFilter = searchParams.get('status') || 'all';
  const dateFrom = searchParams.get('dateFrom') || '';
  const sortOrder = searchParams.get('sort') || 'newest';
  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [detailItem, setDetailItem] = useState(null);
  const [claimItem, setClaimItem] = useState(null);

  useEffect(() => {
    api.get('/api/users/me').then((res) => setCurrentUserId(res.data?.id || null)).catch(() => {});
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setDebouncedLocation(locationInput.trim());
    }, 400);
    return () => clearTimeout(timer);
  }, [searchInput, locationInput]);

  const updateParam = useCallback(
    (updates, resetPage = true) => {
      const next = new URLSearchParams(searchParams);
      Object.entries(updates).forEach(([k, v]) => {
        if (!v || v === 'all') next.delete(k);
        else next.set(k, String(v));
      });
      if (resetPage) next.set('page', '1');
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  useEffect(() => {
    const currentQ = searchParams.get('q') || '';
    const currentLoc = searchParams.get('location') || '';
    if (debouncedSearch !== currentQ || debouncedLocation !== currentLoc) {
      updateParam({ q: debouncedSearch, location: debouncedLocation }, true);
    }
  }, [debouncedSearch, debouncedLocation, searchParams, updateParam]);

  const fetchItems = useCallback(
    async (signal) => {
      setLoading(true);
      setError('');
      try {
        const params = { page, limit: PAGE_SIZE, sort: sortOrder };
        if (typeFilter !== 'all') params.type = typeFilter;
        if (statusFilter !== 'all') params.status = statusFilter;
        if (debouncedLocation) params.location = debouncedLocation;
        if (dateFrom) params.dateFrom = dateFrom;

        const endpoint = debouncedSearch ? '/api/items/search' : '/api/items';
        if (debouncedSearch) params.name = debouncedSearch;

        const res = await api.get(endpoint, { params, signal });
        setItems(res.data?.items || []);
        setTotal(res.data?.total ?? 0);
        setPages(Math.max(1, res.data?.pages ?? 1));
      } catch (err) {
        if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') return;
        setError(err.response?.data?.message || 'Could not load items.');
      } finally {
        setLoading(false);
      }
    },
    [page, sortOrder, typeFilter, statusFilter, debouncedLocation, dateFrom, debouncedSearch]
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchItems(controller.signal);
    return () => controller.abort();
  }, [fetchItems]);

  const clearFilters = () => {
    setSearchInput('');
    setLocationInput('');
    setDebouncedSearch('');
    setDebouncedLocation('');
    setSearchParams({}, { replace: true });
  };

  const handlePageChange = (nextPage) => {
    updateParam({ page: nextPage }, false);
    listTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="browse-stack" ref={listTopRef}>
      <Card>
        <div className="browse-filters-grid">
          <div className="ui-field">
            <label className="ui-label" htmlFor="browse-search">Search</label>
            <input id="browse-search" className="ui-input" placeholder="Name or description..." value={searchInput} onChange={(e) => setSearchInput(e.target.value)} />
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="browse-type">Type</label>
            <select id="browse-type" className="ui-select" value={typeFilter} onChange={(e) => updateParam({ type: e.target.value })}>
              <option value="all">All Types</option>
              <option value="lost">Lost</option>
              <option value="found">Found</option>
            </select>
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="browse-status">Status</label>
            <select id="browse-status" className="ui-select" value={statusFilter} onChange={(e) => updateParam({ status: e.target.value })}>
              <option value="all">All Statuses</option>
              <option value="open">Open</option>
              <option value="claimed">Claimed</option>
              <option value="returned">Returned</option>
            </select>
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="browse-location">Location</label>
            <input id="browse-location" className="ui-input" placeholder="e.g. Library" value={locationInput} onChange={(e) => setLocationInput(e.target.value)} />
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="browse-from">Date from</label>
            <input id="browse-from" type="date" className="ui-input" value={dateFrom} onChange={(e) => updateParam({ dateFrom: e.target.value })} />
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="browse-sort">Sort</label>
            <select id="browse-sort" className="ui-select" value={sortOrder} onChange={(e) => updateParam({ sort: e.target.value })}>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </div>
        </div>
        <div className="browse-filters-actions">
          <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            Showing <strong>{items.length}</strong> of <strong>{total}</strong> items
          </span>
          <Button variant="secondary" size="sm" onClick={clearFilters}><RotateCcw size={14} /> Clear filters</Button>
        </div>
      </Card>

      {error ? (
        <div className="ui-alert ui-alert--error">
          <span>{error}</span>
          <Button variant="secondary" size="sm" onClick={() => fetchItems()}>Retry</Button>
        </div>
      ) : null}

      {loading && items.length === 0 ? (
        <div className="browse-grid">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <Card key={n}>
              <Skeleton height={160} style={{ marginBottom: 14 }} />
              <Skeleton height={20} width="70%" style={{ marginBottom: 8 }} />
              <Skeleton height={14} width="90%" />
            </Card>
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No items match your filters"
          description="Try broadening your search keywords, location, or status filter."
          action={<Button variant="secondary" onClick={clearFilters}>Clear filters</Button>}
        />
      ) : (
        <div className={`browse-grid ${loading ? 'is-loading' : ''}`}>
          {items.map((item) => {
            const status = item.status || 'open';
            const ownerId = item.postedBy?._id || item.postedBy;
            const isMine = currentUserId && ownerId && String(ownerId) === String(currentUserId);
            const canClaim = status === 'open' && !isMine;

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
                    {isMine ? <Badge tone="neutral">Yours</Badge> : null}
                  </div>
                  <h3 className="browse-card-title">{item.itemName}</h3>
                  <p className="browse-card-desc">{item.description}</p>
                  <div className="browse-card-meta">
                    <span className="browse-card-meta-row"><MapPin size={13} /> {item.location}</span>
                    <span className="browse-card-meta-row"><Calendar size={13} /> {new Date(item.date).toLocaleDateString()}</span>
                  </div>
                </div>
                <div className="browse-card-footer">
                  <Button variant="secondary" size="sm" onClick={() => setDetailItem(item)}><Eye size={14} /> View details</Button>
                  {canClaim ? (
                    <Button size="sm" onClick={() => setClaimItem(item)}>
                      <HandHeart size={14} />
                      {item.type === 'Found' ? 'This is mine' : 'I found this'}
                    </Button>
                  ) : null}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {pages > 1 ? (
        <Card className="browse-pagination">
          <Button variant="secondary" size="sm" disabled={page <= 1 || loading} onClick={() => handlePageChange(page - 1)}>Previous</Button>
          <span style={{ fontSize: 13, color: 'var(--text-secondary)', fontWeight: 600 }}>Page {page} of {pages} ({total} total)</span>
          <Button variant="secondary" size="sm" disabled={page >= pages || loading} onClick={() => handlePageChange(page + 1)}>Next</Button>
        </Card>
      ) : null}

      <Modal open={Boolean(detailItem)} onClose={() => setDetailItem(null)} title={detailItem?.itemName || 'Item Details'}>
        {detailItem ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {detailItem.image?.url ? (
              <img src={detailItem.image.url} alt={detailItem.itemName} style={{ width: '100%', maxHeight: 260, objectFit: 'cover', borderRadius: 12 }} />
            ) : null}
            <div style={{ display: 'flex', gap: 8 }}>
              <Badge tone={detailItem.type === 'Lost' ? 'lost' : 'found'}>{detailItem.type}</Badge>
              <Badge tone={detailItem.status || 'open'}>{detailItem.status || 'open'}</Badge>
            </div>
            <p style={{ margin: 0, color: 'var(--text-secondary)' }}>{detailItem.description}</p>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', display: 'grid', gap: 6 }}>
              <div><strong>Location:</strong> {detailItem.location}</div>
              <div><strong>Date:</strong> {new Date(detailItem.date).toLocaleDateString()}</div>
              <div><strong>Posted by:</strong> {detailItem.postedBy?.name || 'Campus User'}</div>
              {detailItem.handoverPoint ? <div><strong>Handover point:</strong> {detailItem.handoverPoint}</div> : null}
            </div>
          </div>
        ) : null}
      </Modal>

      {claimItem ? (
        <ClaimModal
          item={claimItem}
          onClose={() => setClaimItem(null)}
          onSubmitted={() => {
            setClaimItem(null);
            showToast('Claim submitted! Track it in My Claims.', 'success');
            fetchItems();
          }}
        />
      ) : null}
    </div>
  );
}