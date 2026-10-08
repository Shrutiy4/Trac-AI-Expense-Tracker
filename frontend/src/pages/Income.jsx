import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, CheckCircle2, ChevronLeft, ChevronRight, Pencil, Plus, Search, Trash2, Wallet } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/axios';
import { formatCurrency } from '../utils/formatCurrency';
import { formatLocalDateInput } from '../utils/localDate';

const sources = ['Salary', 'Freelance', 'Scholarship', 'Interest', 'Cash', 'Other'];
const dateInputValue = (value) => new Date(value).toISOString().slice(0, 10);
const blankForm = () => ({ title: '', amount: '', source: 'Salary', category: '', date: formatLocalDateInput(), currency: localStorage.getItem('currency') || 'INR', notes: '' });

function formatDate(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(value));
}

export default function Income() {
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
  const [editor, setEditor] = useState(null);
  const [form, setForm] = useState(blankForm);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const createKey = useRef(null);

  const loadIncome = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/income', { params: { limit: 10, cursor: cursors[page] || undefined, search: search.trim() || undefined, source: source || undefined, review: review || undefined, category: category.trim() || undefined, from: from || undefined, to: to || undefined } });
      setResult(data);
    } catch (err) {
      const message = err.response?.data?.message || 'Income could not be loaded. Please try again.';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [page, search, source, review, category, from, to, cursors]);

  useEffect(() => {
    const timer = window.setTimeout(loadIncome, 250);
    return () => window.clearTimeout(timer);
  }, [loadIncome]);

  useEffect(() => { api.get('/meta/categories').then(({ data }) => setCategoryOptions(data)).catch(() => setCategoryOptions([])); }, []);

  const currentPageTotals = useMemo(() => {
    const totals = new Map();
    for (const item of result.items) {
      const currency = item.currency || 'INR';
      totals.set(currency, (totals.get(currency) || 0) + Number(item.amount || 0));
    }
    return [...totals.entries()].map(([currency, amount]) => ({ currency, amount }));
  }, [result.items]);

  const openCreate = () => {
    setEditor('create');
    setForm(blankForm());
  };

  const openEdit = (item) => {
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
  };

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
      await loadIncome();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Income could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/income/${deleteTarget._id}`);
      toast.success('Income deleted.');
      setDeleteTarget(null);
      if (result.items.length === 1 && page > 1) setPage((value) => value - 1);
      else await loadIncome();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Income could not be deleted.');
    }
  };

  const markReviewed = async (item) => {
    try {
      await api.patch(`/income/${item._id}/review`);
      toast.success('Possible duplicate marked as reviewed.');
      await loadIncome();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Income could not be marked reviewed.');
    }
  };

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-2 sm:p-4">
      <section className="flex flex-col justify-between gap-4 rounded-3xl bg-base-100 p-6 shadow-sm sm:flex-row sm:items-center">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-primary">Cash flow</p>
          <h1 className="mt-1 text-3xl font-bold">Income</h1>
          <p className="mt-2 text-base-content/60">Keep a clear record of the money coming in.</p>
        </div>
        <button className="btn btn-primary rounded-xl" onClick={openCreate}>
          <Plus size={18} /> Add income
        </button>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        <div className="card border border-base-300 bg-base-100 shadow-sm"><div className="card-body flex-row items-center justify-between">
          <div><p className="text-sm text-base-content/60">Records in this page</p><p className="mt-1 text-2xl font-bold">{result.items.length}</p></div><Wallet className="text-primary" />
        </div></div>
        <div className="card border border-base-300 bg-base-100 shadow-sm"><div className="card-body flex-row items-center justify-between">
          <div><p className="text-sm text-base-content/60">Page total by currency</p>{currentPageTotals.length ? currentPageTotals.map(({ currency, amount }) => <p key={currency} className="mt-1 text-xl font-bold">{formatCurrency(amount, currency)}</p>) : <p className="mt-1 text-2xl font-bold">—</p>}</div><ArrowDownToLine className="text-success" />
        </div></div>
      </section>

      <section className="card border border-base-300 bg-base-100 shadow-sm">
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

          {error && <div role="alert" className="alert alert-error"><span>{error}</span><button className="btn btn-sm" onClick={loadIncome}>Retry</button></div>}

          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Income</th><th>Source</th><th>Date</th><th className="text-right">Amount</th><th className="text-right">Actions</th></tr></thead>
              <tbody>
                {loading && <tr><td colSpan="5" className="py-12 text-center text-base-content/60">Loading income…</td></tr>}
                {!loading && !error && result.items.length === 0 && <tr><td colSpan="5" className="py-12 text-center text-base-content/60">No income records found. Add your first one to get started.</td></tr>}
                {!loading && result.items.map((item) => <tr key={item._id}>
                  <td><div className="font-semibold">{item.title}{item.needsReview && <span className="badge badge-warning badge-sm ml-2">Needs review</span>}</div><div className="text-xs text-base-content/55">{item.category || 'Uncategorized'}</div></td>
                  <td><span className="badge badge-ghost">{item.source}</span></td>
                  <td>{formatDate(item.date)}</td>
                  <td className="text-right font-semibold text-success">{formatCurrency(item.amount, item.currency || 'INR')}</td>
                  <td><div className="flex justify-end gap-1">{item.needsReview && <button className="btn btn-ghost btn-sm text-success" aria-label={`Mark ${item.title} reviewed`} title="I checked this possible duplicate" onClick={() => markReviewed(item)}><CheckCircle2 size={16} /></button>}<button className="btn btn-ghost btn-sm" aria-label={`Edit ${item.title}`} onClick={() => openEdit(item)}><Pencil size={16} /></button><button className="btn btn-ghost btn-sm text-error" aria-label={`Delete ${item.title}`} onClick={() => setDeleteTarget(item)}><Trash2 size={16} /></button></div></td>
                </tr>)}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-base-200 pt-4 text-sm">
            <span className="text-base-content/60">Page {page} · {result.items.length} records shown</span>
            <div className="join"><button className="btn btn-sm join-item" disabled={page <= 1 || loading} aria-label="Previous page" onClick={() => setPage((value) => Math.max(1, value - 1))}><ChevronLeft size={16} /></button><button className="btn btn-sm join-item" disabled={loading || !result.hasMore} aria-label="Next page" onClick={() => { setCursors((value) => ({ ...value, [page + 1]: result.nextCursor })); setPage((value) => value + 1); }}><ChevronRight size={16} /></button></div>
          </div>
        </div>
      </section>

      {editor && <dialog className="modal modal-open" aria-labelledby="income-dialog-title">
        <div className="modal-box max-w-xl rounded-3xl">
          <h2 id="income-dialog-title" className="text-2xl font-bold">{editor === 'create' ? 'Add income' : 'Edit income'}</h2>
          <p className="mb-5 mt-1 text-sm text-base-content/60">Record the details so your cash-flow picture stays accurate.</p>
          <form className="space-y-4" onSubmit={submit}>
            <label className="form-control"><span className="label-text mb-1">Title</span><input className="input input-bordered rounded-xl" required maxLength="120" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="e.g. Monthly salary" /></label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="form-control"><span className="label-text mb-1">Amount</span><input className="input input-bordered rounded-xl" required type="number" min="0.01" step="0.01" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} placeholder="0.00" /></label>
              <label className="form-control"><span className="label-text mb-1">Source</span><select className="select select-bordered rounded-xl" value={form.source} onChange={(event) => setForm({ ...form, source: event.target.value })}>{sources.map((item) => <option key={item}>{item}</option>)}</select></label>
              <label className="form-control"><span className="label-text mb-1">Date</span><input className="input input-bordered rounded-xl" required type="date" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} /></label>
              <label className="form-control"><span className="label-text mb-1">Category (optional)</span><select className="select select-bordered rounded-xl" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}><option value="">Uncategorized</option>{categoryOptions.map((item) => <option key={item} value={item}>{item}</option>)}</select><span className="label-text-alt mt-1">Create income-specific labels in <a className="link link-primary" href="/categories">Categories</a>.</span></label>
            </div>
            <label className="form-control"><span className="label-text mb-1">Notes (optional)</span><textarea className="textarea textarea-bordered rounded-xl" maxLength="1000" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} rows="3" /></label>
            <div className="modal-action"><button type="button" className="btn btn-ghost rounded-xl" disabled={saving} onClick={() => setEditor(null)}>Cancel</button><button className="btn btn-primary rounded-xl" disabled={saving}>{saving ? 'Saving…' : editor === 'create' ? 'Add income' : 'Save changes'}</button></div>
          </form>
        </div>
        <form method="dialog" className="modal-backdrop"><button aria-label="Close dialog" onClick={() => !saving && setEditor(null)}>close</button></form>
      </dialog>}

      {deleteTarget && <dialog className="modal modal-open" aria-labelledby="delete-income-title"><div className="modal-box rounded-3xl">
        <h2 id="delete-income-title" className="text-xl font-bold">Delete this income record?</h2><p className="mt-2 text-base-content/65">“{deleteTarget.title}” will be removed from your income history.</p>
        <div className="modal-action"><button className="btn btn-ghost rounded-xl" onClick={() => setDeleteTarget(null)}>Cancel</button><button className="btn btn-error rounded-xl" onClick={remove}>Delete record</button></div>
      </div><form method="dialog" className="modal-backdrop"><button onClick={() => setDeleteTarget(null)}>close</button></form></dialog>}
    </main>
  );
}
