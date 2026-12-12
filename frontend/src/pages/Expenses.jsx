import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ChevronLeft, ChevronRight, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/axios';
import { formatCurrency } from '../utils/formatCurrency';
import { formatInPreferredTimeZone } from '../utils/localDate';
import { useNativeDialog } from '../hooks/useNativeDialog';
import { createLatestRequest } from '../utils/latestRequest';
import { dateBoundsIssue } from '../utils/transactionDateRange';

function dateLabel(value) { return formatInPreferredTimeZone(value, { day: 'numeric', month: 'short', year: 'numeric' }); }

export default function Expenses() {
  const [result, setResult] = useState({ items: [], hasMore: false, nextCursor: null });
  const [page, setPage] = useState(1);
  const [cursors, setCursors] = useState({ 1: null });
  const [filters, setFilters] = useState({ search: '', category: '', group: '', from: '', to: '', review: '' });
  const [categories, setCategories] = useState([]);
  const [groups, setGroups] = useState([]);
  const [filterOptionsLoading, setFilterOptionsLoading] = useState(true);
  const [filterOptionsError, setFilterOptionsError] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reviewingId, setReviewingId] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const activeRequest = useRef(null);
  if (activeRequest.current === null) activeRequest.current = createLatestRequest();
  const [removeTarget, setRemoveTarget] = useState(null);
  const removeDialog = useNativeDialog(Boolean(removeTarget), () => { if (!deleting) setRemoveTarget(null); });
  const rangeIssue = dateBoundsIssue(filters.from, filters.to);

  const load = useCallback(async () => {
    const controller = activeRequest.current.begin();
    setLoading(true); setError('');
    if (rangeIssue) {
      setResult({ items: [], hasMore: false, nextCursor: null });
      setLoading(false);
      return;
    }
    try {
      const activeFilters = Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== ''));
      const { data } = await api.get('/expenses', { params: { ...activeFilters, limit: 20, cursor: cursors[page] || undefined }, signal: controller.signal });
      setResult(data);
    } catch (err) {
      if (!controller.signal.aborted) {
        setResult({ items: [], hasMore: false, nextCursor: null });
        setError(err.response?.data?.message || 'Expenses could not be loaded.');
      }
    }
    finally { if (activeRequest.current.isCurrent(controller)) setLoading(false); }
  }, [cursors, filters, page, rangeIssue]);

  const loadFilterOptions = useCallback(async () => {
    setFilterOptionsLoading(true);
    setFilterOptionsError('');
    try {
      const [cats, groupList] = await Promise.all([api.get('/meta/categories'), api.get('/meta/groups')]);
      setCategories(cats.data);
      setGroups(groupList.data);
    } catch {
      setCategories([]);
      setGroups([]);
      setFilterOptionsError('Category and group filters could not be loaded.');
    } finally { setFilterOptionsLoading(false); }
  }, []);

  useEffect(() => { const timer = window.setTimeout(load, 250); return () => window.clearTimeout(timer); }, [load]);
  useEffect(() => () => activeRequest.current.abort(), []);
  useEffect(() => { loadFilterOptions(); }, [loadFilterOptions]);

  const changeFilter = (key, value) => { setPage(1); setCursors({ 1: null }); setFilters((current) => ({ ...current, [key]: value })); };
  const markReviewed = async (expense) => {
    if (reviewingId) return;
    setReviewingId(expense._id);
    try { await api.patch(`/expenses/${expense._id}/review`); toast.success('Expense marked as reviewed.'); await load(); }
    catch (err) { toast.error(err.response?.data?.message || 'Expense could not be marked reviewed.'); }
    finally { setReviewingId(null); }
  };
  const remove = async () => {
    if (!removeTarget || deleting) return;
    setDeleting(true);
    try { await api.delete(`/expenses/${removeTarget._id}`); toast.success('Expense deleted.'); setRemoveTarget(null); if (result.items.length === 1 && page > 1) setPage((current) => current - 1); else await load(); }
    catch (err) { toast.error(err.response?.data?.message || 'Expense could not be deleted.'); }
    finally { setDeleting(false); }
  };

  return <main className="mx-auto max-w-7xl space-y-6">
    <header className="trac-panel flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center sm:p-7"><div><p className="trac-eyebrow">Transactions</p><h2 className="mt-2 text-3xl font-semibold tracking-tight">Expenses</h2><p className="mt-2 text-sm text-base-content/60">Search and review your spending history.</p></div><Link className="btn btn-primary rounded-xl" to="/add-expense"><Plus size={18} /> Add expense</Link></header>
    <section className="trac-panel"><div className="card-body gap-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <label className="input input-bordered flex items-center gap-2 rounded-xl"><Search size={17} className="opacity-50" /><input aria-label="Search expenses" placeholder="Search expenses" value={filters.search} onChange={(event) => changeFilter('search', event.target.value)} /></label>
        <select className="select select-bordered rounded-xl" aria-label="Filter by category" disabled={filterOptionsLoading || Boolean(filterOptionsError)} value={filters.category} onChange={(event) => changeFilter('category', event.target.value)}><option value="">All categories</option>{categories.map((name) => <option key={name}>{name}</option>)}</select>
        <select className="select select-bordered rounded-xl" aria-label="Filter by group" disabled={filterOptionsLoading || Boolean(filterOptionsError)} value={filters.group} onChange={(event) => changeFilter('group', event.target.value)}><option value="">All groups</option><option>Ungrouped</option>{groups.filter((name) => name !== 'Ungrouped').map((name) => <option key={name}>{name}</option>)}</select>
        <select className="select select-bordered rounded-xl" aria-label="Filter review status" value={filters.review} onChange={(event) => changeFilter('review', event.target.value)}><option value="">All review states</option><option value="true">Needs review</option><option value="false">Reviewed / clear</option></select>
        <label className="form-control"><span className="label-text mb-1 text-xs">From date</span><input type="date" className="input input-bordered rounded-xl" value={filters.from} onChange={(event) => changeFilter('from', event.target.value)} /></label>
        <label className="form-control"><span className="label-text mb-1 text-xs">To date</span><input type="date" className="input input-bordered rounded-xl" value={filters.to} onChange={(event) => changeFilter('to', event.target.value)} /></label>
      </div>
      {filterOptionsError && <div role="alert" className="alert alert-warning"><span>{filterOptionsError}</span><button type="button" className="btn btn-sm" onClick={loadFilterOptions}>Retry filters</button></div>}
      {rangeIssue && <p role="alert" className="text-sm text-warning">{rangeIssue}</p>}
      {error && <div role="alert" className="alert alert-error"><span>{error}</span><button className="btn btn-sm" onClick={load}>Retry</button></div>}
      <div className="overflow-x-auto"><table className="table"><thead><tr><th>Expense</th><th>Category</th><th>Group</th><th>Date</th><th className="text-right">Amount</th><th className="text-right">Actions</th></tr></thead><tbody>
        {loading && <tr><td colSpan="6" className="py-12 text-center text-base-content/60">Loading expenses…</td></tr>}
        {!loading && !error && result.items.length === 0 && <tr><td colSpan="6" className="py-12 text-center text-base-content/60">{rangeIssue ? 'Correct the date range to view expenses.' : 'No expenses match these filters.'}</td></tr>}
        {!loading && result.items.map((item) => <tr key={item._id}><td><Link to={`/expenses/${item._id}`} className="font-semibold hover:underline">{item.title}</Link>{item.needsReview && <span className="badge badge-warning badge-sm ml-2">Needs review</span>}{item.merchant && <div className="text-xs text-base-content/55">{item.merchant}</div>}</td><td>{item.category || 'Uncategorized'}</td><td>{item.group || 'Ungrouped'}</td><td>{dateLabel(item.date)}</td><td className="text-right font-semibold">{formatCurrency(item.amount, item.currency || localStorage.getItem('currency') || 'INR')}</td><td><div className="flex justify-end gap-1">{item.needsReview && <button className="btn btn-ghost btn-sm text-success" disabled={reviewingId !== null} aria-label={`Mark ${item.title} reviewed`} title="I checked this possible duplicate" onClick={() => markReviewed(item)}>{reviewingId === item._id ? 'Saving…' : <CheckCircle2 size={16} />}</button>}<Link className="btn btn-ghost btn-sm" aria-label={`Edit ${item.title}`} to={`/expenses/${item._id}/edit`}><Pencil size={16} /></Link><button className="btn btn-ghost btn-sm text-error" disabled={deleting} aria-label={`Delete ${item.title}`} onClick={() => setRemoveTarget(item)}><Trash2 size={16} /></button></div></td></tr>)}
      </tbody></table></div>
      <div className="flex items-center justify-between border-t border-base-200 pt-4 text-sm"><span className="text-base-content/60">Page {page} · {result.items.length} records</span><div className="join"><button className="btn btn-sm join-item" disabled={page <= 1 || loading} aria-label="Previous page" onClick={() => setPage((value) => Math.max(1, value - 1))}><ChevronLeft size={16} /></button><button className="btn btn-sm join-item" disabled={loading || !result.hasMore} aria-label="Next page" onClick={() => { setCursors((value) => ({ ...value, [page + 1]: result.nextCursor })); setPage((value) => value + 1); }}><ChevronRight size={16} /></button></div></div>
    </div></section>
    {removeTarget && <dialog {...removeDialog} className="modal modal-open" aria-modal="true" aria-labelledby="delete-expense-title"><div className="modal-box rounded-3xl"><h2 id="delete-expense-title" className="text-xl font-bold">Delete this expense?</h2><p className="mt-2 text-base-content/65">“{removeTarget.title}” will be removed from your history.</p><div className="modal-action"><button type="button" className="btn btn-ghost rounded-xl" disabled={deleting} onClick={() => setRemoveTarget(null)}>Cancel</button><button type="button" className="btn btn-error rounded-xl" disabled={deleting} onClick={remove}>{deleting ? 'Deleting…' : 'Delete expense'}</button></div></div><form method="dialog" className="modal-backdrop"><button type="button" aria-label="Close delete expense dialog" disabled={deleting} onClick={() => setRemoveTarget(null)}>Close</button></form></dialog>}
  </main>;
}
