import { useEffect, useState } from 'react';
import { api, useAsync } from '../api.js';
import { useAuth } from '../auth.jsx';
import { fdatetime } from '../format.js';
import { Badge, ErrorBox, Field, Modal, PageHeader, Panel, Spinner, useForm, useSubmit } from '../components/ui.jsx';

export default function Settings() {
  const { isAdmin } = useAuth();
  const { data, loading, error, reload } = useAsync(() => api('/settings').then((r) => r.data), []);
  const [v, bind, setV] = useForm({ single: '', double: '', full: '', lowStockThreshold: '' });
  const [busy, run] = useSubmit();

  useEffect(() => {
    if (data) setV({ single: data.printingRates.single, double: data.printingRates.double, full: data.printingRates.full, lowStockThreshold: data.lowStockThreshold });
  }, [data, setV]);

  const save = async (e) => {
    e.preventDefault();
    const body = { printingRates: { single: v.single, double: v.double, full: v.full }, lowStockThreshold: v.lowStockThreshold };
    if (await run(() => api('/settings', { method: 'PUT', body }), 'Settings saved')) reload();
  };

  if (loading && !data) return <Spinner />;
  return (
    <>
      <PageHeader title="Settings" subtitle="Printing cost settings and alert thresholds" />
      <ErrorBox error={error} onRetry={reload} />
      <Panel title="Printing cost settings" actions={data?.updatedAt && <span className="muted">Last changed {fdatetime(data.updatedAt)}</span>}>
        {!isAdmin && <div className="alert alert-info">Only an administrator can change these prices.</div>}
        <form onSubmit={save}>
          <div className="form-grid" style={{ maxWidth: 640 }}>
            <Field label="Single side (Rs. per bottle)"><input type="number" min="0" step="0.01" required disabled={!isAdmin} {...bind('single')} /></Field>
            <Field label="Double side (Rs. per bottle)"><input type="number" min="0" step="0.01" required disabled={!isAdmin} {...bind('double')} /></Field>
            <Field label="Full bottle wrap (Rs. per bottle)"><input type="number" min="0" step="0.01" required disabled={!isAdmin} {...bind('full')} /></Field>
            <Field label="Low stock alert (available bottles below)"><input type="number" min="0" step="1" required disabled={!isAdmin} {...bind('lowStockThreshold')} /></Field>
          </div>
          <p className="muted" style={{ marginTop: 10 }}>New prices apply to new orders only. Existing orders keep the printing cost they were created with.</p>
          {isAdmin && <div className="form-foot" style={{ justifyContent: 'flex-start' }}><button className="btn btn-primary" disabled={busy}>Save settings</button></div>}
        </form>
      </Panel>
      {isAdmin && <Users />}
    </>
  );
}

function Users() {
  const { user: me } = useAuth();
  const { data, loading, error, reload } = useAsync(() => api('/auth/users').then((r) => r.data), []);
  const [adding, setAdding] = useState(false);
  const [, run] = useSubmit();
  const patch = async (u, body) => {
    if (await run(() => api(`/auth/users/${u._id}`, { method: 'PATCH', body }), 'User updated')) reload();
  };
  return (
    <Panel title="Users" actions={<button className="btn btn-sm btn-primary" onClick={() => setAdding(true)}>+ Add user</button>}>
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data && <Spinner />}
      <div className="table-scroll">
        <table className="table">
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th /></tr></thead>
          <tbody>
            {data?.map((u) => (
              <tr key={u._id}>
                <td><strong>{u.name}</strong></td><td>{u.email}</td>
                <td><Badge tone={u.role === 'admin' ? 'accent' : 'neutral'}>{u.role}</Badge></td>
                <td><Badge tone={u.active ? 'ok' : 'neutral'}>{u.active ? 'Active' : 'Inactive'}</Badge></td>
                <td className="right">
                  {u._id !== me._id && (
                    <>
                      <button className="btn btn-sm" onClick={() => patch(u, { role: u.role === 'admin' ? 'operator' : 'admin' })}>Make {u.role === 'admin' ? 'operator' : 'admin'}</button>{' '}
                      <button className="btn btn-sm" onClick={() => patch(u, { active: !u.active })}>{u.active ? 'Deactivate' : 'Activate'}</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {adding && <AddUser onClose={() => setAdding(false)} onDone={() => { setAdding(false); reload(); }} />}
    </Panel>
  );
}

function AddUser({ onClose, onDone }) {
  const [v, bind] = useForm({ name: '', email: '', password: '', role: 'operator' });
  const [busy, run] = useSubmit();
  const submit = async (e) => {
    e.preventDefault();
    if (await run(() => api('/auth/users', { method: 'POST', body: v }), 'User created')) onDone();
  };
  return (
    <Modal title="Add user" onClose={onClose}>
      <form onSubmit={submit}>
        <div className="form-grid">
          <Field label="Name"><input required {...bind('name')} /></Field>
          <Field label="Role">
            <select {...bind('role')}><option value="operator">Operator</option><option value="admin">Administrator</option></select>
          </Field>
          <Field label="Email" span={2}><input type="email" required {...bind('email')} /></Field>
          <Field label="Password (min 8 characters)" span={2}><input type="password" minLength={8} required autoComplete="new-password" {...bind('password')} /></Field>
        </div>
        <div className="form-foot">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>Create user</button>
        </div>
      </form>
    </Modal>
  );
}
