import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, CircleAlert, Plus, Search, X } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/axios';
import { formatCurrency } from '../utils/formatCurrency';
import { formatInPreferredTimeZone, formatLocalDateInput } from '../utils/localDate';
import { transactionDateRange, transactionDateRangeIssue } from '../utils/transactionDateRange';
import { transactionGroupLabel } from '../utils/transactionGrouping';
import { useNativeDialog } from '../hooks/useNativeDialog';

const PAGE_SIZE = 20;
const sourceOptions = [
  ['MANUAL', 'Manual entry'], ['CSV', 'CSV import'], ['RECEIPT', 'Receipt OCR'],
];

function displayDate(value) {
  return formatInPreferredTimeZone(value, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function sourceLabel(source) {
  return ({ MANUAL: 'Manual', CSV: 'CSV import', RECEIPT: 'Receipt OCR', ACCOUNT_AGGREGATOR: 'Account Aggregator', SMS: 'SMS' })[source] || 'Manual';
}

export default function Transactions() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [showCreate, setShowCreate] = useState(false);
  const createDialog = useNativeDialog(showCreate, () => { if (!creating) setShowCreate(false); });
  const [createType, setCreateType] = useState('expense');
  const [createForm, setCreateForm] = useState(() => ({ title: '', merchant: '', amount: '', date: formatLocalDateInput(), category: '', notes: '', source: 'Salary', paymentMethod: '' }));
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const createKey = useRef(null);
  const [type, setType] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [source, setSource] = useState('');
  const [review, setReview] = useState(() => searchParams.get('review') === 'true' ? 'true' : '');
  const [period, setPeriod] = useState('this-month');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [grouping, setGrouping] = useState('day');
  const [categories, setCategories] = useState([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoriesError, setCategoriesError] = useState('');
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const cursors = useRef({ expense: { 1: null }, income: { 1: null } });
  const sourceMore = useRef({ expense: true, income: true });
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(true);
  const [summaryByCurrency, setSummaryByCurrency] = useState([]);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState('');
  const [error, setError] = useState('');
  const [reviewingId, setReviewingId] = useState(null);

  const range = useMemo(() => transactionDateRange(period, customFrom, customTo), [period, customFrom, customTo]);
  const rangeIssue = transactionDateRangeIssue(period, range);

  const loadCategories = useCallback(async () => {
    setCategoriesLoading(true);
    setCategoriesError('');
    try {
      const { data } = await api.get('/meta/categories');
      setCategories(data);
    } catch {
      setCategories([]);
      setCategory('');
      setCreateForm((current) => ({ ...current, category: '' }));
      setCategoriesError('Categories could not be loaded. You can retry or save this transaction without a category.');
    } finally { setCategoriesLoading(false); }
  }, []);
  useEffect(() => { loadCategories(); }, [loadCategories]);

  const resetPage = useCallback(() => {
    setPage(1);
    cursors.current = { expense: { 1: null }, income: { 1: null } };
    sourceMore.current = { expense: true, income: true };
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      const nextSearch = searchInput.trim();
      if (nextSearch !== search) {
        setSearch(nextSearch);
        resetPage();
      }
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [searchInput, search, resetPage]);

  const load = useCallback(async (signal) => {
    if (rangeIssue) {
      setItems([]);
      setHasNext(false);
      setError('');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    const wantsExpense = type !== 'income';
    const wantsIncome = type !== 'expense';
    const queryExpense = wantsExpense && (page === 1 || sourceMore.current.expense);
    const queryIncome = wantsIncome && (page === 1 || sourceMore.current.income);
    const params = { limit: PAGE_SIZE, search: search || undefined, category: category || undefined, ingestionSource: source || undefined, review: review || undefined, ...range };
    try {
      const [expenseResponse, incomeResponse] = await Promise.all([
        queryExpense ? api.get('/expenses', { params: { ...params, cursor: cursors.current.expense[page] || undefined }, signal }) : Promise.resolve(null),
        queryIncome ? api.get('/income', { params: { ...params, cursor: cursors.current.income[page] || undefined }, signal }) : Promise.resolve(null),
      ]);
      const expenseData = expenseResponse?.data;
      const incomeData = incomeResponse?.data;
      const expenseRows = (expenseData?.items || []).map((item) => ({ ...item, id: String(item._id), kind: 'expense', displayName: item.merchant || item.title, secondary: item.category || 'Uncategorized' }));
      const incomeRows = (incomeData?.items || []).map((item) => ({ ...item, id: String(item._id), kind: 'income', displayName: item.merchant || item.title, secondary: item.category || 'Uncategorized' }));
      const merged = [...expenseRows, ...incomeRows].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime() || b.id.localeCompare(a.id));
      setItems(merged);
      setHasNext(Boolean((queryExpense && expenseData?.hasMore) || (queryIncome && incomeData?.hasMore)));
      if (expenseData?.hasMore) cursors.current.expense[page + 1] = expenseData.nextCursor;
      if (incomeData?.hasMore) cursors.current.income[page + 1] = incomeData.nextCursor;
      if (queryExpense && expenseData) sourceMore.current.expense = Boolean(expenseData.hasMore);
      if (queryIncome && incomeData) sourceMore.current.income = Boolean(incomeData.hasMore);
    } catch (requestError) {
      if (!signal.aborted) {
        setItems([]);
        setHasNext(false);
        setError(requestError.response?.data?.message || 'Transactions could not be loaded. Please try again.');
      }
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [type, search, category, source, review, range, rangeIssue, page]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load, refreshKey]);

  useEffect(() => {
    const controller = new AbortController();
    setSummaryLoading(true);
    setSummaryError('');
    setSummaryByCurrency([]);
    if (rangeIssue) {
      setSummaryLoading(false);
      return () => controller.abort();
    }
    api.get('/analytics/transaction-totals', {
      params: { type, search: search || undefined, category: category || undefined, ingestionSource: source || undefined, review: review || undefined, ...range },
      signal: controller.signal,
    }).then(({ data }) => setSummaryByCurrency(data.totalsByCurrency || []))
      .catch((requestError) => { if (!controller.signal.aborted) setSummaryError(requestError.response?.data?.message || 'Transaction totals could not be loaded.'); })
      .finally(() => { if (!controller.signal.aborted) setSummaryLoading(false); });
    return () => controller.abort();
  }, [type, search, category, source, review, range, rangeIssue, refreshKey]);

  const setFilter = (setter) => (value) => { setter(value); resetPage(); };
  const openCreate = useCallback((kind = 'expense') => {
    setCreateType(kind);
    setCreateForm({ title: '', merchant: '', amount: '', date: formatLocalDateInput(), category: '', notes: '', source: 'Salary', paymentMethod: '' });
    setCreateError('');
    setShowCreate(true);
  }, []);

  useEffect(() => {
    const requestedType = searchParams.get('create');
    if (!['expense', 'income'].includes(requestedType)) return;
    openCreate(requestedType);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('create');
    setSearchParams(nextParams, { replace: true });
  }, [searchParams, setSearchParams, openCreate]);
  const submitCreate = async (event) => {
    event.preventDefault();
    if (creating) return;
    setCreating(true);
    setCreateError('');
    const payload = { title: createForm.title.trim(), amount: Number(createForm.amount), date: createForm.date, category: createForm.category || undefined, notes: createForm.notes.trim() || undefined };
    if (createType === 'expense') Object.assign(payload, { merchant: createForm.merchant.trim(), paymentMethod: createForm.paymentMethod.trim() || undefined });
    else Object.assign(payload, { merchant: createForm.merchant.trim() || undefined, source: createForm.source });
    try {
      const endpoint = createType === 'expense' ? '/expenses' : '/income';
      const signature = `${endpoint}:${JSON.stringify(payload)}`;
      if (!createKey.current || createKey.current.signature !== signature) createKey.current = { signature, key: crypto.randomUUID() };
      const { data } = await api.post(endpoint, payload, { headers: { 'Idempotency-Key': createKey.current.key } });
      createKey.current = null;
      setShowCreate(false);
      setPage(1);
      cursors.current = { expense: { 1: null }, income: { 1: null } };
      sourceMore.current = { expense: true, income: true };
      setRefreshKey((value) => value + 1);
      toast.success(data.expense?.needsReview || data.income?.needsReview ? 'Saved and flagged as a possible duplicate for review.' : `${createType === 'expense' ? 'Expense' : 'Income'} saved.`);
    } catch (requestError) {
      setCreateError(requestError.response?.data?.message || 'Transaction could not be saved. Check the fields and try again.');
    } finally {
      setCreating(false);
    }
  };
  const markReviewed = async (item) => {
    if (reviewingId) return;
    setReviewingId(item.id);
    try {
      await api.patch(`/${item.kind === 'expense' ? 'expenses' : 'income'}/${item.id}/review`);
      toast.success('Transaction marked reviewed.');
      setRefreshKey((value) => value + 1);
    } catch (requestError) {
      toast.error(requestError.response?.data?.message || 'Could not update review status.');
    } finally { setReviewingId(null); }
  };
  const grouped = useMemo(() => {
    const groupsByLabel = new Map();
    for (const item of items) {
      const label = transactionGroupLabel(item.date, grouping);
      if (!groupsByLabel.has(label)) groupsByLabel.set(label, []);
      groupsByLabel.get(label).push(item);
    }
    return [...groupsByLabel.entries()];
  }, [items, grouping]);

  return <main className="mx-auto max-w-7xl space-y-6">
    <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div><p className="trac-eyebrow">Your activity</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Transactions</h1><p className="mt-2 text-sm text-base-content/55">Search and review your income and expenses in one timeline.</p></div>
      <button type="button" onClick={() => openCreate()} className="btn btn-primary btn-sm sm:btn-md"><Plus size={16} /> Add transaction</button>
    </header>

    <section aria-label="Filtered transaction totals" className="space-y-3">
      {summaryError && <div role="alert" className="alert alert-error border border-error/20 bg-error/5"><CircleAlert size={17} /><span>{summaryError}</span></div>}
      {summaryByCurrency.length ? summaryByCurrency.map((value) => <div key={value.currency} className="grid gap-3 sm:grid-cols-3" aria-label={`Totals in ${value.currency}`}>
        <article className="trac-panel p-4 sm:p-5"><p className="text-xs text-base-content/50">Income · {value.currency}</p><p className="mt-2 text-xl font-semibold tabular-nums text-success">{formatCurrency(value.income, value.currency)}</p></article>
        <article className="trac-panel p-4 sm:p-5"><p className="text-xs text-base-content/50">Expenses · {value.currency}</p><p className="mt-2 text-xl font-semibold tabular-nums text-error">{formatCurrency(value.expenses, value.currency)}</p></article>
        <article className="trac-panel p-4 sm:p-5"><p className="text-xs text-base-content/50">Net · {value.currency}</p><p className={`mt-2 text-xl font-semibold tabular-nums ${value.net >= 0 ? 'text-success' : 'text-error'}`}>{formatCurrency(value.net, value.currency)}</p></article>
      </div>) : <div className="grid gap-3 sm:grid-cols-3">{['Income', 'Expenses', 'Net'].map((label) => <article key={label} className="trac-panel p-4 sm:p-5"><p className="text-xs text-base-content/50">{label}</p><p className="mt-2 text-xl font-semibold text-base-content/30">{summaryLoading ? 'Loading…' : summaryError ? '—' : formatCurrency(0, localStorage.getItem('currency') || 'INR')}</p></article>)}</div>}
      {!summaryError && summaryByCurrency.length > 0 && <p className="text-xs text-base-content/40">Totals reflect the selected filters and are kept separate by currency.</p>}
      {!summaryLoading && !summaryError && summaryByCurrency.length === 0 && <p className="text-xs text-base-content/40">No transactions match these filters; totals are zero in your preferred currency.</p>}
    </section>

    <section className="trac-panel p-4 sm:p-5">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div role="group" aria-label="Filter transactions by type" className="join w-full md:w-auto">
            {[['all', 'All'], ['expense', 'Expenses'], ['income', 'Income']].map(([value, label]) => <button key={value} type="button" aria-pressed={type === value} onClick={() => setFilter(setType)(value)} className={`btn join-item flex-1 md:flex-none ${type === value ? 'btn-primary' : 'btn-ghost border border-base-300'}`}>{label}</button>)}
          </div>
          <div className="flex items-center gap-1 rounded-xl border border-base-300 bg-base-200 p-1" aria-label="Group transactions">
            {[['day', 'Daily'], ['week', 'Weekly'], ['month', 'Monthly']].map(([value, label]) => <button key={value} type="button" aria-pressed={grouping === value} onClick={() => setGrouping(value)} className={`rounded-lg px-3 py-1.5 text-xs font-medium ${grouping === value ? 'bg-base-100 text-base-content shadow-sm' : 'text-base-content/50 hover:text-base-content'}`}>{label}</button>)}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(200px,1.5fr)_repeat(4,minmax(130px,1fr))]">
          <label className="input input-bordered flex h-11 items-center gap-2 rounded-xl border-base-300 bg-base-200"><Search size={16} className="text-base-content/40" /><input aria-label="Search transactions" placeholder="Search merchant or title" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} /></label>
          <label className="select select-bordered flex h-11 items-center rounded-xl border-base-300 bg-base-200"><span className="sr-only">Filter by date range</span><CalendarDays size={15} className="mr-2 text-base-content/40" /><select aria-label="Filter by date range" className="w-full bg-transparent text-sm" value={period} onChange={(event) => setFilter(setPeriod)(event.target.value)}><option value="today">Today</option><option value="yesterday">Yesterday</option><option value="this-week">This week</option><option value="last-week">Last week</option><option value="this-month">This month</option><option value="last-month">Last month</option><option value="custom">Custom range</option></select></label>
          <select className="select select-bordered h-11 rounded-xl border-base-300 bg-base-200" aria-label="Filter by category" value={category} disabled={categoriesLoading} onChange={(event) => setFilter(setCategory)(event.target.value)}><option value="">{categoriesLoading ? 'Loading categories…' : 'All categories'}</option>{categories.map((item) => <option key={item}>{item}</option>)}</select>
          <select className="select select-bordered h-11 rounded-xl border-base-300 bg-base-200" aria-label="Filter by source" value={source} onChange={(event) => setFilter(setSource)(event.target.value)}><option value="">All sources</option>{sourceOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          <select className="select select-bordered h-11 rounded-xl border-base-300 bg-base-200" aria-label="Filter by review status" value={review} onChange={(event) => setFilter(setReview)(event.target.value)}><option value="">All review states</option><option value="true">Needs review</option><option value="false">Reviewed</option></select>
        </div>
        {period === 'custom' && <div className="grid gap-3 sm:grid-cols-2"><label className="form-control"><span className="label-text mb-1 text-xs text-base-content/50">From date</span><input type="date" className="input input-bordered h-11 rounded-xl border-base-300 bg-base-200" value={customFrom} onChange={(event) => setFilter(setCustomFrom)(event.target.value)} /></label><label className="form-control"><span className="label-text mb-1 text-xs text-base-content/50">To date</span><input type="date" className="input input-bordered h-11 rounded-xl border-base-300 bg-base-200" value={customTo} onChange={(event) => setFilter(setCustomTo)(event.target.value)} /></label></div>}
        {categoriesError && <div role="alert" className="alert alert-warning"><span>{categoriesError}</span><button type="button" className="btn btn-sm" onClick={loadCategories}>Retry categories</button></div>}
        {rangeIssue && <p role="alert" className="text-sm text-warning">{rangeIssue}</p>}
      </div>
    </section>

    {error && <div role="alert" className="alert alert-error border border-error/20 bg-error/5"><CircleAlert size={18} /><span>{error}</span><button className="btn btn-sm" onClick={() => load(new AbortController().signal)}>Retry</button></div>}

    <section className="trac-panel overflow-hidden">
      <div className="flex items-center justify-between border-b border-base-300 px-4 py-4 sm:px-5"><div><h2 className="font-semibold">Activity</h2><p className="mt-1 text-xs text-base-content/45">Up to {PAGE_SIZE} records per source on each page.</p></div><span className="badge badge-ghost">Page {page}</span></div>
      {rangeIssue ? <div className="grid min-h-56 place-items-center px-5 py-10 text-center"><p className="text-sm text-base-content/55">Set a valid custom date range to load transactions.</p></div> : loading ? <div className="space-y-3 p-5" role="status" aria-live="polite"><span className="sr-only">Loading transactions</span>{Array.from({ length: 5 }, (_, index) => <div key={index} className="skeleton h-14 w-full rounded-xl" />)}</div> : !error && items.length === 0 ? <div className="grid min-h-56 place-items-center px-5 py-10 text-center"><div><div className="mx-auto grid h-11 w-11 place-items-center rounded-xl border border-base-300 bg-base-200 text-base-content/45"><Search size={18} /></div><h3 className="mt-4 font-semibold">No transactions found</h3><p className="mt-1 text-sm text-base-content/50">Try another date range or clear one of the filters.</p><button type="button" onClick={() => openCreate(type === 'income' ? 'income' : 'expense')} className="btn btn-primary btn-sm mt-4">{type === 'income' ? 'Add income' : type === 'expense' ? 'Add an expense' : 'Add transaction'}</button></div></div> : <div className="divide-y divide-base-300">
        {grouped.map(([label, rows]) => <div key={label}><h3 className="sticky top-[68px] z-10 border-b border-base-300 bg-base-100/95 px-4 py-2.5 text-xs font-semibold text-base-content/55 backdrop-blur sm:px-5">{label}</h3><ul className="divide-y divide-base-300/70">{rows.map((item) => {
          const Icon = item.kind === 'income' ? ArrowDownLeft : ArrowUpRight;
          return <li key={`${item.kind}:${item.id}`} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-base-200/60 sm:px-5">
            <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-base-300 bg-base-200 ${item.kind === 'income' ? 'text-success' : 'text-base-content/55'}`}><Icon size={17} /></div>
            <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-x-2 gap-y-1"><p className="truncate text-sm font-medium">{item.displayName || item.title || (item.kind === 'income' ? 'Income' : 'Expense')}</p>{item.needsReview && <span className="badge badge-warning badge-xs">Review</span>}</div><p className="mt-1 truncate text-xs text-base-content/45">{item.secondary}{item.kind === 'income' ? ` · ${item.source || 'Other'}` : ''} · {sourceLabel(item.ingestionSource)} · {displayDate(item.date)}</p></div>
            <p className={`shrink-0 text-right text-sm font-semibold tabular-nums ${item.kind === 'income' ? 'text-success' : 'text-base-content'}`}>{item.kind === 'income' ? '+' : '−'}{formatCurrency(item.amount, item.currency || 'INR')}</p>
            {item.needsReview && <button type="button" onClick={() => markReviewed(item)} disabled={reviewingId !== null} aria-label={`Mark ${item.displayName || item.kind} reviewed`} title={reviewingId === item.id ? 'Saving review status' : 'Mark reviewed'} className="btn btn-ghost btn-sm btn-square text-warning hover:text-success">{reviewingId === item.id ? <span className="loading loading-spinner loading-xs" /> : <CheckCircle2 size={16} />}</button>}
            <Link to={item.kind === 'expense' ? `/expenses/${item.id}` : `/income?record=${encodeURIComponent(item.id)}`} aria-label={item.kind === 'expense' ? `View ${item.title}` : `Edit ${item.title || 'income record'}`} className="btn btn-ghost btn-sm btn-square ml-1 text-base-content/40"><ArrowRight size={15} /></Link>
          </li>;
        })}</ul></div>)}
      </div>}
      <div className="flex items-center justify-between border-t border-base-300 px-4 py-3 text-sm sm:px-5"><span className="text-xs text-base-content/45">Page {page} · {items.length} records</span><div className="join"><button className="btn btn-sm join-item border-base-300 bg-base-100" aria-label="Previous page" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)}><ChevronLeft size={16} /></button><button className="btn btn-sm join-item border-base-300 bg-base-100" aria-label="Next page" disabled={!hasNext || loading} onClick={() => setPage((value) => value + 1)}><ChevronRight size={16} /></button></div></div>
    </section>
    {showCreate && <dialog {...createDialog} className="modal modal-open" aria-labelledby="create-transaction-title" aria-modal="true"><div className="modal-box w-11/12 max-w-xl rounded-2xl border border-base-300 bg-base-100 p-0">
      <div className="flex items-start justify-between border-b border-base-300 px-5 py-4 sm:px-6"><div><p className="trac-eyebrow">Manual entry</p><h2 id="create-transaction-title" className="mt-1 text-xl font-semibold">Add transaction</h2>{createType === 'expense' && <Link to="/add-expense" onClick={() => setShowCreate(false)} className="mt-2 inline-block text-xs text-primary hover:underline">Need a group or custom category? Open detailed expense form</Link>}</div><button type="button" className="btn btn-ghost btn-sm btn-square" aria-label="Close" onClick={() => !creating && setShowCreate(false)}><X size={17} /></button></div>
      <form onSubmit={submitCreate} className="space-y-4 p-5 sm:p-6">
        <div role="group" aria-label="Transaction entry type" className="join grid w-full grid-cols-2"><button type="button" aria-pressed={createType === 'expense'} onClick={() => { setCreateType('expense'); setCreateError(''); }} className={`btn join-item ${createType === 'expense' ? 'btn-primary' : 'btn-ghost border border-base-300'}`}>Expense</button><button type="button" aria-pressed={createType === 'income'} onClick={() => { setCreateType('income'); setCreateError(''); }} className={`btn join-item ${createType === 'income' ? 'btn-primary' : 'btn-ghost border border-base-300'}`}>Income</button></div>
        <label className="form-control"><span className="label-text mb-1">{createType === 'expense' ? 'Description' : 'Income title'}</span><input autoFocus required maxLength={120} className="input input-bordered rounded-xl" value={createForm.title} onChange={(event) => setCreateForm({ ...createForm, title: event.target.value })} placeholder={createType === 'expense' ? 'e.g. Groceries' : 'e.g. Monthly salary'} /></label>
        <div className="grid gap-3 sm:grid-cols-2"><label className="form-control"><span className="label-text mb-1">Amount ({localStorage.getItem('currency') || 'INR'})</span><input required type="number" min="0.01" max="100000000" step="0.01" className="input input-bordered rounded-xl" value={createForm.amount} onChange={(event) => setCreateForm({ ...createForm, amount: event.target.value })} /></label><label className="form-control"><span className="label-text mb-1">Date</span><input required type="date" max={formatLocalDateInput()} className="input input-bordered rounded-xl" value={createForm.date} onChange={(event) => setCreateForm({ ...createForm, date: event.target.value })} /></label></div>
        {createType === 'expense' ? <div className="grid gap-3 sm:grid-cols-2"><label className="form-control"><span className="label-text mb-1">Merchant</span><input required maxLength={120} className="input input-bordered rounded-xl" value={createForm.merchant} onChange={(event) => setCreateForm({ ...createForm, merchant: event.target.value })} placeholder="Merchant or payee" /></label><label className="form-control"><span className="label-text mb-1">Payment method (optional)</span><input maxLength={50} className="input input-bordered rounded-xl" value={createForm.paymentMethod} onChange={(event) => setCreateForm({ ...createForm, paymentMethod: event.target.value })} placeholder="Card, cash…" /></label></div> : <label className="form-control"><span className="label-text mb-1">Income source</span><select className="select select-bordered rounded-xl" value={createForm.source} onChange={(event) => setCreateForm({ ...createForm, source: event.target.value })}>{['Salary', 'Freelance', 'Scholarship', 'Interest', 'Cash', 'Other'].map((item) => <option key={item}>{item}</option>)}</select></label>}
        <label className="form-control"><span className="label-text mb-1">Category (optional)</span><select className="select select-bordered rounded-xl" value={createForm.category} disabled={categoriesLoading} onChange={(event) => setCreateForm({ ...createForm, category: event.target.value })}><option value="">{categoriesLoading ? 'Loading categories…' : 'No category'}</option>{categories.map((item) => <option key={item}>{item}</option>)}</select></label>
        {categoriesError && <div role="alert" className="alert alert-warning py-2 text-sm"><span>{categoriesError}</span><button type="button" className="btn btn-sm" onClick={loadCategories}>Retry</button></div>}
        <label className="form-control"><span className="label-text mb-1">Notes (optional)</span><textarea maxLength={500} rows={2} className="textarea textarea-bordered rounded-xl" value={createForm.notes} onChange={(event) => setCreateForm({ ...createForm, notes: event.target.value })} placeholder="Add a note for future reference" /></label>
        {createError && <div role="alert" className="alert alert-error py-2 text-sm">{createError}</div>}
        <div className="flex justify-end gap-2 border-t border-base-300 pt-4"><button type="button" className="btn btn-ghost" disabled={creating} onClick={() => setShowCreate(false)}>Cancel</button><button type="submit" className="btn btn-primary" disabled={creating}>{creating ? <span className="loading loading-spinner loading-sm" /> : <Plus size={16} />} Save {createType}</button></div>
      </form>
    </div><form method="dialog" className="modal-backdrop"><button type="button" aria-label="Close dialog" disabled={creating} onClick={() => setShowCreate(false)}>Close</button></form></dialog>}
  </main>;
}
