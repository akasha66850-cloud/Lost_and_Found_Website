import React, { useEffect } from 'react';
import { X, AlertCircle, CheckCircle2 } from 'lucide-react';
import './ui.css';

export function Card({ children, className = '', ...props }) {
  return (
    <div className={`ui-card ${className}`.trim()} {...props}>
      {children}
    </div>
  );
}

export function StatCard({ label, value, hint, icon: Icon, tone = 'violet' }) {
  return (
    <Card className="ui-stat-card">
      <div>
        <p className="ui-stat-label">{label}</p>
        <p className="ui-stat-value">{value}</p>
        {hint ? <p className="ui-stat-hint">{hint}</p> : null}
      </div>
      {Icon ? (
        <div className={`ui-stat-icon ui-stat-icon--${tone}`} aria-hidden="true">
          <Icon size={20} />
        </div>
      ) : null}
    </Card>
  );
}

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  children,
  ...props
}) {
  const sizeClass = size === 'sm' ? 'ui-btn--sm' : size === 'lg' ? 'ui-btn--lg' : '';
  return (
    <button
      type={type}
      className={`ui-btn ui-btn--${variant} ${sizeClass} ${className}`.trim()}
      {...props}
    >
      {children}
    </button>
  );
}

export function Badge({ tone = 'neutral', children, className = '' }) {
  return (
    <span className={`ui-badge ui-badge--${tone} ${className}`.trim()}>
      {children}
    </span>
  );
}

export function Modal({ open, onClose, title, size = 'md', children }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="ui-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className={`ui-modal ${size === 'lg' ? 'ui-modal--lg' : ''}`}>
        <div className="ui-modal-header">
          <h2 className="ui-modal-title">{title}</h2>
          <button
            type="button"
            className="ui-modal-close"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title = 'Confirm action',
  message,
  confirmLabel = 'Confirm',
  confirmVariant = 'danger',
  loading = false,
}) {
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <p style={{ margin: '0 0 20px', color: 'var(--text-secondary)' }}>{message}</p>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
        <Button variant="secondary" onClick={onClose} disabled={loading}>
          Cancel
        </Button>
        <Button variant={confirmVariant} onClick={onConfirm} disabled={loading}>
          {loading ? 'Working...' : confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}

export function Skeleton({ height = 20, width = '100%', style = {} }) {
  return <div className="ui-skeleton" style={{ height, width, ...style }} aria-hidden="true" />;
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="ui-empty">
      {Icon ? (
        <div className="ui-empty-icon" aria-hidden="true">
          <Icon size={22} />
        </div>
      ) : null}
      <h3 className="ui-empty-title">{title}</h3>
      {description ? <p className="ui-empty-desc">{description}</p> : null}
      {action || null}
    </div>
  );
}

export function ToastStack({ toasts, onDismiss }) {
  if (!toasts?.length) return null;
  return (
    <div className="ui-toast-stack" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`ui-toast ui-toast--${t.tone || 'default'}`}>
          {t.tone === 'error' ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
          <span style={{ flex: 1 }}>{t.message}</span>
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            aria-label="Dismiss notification"
            style={{
              background: 'transparent',
              border: 'none',
              color: 'inherit',
              cursor: 'pointer',
              padding: 2,
            }}
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}