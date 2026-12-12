import { useCallback, useEffect, useState } from 'react';
import { Plus, Tag, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/axios';
import { useNativeDialog } from '../hooks/useNativeDialog';

export default function Categories() {
  const [data, setData] = useState({ defaults: [], custom: [], available: [] });
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [error, setError] = useState('');
  const deleteDialog = useNativeDialog(Boolean(deleteTarget), () => { if (deletingId === null) setDeleteTarget(null); });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try { const response = await api.get('/meta/categories/manage'); setData(response.data); }
    catch (err) {
      setData({ defaults: [], custom: [], available: [] });
      setError(err.response?.data?.error || 'Categories could not be loaded.');
    }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const add = async (event) => {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;
    setSaving(true);
    try { await api.post('/meta/categories', { name: cleanName }); setName(''); toast.success('Category created.'); await load(); }
    catch (err) { toast.error(err.response?.data?.error || 'Category could not be created.'); }
    finally { setSaving(false); }
  };

  const remove = async () => {
    if (!deleteTarget || deletingId) return;
    setDeletingId(deleteTarget._id);
    setDeleteError('');
    try { await api.delete(`/meta/categories/${deleteTarget._id}`); toast.success('Category deleted.'); setDeleteTarget(null); await load(); }
    catch (err) { setDeleteError(err.response?.data?.error || 'Category could not be deleted.'); }
    finally { setDeletingId(null); }
  };

  return <main className="mx-auto max-w-6xl space-y-6">
    <header className="trac-panel p-5 sm:p-7"><p className="trac-eyebrow">Classification</p><h2 className="mt-2 text-3xl font-semibold tracking-tight">Categories</h2><p className="mt-2 text-sm text-base-content/60">Keep spending and income labels consistent. Your custom categories are private to your account.</p></header>
    <section className="trac-panel"><div className="card-body">
      <h2 className="card-title"><Plus size={19} /> Create a category</h2>
      <form onSubmit={add} className="flex flex-col gap-3 sm:flex-row"><input aria-label="Category name" className="input input-bordered min-w-0 flex-1 rounded-xl" value={name} maxLength={50} onChange={(event) => setName(event.target.value)} placeholder="e.g. Pet care" required /><button className="btn btn-primary rounded-xl" disabled={saving || loading || Boolean(error)}>{saving ? 'Creating…' : 'Add category'}</button></form>
    </div></section>
    {error && <div role="alert" className="alert alert-error"><span>{error}</span><button className="btn btn-sm" onClick={load}>Retry</button></div>}
    {!error && loading && <section className="trac-panel p-8 text-center text-sm text-base-content/60" role="status">Loading categories…</section>}
    {!error && !loading && <section className="grid gap-6 lg:grid-cols-2">
      <div className="trac-panel"><div className="card-body"><h2 className="card-title">Default categories <span className="badge badge-ghost">{data.defaults.length}</span></h2><p className="text-sm text-base-content/60">Available on every account.</p><div className="mt-2 flex flex-wrap gap-2">{data.defaults.map((item) => <span key={item} className="badge badge-lg gap-2"><Tag size={13} />{item}</span>)}</div></div></div>
      <div className="trac-panel"><div className="card-body"><h2 className="card-title">Your categories <span className="badge badge-primary badge-outline">{data.custom.length}</span></h2><p className="text-sm text-base-content/60">A category in use must be reassigned before it can be deleted.</p>
        {data.custom.length === 0 ? <p className="py-8 text-center text-base-content/60">No custom categories yet.</p> : <ul className="divide-y divide-base-200">{data.custom.map((item) => <li key={item._id} className="flex items-center justify-between gap-4 py-3"><span className="font-medium">{item.name}</span><button type="button" className="btn btn-ghost btn-sm text-error" disabled={deletingId !== null} onClick={() => { setDeleteError(''); setDeleteTarget(item); }} aria-label={`Delete ${item.name}`}>{deletingId === item._id ? 'Deleting…' : <><Trash2 size={16} /> Delete</>}</button></li>)}</ul>}
      </div></div>
    </section>}
    {!error && !loading && <section className="trac-panel"><div className="card-body"><h2 className="card-title">Currently available</h2><div className="flex flex-wrap gap-2">{data.available.map((item) => <span key={item} className="badge badge-ghost badge-lg">{item}</span>)}</div></div></section>}
    {deleteTarget && <dialog {...deleteDialog} className="modal modal-open" aria-modal="true" aria-labelledby="delete-category-title"><div className="modal-box rounded-3xl"><h2 id="delete-category-title" className="text-xl font-bold">Delete “{deleteTarget.name}”?</h2><p className="mt-2 text-sm text-base-content/60">A category can only be deleted when no expense or income record uses it. Existing financial records are never deleted by this action.</p>{deleteError && <p role="alert" className="alert alert-error mt-4 py-2 text-sm">{deleteError}</p>}<div className="modal-action"><button type="button" className="btn btn-ghost" disabled={deletingId !== null} onClick={() => setDeleteTarget(null)}>Cancel</button><button type="button" className="btn btn-error" disabled={deletingId !== null} onClick={remove}>{deletingId !== null ? 'Deleting…' : 'Delete category'}</button></div></div><form method="dialog" className="modal-backdrop"><button type="button" aria-label="Close delete category dialog" disabled={deletingId !== null} onClick={() => setDeleteTarget(null)}>Close</button></form></dialog>}
  </main>;
}
