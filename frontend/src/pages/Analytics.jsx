import { useCallback, useEffect, useRef, useState } from 'react';
import { Bar, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, ArrowRight, BarChart3, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../lib/axios';
import { formatCurrency } from '../utils/formatCurrency';
import { getCurrentCalendarYear } from '../utils/localDate';
import ConsumptionInsights from '../components/ConsumptionInsights';

const COLORS = Array.from({ length: 8 }, (_, index) => `var(--chart-category-${index + 1})`);
const chartTooltipStyle = { background: 'var(--chart-tooltip-bg)', border: '1px solid var(--chart-tooltip-border)', borderRadius: 12, color: 'var(--chart-tooltip-text)' };

function moneyAxis(value) {
  return new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
}

export default function Analytics() {
  const [year, setYear] = useState(getCurrentCalendarYear());
  const [report, setReport] = useState(null);
  const [categoryReport, setCategoryReport] = useState(null);
  const [reportLoading, setReportLoading] = useState(true);
  const [categoryLoading, setCategoryLoading] = useState(true);
  const [reportError, setReportError] = useState('');
  const [categoryError, setCategoryError] = useState('');
  const activeRequest = useRef(null);

  const load = useCallback(async () => {
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    setReportLoading(true);
    setCategoryLoading(true);
    setReportError('');
    setCategoryError('');
    setReport(null);
    setCategoryReport(null);
    try {
      const [cashFlow, categoryBreakdown] = await Promise.allSettled([
        api.get('/analytics/annual-cash-flow', { params: { year }, signal: controller.signal }),
        api.get('/analytics/category-comparison', { params: { year }, signal: controller.signal }),
      ]);
      if (controller.signal.aborted) return;
      if (cashFlow.status === 'fulfilled') setReport(cashFlow.value.data);
      else setReportError(cashFlow.reason?.response?.data?.message || 'Annual cash flow could not be loaded. Retry this report.');
      if (categoryBreakdown.status === 'fulfilled') setCategoryReport(categoryBreakdown.value.data);
      else setCategoryError(categoryBreakdown.reason?.response?.data?.message || 'Category comparisons could not be loaded. Retry this report.');
    } finally {
      if (!controller.signal.aborted) {
        setReportLoading(false);
        setCategoryLoading(false);
      }
    }
  }, [year]);

  const retryCashFlow = useCallback(async () => {
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    setReportLoading(true);
    setReportError('');
    setReport(null);
    try {
      const { data } = await api.get('/analytics/annual-cash-flow', { params: { year }, signal: controller.signal });
      if (!controller.signal.aborted) setReport(data);
    } catch (requestError) {
      if (!controller.signal.aborted) setReportError(requestError.response?.data?.message || 'Annual cash flow could not be loaded. Retry this report.');
    } finally {
      if (!controller.signal.aborted) setReportLoading(false);
    }
  }, [year]);

  const retryCategories = useCallback(async () => {
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    setCategoryLoading(true);
    setCategoryError('');
    setCategoryReport(null);
    try {
      const { data } = await api.get('/analytics/category-comparison', { params: { year }, signal: controller.signal });
      if (!controller.signal.aborted) setCategoryReport(data);
    } catch (requestError) {
      if (!controller.signal.aborted) setCategoryError(requestError.response?.data?.message || 'Category comparisons could not be loaded. Retry this report.');
    } finally {
      if (!controller.signal.aborted) setCategoryLoading(false);
    }
  }, [year]);

  useEffect(() => {
    load();
    return () => activeRequest.current?.abort();
  }, [load]);

  const totals = report?.totals;
  const currency = report?.currency || localStorage.getItem('currency') || 'INR';
  const categories = categoryReport?.categories || [];
  const categoryTotal = categoryReport?.totalExpense || 0;
  const metrics = [
    { label: 'Income', value: totals?.income, tone: 'text-success' },
    { label: 'Expenses', value: totals?.expenses, tone: 'text-base-content' },
    { label: 'Net savings', value: totals?.netSavings, tone: totals?.netSavings < 0 ? 'text-error' : 'text-success' },
    { label: 'Savings rate', value: totals?.savingsRatePercent, type: 'percent', tone: 'text-primary' },
  ];

  return <main className="mx-auto max-w-7xl space-y-6">
    <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div><p className="trac-eyebrow">Your money, over time</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Analytics</h1><p className="mt-2 text-sm text-base-content/55">Income, spending, and net savings from your recorded transactions.</p></div>
      <label className="form-control w-full sm:w-44"><span className="label-text mb-1 text-xs text-base-content/50">Calendar year</span><select className="select select-bordered h-11 rounded-xl border-base-300 bg-base-100" value={year} onChange={(event) => setYear(Number(event.target.value))}>{Array.from({ length: 8 }, (_, index) => getCurrentCalendarYear() - index).map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
    </header>

    <ConsumptionInsights />

    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label={`Annual totals for ${year}`}>
      {metrics.map((metric) => <article key={metric.label} className="trac-panel min-w-0 p-4 sm:p-5"><p className="text-sm text-base-content/50">{metric.label} · {year}</p>{reportLoading ? <div className="skeleton mt-3 h-8 w-3/4" role="status" /> : <p className={`mt-3 truncate text-2xl font-semibold tabular-nums ${metric.tone}`}>{!report ? '—' : metric.type === 'percent' ? metric.value === null ? 'Not available' : `${Number(metric.value).toFixed(1)}%` : formatCurrency(metric.value || 0, currency)}</p>}<p className="mt-2 text-xs text-base-content/40">{metric.type === 'percent' ? 'Net savings divided by income' : `Recorded in ${currency}`}</p></article>)}
    </section>
    {reportError && <div role="alert" className="flex flex-col justify-between gap-3 rounded-xl border border-error/20 bg-error/5 p-4 sm:flex-row sm:items-center"><span className="flex items-center gap-2 text-sm"><AlertTriangle size={17} />{reportError}</span><button className="btn btn-sm" disabled={reportLoading || categoryLoading} onClick={retryCashFlow}><RefreshCw size={15} /> Retry cash flow</button></div>}
    {categoryError && <div role="alert" className="flex flex-col justify-between gap-3 rounded-xl border border-warning/20 bg-warning/5 p-4 sm:flex-row sm:items-center"><span className="flex items-center gap-2 text-sm"><AlertTriangle size={17} />{categoryError}</span><button className="btn btn-sm" disabled={reportLoading || categoryLoading} onClick={retryCategories}><RefreshCw size={15} /> Retry categories</button></div>}

    <section className="trac-panel min-w-0 p-4 sm:p-5">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start"><div><div className="flex items-center gap-2"><BarChart3 size={17} className="text-primary" /><h2 className="font-semibold">Monthly cash flow</h2></div><p className="mt-1 text-xs text-base-content/45">Monthly income and expenses, with net savings shown as a line.</p></div><Link to="/transactions" className="btn btn-ghost btn-sm self-start text-base-content/55">View transactions <ArrowRight size={14} /></Link></div>
      <div className="mt-4 h-72 sm:h-80" role="img" aria-label={`Monthly income, expenses, and net savings chart for ${year}`}>
        {reportLoading ? <div className="skeleton h-full w-full rounded-xl" /> : !report ? <div className="grid h-full place-items-center text-sm text-base-content/45">{reportError || 'Report unavailable.'}</div> : report.months?.some((month) => month.income || month.expenses) ? <ResponsiveContainer width="100%" height="100%"><ComposedChart data={report.months} margin={{ top: 8, right: 6, left: -18, bottom: 0 }}><CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 4" vertical={false} /><XAxis dataKey="month" tick={{ fill: 'var(--chart-label)', fontSize: 11 }} axisLine={false} tickLine={false} interval="preserveStartEnd" /><YAxis tick={{ fill: 'var(--chart-label)', fontSize: 10 }} tickFormatter={moneyAxis} axisLine={false} tickLine={false} /><Tooltip formatter={(value, name) => [formatCurrency(value, currency), name]} contentStyle={chartTooltipStyle} /><Legend wrapperStyle={{ fontSize: 11, color: 'var(--chart-label)' }} /><Bar dataKey="income" name="Income" fill="var(--chart-income)" radius={[4, 4, 0, 0]} maxBarSize={18} /><Bar dataKey="expenses" name="Expenses" fill="var(--chart-expense)" radius={[4, 4, 0, 0]} maxBarSize={18} /><Line dataKey="netSavings" name="Net savings" stroke="var(--chart-net)" strokeWidth={2} dot={false} activeDot={{ r: 4 }} /></ComposedChart></ResponsiveContainer> : <div className="grid h-full place-items-center text-center text-sm text-base-content/50">No income or expense records for {year} in {currency}.</div>}
      </div>
    </section>

    <section className="trac-panel min-w-0 p-4 sm:p-5">
      <div><h2 className="font-semibold">Spending by category</h2><p className="mt-1 text-xs text-base-content/45">Expense totals for {year} · {currency}</p></div>
      <div className="mt-4 grid gap-4 md:grid-cols-2 md:items-center">
        <div className="relative mx-auto h-72 w-full max-w-[360px]" role="img" aria-label={`Expense categories for ${year}, total ${formatCurrency(categoryTotal, currency)}`}>
          {categoryLoading ? <div className="grid h-full place-items-center"><div className="skeleton h-48 w-48 rounded-full" /></div> : !categoryReport ? <div className="grid h-full place-items-center text-sm text-base-content/45">{categoryError || 'Category report unavailable.'}</div> : categoryTotal > 0 ? <><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={categories} dataKey="amount" nameKey="category" innerRadius={70} outerRadius={105} paddingAngle={2} stroke="none">{categories.map((item, index) => <Cell key={`${item.category}-${index}`} fill={COLORS[index % COLORS.length]} />)}</Pie><Tooltip formatter={(value, name) => [formatCurrency(value, currency), name]} contentStyle={chartTooltipStyle} /></PieChart></ResponsiveContainer><div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"><span className="text-xs text-base-content/45">Total expenses</span><strong className="mt-1 max-w-[170px] truncate text-lg font-semibold tabular-nums">{formatCurrency(categoryTotal, currency)}</strong></div></> : <div className="grid h-full place-items-center text-center text-sm text-base-content/50">No expense spending recorded for {year} in {currency}.</div>}
        </div>
        <div><div className="mb-1 flex justify-between px-1 text-[10px] uppercase tracking-wide text-base-content/35"><span>Category</span><span>Amount · share · change vs {year - 1}</span></div><ul className="max-h-72 divide-y divide-base-300 overflow-y-auto">{categoryLoading ? Array.from({ length: 5 }, (_, index) => <li key={index} className="skeleton my-2 h-9 w-full" />) : !categoryReport ? <li className="py-4 text-sm text-base-content/55">{categoryError || 'Category report unavailable.'}</li> : categories.map((item, index) => {
          const changeText = item.changePercent === null ? item.amount > 0 ? 'New' : '—' : `${item.changeAmount > 0 ? '+' : ''}${Number(item.changePercent).toFixed(1)}%`;
          const changeTone = item.changeAmount > 0 ? 'text-error' : item.changeAmount < 0 ? 'text-success' : 'text-base-content/40';
          return <li key={`${item.category}-${index}`} className="flex items-center justify-between gap-3 py-3"><span className="flex min-w-0 items-center gap-2"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: COLORS[index % COLORS.length] }} /><span className="truncate text-sm text-base-content/75">{item.category}</span></span><span className="grid shrink-0 grid-cols-3 gap-3 text-right"><span className="text-sm font-medium tabular-nums">{formatCurrency(item.amount, currency)}</span><span className="text-xs tabular-nums text-base-content/45">{Number(item.sharePercent).toFixed(1)}%</span><span className={`text-xs tabular-nums ${changeTone}`}>{changeText}</span></span></li>;
        })}</ul></div>
      </div>
    </section>
    <p className="text-xs text-base-content/45">Reports include transactions in your selected currency only; they do not convert amounts in other currencies.</p>
  </main>;
}
