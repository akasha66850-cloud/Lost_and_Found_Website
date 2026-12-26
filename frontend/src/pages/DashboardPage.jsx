import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Package, AlertTriangle, CheckCircle2, RotateCcw, MapPin, Clock, Inbox, TrendingUp } from 'lucide-react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid, Legend } from 'recharts';
import api from '../api/axios';
import { Badge, Button, Card, EmptyState, Skeleton, StatCard } from '../components/ui';
import './DashboardPage.css';

const DONUT_COLORS = ['#dc2626', '#16a34a'];

export default function DashboardPage() {
  const [months, setMonths] = useState(6);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadStats = useCallback(async (selectedMonths) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/api/dashboard/stats', { params: { months: selectedMonths } });
      setStats(res.data);
      window.dispatchEvent(new CustomEvent('pending-claims-updated', { detail: res.data?.pendingClaimsCount ?? 0 }));
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load dashboard analytics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStats(months);
  }, [months, loadStats]);

  if (loading && !stats) {
    return (
      <div className="dash-stack">
        <div className="dash-stats-grid">
          {[1, 2, 3, 4].map((k) => (
            <Card key={k}>
              <Skeleton height={18} width="45%" style={{ marginBottom: 12 }} />
              <Skeleton height={34} width="35%" />
            </Card>
          ))}
        </div>
        <div className="dash-charts-grid">
          <Card><Skeleton height={260} /></Card>
          <Card><Skeleton height={260} /></Card>
        </div>
      </div>
    );
  }

  if (error && !stats) {
    return (
      <div className="ui-alert ui-alert--error">
        <span>{error}</span>
        <Button variant="secondary" size="sm" onClick={() => loadStats(months)}>Retry</Button>
      </div>
    );
  }

  const totals = stats?.totals || { total: 0, lost: 0, found: 0, returned: 0 };
  const breakdown = stats?.statusBreakdown || { open: 0, claimed: 0, returned: 0 };
  const recoveryRate = stats?.recoveryRate ?? 0;
  const pendingClaimsCount = stats?.pendingClaimsCount ?? 0;
  const monthlyTrends = stats?.monthlyTrends || [];
  const recentItems = stats?.recentItems || [];
  const recentHandovers = stats?.recentHandovers || [];
  const topLocations = stats?.topLocations || [];

  const lostPct = totals.total > 0 ? Math.round((totals.lost / totals.total) * 100) : 0;
  const foundPct = totals.total > 0 ? Math.round((totals.found / totals.total) * 100) : 0;
  const donutData = [
    { name: 'Lost', value: totals.lost },
    { name: 'Found', value: totals.found },
  ];

  const statusRows = [
    { key: 'open', label: 'Open', count: breakdown.open, color: '#6d28d9' },
    { key: 'claimed', label: 'Claimed (In Handover)', count: breakdown.claimed, color: '#d97706' },
    { key: 'returned', label: 'Returned', count: breakdown.returned, color: '#15803d' },
  ];

  return (
    <div className="dash-stack">
      {error ? (
        <div className="ui-alert ui-alert--error">
          <span>{error}</span>
          <Button variant="secondary" size="sm" onClick={() => loadStats(months)}>Retry</Button>
        </div>
      ) : null}

      <div className="dash-stats-grid">
        <StatCard label="Total Items" value={totals.total} hint={`${pendingClaimsCount} pending claims on your items`} icon={Package} tone="violet" />
        <StatCard label="Lost Reports" value={totals.lost} hint={`${lostPct}% of all reports`} icon={AlertTriangle} tone="lost" />
        <StatCard label="Found Reports" value={totals.found} hint={`${foundPct}% of all reports`} icon={CheckCircle2} tone="found" />
        <StatCard label="Returned Items" value={totals.returned} hint={`Recovery rate: ${recoveryRate}%`} icon={RotateCcw} tone="amber" />
      </div>

      <div className="dash-charts-grid">
        <Card>
          <div className="ui-card-header">
            <div>
              <h2 className="ui-card-title">Lost vs Found Split</h2>
              <p className="ui-card-subtitle">Distribution across all campus reports</p>
            </div>
            <Badge tone="open"><TrendingUp size={12} /> {recoveryRate}% recovered</Badge>
          </div>

          {totals.total === 0 ? (
            <EmptyState
              icon={Package}
              title="No items reported yet"
              description="Report a lost or found item to populate analytics."
              action={<Link to="/report"><Button size="sm">Report an Item</Button></Link>}
            />
          ) : (
            <div className="dash-donut-wrap">
              <div style={{ width: '100%', height: 220 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={donutData} dataKey="value" nameKey="name" innerRadius={58} outerRadius={88} paddingAngle={3}>
                      {donutData.map((entry, idx) => (
                        <Cell key={entry.name} fill={DONUT_COLORS[idx]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="dash-donut-legend">
                <div className="dash-legend-pill">
                  <span><span className="dash-legend-dot" style={{ background: DONUT_COLORS[0] }} />Lost</span>
                  <strong>{totals.lost} ({lostPct}%)</strong>
                </div>
                <div className="dash-legend-pill">
                  <span><span className="dash-legend-dot" style={{ background: DONUT_COLORS[1] }} />Found</span>
                  <strong>{totals.found} ({foundPct}%)</strong>
                </div>
              </div>
            </div>
          )}
        </Card>

        <Card>
          <div className="ui-card-header">
            <div>
              <h2 className="ui-card-title">Monthly Lost vs Found</h2>
              <p className="ui-card-subtitle">Submission trends over the last {months} months</p>
            </div>
            <div className="dash-range-tabs" role="group" aria-label="Date range">
              {[3, 6, 12].map((m) => (
                <button key={m} type="button" className={`dash-range-btn ${months === m ? 'is-active' : ''}`} onClick={() => setMonths(m)}>
                  {m}M
                </button>
              ))}
            </div>
          </div>

          <div style={{ width: '100%', height: 270 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyTrends} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="lost" name="Lost" fill="#dc2626" radius={[6, 6, 0, 0]} />
                <Bar dataKey="found" name="Found" fill="#16a34a" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <Card>
        <div className="ui-card-header">
          <div>
            <h2 className="ui-card-title">Status Analysis</h2>
            <p className="ui-card-subtitle">Lifecycle breakdown from Open to Returned</p>
          </div>
          <Link to="/claims-on-my-items">
            <Button variant="secondary" size="sm"><Inbox size={14} /> Pending Claims ({pendingClaimsCount})</Button>
          </Link>
        </div>
        <div className="dash-progress-list">
          {statusRows.map((row) => {
            const pct = totals.total > 0 ? Math.round((row.count / totals.total) * 100) : 0;
            return (
              <div key={row.key} className="dash-progress-row">
                <div className="dash-progress-head"><span>{row.label}</span><span>{row.count} ({pct}%)</span></div>
                <div className="dash-progress-track">
                  <div className="dash-progress-fill" style={{ width: `${pct}%`, background: row.color }} />
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <div className="dash-bottom-grid">
        <Card>
          <div className="ui-card-header">
            <h2 className="ui-card-title">Recently Reported</h2>
            <Link to="/items" style={{ fontSize: 13, fontWeight: 600, color: 'var(--primary)' }}>View all</Link>
          </div>
          {recentItems.length === 0 ? <p className="ui-card-subtitle">No items reported yet.</p> : (
            <div className="dash-mini-list">
              {recentItems.map((it) => (
                <div key={it._id} className="dash-mini-item">
                  <div style={{ minWidth: 0 }}>
                    <p className="dash-mini-title">{it.itemName}</p>
                    <p className="dash-mini-meta">{it.location} · {new Date(it.date || it.createdAt).toLocaleDateString()}</p>
                  </div>
                  <Badge tone={it.type === 'Lost' ? 'lost' : 'found'}>{it.type}</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <div className="ui-card-header">
            <h2 className="ui-card-title">Recent Handovers</h2>
            <Clock size={16} color="var(--text-muted)" />
          </div>
          {recentHandovers.length === 0 ? <p className="ui-card-subtitle">No completed handovers yet.</p> : (
            <div className="dash-mini-list">
              {recentHandovers.map((h) => (
                <div key={h._id} className="dash-mini-item">
                  <div style={{ minWidth: 0 }}>
                    <p className="dash-mini-title">{h.item?.itemName || 'Returned Item'}</p>
                    <p className="dash-mini-meta">Completed {new Date(h.completedAt).toLocaleDateString()}</p>
                  </div>
                  <Badge tone="completed">Returned</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <div className="ui-card-header">
            <h2 className="ui-card-title">Top Reported Locations</h2>
            <MapPin size={16} color="var(--text-muted)" />
          </div>
          {topLocations.length === 0 ? <p className="ui-card-subtitle">No location data available.</p> : (
            <div className="dash-mini-list">
              {topLocations.map((loc) => (
                <div key={loc.location} className="dash-mini-item">
                  <span className="dash-mini-title">{loc.location}</span>
                  <Badge tone="neutral">{loc.count} items</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}