import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, CircleDollarSign, Coins, Pencil, Plus, Target, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/axios';
import { formatCurrency } from '../utils/formatCurrency';
import { useNativeDialog } from '../hooks/useNativeDialog';
import { formatLocalDateInput, getPreferredTimeZone } from '../utils/localDate';

const today = () => formatLocalDateInput();
const emptyGoal = () => ({ title: '', targetAmount: '', savedAmount: '0', deadline: '', notes: '' });

function dateForGoal(value, timeZone = 'UTC') {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(value));
  const values = Object.fromEntries(parts.filter(({ type }) => type !== 'literal').map(({ type, value: part }) => [type, part]));
  return `${values.year}-${values.month}-${values.day}`;
}

function formatGoalDeadline(value, timeZone = 'UTC') {
  return value ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone }).format(new Date(value)) : 'No deadline';
}

export default function Goals() {
  const [items, setItems] = useState([]);
  const [status, setStatus] = useState('ACTIVE');
  const [page, setPage] = useState(1);
  const [cursors, setCursors] = useState({ 1: null });
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [editor, setEditor] = useState(null);
  const [form, setForm] = useState(emptyGoal);
  const [formCurrency, setFormCurrency] = useState(localStorage.getItem('currency') || 'INR');
  const [originalDeadline, setOriginalDeadline] = useState(null);
  const [formDeadlineTimeZone, setFormDeadlineTimeZone] = useState(getPreferredTimeZone);
  const [saving, setSaving] = useState(false);
  const [completingId, setCompletingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [fundingTarget, setFundingTarget] = useState(null);
  const [fundingAmount, setFundingAmount] = useState('');
  const [funding, setFunding] = useState(false);
  const goalEditorDialog = useNativeDialog(Boolean(editor), () => { if (!saving) setEditor(null); });
  const goalFundingDialog = useNativeDialog(Boolean(fundingTarget), () => { if (!funding) setFundingTarget(null); });
  const goalDeleteDialog = useNativeDialog(Boolean(deleteTarget), () => { if (!deleting) setDeleteTarget(null); });
  const createKey = useRef(null);
  const activeRequest = useRef(null);

  const loadGoals = useCallback(async () => {
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    setLoading(true);
    setLoadError('');
    try {
      const { data } = await api.get('/goals', { params: { limit: 9, status, cursor: cursors[page] || undefined }, signal: controller.signal });
      setItems(data.items || []);
      setHasMore(Boolean(data.hasMore));
      setNextCursor(data.nextCursor);
      return true;
    } catch (error) {
      if (!controller.signal.aborted) {
        setItems([]);
        setHasMore(false);
        setNextCursor(null);
        setLoadError(error.response?.data?.message || 'Goals could not be loaded. Check your connection and try again.');
      }
      return false;
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [status, page, cursors]);

  useEffect(() => {
    loadGoals();
    return () => activeRequest.current?.abort();
  }, [loadGoals]);

  const changeStatus = (value) => {
    setStatus(value);
    setPage(1);
    setCursors({ 1: null });
  };

  const openCreate = () => {
    setForm({ ...emptyGoal(), deadline: '' });
    setFormCurrency(localStorage.getItem('currency') || 'INR');
    setOriginalDeadline(null);
    setFormDeadlineTimeZone(getPreferredTimeZone());
    setEditor('create');
  };

  const openEdit = (goal) => {
    const deadlineTimeZone = goal.deadlineTimeZone || 'UTC';
    const deadlineDate = dateForGoal(goal.deadline, deadlineTimeZone);
    setFormCurrency(goal.currency || localStorage.getItem('currency') || 'INR');
    setOriginalDeadline(deadlineDate);
    setFormDeadlineTimeZone(deadlineTimeZone);
    setForm({
      title: goal.title,
      targetAmount: String(goal.targetAmount),
      savedAmount: String(goal.savedAmount),
      deadline: deadlineDate,
      notes: goal.notes || '',
    });
    setEditor(goal._id);
  };

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const payload = { ...form, targetAmount: Number(form.targetAmount), savedAmount: Number(form.savedAmount), deadline: form.deadline };
      if (editor !== 'create' && form.deadline === originalDeadline) delete payload.deadline;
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
    if (completingId) return;
    setCompletingId(goal._id);
    try {
      await api.patch(`/goals/${goal._id}/complete`);
      toast.success('Goal marked complete.');
      if (items.length === 1 && page > 1) setPage((value) => value - 1);
      else await loadGoals();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Goal could not be completed.');
    } finally { setCompletingId(null); }
  };

  const openFunding = (goal) => {
    setFundingTarget(goal);
    setFundingAmount('');
  };

  const addFunds = async (event) => {
    event.preventDefault();
    if (!fundingTarget) return;
    const amount = Math.round((Number(fundingAmount) + Number.EPSILON) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) return toast.error('Enter an amount greater than zero.');
    if (amount > Number(fundingTarget.remainingAmount)) return toast.error('That amount is higher than the remaining goal amount.');
    setFunding(true);
    try {
      await api.post(`/goals/${fundingTarget._id}/contributions`, {
        amount,
        expectedSavedAmount: Number(fundingTarget.savedAmount),
      });
      toast.success('Funds added to your goal.');
      setFundingTarget(null);
      setFundingAmount('');
      await loadGoals();
    } catch (error) {
      if (error.response?.status === 409) {
        const refreshed = await loadGoals();
        setFundingTarget(null);
        setFundingAmount('');
        toast.error(refreshed
          ? 'Goal progress changed in another session. Review the updated goal before adding funds again.'
          : 'Goal progress changed, but the latest value could not be loaded. Retry the goals page before continuing.');
      } else toast.error(error.response?.data?.message || 'Funds could not be added.');
    } finally {
      setFunding(false);
    }
  };

  const remove = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await api.delete(`/goals/${deleteTarget._id}`);
      toast.success('Goal deleted.');
      setDeleteTarget(null);
      if (items.length === 1 && page > 1) setPage((value) => value - 1);
      else await loadGoals();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Goal could not be deleted.');
    } finally {
      setDeleting(false);
    }
  };

  const deadlineInputTimeZone = editor !== 'create' && form.deadline === originalDeadline
    ? formDeadlineTimeZone
    : getPreferredTimeZone();

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-2 sm:p-4">
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div><p className="trac-eyebrow">Plan with purpose</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Financial goals</h1><p className="mt-2 text-sm text-base-content/55">Track progress and the savings pace each deadline calls for.</p></div>
        <button className="btn btn-primary" onClick={openCreate}><Plus size={18} /> New goal</button>
      </section>

      <section className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Filter goals by status" className="join rounded-xl border border-base-300 bg-base-100 p-1"><button type="button" aria-pressed={status === 'ACTIVE'} className={`btn btn-sm join-item ${status === 'ACTIVE' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => changeStatus('ACTIVE')}>In progress</button><button type="button" aria-pressed={status === 'COMPLETE'} className={`btn btn-sm join-item ${status === 'COMPLETE' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => changeStatus('COMPLETE')}>Completed</button></div>
        <p className="text-sm text-base-content/55">Each goal keeps the currency it was created in; preferred-currency changes do not convert past amounts.</p>
      </section>

      {loadError ? <section role="alert" className="flex flex-col justify-between gap-3 rounded-xl border border-error/20 bg-error/5 p-5 sm:flex-row sm:items-center"><p className="text-sm">{loadError}</p><button className="btn btn-sm" onClick={loadGoals}>Retry</button></section> : loading ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, index) => <div key={index} className="skeleton h-72 rounded-2xl" />)}</div> : items.length === 0 ? <section className="grid min-h-72 place-items-center rounded-2xl border border-dashed border-base-300 bg-base-100 px-6 py-12 text-center"><div><Target className="mx-auto text-primary" size={30} /><h2 className="mt-3 text-xl font-semibold">{status === 'ACTIVE' ? 'Start with one goal' : 'No completed goals yet'}</h2><p className="mt-2 text-sm text-base-content/55">{status === 'ACTIVE' ? 'Choose a target and a deadline to see the savings pace you need.' : 'Completed goals will appear here.'}</p>{status === 'ACTIVE' && <button className="btn btn-primary btn-sm mt-5" onClick={openCreate}>Create your first goal</button>}</div></section> : <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {items.map((goal) => <article key={goal._id} className="trac-panel flex min-w-0 flex-col p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h2 className="truncate text-lg font-semibold">{goal.title}</h2><p className="mt-1 text-xs text-base-content/50">Due {formatGoalDeadline(goal.deadline, goal.deadlineTimeZone || 'UTC')} · {goal.currency || localStorage.getItem('currency') || 'INR'}</p></div><div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-base-300 bg-base-200 text-primary"><Target size={18} /></div></div>
            <div className="mt-5 grid grid-cols-2 gap-3"><div><p className="text-xs text-base-content/45">Saved</p><p className="mt-1 truncate text-lg font-semibold tabular-nums">{formatCurrency(goal.savedAmount, goal.currency || localStorage.getItem('currency') || 'INR')}</p></div><div className="text-right"><p className="text-xs text-base-content/45">Target</p><p className="mt-1 truncate text-lg font-semibold tabular-nums">{formatCurrency(goal.targetAmount, goal.currency || localStorage.getItem('currency') || 'INR')}</p></div></div>
            <progress className={`progress w-full ${goal.status === 'COMPLETE' ? 'progress-success' : 'progress-primary'}`} value={goal.progressPercentage} max="100" aria-label={`${goal.progressPercentage}% complete`} />
            <div className="mt-2 flex justify-between gap-2 text-xs"><span className="font-medium">{goal.progressPercentage}% complete</span><span className="text-right text-base-content/55">{formatCurrency(goal.remainingAmount, goal.currency || localStorage.getItem('currency') || 'INR')} remaining</span></div>
            {goal.status === 'ACTIVE' ? <div className="mt-4 rounded-xl border border-base-300 bg-base-200/70 p-3"><div className="flex items-center gap-2 text-sm font-medium"><CircleDollarSign size={16} className="text-primary" /> Savings pace</div><p className="mt-2 text-sm">{goal.isOverdue ? 'Deadline has passed. Update it to get a new savings plan.' : <>{formatCurrency(goal.requiredMonthlySaving || 0, goal.currency || localStorage.getItem('currency') || 'INR')} / month <span className="text-xs text-base-content/55">· {goal.monthsRemaining} month{goal.monthsRemaining === 1 ? '' : 's'} left</span></>}</p><p className="mt-1 text-xs text-base-content/45">Weekly equivalent: {goal.isOverdue ? '—' : formatCurrency(goal.requiredWeeklySaving || 0, goal.currency || localStorage.getItem('currency') || 'INR')}</p></div> : <div className="mt-4 rounded-xl border border-success/15 bg-success/5 p-3 text-sm font-medium text-success">Goal completed</div>}
            <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-base-300 pt-4"><div className="flex gap-1">{goal.status === 'ACTIVE' && <button className="btn btn-primary btn-sm" onClick={() => openFunding(goal)}><Coins size={15} /> Add funds</button>}<button className="btn btn-ghost btn-sm" onClick={() => openEdit(goal)} aria-label={`Edit ${goal.title}`}><Pencil size={15} /> Edit</button></div><div className="flex gap-1">{goal.status === 'ACTIVE' && <button type="button" className="btn btn-ghost btn-sm" onClick={() => markComplete(goal)} disabled={completingId !== null} aria-busy={completingId === goal._id} aria-label={`Mark ${goal.title} complete`} title={completingId === goal._id ? 'Completing goal…' : 'Mark goal complete'}>{completingId === goal._id ? <span className="loading loading-spinner loading-xs" /> : <Check size={16} />}</button>}<button className="btn btn-ghost btn-sm text-base-content/45 hover:text-error" aria-label={`Delete ${goal.title}`} onClick={() => setDeleteTarget(goal)}><Trash2 size={16} /></button></div></div>
        </article>)}
      </section>}

      <div className="flex items-center justify-between border-t border-base-300 pt-4"><span className="text-sm text-base-content/60">Page {page}</span><div className="join"><button className="btn btn-sm join-item" disabled={page <= 1 || loading} aria-label="Previous page" onClick={() => setPage((value) => Math.max(1, value - 1))}><ChevronLeft size={16} /></button><button className="btn btn-sm join-item" disabled={!hasMore || loading} aria-label="Next page" onClick={() => { setCursors((value) => ({ ...value, [page + 1]: nextCursor })); setPage((value) => value + 1); }}><ChevronRight size={16} /></button></div></div>

      {editor && <dialog {...goalEditorDialog} className="modal modal-open" aria-modal="true" aria-labelledby="goal-dialog-title"><div className="modal-box max-w-xl rounded-3xl"><h2 id="goal-dialog-title" className="text-2xl font-bold">{editor === 'create' ? 'Create a goal' : 'Edit goal'}</h2><p className="mb-5 mt-1 text-sm text-base-content/60">Progress and required savings are calculated by the server.</p><form onSubmit={submit} className="space-y-4">
        <label className="form-control"><span className="label-text mb-1">Goal name</span><input className="input input-bordered rounded-xl" required maxLength="100" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Buy a laptop" /></label>
        <div className="grid gap-4 sm:grid-cols-2"><label className="form-control"><span className="label-text mb-1">Target ({formCurrency})</span><input className="input input-bordered rounded-xl" type="number" min="0.01" step="0.01" required value={form.targetAmount} onChange={(event) => setForm({ ...form, targetAmount: event.target.value })} /></label><label className="form-control"><span className="label-text mb-1">Already saved ({formCurrency})</span><input className="input input-bordered rounded-xl" type="number" min="0" step="0.01" required value={form.savedAmount} onChange={(event) => setForm({ ...form, savedAmount: event.target.value })} /></label><label className="form-control sm:col-span-2"><span className="label-text mb-1">Deadline</span><input className="input input-bordered rounded-xl" type="date" min={editor !== 'create' && form.deadline === originalDeadline ? undefined : today()} required value={form.deadline} onChange={(event) => setForm({ ...form, deadline: event.target.value })} /><span className="label-text-alt mt-1">Calendar date in {deadlineInputTimeZone}. Editing other goal details preserves the existing deadline.</span></label></div>
        <label className="form-control"><span className="label-text mb-1">Notes (optional)</span><textarea className="textarea textarea-bordered rounded-xl" maxLength="1000" rows="3" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></label>
        <div className="modal-action"><button type="button" className="btn btn-ghost rounded-xl" disabled={saving} onClick={() => setEditor(null)}>Cancel</button><button className="btn btn-primary rounded-xl" disabled={saving}>{saving ? 'Saving…' : editor === 'create' ? 'Create goal' : 'Save changes'}</button></div>
      </form></div><form method="dialog" className="modal-backdrop"><button type="button" aria-label="Close dialog" disabled={saving} onClick={() => setEditor(null)}>Close</button></form></dialog>}

      {fundingTarget && <dialog {...goalFundingDialog} className="modal modal-open" aria-modal="true" aria-labelledby="fund-goal-title"><div className="modal-box max-w-md"><span className="grid h-10 w-10 place-items-center rounded-xl border border-primary/15 bg-primary/10 text-primary"><Coins size={18} /></span><h2 id="fund-goal-title" className="mt-4 text-xl font-semibold">Add funds to {fundingTarget.title}</h2><p className="mt-1 text-sm text-base-content/55">Remaining: {formatCurrency(fundingTarget.remainingAmount, fundingTarget.currency || 'INR')}</p><form onSubmit={addFunds} className="mt-5 space-y-4"><label className="form-control"><span className="label-text mb-1">Amount ({fundingTarget.currency || 'INR'})</span><input autoFocus className="input input-bordered" type="number" min="0.01" max={fundingTarget.remainingAmount} step="0.01" required value={fundingAmount} onChange={(event) => setFundingAmount(event.target.value)} /></label><p className="text-xs text-base-content/45">This updates the goal’s saved total. It does not create an expense or income transaction.</p><div className="modal-action"><button type="button" className="btn btn-ghost" disabled={funding} onClick={() => setFundingTarget(null)}>Cancel</button><button className="btn btn-primary" disabled={funding}>{funding ? 'Adding…' : 'Add funds'}</button></div></form></div><form method="dialog" className="modal-backdrop"><button type="button" aria-label="Close add funds dialog" disabled={funding} onClick={() => setFundingTarget(null)}>Close</button></form></dialog>}

      {deleteTarget && <dialog {...goalDeleteDialog} className="modal modal-open" aria-modal="true" aria-labelledby="delete-goal-title"><div className="modal-box rounded-3xl"><h2 id="delete-goal-title" className="text-xl font-bold">Delete “{deleteTarget.title}”?</h2><p className="mt-2 text-base-content/60">This removes the goal and its progress history.</p><div className="modal-action"><button type="button" className="btn btn-ghost" disabled={deleting} onClick={() => setDeleteTarget(null)}>Cancel</button><button type="button" className="btn btn-error" disabled={deleting} onClick={remove}>{deleting ? 'Deleting…' : 'Delete goal'}</button></div></div><form method="dialog" className="modal-backdrop"><button type="button" aria-label="Close delete goal dialog" disabled={deleting} onClick={() => setDeleteTarget(null)}>Close</button></form></dialog>}
    </main>
  );
}
