import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { fdatetime } from '../format.js';

// ---- status badges -------------------------------------------------------
const TONES = {
  Waiting: 'warn', Partial: 'info', Completed: 'ok',
  Unpaid: 'danger', 'Partially Paid': 'warn', Paid: 'ok',
  Confirmed: 'neutral', Reserved: 'info', Production: 'warn', Delivered: 'accent',
  danger: 'danger', warning: 'warn', info: 'info',
};
export const Badge = ({ children, tone }) => (
  <span className={`badge badge-${tone || TONES[children] || 'neutral'}`}>{children}</span>
);

// ---- layout bits ---------------------------------------------------------
export const PageHeader = ({ title, subtitle, children }) => (
  <div className="page-header">
    <div>
      <h1>{title}</h1>
      {subtitle && <p className="muted">{subtitle}</p>}
    </div>
    <div className="page-actions">{children}</div>
  </div>
);

export const Panel = ({ title, actions, children, className = '' }) => (
  <section className={`panel ${className}`}>
    {(title || actions) && (
      <div className="panel-head">
        <h2>{title}</h2>
        <div className="row gap">{actions}</div>
      </div>
    )}
    {children}
  </section>
);

export const StatCard = ({ label, value, sub, tone }) => (
  <div className={`stat ${tone ? `stat-${tone}` : ''}`}>
    <div className="stat-label">{label}</div>
    <div className="stat-value">{value}</div>
    {sub && <div className="stat-sub">{sub}</div>}
  </div>
);

export const Spinner = ({ full }) => (
  <div className={full ? 'spinner-full' : 'spinner-wrap'}>
    <div className="spinner" />
  </div>
);

export const ErrorBox = ({ error, onRetry }) =>
  error ? (
    <div className="alert alert-danger">
      <span>{error.message || String(error)}</span>
      {onRetry && <button className="btn btn-sm" onClick={onRetry}>Retry</button>}
    </div>
  ) : null;

export const Empty = ({ children }) => <div className="empty">{children}</div>;

// ---- modal ---------------------------------------------------------------
export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

/** Confirmation before a destructive action. onConfirm may throw: the message stays in the dialog. */
export function ConfirmDialog({ title, children, confirmLabel = 'Delete', onConfirm, onClose }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async () => {
    setBusy(true);
    setErr('');
    try {
      await onConfirm();
    } catch (e) {
      setErr(e.message || 'Something went wrong');
      setBusy(false);
    }
  };
  return (
    <Modal title={title} onClose={busy ? () => {} : onClose}>
      <div style={{ lineHeight: 1.5 }}>{children}</div>
      {err && <div className="alert alert-danger" style={{ marginTop: 12 }}><span>{err}</span></div>}
      <div className="form-foot">
        <button type="button" className="btn" disabled={busy} onClick={onClose} autoFocus>Cancel</button>
        <button type="button" className="btn btn-danger" disabled={busy} onClick={go}>{busy ? 'Deleting…' : confirmLabel}</button>
      </div>
    </Modal>
  );
}

// ---- form helpers --------------------------------------------------------
export const Field = ({ label, hint, children, span }) => (
  <label className={`field ${span ? `span-${span}` : ''}`}>
    <span className="field-label">{label}</span>
    {children}
    {hint && <span className="field-hint">{hint}</span>}
  </label>
);

/** Controlled form state: const [v, set, setAll] = useForm({...}); <input {...bind('x')} /> */
export function useForm(initial) {
  const [values, setValues] = useState(initial);
  const bind = (name) => ({
    value: values[name] ?? '',
    onChange: (e) => setValues((v) => ({ ...v, [name]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })),
  });
  return [values, bind, setValues];
}

/** Submit helper: runs fn, shows a toast on error, returns true on success. */
export function useSubmit() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = async (fn, successMsg) => {
    setBusy(true);
    try {
      const r = await fn();
      if (successMsg) toast.success(successMsg);
      return r ?? true;
    } catch (e) {
      toast.error(e.message || 'Something went wrong');
      return false;
    } finally {
      setBusy(false);
    }
  };
  return [busy, run];
}

// ---- timeline ------------------------------------------------------------
export function Timeline({ items }) {
  if (!items?.length) return <Empty>No activity yet.</Empty>;
  return (
    <ol className="timeline">
      {items.map((a) => (
        <li key={a._id}>
          <span className="tl-dot" />
          <div>
            <div className="tl-msg">{a.message}</div>
            <div className="tl-meta muted">
              {fdatetime(a.at)}
              {a.userName ? ` · ${a.userName}` : ''}
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

// ---- toasts --------------------------------------------------------------
const ToastCtx = createContext(null);
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((type, message) => {
    const id = Math.random().toString(36).slice(2);
    setItems((x) => [...x, { id, type, message }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), type === 'error' ? 7000 : 3500);
  }, []);
  const api = { success: (m) => push('success', m), error: (m) => push('error', m), warn: (m) => push('warn', m) };
  return (
    <ToastCtx.Provider value={api}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast toast-${t.type}`}>{t.message}</div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
