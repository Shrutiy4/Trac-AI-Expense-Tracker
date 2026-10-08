import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, CircleDollarSign, Pencil, Plus, Target, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/axios';
import { formatCurrency } from '../utils/formatCurrency';
import { formatLocalDateInput } from '../utils/localDate';

const formatDateInput = (date) => date.toISOString().slice(0, 10);
const today = () => formatLocalDateInput();
const deadlineAtUtcEndOfDay = (dateValue) => {
  const [year, month, day] = dateValue.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999)).toISOString();
};
const emptyGoal = () => ({ title: '', targetAmount: '', savedAmount: '0', deadline: '', notes: '' });

function formatDate(value) {
  return value ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(value)) : 'No deadline';
}

export default function Goals() {
  const [items, setItems] = useState([]);
  const [status, setStatus] = useState('ACTIVE');
  const [page, setPage] = useState(1);
  const [cursors, setCursors] = useState({ 1: null });
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editor, setEditor] = useState(null);
  const [form, setForm] = useState(emptyGoal);
  const [formCurrency, setFormCurrency] = useState(localStorage.getItem('currency') || 'INR');
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const createKey = useRef(null);

  const loadGoals = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/goals', { params: { limit: 9, status, cursor: cursors[page] || undefined } });
      setItems(data.items || []);
      setHasMore(Boolean(data.hasMore));
      setNextCursor(data.nextCursor);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Goals could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [status, page, cursors]);

  useEffect(() => { loadGoals(); }, [loadGoals]);

  const changeStatus = (value) => {
    setStatus(value);
    setPage(1);
    setCursors({ 1: null });
  };

  const openCreate = () => {
    setForm({ ...emptyGoal(), deadline: '' });
    setFormCurrency(localStorage.getItem('currency') || 'INR');
    setEditor('create');
  };

  const openEdit = (goal) => {
    setFormCurrency(goal.currency || localStorage.getItem('currency') || 'INR');
    setForm({
      title: goal.title,
      targetAmount: String(goal.targetAmount),
      savedAmount: String(goal.savedAmount),
      deadline: formatDateInput(new Date(goal.deadline)),
      notes: goal.notes || '',
    });
    setEditor(goal._id);
  };

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const payload = { ...form, targetAmount: Number(form.targetAmount), savedAmount: Number(form.savedAmount), deadline: deadlineAtUtcEndOfDay(form.deadline) };
      if (editor === 'create') {
        const signature = JSON.stringify(payload);
        if (!createKey.current || createKey.current.signature !== signature) createKey.current = { signature, key: crypto.randomUUID() };
        await api.post('/goals', payload, { headers: { 'Idempotency-Key': createKey.current.key } });
        createKey.current = null;
      } else await api.patch(`/goals/${editor}`, payload);
      toast.success(editor === 'create' ? 'Goal created.' : 'Goal updated.');
      setEditor(null);
      if (page !== 1) { setPage(1); setCursors({ 1: null }); }
      else await loadGoals();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Goal could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const markComplete = async (goal) => {
    try {
      await api.patch(`/goals/${goal._id}/complete`);
      toast.success('Goal marked complete.');
      if (items.length === 1 && page > 1) setPage((value) => value - 1);
      else await loadGoals();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Goal could not be completed.');
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/goals/${deleteTarget._id}`);
      toast.success('Goal deleted.');
      setDeleteTarget(null);
      if (items.length === 1 && page > 1) setPage((value) => value - 1);
      else await loadGoals();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Goal could not be deleted.');
    }
  };

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-2 sm:p-4">
      <section className="flex flex-col justify-between gap-4 rounded-3xl bg-base-100 p-6 shadow-sm sm:flex-row sm:items-center">
        <div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-primary">Plan with purpose</p><h1 className="mt-1 text-3xl font-bold">Financial goals</h1><p className="mt-2 text-base-content/60">Track progress and the savings pace your deadline calls for.</p></div>
        <button className="btn btn-primary rounded-xl" onClick={openCreate}><Plus size={18} /> Create goal</button>
      </section>

      <section className="flex flex-wrap items-center justify-between gap-3">
        <div className="tabs tabs-boxed bg-base-100 p-1"><button className={`tab ${status === 'ACTIVE' ? 'tab-active' : ''}`} onClick={() => changeStatus('ACTIVE')}>In progress</button><button className={`tab ${status === 'COMPLETE' ? 'tab-active' : ''}`} onClick={() => changeStatus('COMPLETE')}>Completed</button></div>
        <p className="text-sm text-base-content/55">Each goal keeps the currency it was created in; preferred-currency changes do not convert past amounts.</p>
      </section>

      {loading ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, index) => <div key={index} className="skeleton h-72 rounded-3xl" />)}</div> : items.length === 0 ? <section className="rounded-3xl border border-dashed border-base-300 bg-base-100 px-6 py-16 text-center"><Target className="mx-auto text-primary" size={34} /><h2 className="mt-3 text-xl font-bold">{status === 'ACTIVE' ? 'Start with one goal' : 'No completed goals yet'}</h2><p className="mt-2 text-base-content/60">{status === 'ACTIVE' ? 'Choose a target and a deadline to see the savings pace you need.' : 'Completed goals will appear here.'}</p>{status === 'ACTIVE' && <button className="btn btn-primary mt-5 rounded-xl" onClick={openCreate}>Create your first goal</button>}</section> : <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {items.map((goal) => <article key={goal._id} className="card border border-base-300 bg-base-100 shadow-sm">
          <div className="card-body gap-4">
            <div className="flex items-start justify-between gap-3"><div><h2 className="text-xl font-bold">{goal.title}</h2><p className="mt-1 text-sm text-base-content/60">Due {formatDate(goal.deadline)} · {goal.currency || localStorage.getItem('currency') || 'INR'}</p></div><div className="rounded-2xl bg-primary/10 p-3 text-primary"><Target size={20} /></div></div>
            <div className="flex items-end justify-between"><div><p className="text-xs uppercase tracking-wide text-base-content/55">Saved</p><p className="text-xl font-semibold">{formatCurrency(goal.savedAmount, goal.currency || localStorage.getItem('currency') || 'INR')}</p></div><div className="text-right"><p className="text-xs uppercase tracking-wide text-base-content/55">Target</p><p className="text-lg font-semibold">{formatCurrency(goal.targetAmount, goal.currency || localStorage.getItem('currency') || 'INR')}</p></div></div>
            <progress className={`progress w-full ${goal.status === 'COMPLETE' ? 'progress-success' : 'progress-primary'}`} value={goal.progressPercentage} max="100" aria-label={`${goal.progressPercentage}% complete`} />
            <div className="flex justify-between text-sm"><span className="font-semibold">{goal.progressPercentage}% complete</span><span className="text-base-content/60">{formatCurrency(goal.remainingAmount, goal.currency || localStorage.getItem('currency') || 'INR')} remaining</span></div>
            {goal.status === 'ACTIVE' ? <div className="rounded-2xl bg-base-200 p-4"><div className="flex items-center gap-2 text-sm font-semibold"><CircleDollarSign size={17} className="text-primary" /> Savings pace</div><p className="mt-2 text-sm">{goal.isOverdue ? 'Deadline has passed. Update it to get a new savings plan.' : <>{formatCurrency(goal.requiredMonthlySaving || 0, goal.currency || localStorage.getItem('currency') || 'INR')} / month <span className="text-base-content/55">· {goal.monthsRemaining} month{goal.monthsRemaining === 1 ? '' : 's'} left</span></>}</p><p className="mt-1 text-xs text-base-content/55">Weekly equivalent: {goal.isOverdue ? '—' : formatCurrency(goal.requiredWeeklySaving || 0, goal.currency || localStorage.getItem('currency') || 'INR')}</p></div> : <div className="rounded-2xl bg-success/10 p-4 text-sm font-semibold text-success">Goal completed</div>}
            <div className="card-actions justify-end border-t border-base-200 pt-3"><button className="btn btn-ghost btn-sm" onClick={() => openEdit(goal)} aria-label={`Edit ${goal.title}`}><Pencil size={15} /> Edit</button>{goal.status === 'ACTIVE' && <button className="btn btn-ghost btn-sm text-success" onClick={() => markComplete(goal)}><Check size={16} /> Complete</button>}<button className="btn btn-ghost btn-sm text-error" aria-label={`Delete ${goal.title}`} onClick={() => setDeleteTarget(goal)}><Trash2 size={15} /></button></div>
          </div>
        </article>)}
      </section>}

      <div className="flex items-center justify-between border-t border-base-300 pt-4"><span className="text-sm text-base-content/60">Page {page}</span><div className="join"><button className="btn btn-sm join-item" disabled={page <= 1 || loading} aria-label="Previous page" onClick={() => setPage((value) => Math.max(1, value - 1))}><ChevronLeft size={16} /></button><button className="btn btn-sm join-item" disabled={!hasMore || loading} aria-label="Next page" onClick={() => { setCursors((value) => ({ ...value, [page + 1]: nextCursor })); setPage((value) => value + 1); }}><ChevronRight size={16} /></button></div></div>

      {editor && <dialog className="modal modal-open" aria-labelledby="goal-dialog-title"><div className="modal-box max-w-xl rounded-3xl"><h2 id="goal-dialog-title" className="text-2xl font-bold">{editor === 'create' ? 'Create a goal' : 'Edit goal'}</h2><p className="mb-5 mt-1 text-sm text-base-content/60">Progress and required savings are calculated by the server.</p><form onSubmit={submit} className="space-y-4">
        <label className="form-control"><span className="label-text mb-1">Goal name</span><input className="input input-bordered rounded-xl" required maxLength="100" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Buy a laptop" /></label>
        <div className="grid gap-4 sm:grid-cols-2"><label className="form-control"><span className="label-text mb-1">Target ({formCurrency})</span><input className="input input-bordered rounded-xl" type="number" min="0.01" step="0.01" required value={form.targetAmount} onChange={(event) => setForm({ ...form, targetAmount: event.target.value })} /></label><label className="form-control"><span className="label-text mb-1">Already saved ({formCurrency})</span><input className="input input-bordered rounded-xl" type="number" min="0" step="0.01" required value={form.savedAmount} onChange={(event) => setForm({ ...form, savedAmount: event.target.value })} /></label><label className="form-control sm:col-span-2"><span className="label-text mb-1">Deadline</span><input className="input input-bordered rounded-xl" type="date" min={today()} required value={form.deadline} onChange={(event) => setForm({ ...form, deadline: event.target.value })} /></label></div>
        <label className="form-control"><span className="label-text mb-1">Notes (optional)</span><textarea className="textarea textarea-bordered rounded-xl" maxLength="1000" rows="3" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></label>
        <div className="modal-action"><button type="button" className="btn btn-ghost rounded-xl" disabled={saving} onClick={() => setEditor(null)}>Cancel</button><button className="btn btn-primary rounded-xl" disabled={saving}>{saving ? 'Saving…' : editor === 'create' ? 'Create goal' : 'Save changes'}</button></div>
      </form></div><form method="dialog" className="modal-backdrop"><button aria-label="Close dialog" onClick={() => !saving && setEditor(null)}>close</button></form></dialog>}

      {deleteTarget && <dialog className="modal modal-open"><div className="modal-box rounded-3xl"><h2 className="text-xl font-bold">Delete “{deleteTarget.title}”?</h2><p className="mt-2 text-base-content/60">This removes the goal and its progress history.</p><div className="modal-action"><button className="btn btn-ghost" onClick={() => setDeleteTarget(null)}>Cancel</button><button className="btn btn-error" onClick={remove}>Delete goal</button></div></div><form method="dialog" className="modal-backdrop"><button onClick={() => setDeleteTarget(null)}>close</button></form></dialog>}
    </main>
  );
}
