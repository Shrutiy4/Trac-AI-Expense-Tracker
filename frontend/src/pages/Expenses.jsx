import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ChevronLeft, ChevronRight, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/axios';
import { formatCurrency } from '../utils/formatCurrency';

function dateLabel(value) { return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(value)); }

export default function Expenses() {
  const [result, setResult] = useState({ items: [], hasMore: false, nextCursor: null });
  const [page, setPage] = useState(1);
  const [cursors, setCursors] = useState({ 1: null });
  const [filters, setFilters] = useState({ search: '', category: '', group: '', from: '', to: '', review: '' });
  const [categories, setCategories] = useState([]);
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [removeTarget, setRemoveTarget] = useState(null);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const activeFilters = Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== ''));
      const { data } = await api.get('/expenses', { params: { ...activeFilters, limit: 20, cursor: cursors[page] || undefined } });
      setResult(data);
    } catch (err) { setError(err.response?.data?.message || 'Expenses could not be loaded.'); }
    finally { setLoading(false); }
  }, [cursors, filters, page]);

  useEffect(() => { const timer = window.setTimeout(load, 250); return () => window.clearTimeout(timer); }, [load]);
  useEffect(() => { Promise.all([api.get('/meta/categories'), api.get('/meta/groups')]).then(([cats, groupList]) => { setCategories(cats.data); setGroups(groupList.data); }).catch(() => toast.error('Filter options could not be loaded.')); }, []);

  const changeFilter = (key, value) => { setPage(1); setCursors({ 1: null }); setFilters((current) => ({ ...current, [key]: value })); };
  const markReviewed = async (expense) => {
    try { await api.patch(`/expenses/${expense._id}/review`); toast.success('Expense marked as reviewed.'); await load(); }
    catch (err) { toast.error(err.response?.data?.message || 'Expense could not be marked reviewed.'); }
  };
  const remove = async () => {
    if (!removeTarget) return;
    try { await api.delete(`/expenses/${removeTarget._id}`); toast.success('Expense deleted.'); setRemoveTarget(null); if (result.items.length === 1 && page > 1) setPage((current) => current - 1); else await load(); }
    catch (err) { toast.error(err.response?.data?.message || 'Expense could not be deleted.'); }
  };

  return <main className="mx-auto max-w-7xl space-y-6 p-2 sm:p-4">
    <header className="flex flex-col justify-between gap-4 rounded-3xl bg-base-100 p-6 shadow-sm sm:flex-row sm:items-center"><div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-primary">Transactions</p><h1 className="mt-1 text-3xl font-bold">Expenses</h1><p className="mt-2 text-base-content/60">Search and review your spending history.</p></div><Link className="btn btn-primary rounded-xl" to="/add-expense"><Plus size={18} /> Add expense</Link></header>
    <section className="card border border-base-300 bg-base-100 shadow-sm"><div className="card-body gap-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <label className="input input-bordered flex items-center gap-2 rounded-xl"><Search size={17} className="opacity-50" /><input aria-label="Search expenses" placeholder="Search expenses" value={filters.search} onChange={(event) => changeFilter('search', event.target.value)} /></label>
        <select className="select select-bordered rounded-xl" aria-label="Filter by category" value={filters.category} onChange={(event) => changeFilter('category', event.target.value)}><option value="">All categories</option>{categories.map((name) => <option key={name}>{name}</option>)}</select>
        <select className="select select-bordered rounded-xl" aria-label="Filter by group" value={filters.group} onChange={(event) => changeFilter('group', event.target.value)}><option value="">All groups</option><option>Ungrouped</option>{groups.filter((name) => name !== 'Ungrouped').map((name) => <option key={name}>{name}</option>)}</select>
        <select className="select select-bordered rounded-xl" aria-label="Filter review status" value={filters.review} onChange={(event) => changeFilter('review', event.target.value)}><option value="">All review states</option><option value="true">Needs review</option><option value="false">Reviewed / clear</option></select>
        <label className="form-control"><span className="label-text mb-1 text-xs">From date</span><input type="date" className="input input-bordered rounded-xl" value={filters.from} onChange={(event) => changeFilter('from', event.target.value)} /></label>
        <label className="form-control"><span className="label-text mb-1 text-xs">To date</span><input type="date" className="input input-bordered rounded-xl" value={filters.to} onChange={(event) => changeFilter('to', event.target.value)} /></label>
      </div>
      {error && <div role="alert" className="alert alert-error"><span>{error}</span><button className="btn btn-sm" onClick={load}>Retry</button></div>}
      <div className="overflow-x-auto"><table className="table"><thead><tr><th>Expense</th><th>Category</th><th>Group</th><th>Date</th><th className="text-right">Amount</th><th className="text-right">Actions</th></tr></thead><tbody>
        {loading && <tr><td colSpan="6" className="py-12 text-center text-base-content/60">Loading expenses…</td></tr>}
        {!loading && !error && result.items.length === 0 && <tr><td colSpan="6" className="py-12 text-center text-base-content/60">No expenses match these filters.</td></tr>}
        {!loading && result.items.map((item) => <tr key={item._id}><td><Link to={`/expenses/${item._id}`} className="font-semibold hover:underline">{item.title}</Link>{item.needsReview && <span className="badge badge-warning badge-sm ml-2">Needs review</span>}{item.merchant && <div className="text-xs text-base-content/55">{item.merchant}</div>}</td><td>{item.category || 'Uncategorized'}</td><td>{item.group || 'Ungrouped'}</td><td>{dateLabel(item.date)}</td><td className="text-right font-semibold">{formatCurrency(item.amount, item.currency || localStorage.getItem('currency') || 'INR')}</td><td><div className="flex justify-end gap-1">{item.needsReview && <button className="btn btn-ghost btn-sm text-success" aria-label={`Mark ${item.title} reviewed`} title="I checked this possible duplicate" onClick={() => markReviewed(item)}><CheckCircle2 size={16} /></button>}<Link className="btn btn-ghost btn-sm" aria-label={`Edit ${item.title}`} to={`/expenses/${item._id}/edit`}><Pencil size={16} /></Link><button className="btn btn-ghost btn-sm text-error" aria-label={`Delete ${item.title}`} onClick={() => setRemoveTarget(item)}><Trash2 size={16} /></button></div></td></tr>)}
      </tbody></table></div>
      <div className="flex items-center justify-between border-t border-base-200 pt-4 text-sm"><span className="text-base-content/60">Page {page} · {result.items.length} records</span><div className="join"><button className="btn btn-sm join-item" disabled={page <= 1 || loading} aria-label="Previous page" onClick={() => setPage((value) => Math.max(1, value - 1))}><ChevronLeft size={16} /></button><button className="btn btn-sm join-item" disabled={loading || !result.hasMore} aria-label="Next page" onClick={() => { setCursors((value) => ({ ...value, [page + 1]: result.nextCursor })); setPage((value) => value + 1); }}><ChevronRight size={16} /></button></div></div>
    </div></section>
    {removeTarget && <dialog className="modal modal-open"><div className="modal-box rounded-3xl"><h2 className="text-xl font-bold">Delete this expense?</h2><p className="mt-2 text-base-content/65">“{removeTarget.title}” will be removed from your history.</p><div className="modal-action"><button className="btn btn-ghost rounded-xl" onClick={() => setRemoveTarget(null)}>Cancel</button><button className="btn btn-error rounded-xl" onClick={remove}>Delete expense</button></div></div><form method="dialog" className="modal-backdrop"><button onClick={() => setRemoveTarget(null)}>close</button></form></dialog>}
  </main>;
}
