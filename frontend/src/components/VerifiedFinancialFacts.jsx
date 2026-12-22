import { formatCurrency } from '../utils/formatCurrency.js';
import { formatInPreferredTimeZone } from '../utils/localDate.js';

function SummaryCard({ period, data, currency }) {
  if (!data) return null;
  const metrics = [
    ['Income', data.income],
    ['Expenses', data.expenses],
    ['Net savings', data.netSavings],
    ['Savings rate', data.savingsRatePercent == null ? null : `${data.savingsRatePercent}%`],
  ];
  return <section className="rounded-xl border border-base-300 bg-base-100 p-4">
    <h3 className="font-semibold">{period}</h3>
    <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
      {metrics.map(([label, value]) => <div key={label}><dt className="text-xs text-base-content/60">{label}</dt><dd className="mt-1 font-semibold">{value === null ? '—' : typeof value === 'number' ? formatCurrency(value, currency) : value}</dd></div>)}
    </dl>
  </section>;
}

export default function VerifiedFinancialFacts({ facts = [], unverifiedAnswer = false }) {
  if (!facts.length) return null;
  return <section className="mt-5 space-y-3" aria-label="Backend verified financial figures">
    <h3 className="font-semibold text-base-content">Verified figures from your records</h3>
    {unverifiedAnswer && <div role="status" className="alert alert-warning"><span>The AI explanation included a number that could not be verified, so it was replaced. These figures come directly from backend calculations.</span></div>}
    {facts.map(({ name, result }, index) => {
      if (name === 'get_consumption_insights') return <section key={`${name}-${index}`} className="rounded-xl border border-base-300 bg-base-100 p-4">
        <h3 className="font-semibold">Consumption insights</h3>
        <p className="mt-1 text-xs text-base-content/60">{result.period.start} to {result.period.end} · {result.period.currency} · {result.period.timeZone}</p>
        <p className="text-xs text-base-content/60">Compared with {result.period.comparison.start} to {result.period.comparison.end}</p>
        <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
          <div><dt>Recorded spending</dt><dd className="font-semibold">{formatCurrency(result.totals.amount, result.period.currency)}</dd></div>
          <div><dt>Small purchases</dt><dd className="font-semibold">{formatCurrency(result.smallSpending.totalAmount, result.period.currency)}</dd><dd>{result.smallSpending.transactionCount} expenses at or below {formatCurrency(result.smallSpending.threshold, result.period.currency)}</dd></div>
          <div><dt>Expense count</dt><dd className="font-semibold">{result.frequency.transactionCount} · prior {result.frequency.comparisonTransactionCount}</dd></div>
          <div><dt>Observed months</dt><dd>{result.coverage.requestedMonthsWithExpenses} of {result.coverage.requestedCalendarMonths} · completeness unknown</dd></div>
        </dl>
        <ul className="mt-3 divide-y divide-base-200">{result.categoryChanges.slice(0, 8).map((item) => <li key={item.category} className="flex justify-between gap-2 py-2 text-sm"><span>{item.category}</span><span>{formatCurrency(item.amount, result.period.currency)} · {item.changePercent === null ? 'no prior spend' : `${item.changePercent}% change`}</span></li>)}</ul>
        <p className="mt-2 text-xs text-base-content/55">{result.recurringCandidates.items.length} possible recurring payments. Review in Analytics.</p>
      </section>;
      if (name === 'get_monthly_summary') return <div key={`${name}-${index}`} className="space-y-3">
        <SummaryCard period={`Current month · ${result.period?.currentMonth || ''}`} data={result.currentMonth} currency={result.currency} />
        <SummaryCard period={`Previous month · ${result.period?.previousMonth || ''}`} data={result.previousMonth} currency={result.currency} />
      </div>;
      if (name === 'get_category_spending') return <section key={`${name}-${index}`} className="rounded-xl border border-base-300 bg-base-100 p-4">
        <h3 className="font-semibold">Category spending · {result.period?.currentMonth || 'current month'}</h3>
        {result.categories?.length ? <ul className="mt-3 divide-y divide-base-200">{result.categories.map((item) => <li key={item.category} className="flex justify-between gap-3 py-2"><span className="truncate">{item.category}</span><span className="text-right"><strong>{formatCurrency(item.currentMonth, result.currency)}</strong><span className="ml-2 text-xs text-base-content/55">previous {formatCurrency(item.previousMonth, result.currency)}</span></span></li>)}</ul> : <p className="mt-2 text-sm text-base-content/60">No category totals are available for these months.</p>}
      </section>;
      if (name === 'get_top_expenses') return <section key={`${name}-${index}`} className="rounded-xl border border-base-300 bg-base-100 p-4">
        <h3 className="font-semibold">Largest expenses · {result.period || 'current month'}</h3>
        {result.expenses?.length ? <ul className="mt-3 divide-y divide-base-200">{result.expenses.map((expense, expenseIndex) => <li key={expense._id || `${expense.date}-${expenseIndex}`} className="flex items-center justify-between gap-4 py-2.5">
          <div className="min-w-0"><p className="truncate text-sm font-medium">{expense.merchant || expense.title || 'Expense'}</p><p className="mt-0.5 text-xs text-base-content/50">{expense.category || 'Uncategorized'} · {formatInPreferredTimeZone(expense.date, { day: 'numeric', month: 'short' })}</p></div>
          <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(expense.amount, result.currency)}</span>
        </li>)}</ul> : <p className="mt-2 text-sm text-base-content/60">No expenses are recorded for this month.</p>}
      </section>;
      if (name === 'get_goal_progress') return <section key={`${name}-${index}`} className="rounded-xl border border-base-300 bg-base-100 p-4">
        <h3 className="font-semibold">Goal facts</h3>
        {result.goals?.length ? <ul className="mt-3 space-y-3">{result.goals.map((goal, goalIndex) => {
          const scenario = goal.affordabilityScenario;
          return <li key={`${goal.title}-${goalIndex}`} className="rounded-lg bg-base-200 p-3">
            <div className="flex justify-between gap-3"><strong className="truncate">{goal.title}</strong><span>{goal.progressPercentage}%</span></div>
            <p className="mt-2 text-sm text-base-content/70">Saved {formatCurrency(goal.saved, goal.currency)} of {formatCurrency(goal.target, goal.currency)} · {formatCurrency(goal.remainingAmount, goal.currency)} remaining</p>
            {goal.deadlineDate && <p className="text-sm text-base-content/70">Deadline: {goal.deadlineDate}</p>}
            <p className="text-sm text-base-content/70">Required monthly saving: {goal.requiredMonthlySaving === null ? 'Deadline passed' : formatCurrency(goal.requiredMonthlySaving, goal.currency)}</p>
            {scenario && <div className="mt-3 border-t border-base-300 pt-3 text-sm">
              <p className="font-semibold">Historical pace scenario · {scenario.horizonMonths} months</p>
              {scenario.projectionAvailable
                ? <p className="mt-1 text-base-content/70">Assumed monthly contribution from recent average net savings: {formatCurrency(scenario.monthlyContributionAssumption, scenario.currency)}. {scenario.assessment === 'WITHIN_HISTORICAL_PACE' ? 'The target is within' : 'The target is above'} that historical pace. Projected balance: {formatCurrency(scenario.projectedBalance, scenario.currency)} · projected shortfall: {formatCurrency(scenario.projectedShortfall, scenario.currency)}.</p>
                : <p className="mt-1 text-base-content/70">Projection unavailable: {scenario.reason}</p>}
              <p className="mt-1 text-xs text-base-content/55">This is a scenario based on recorded history, not a guarantee or verified cash balance.</p>
            </div>}
          </li>;
        })}</ul> : <p className="mt-2 text-sm text-base-content/60">No active goals are available.</p>}
      </section>;
      return null;
    })}
  </section>;
}
