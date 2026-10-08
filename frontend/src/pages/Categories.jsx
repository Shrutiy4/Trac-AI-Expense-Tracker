import { useCallback, useEffect, useState } from 'react';
import { Plus, Tag, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/axios';

export default function Categories() {
  const [data, setData] = useState({ defaults: [], custom: [], available: [] });
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try { const response = await api.get('/meta/categories/manage'); setData(response.data); }
    catch (err) { setError(err.response?.data?.error || 'Categories could not be loaded.'); }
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

  const remove = async (item) => {
    try { await api.delete(`/meta/categories/${item._id}`); toast.success('Category deleted.'); await load(); }
    catch (err) { toast.error(err.response?.data?.error || 'Category could not be deleted.'); }
  };

  return <main className="mx-auto max-w-6xl space-y-6 p-2 sm:p-4">
    <header className="rounded-3xl bg-base-100 p-6 shadow-sm"><p className="text-sm font-semibold uppercase tracking-[0.18em] text-primary">Classification</p><h1 className="mt-1 text-3xl font-bold">Categories</h1><p className="mt-2 text-base-content/60">Keep spending and income labels consistent. Your custom categories are private to your account.</p></header>
    <section className="card border border-base-300 bg-base-100 shadow-sm"><div className="card-body">
      <h2 className="card-title"><Plus size={19} /> Create a category</h2>
      <form onSubmit={add} className="flex flex-col gap-3 sm:flex-row"><input aria-label="Category name" className="input input-bordered min-w-0 flex-1 rounded-xl" value={name} maxLength={50} onChange={(event) => setName(event.target.value)} placeholder="e.g. Pet care" required /><button className="btn btn-primary rounded-xl" disabled={saving}>{saving ? 'Creating…' : 'Add category'}</button></form>
    </div></section>
    {error && <div role="alert" className="alert alert-error"><span>{error}</span><button className="btn btn-sm" onClick={load}>Retry</button></div>}
    <section className="grid gap-6 lg:grid-cols-2">
      <div className="card border border-base-300 bg-base-100 shadow-sm"><div className="card-body"><h2 className="card-title">Default categories <span className="badge badge-ghost">{data.defaults.length}</span></h2><p className="text-sm text-base-content/60">Available on every account.</p><div className="mt-2 flex flex-wrap gap-2">{data.defaults.map((item) => <span key={item} className="badge badge-lg gap-2"><Tag size={13} />{item}</span>)}</div></div></div>
      <div className="card border border-base-300 bg-base-100 shadow-sm"><div className="card-body"><h2 className="card-title">Your categories <span className="badge badge-primary badge-outline">{data.custom.length}</span></h2><p className="text-sm text-base-content/60">A category in use must be reassigned before it can be deleted.</p>
        {loading ? <p className="py-8 text-center text-base-content/60">Loading categories…</p> : data.custom.length === 0 ? <p className="py-8 text-center text-base-content/60">No custom categories yet.</p> : <ul className="divide-y divide-base-200">{data.custom.map((item) => <li key={item._id} className="flex items-center justify-between gap-4 py-3"><span className="font-medium">{item.name}</span><button className="btn btn-ghost btn-sm text-error" onClick={() => remove(item)} aria-label={`Delete ${item.name}`}><Trash2 size={16} /> Delete</button></li>)}</ul>}
      </div></div>
    </section>
    <section className="card border border-base-300 bg-base-100 shadow-sm"><div className="card-body"><h2 className="card-title">Currently available</h2><div className="flex flex-wrap gap-2">{data.available.map((item) => <span key={item} className="badge badge-ghost badge-lg">{item}</span>)}</div></div></section>
  </main>;
}
