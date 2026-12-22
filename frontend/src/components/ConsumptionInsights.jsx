import { useCallback, useEffect, useState } from 'react';
import { Activity, AlertTriangle, RefreshCw, Repeat2, ShoppingBag, Store } from 'lucide-react';
import api from '../lib/axios';
import { formatCurrency } from '../utils/formatCurrency';

const PERIODS = [
  ['last_6_months', 'Last 6 complete months'],
  ['last_3_months', 'Last 3 complete months'],
  ['month_to_date', 'This month so far'],
];

function Metric({ label, value, detail }) {
  return <article className="trac-panel min-w-0 p-4 sm:p-5"><p className="text-sm text-base-content/55">{label}</p><p className="mt-2 truncate text-xl font-semibold tabular-nums">{value}</p><p className="mt-1 text-xs text-base-content/40">{detail}</p></article>;
}

export default function ConsumptionInsights() {
  const [period, setPeriod] = useState('last_6_months');
  const [thresholdInput, setThresholdInput] = useState('200');
  const [threshold, setThreshold] = useState('200');
  const [thresholdError, setThresholdError] = useState('');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const reload = useCallback(() => setReloadKey((value) => value + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api.get('/analytics/consumption', { params: { period, smallSpendThreshold: threshold }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setReport(data); })
      .catch((requestError) => {
        if (!controller.signal.aborted) {
          setReport(null);
          setError(requestError.response?.data?.message || 'Consumption insights could not be loaded. Please retry.');
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [period, threshold, reloadKey]);

  const currency = report?.period.currency || localStorage.getItem('currency') || 'INR';
  const applyThreshold = (event) => {
    event.preventDefault();
    if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(thresholdInput) || Number(thresholdInput) <= 0 || Number(thresholdInput) > 1_000_000) {
      setThresholdError('Enter an amount greater than zero, up to 1,000,000, with at most two decimal places.');
      return;
    }
    setThresholdError('');
    setThreshold(String(Number(thresholdInput)));
  };

  return <section className="space-y-4" aria-labelledby="consumption-title">
    <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
      <div><p className="trac-eyebrow">Recorded spending patterns</p><h2 id="consumption-title" className="mt-1 text-xl font-semibold">Consumption insights</h2><p className="mt-1 text-sm text-base-content/50">Deterministic summaries from your expenses. Patterns describe recorded history; they do not prove it is complete.</p></div>
      <label className="form-control w-full sm:w-56"><span className="label-text mb-1 text-xs text-base-content/50">Analysis period</span><select aria-label="Consumption analysis period" className="select select-bordered h-10 rounded-xl border-base-300 bg-base-100" value={period} onChange={(event) => setPeriod(event.target.value)}>{PERIODS.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
    </header>

    <form onSubmit={applyThreshold} className="flex flex-col gap-2 rounded-xl border border-base-300 bg-base-100/70 p-3 sm:flex-row sm:items-end sm:justify-between">
      <label className="form-control w-full sm:max-w-xs"><span className="label-text mb-1 text-xs text-base-content/55">Small purchase threshold · {currency}</span><input aria-label="Small purchase threshold" aria-invalid={Boolean(thresholdError)} className="input input-bordered h-10 rounded-xl border-base-300 bg-base-100" type="number" min="0.01" max="1000000" step="0.01" value={thresholdInput} onChange={(event) => { setThresholdInput(event.target.value); setThresholdError(''); }} />{thresholdError && <span className="mt-1 text-xs text-error" role="alert">{thresholdError}</span>}</label>
      <button className="btn btn-outline btn-sm" type="submit">Apply threshold</button>
    </form>

    {error && <div role="alert" className="flex flex-col justify-between gap-3 rounded-xl border border-error/20 bg-error/5 p-4 sm:flex-row sm:items-center"><span className="flex items-center gap-2 text-sm"><AlertTriangle size={16} />{error}</span><button className="btn btn-sm" onClick={reload} type="button"><RefreshCw size={14} /> Retry</button></div>}
    {loading && <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" role="status" aria-label="Loading consumption insights">{Array.from({ length: 4 }, (_, index) => <div key={index} className="skeleton h-28 rounded-2xl" />)}</div>}
    {!loading && report && <>
      <p className="text-xs text-base-content/45">{report.period.start} through {report.period.end} · Compared with {report.period.comparison.start} through {report.period.comparison.end} · {report.period.timeZone}</p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Small purchases" value={formatCurrency(report.smallSpending.totalAmount, currency)} detail={`${report.smallSpending.transactionCount} expenses ≤ ${formatCurrency(report.smallSpending.threshold, currency)} · avg ${formatCurrency(report.smallSpending.averageAmount, currency)}`} />
        <Metric label="Recorded expenses" value={report.totals.transactionCount.toLocaleString()} detail={`${report.frequency.changeCount >= 0 ? '+' : ''}${report.frequency.changeCount.toLocaleString()} vs equal comparison period`} />
        <Metric label="Spending change" value={report.totals.changePercent === null ? 'No prior baseline' : `${report.totals.changePercent > 0 ? '+' : ''}${report.totals.changePercent.toFixed(1)}%`} detail={`${formatCurrency(report.totals.changeAmount, currency)} · recorded expense totals`} />
        <Metric label="History coverage" value={`${report.coverage.requestedMonthsWithExpenses}/${report.coverage.requestedCalendarMonths} months`} detail={`Comparison: ${report.coverage.comparisonMonthsWithExpenses}/${report.coverage.comparisonCalendarMonths} months · completeness unknown`} />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <article className="trac-panel p-4 sm:p-5"><div className="flex items-center gap-2"><Activity size={17} className="text-primary" /><h3 className="font-semibold">Category changes</h3></div><p className="mt-1 text-xs text-base-content/45">Recorded totals compared with the previous equal-length period.</p>{report.categoryChanges.length ? <ul className="mt-3 divide-y divide-base-300">{report.categoryChanges.slice(0, 8).map((item) => <li className="flex items-center justify-between gap-3 py-2.5" key={item.category}><div className="min-w-0"><p className="truncate text-sm font-medium">{item.category}</p><p className="text-xs text-base-content/45">{item.transactionCount} transactions · prior {formatCurrency(item.comparisonAmount, currency)}</p></div><div className="shrink-0 text-right"><p className="text-sm font-medium tabular-nums">{formatCurrency(item.amount, currency)}</p><p className={`text-xs tabular-nums ${item.changeAmount > 0 ? 'text-warning' : 'text-success'}`}>{item.changePercent === null ? item.amount > 0 ? 'No prior spend' : '—' : `${item.changePercent > 0 ? '+' : ''}${item.changePercent.toFixed(1)}%`}</p></div></li>)}</ul> : <p className="py-6 text-sm text-base-content/50">No expenses recorded in this period.</p>}</article>

        <article className="trac-panel p-4 sm:p-5"><div className="flex items-center gap-2"><Store size={17} className="text-primary" /><h3 className="font-semibold">Top merchants</h3></div><p className="mt-1 text-xs text-base-content/45">Share of recorded spending in the selected period.</p>{report.topMerchants.length ? <ul className="mt-3 divide-y divide-base-300">{report.topMerchants.map((item) => <li className="flex items-center justify-between gap-3 py-2.5" key={`${item.normalizedMerchant}-${item.merchant}`}><div className="min-w-0"><p className="truncate text-sm font-medium">{item.merchant}</p><p className="text-xs text-base-content/45">{item.transactionCount} transactions · {item.sharePercent.toFixed(1)}% share</p></div><p className="shrink-0 text-sm font-medium tabular-nums">{formatCurrency(item.amount, currency)}</p></li>)}</ul> : <p className="py-6 text-sm text-base-content/50">No merchant spending recorded in this period.</p>}</article>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <article className="trac-panel p-4 sm:p-5"><div className="flex items-center gap-2"><Repeat2 size={17} className="text-primary" /><h3 className="font-semibold">Possible monthly payments</h3></div><p className="mt-1 text-xs text-base-content/45">Candidates require exactly one similar expense at the same merchant in each of three consecutive months.</p>{report.recurringCandidates.eligibility === 'INSUFFICIENT_WINDOW' ? <p className="mt-4 text-sm text-base-content/55">A month-to-date view is too short to identify recurring candidates. Choose a longer period.</p> : report.recurringCandidates.items.length ? <ul className="mt-3 divide-y divide-base-300">{report.recurringCandidates.items.map((item) => <li className="flex items-center justify-between gap-3 py-2.5" key={item.normalizedMerchant}><div className="min-w-0"><p className="truncate text-sm font-medium">{item.merchant}</p><p className="text-xs text-base-content/45">Observed {item.observedMonths.join(', ')} · candidate only</p></div><p className="shrink-0 text-sm font-medium tabular-nums">~{formatCurrency(item.averageMonthlyAmount, currency)}/month</p></li>)}</ul> : <p className="mt-4 text-sm text-base-content/55">No repeated monthly payment candidates met the rule in this period.</p>}</article>

        <article className="trac-panel p-4 sm:p-5"><div className="flex items-center gap-2"><ShoppingBag size={17} className="text-primary" /><h3 className="font-semibold">Spending frequency</h3></div><p className="mt-1 text-xs text-base-content/45">Counts of recorded expense transactions by calendar month. Zero means no matching records were found.</p><div className="mt-4 grid grid-cols-2 gap-3">{[[report.frequency.monthlyCounts, 'Selected period'], [report.frequency.comparisonMonthlyCounts, 'Comparison period']].map(([items, label]) => <div key={label}><p className="mb-2 text-xs text-base-content/45">{label}</p><ul className="space-y-1.5">{items.map((item) => <li key={item.month} className="flex justify-between gap-2 text-xs"><span className="text-base-content/65">{item.month}</span><span className="font-medium tabular-nums">{item.transactionCount}</span></li>)}</ul></div>)}</div></article>
      </div>
      <p className="text-xs text-base-content/40">These summaries use recorded expenses in {currency}; they do not prove all spending was recorded and do not convert other currencies. Calculation version {report.calculationVersion}.</p>
    </>}
  </section>;
}
