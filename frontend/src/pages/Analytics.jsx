import { useCallback, useEffect, useRef, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, BarChart3, RefreshCw } from 'lucide-react';
import api from '../lib/axios';
import { formatCurrency } from '../utils/formatCurrency';

const COLORS = ['#6366f1', '#14b8a6', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4', '#84cc16', '#f97316'];

export default function Analytics() {
  const [year, setYear] = useState(new Date().getUTCFullYear());
  const [report, setReport] = useState(null);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const activeRequest = useRef(null);

  const load = useCallback(async () => {
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    setLoading(true);
    setError('');
    try {
      const [cashFlow, categoryBreakdown] = await Promise.all([
        api.get('/analytics/annual-cash-flow', { params: { year }, signal: controller.signal }),
        api.get('/analytics/category-this-year', { params: { year }, signal: controller.signal }),
      ]);
      setReport(cashFlow.data);
      setCategories(categoryBreakdown.data);
    } catch (requestError) {
      if (!controller.signal.aborted) setError(requestError.response?.data?.message || 'Analytics could not be loaded. Please try again.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [year]);

  useEffect(() => {
    load();
    return () => activeRequest.current?.abort();
  }, [load]);

  const totals = report?.totals;
  const currency = report?.currency || localStorage.getItem('currency') || 'INR';
  const metrics = [
    { label: 'Income', value: totals?.income, tone: 'text-success' },
    { label: 'Expenses', value: totals?.expenses, tone: 'text-primary' },
    { label: 'Net savings', value: totals?.netSavings, tone: totals?.netSavings < 0 ? 'text-error' : 'text-success' },
  ];

  return <main className="mx-auto max-w-7xl space-y-6 p-2 sm:p-4">
    <header className="flex flex-col justify-between gap-4 rounded-3xl bg-base-100 p-6 shadow-sm sm:flex-row sm:items-end">
      <div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-primary">Your money, over time</p><h1 className="mt-1 text-3xl font-bold">Analytics</h1><p className="mt-2 text-base-content/60">Income, spending, and net savings from your recorded transactions.</p></div>
      <label className="form-control w-full sm:w-40"><span className="label-text mb-1">Calendar year</span><select className="select select-bordered rounded-xl" value={year} onChange={(event) => setYear(Number(event.target.value))}>{Array.from({ length: 8 }, (_, index) => new Date().getUTCFullYear() - index).map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
    </header>

    {error && <div role="alert" className="alert alert-error"><AlertTriangle size={18} /><span>{error}</span><button className="btn btn-sm" onClick={load}><RefreshCw size={15} /> Retry</button></div>}

    <section className="grid gap-4 sm:grid-cols-3" aria-label="Annual totals">
      {metrics.map((metric) => <article key={metric.label} className="card border border-base-300 bg-base-100 shadow-sm"><div className="card-body p-5"><p className="text-sm text-base-content/60">{metric.label} · {year}</p>{loading ? <div className="skeleton mt-2 h-8 w-2/3" /> : <p className={`mt-1 text-2xl font-bold ${metric.tone}`}>{formatCurrency(metric.value || 0, currency)}</p>}</div></article>)}
      <article className="card border border-base-300 bg-base-100 shadow-sm sm:col-span-3"><div className="card-body">
        <div className="flex items-center gap-2"><BarChart3 size={19} className="text-primary" /><h2 className="card-title">Monthly cash flow</h2></div>
        <p className="text-sm text-base-content/60">A month-by-month comparison in {currency}. Net savings equals recorded income minus recorded expenses.</p>
        <div className="mt-3 h-80" aria-label="Monthly income and expense chart">
          {loading ? <div className="skeleton h-full w-full" /> : report?.months?.some((item) => item.income || item.expenses) ? <ResponsiveContainer width="100%" height="100%"><BarChart data={report.months} margin={{ top: 8, right: 12, left: 8, bottom: 4 }}><CartesianGrid strokeDasharray="3 3" opacity={0.25} /><XAxis dataKey="month" /><YAxis tickFormatter={(value) => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(value)} /><Tooltip formatter={(value, name) => [formatCurrency(value, currency), name]} /><Bar dataKey="income" name="Income" fill="#10b981" radius={[5, 5, 0, 0]} /><Bar dataKey="expenses" name="Expenses" fill="#6366f1" radius={[5, 5, 0, 0]} /><Bar dataKey="netSavings" name="Net savings" fill="#f59e0b" radius={[5, 5, 0, 0]} /></BarChart></ResponsiveContainer> : <div className="grid h-full place-items-center text-sm text-base-content/60">No income or expense records for {year} in {currency}.</div>}
        </div>
      </div></article>
      <article className="card border border-base-300 bg-base-100 shadow-sm sm:col-span-3"><div className="card-body">
        <h2 className="card-title">Expense categories · {year}</h2><p className="text-sm text-base-content/60">Category totals include expenses recorded in {currency}.</p>
        <div className="grid gap-4 md:grid-cols-2 md:items-center">
          <div className="h-72">{loading ? <div className="skeleton h-full w-full" /> : categories.length ? <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={categories} dataKey="amount" nameKey="category" outerRadius={100} label={({ category }) => category}>{categories.map((item, index) => <Cell key={item.category} fill={COLORS[index % COLORS.length]} />)}</Pie><Tooltip formatter={(value) => formatCurrency(value, currency)} /></PieChart></ResponsiveContainer> : <div className="grid h-full place-items-center text-sm text-base-content/60">No categorized expenses for {year} in {currency}.</div>}</div>
          <ul className="divide-y divide-base-200">{categories.map((item, index) => <li key={item.category} className="flex items-center justify-between gap-3 py-2"><span className="flex min-w-0 items-center gap-2"><span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: COLORS[index % COLORS.length] }} /><span className="truncate">{item.category}</span></span><span className="font-semibold">{formatCurrency(item.amount, currency)}</span></li>)}</ul>
        </div>
      </div></article>
    </section>
    <p className="text-xs text-base-content/55">Reports show transactions in your currently selected currency. They do not convert records in other currencies.</p>
  </main>;
}
