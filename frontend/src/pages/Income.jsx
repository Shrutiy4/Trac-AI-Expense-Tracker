import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowDownToLine, CheckCircle2, ChevronLeft, ChevronRight, Pencil, Plus, Search, Trash2, Wallet } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/axios';
import { formatCurrency } from '../utils/formatCurrency';
import { formatInPreferredTimeZone, formatLocalDateInput } from '../utils/localDate';
import { useNativeDialog } from '../hooks/useNativeDialog';
import { createLatestRequest } from '../utils/latestRequest';
import { dateBoundsIssue } from '../utils/transactionDateRange';

const sources = ['Salary', 'Freelance', 'Scholarship', 'Interest', 'Cash', 'Other'];
const dateInputValue = (value) => formatLocalDateInput(new Date(value));
const blankForm = () => ({ title: '', amount: '', source: 'Salary', category: '', date: formatLocalDateInput(), currency: localStorage.getItem('currency') || 'INR', notes: '' });

function formatDate(value) {
  if (!value) return '—';
  return formatInPreferredTimeZone(value, { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function Income() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [result, setResult] = useState({ items: [], hasMore: false, nextCursor: null });
  const [page, setPage] = useState(1);
  const [cursors, setCursors] = useState({ 1: null });
  const [search, setSearch] = useState('');
  const [source, setSource] = useState('');
  const [review, setReview] = useState('');
  const [category, setCategory] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [categoryOptions, setCategoryOptions] = useState([]);
  const [categoryOptionsError, setCategoryOptionsError] = useState('');
  const [categoryOptionsLoading, setCategoryOptionsLoading] = useState(true);
  const [filteredIncomeTotals, setFilteredIncomeTotals] = useState([]);
  const [totalsError, setTotalsError] = useState('');
  const [totalsLoading, setTotalsLoading] = useState(true);
  const [totalsRevision, setTotalsRevision] = useState(0);
  const [editor, setEditor] = useState(null);
  const [form, setForm] = useState(blankForm);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [reviewingId, setReviewingId] = useState(null);
  const activeRequest = useRef(null);
  if (activeRequest.current === null) activeRequest.current = createLatestRequest();
  const incomeEditorDialog = useNativeDialog(Boolean(editor), () => { if (!saving) setEditor(null); });
  const incomeDeleteDialog = useNativeDialog(Boolean(deleteTarget), () => { if (deletingId === null) setDeleteTarget(null); });
  const createKey = useRef(null);
  const rangeIssue = dateBoundsIssue(from, to);

  const loadIncome = useCallback(async () => {
    const controller = activeRequest.current.begin();
    setLoading(true);
    setError('');
    if (rangeIssue) {
      setResult({ items: [], hasMore: false, nextCursor: null });
      setLoading(false);
      return;
    }
    try {
      const { data } = await api.get('/income', { params: { limit: 10, cursor: cursors[page] || undefined, search: search.trim() || undefined, source: source || undefined, review: review || undefined, category: category.trim() || undefined, from: from || undefined, to: to || undefined }, signal: controller.signal });
      setResult(data);
    } catch (err) {
      if (!controller.signal.aborted) {
        setResult({ items: [], hasMore: false, nextCursor: null });
        const message = err.response?.data?.message || 'Income could not be loaded. Please try again.';
        setError(message);
      }
    } finally {
      if (activeRequest.current.isCurrent(controller)) setLoading(false);
    }
  }, [page, search, source, review, category, from, to, cursors, rangeIssue]);

  useEffect(() => {
    const timer = window.setTimeout(loadIncome, 250);
    return () => window.clearTimeout(timer);
  }, [loadIncome]);
  useEffect(() => () => activeRequest.current.abort(), []);

  const loadCategoryOptions = useCallback(async () => {
    setCategoryOptionsLoading(true);
    setCategoryOptionsError('');
    try { const { data } = await api.get('/meta/categories'); setCategoryOptions(data); }
    catch { setCategoryOptions([]); setCategoryOptionsError('Categories could not be loaded. Retry to choose a category; uncategorized income can still be saved.'); }
    finally { setCategoryOptionsLoading(false); }
  }, []);
  useEffect(() => { loadCategoryOptions(); }, [loadCategoryOptions]);

  useEffect(() => {
    const controller = new AbortController();
    setTotalsLoading(true);
    setTotalsError('');
    setFilteredIncomeTotals([]);
    if (rangeIssue) {
      setTotalsLoading(false);
      return () => controller.abort();
    }
    api.get('/analytics/transaction-totals', { params: { type: 'income', incomeSource: source || undefined, search: search.trim() || undefined, review: review || undefined, category: category.trim() || undefined, from: from || undefined, to: to || undefined }, signal: controller.signal })
      .then(({ data }) => setFilteredIncomeTotals(data.totalsByCurrency || []))
      .catch((err) => { if (!controller.signal.aborted) setTotalsError(err.response?.data?.message || 'Income totals could not be loaded.'); })
      .finally(() => { if (!controller.signal.aborted) setTotalsLoading(false); });
    return () => controller.abort();
  }, [search, source, review, category, from, to, rangeIssue, totalsRevision]);

  const openCreate = () => {
    setEditor('create');
    setForm(blankForm());
  };

  const openEdit = useCallback((item) => {
    setEditor(item._id);
    setForm({
      title: item.title,
      amount: String(item.amount),
      source: item.source || 'Other',
      category: item.category || '',
      date: dateInputValue(item.date),
      currency: item.currency || 'INR',
      notes: item.notes || '',
    });
  }, []);

  useEffect(() => {
    const recordId = searchParams.get('record');
    if (!recordId) return undefined;
    const controller = new AbortController();
    const clearRecordIntent = () => {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('record');
      setSearchParams(nextParams, { replace: true });
    };
    api.get(`/income/${encodeURIComponent(recordId)}`, { signal: controller.signal })
      .then(({ data }) => { clearRecordIntent(); openEdit(data.income); })
      .catch((error) => {
        if (!controller.signal.aborted) {
          clearRecordIntent();
          toast.error(error.response?.data?.message || 'That income record could not be opened.');
        }
      });
    return () => controller.abort();
  }, [searchParams, setSearchParams, openEdit]);

  const submit = async (event) => {
    event.preventDefault();
    const amount = Number(form.amount);
    if (!form.title.trim() || !Number.isFinite(amount) || amount <= 0) {
      toast.error('Enter a title and a positive amount.');
      return;
    }
    setSaving(true);
    const payload = { ...form, title: form.title.trim(), amount };
    try {
      if (editor === 'create') {
        const signature = JSON.stringify(payload);
        if (!createKey.current || createKey.current.signature !== signature) createKey.current = { signature, key: crypto.randomUUID() };
        const { data } = await api.post('/income', payload, { headers: { 'Idempotency-Key': createKey.current.key } });
        createKey.current = null;
        toast.success(data.income?.needsReview ? 'Income added and flagged for possible duplicate review.' : 'Income added.');
      } else {
        await api.patch(`/income/${editor}`, payload);
        toast.success('Income updated.');
      }
      setEditor(null);
      setTotalsRevision((value) => value + 1);
      await loadIncome();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Income could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!deleteTarget || deletingId) return;
    setDeletingId(deleteTarget._id);
    try {
      await api.delete(`/income/${deleteTarget._id}`);
      toast.success('Income deleted.');
      setDeleteTarget(null);
      setTotalsRevision((value) => value + 1);
      if (result.items.length === 1 && page > 1) setPage((value) => value - 1);
      else await loadIncome();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Income could not be deleted.');
    } finally {
      setDeletingId(null);
    }
  };

  const markReviewed = async (item) => {
    if (reviewingId) return;
    setReviewingId(item._id);
    try {
      await api.patch(`/income/${item._id}/review`);
      toast.success('Possible duplicate marked as reviewed.');
      setTotalsRevision((value) => value + 1);
      await loadIncome();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Income could not be marked reviewed.');
    } finally {
      setReviewingId(null);
    }
  };

  return (
    <main className="mx-auto max-w-7xl space-y-6">
      <header className="trac-panel flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center sm:p-7">
        <div>
          <p className="trac-eyebrow">Cash flow</p>
          <h2 className="mt-2 text-3xl font-semibold tracking-tight">Income</h2>
          <p className="mt-2 text-sm text-base-content/60">Keep a clear record of the money coming in.</p>
        </div>
        <button className="btn btn-primary rounded-xl" onClick={openCreate}>
          <Plus size={18} /> Add income
        </button>
      </header>

      <section className="grid gap-4 sm:grid-cols-2">
        <div className="trac-panel"><div className="card-body flex-row items-center justify-between">
          <div><p className="text-sm text-base-content/60">Records in this page</p><p className="mt-1 text-2xl font-bold">{loading ? '—' : result.items.length}</p></div><Wallet className="text-primary" />
        </div></div>
        <div className="trac-panel"><div className="card-body flex-row items-center justify-between">
          <div><p className="text-sm text-base-content/60">Total across filters</p>{totalsError ? <><p role="alert" className="mt-1 text-sm text-error">{totalsError}</p><button type="button" className="btn btn-ghost btn-xs mt-1" onClick={() => setTotalsRevision((value) => value + 1)}>Retry totals</button></> : filteredIncomeTotals.length ? filteredIncomeTotals.map(({ currency, income }) => <p key={currency} className="mt-1 text-xl font-bold text-success">{formatCurrency(income, currency)}</p>) : <p className="mt-1 text-2xl font-bold">{totalsLoading ? 'Loading…' : '—'}</p>}</div><ArrowDownToLine className="text-success" />
        </div></div>
      </section>

      <section className="trac-panel">
        <div className="card-body gap-5">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
            <label className="input input-bordered flex flex-1 items-center gap-2 rounded-xl">
              <Search size={17} className="opacity-50" />
              <input aria-label="Search income" value={search} onChange={(event) => { setPage(1); setCursors({ 1: null }); setSearch(event.target.value); }} placeholder="Search title, category, or notes" />
            </label>
            <select className="select select-bordered rounded-xl sm:w-56" aria-label="Filter by income source" value={source} onChange={(event) => { setPage(1); setCursors({ 1: null }); setSource(event.target.value); }}>
              <option value="">All sources</option>
              {sources.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
            <select className="select select-bordered rounded-xl" aria-label="Filter by duplicate review status" value={review} onChange={(event) => { setPage(1); setCursors({ 1: null }); setReview(event.target.value); }}>
              <option value="">All review statuses</option><option value="true">Needs review</option><option value="false">Reviewed</option>
            </select>
            <input className="input input-bordered rounded-xl" aria-label="Filter by category" placeholder="Category" value={category} onChange={(event) => { setPage(1); setCursors({ 1: null }); setCategory(event.target.value); }} />
            <label className="form-control"><span className="label-text mb-1 text-xs">From date</span><input className="input input-bordered rounded-xl" type="date" value={from} onChange={(event) => { setPage(1); setCursors({ 1: null }); setFrom(event.target.value); }} /></label>
            <label className="form-control"><span className="label-text mb-1 text-xs">To date</span><input className="input input-bordered rounded-xl" type="date" value={to} onChange={(event) => { setPage(1); setCursors({ 1: null }); setTo(event.target.value); }} /></label>
          </div>
          {categoryOptionsError && <div role="status" className="alert alert-warning"><span>{categoryOptionsError}</span><button type="button" className="btn btn-sm" disabled={categoryOptionsLoading} onClick={loadCategoryOptions}>{categoryOptionsLoading ? 'Loading…' : 'Retry categories'}</button></div>}

          {rangeIssue && <p role="alert" className="text-sm text-warning">{rangeIssue}</p>}
          {error && <div role="alert" className="alert alert-error"><span>{error}</span><button className="btn btn-sm" onClick={loadIncome}>Retry</button></div>}

          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Income</th><th>Source</th><th>Date</th><th className="text-right">Amount</th><th className="text-right">Actions</th></tr></thead>
              <tbody>
                {loading && <tr><td colSpan="5" className="py-12 text-center text-base-content/60">Loading income…</td></tr>}
                {!loading && !error && result.items.length === 0 && <tr><td colSpan="5" className="py-12 text-center text-base-content/60">{rangeIssue ? 'Correct the date range to view income.' : 'No income records found. Add your first one to get started.'}</td></tr>}
                {!loading && result.items.map((item) => <tr key={item._id}>
                  <td><div className="font-semibold">{item.title}{item.needsReview && <span className="badge badge-warning badge-sm ml-2">Needs review</span>}</div><div className="text-xs text-base-content/55">{item.category || 'Uncategorized'}</div></td>
                  <td><span className="badge badge-ghost">{item.source}</span></td>
                  <td>{formatDate(item.date)}</td>
                  <td className="text-right font-semibold text-success">{formatCurrency(item.amount, item.currency || 'INR')}</td>
                  <td><div className="flex justify-end gap-1">{item.needsReview && <button className="btn btn-ghost btn-sm text-success" disabled={reviewingId !== null} aria-label={`Mark ${item.title} reviewed`} title="I checked this possible duplicate" onClick={() => markReviewed(item)}>{reviewingId === item._id ? 'Saving…' : <CheckCircle2 size={16} />}</button>}<button className="btn btn-ghost btn-sm" aria-label={`Edit ${item.title}`} onClick={() => openEdit(item)}><Pencil size={16} /></button><button className="btn btn-ghost btn-sm text-error" disabled={deletingId !== null} aria-label={`Delete ${item.title}`} onClick={() => setDeleteTarget(item)}><Trash2 size={16} /></button></div></td>
                </tr>)}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-base-200 pt-4 text-sm">
            <span className="text-base-content/60">Page {page} · {loading ? '—' : result.items.length} records shown</span>
            <div className="join"><button className="btn btn-sm join-item" disabled={page <= 1 || loading} aria-label="Previous page" onClick={() => setPage((value) => Math.max(1, value - 1))}><ChevronLeft size={16} /></button><button className="btn btn-sm join-item" disabled={loading || !result.hasMore} aria-label="Next page" onClick={() => { setCursors((value) => ({ ...value, [page + 1]: result.nextCursor })); setPage((value) => value + 1); }}><ChevronRight size={16} /></button></div>
          </div>
        </div>
      </section>

      {editor && <dialog {...incomeEditorDialog} className="modal modal-open" aria-modal="true" aria-labelledby="income-dialog-title">
        <div className="modal-box max-w-xl rounded-3xl">
          <h2 id="income-dialog-title" className="text-2xl font-bold">{editor === 'create' ? 'Add income' : 'Edit income'}</h2>
          <p className="mb-5 mt-1 text-sm text-base-content/60">Record the details so your cash-flow picture stays accurate.</p>
          {categoryOptionsError && <div role="status" className="alert alert-warning mb-4"><span>{categoryOptionsError}</span><button type="button" className="btn btn-sm" disabled={categoryOptionsLoading} onClick={loadCategoryOptions}>{categoryOptionsLoading ? 'Loading…' : 'Retry categories'}</button></div>}
          <form className="space-y-4" onSubmit={submit}>
            <label className="form-control"><span className="label-text mb-1">Title</span><input className="input input-bordered rounded-xl" required maxLength="120" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="e.g. Monthly salary" /></label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="form-control"><span className="label-text mb-1">Amount</span><input className="input input-bordered rounded-xl" required type="number" min="0.01" step="0.01" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} placeholder="0.00" /></label>
              <label className="form-control"><span className="label-text mb-1">Source</span><select className="select select-bordered rounded-xl" value={form.source} onChange={(event) => setForm({ ...form, source: event.target.value })}>{sources.map((item) => <option key={item}>{item}</option>)}</select></label>
              <label className="form-control"><span className="label-text mb-1">Date</span><input className="input input-bordered rounded-xl" required type="date" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} /></label>
              <label className="form-control"><span className="label-text mb-1">Category (optional)</span><select className="select select-bordered rounded-xl" disabled={categoryOptionsLoading} value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}><option value="">Uncategorized</option>{form.category && !categoryOptions.includes(form.category) && <option value={form.category}>{form.category} (current)</option>}{categoryOptions.map((item) => <option key={item} value={item}>{item}</option>)}</select><span className="label-text-alt mt-1">Manage shared categories in <Link className="link link-primary" to="/categories">Categories</Link>.</span></label>
            </div>
            <label className="form-control"><span className="label-text mb-1">Notes (optional)</span><textarea className="textarea textarea-bordered rounded-xl" maxLength="1000" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} rows="3" /></label>
            <div className="modal-action"><button type="button" className="btn btn-ghost rounded-xl" disabled={saving} onClick={() => setEditor(null)}>Cancel</button><button className="btn btn-primary rounded-xl" disabled={saving}>{saving ? 'Saving…' : editor === 'create' ? 'Add income' : 'Save changes'}</button></div>
          </form>
        </div>
        <form method="dialog" className="modal-backdrop"><button type="button" aria-label="Close dialog" disabled={saving} onClick={() => setEditor(null)}>Close</button></form>
      </dialog>}

      {deleteTarget && <dialog {...incomeDeleteDialog} className="modal modal-open" aria-modal="true" aria-labelledby="delete-income-title"><div className="modal-box rounded-3xl">
        <h2 id="delete-income-title" className="text-xl font-bold">Delete this income record?</h2><p className="mt-2 text-base-content/65">“{deleteTarget.title}” will be removed from your income history.</p>
        <div className="modal-action"><button type="button" className="btn btn-ghost rounded-xl" disabled={deletingId !== null} onClick={() => setDeleteTarget(null)}>Cancel</button><button type="button" className="btn btn-error rounded-xl" disabled={deletingId !== null} onClick={remove}>{deletingId !== null ? 'Deleting…' : 'Delete record'}</button></div>
      </div><form method="dialog" className="modal-backdrop"><button type="button" disabled={deletingId !== null} onClick={() => setDeleteTarget(null)}>Close</button></form></dialog>}
    </main>
  );
}
