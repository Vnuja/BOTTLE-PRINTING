import { useState } from 'react';
import { api, useAsync } from '../api.js';
import { Badge, ConfirmDialog, ErrorBox, Field, Modal, PageHeader, Panel, Spinner, useForm, useSubmit, useToast } from '../components/ui.jsx';
import { useAuth } from '../auth.jsx';

const CONFIG = {
  suppliers: { label: 'Supplier', path: '/suppliers', extra: [['phone', 'Phone'], ['email', 'Email'], ['address', 'Address'], ['notes', 'Notes']] },
  types: { label: 'Bottle type', path: '/bottle-types', extra: [['description', 'Description']] },
};

export default function Masters() {
  const [tab, setTab] = useState('suppliers');
  return (
    <>
      <PageHeader title="Suppliers & bottle types" subtitle="Master data used by purchases and orders. Unused records can be deleted; records already used by purchases can only be deactivated." />
      <div className="row gap" style={{ marginBottom: 12 }}>
        {Object.entries(CONFIG).map(([k, c]) => (
          <button key={k} className={`btn ${tab === k ? 'btn-primary' : ''}`} onClick={() => setTab(k)}>{c.label}s</button>
        ))}
      </div>
      <MasterList key={tab} cfg={CONFIG[tab]} />
    </>
  );
}

function MasterList({ cfg }) {
  const { data, loading, error, reload } = useAsync(() => api(cfg.path, { params: { all: 'true' } }).then((r) => r.data), [cfg.path]);
  const [edit, setEdit] = useState(null); // null | {} (new) | record
  const [, run] = useSubmit();
  const { isAdmin } = useAuth();
  const toast = useToast();
  const [del, setDel] = useState(null);

  const toggle = async (r) => {
    if (await run(() => api(`${cfg.path}/${r._id}`, { method: 'PUT', body: { active: !r.active } }))) reload();
  };

  return (
    <Panel title={`${cfg.label}s`} actions={<button className="btn btn-primary btn-sm" onClick={() => setEdit({})}>+ Add {cfg.label.toLowerCase()}</button>}>
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data && <Spinner />}
      <div className="table-scroll">
        <table className="table">
          <thead><tr><th>Name</th>{cfg.extra.map(([k, l]) => <th key={k}>{l}</th>)}<th>Status</th><th /></tr></thead>
          <tbody>
            {data?.map((r) => (
              <tr key={r._id}>
                <td><strong>{r.name}</strong></td>
                {cfg.extra.map(([k]) => <td key={k}>{r[k] || '—'}</td>)}
                <td><Badge tone={r.active ? 'ok' : 'neutral'}>{r.active ? 'Active' : 'Inactive'}</Badge></td>
                <td className="right">
                  <button className="btn btn-sm" onClick={() => setEdit(r)}>Edit</button>{' '}
                  <button className="btn btn-sm" onClick={() => toggle(r)}>{r.active ? 'Deactivate' : 'Activate'}</button>{' '}
                  {isAdmin && <button className="btn btn-sm btn-danger" onClick={() => setDel(r)}>Delete</button>}
                </td>
              </tr>
            ))}
            {data?.length === 0 && <tr><td colSpan={cfg.extra.length + 3} className="muted">Nothing here yet.</td></tr>}
          </tbody>
        </table>
      </div>
      {del && (
        <ConfirmDialog
          title={`Delete ${del.name}?`}
          onClose={() => setDel(null)}
          onConfirm={async () => {
            await api(`${cfg.path}/${del._id}`, { method: 'DELETE' });
            toast.success(`${del.name} deleted`);
            setDel(null);
            reload();
          }}
        >
          This permanently deletes the {cfg.label.toLowerCase()}. If it is used by any purchase it cannot be deleted; deactivate it instead.
        </ConfirmDialog>
      )}
      {edit && <MasterForm cfg={cfg} record={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); reload(); }} />}
    </Panel>
  );
}

function MasterForm({ cfg, record, onClose, onDone }) {
  const init = { name: record.name || '' };
  cfg.extra.forEach(([k]) => { init[k] = record[k] || ''; });
  const [v, bind] = useForm(init);
  const [busy, run] = useSubmit();
  const submit = async (e) => {
    e.preventDefault();
    const call = record._id
      ? () => api(`${cfg.path}/${record._id}`, { method: 'PUT', body: v })
      : () => api(cfg.path, { method: 'POST', body: v });
    if (await run(call, `${cfg.label} saved`)) onDone();
  };
  return (
    <Modal title={`${record._id ? 'Edit' : 'Add'} ${cfg.label.toLowerCase()}`} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="form-grid">
          <Field label="Name" span={2}><input required autoFocus {...bind('name')} /></Field>
          {cfg.extra.map(([k, l]) => <Field key={k} label={l} span={2}><input {...bind(k)} /></Field>)}
        </div>
        <div className="form-foot">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>Save</button>
        </div>
      </form>
    </Modal>
  );
}
