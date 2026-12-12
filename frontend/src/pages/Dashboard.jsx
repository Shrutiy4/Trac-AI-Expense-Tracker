import { getAccessToken } from '../lib/authToken';
import React, { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis
} from 'recharts'
import { ArrowDownLeft, ArrowRight, ArrowUpRight, BrainCircuit, CalendarDays, Plus } from 'lucide-react'
import api from '../lib/axios'
import { toast } from 'react-hot-toast'
import { formatCurrency } from '../utils/formatCurrency.js'
import { formatInPreferredTimeZone, getCurrentCalendarYear } from '../utils/localDate.js'
import { useNativeDialog } from '../hooks/useNativeDialog.js'

const COLORS = Array.from({ length: 8 }, (_, index) => `var(--chart-category-${index + 1})`)
const chartTooltipStyle = { background: 'var(--chart-tooltip-bg)', border: '1px solid var(--chart-tooltip-border)', borderRadius: 12, color: 'var(--chart-tooltip-text)' }

const sourceName = (source) => ({ MANUAL: 'Manual', CSV: 'CSV import', RECEIPT: 'Receipt OCR', ACCOUNT_AGGREGATOR: 'Account Aggregator', SMS: 'SMS import' })[source] || 'Legacy source'
const dateTime = (value) => {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value || '') : formatInPreferredTimeZone(date, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
}
const greeting = () => {
  const hour = new Date().getHours()
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
}
const accountName = () => {
  try { return JSON.parse(localStorage.getItem('user') || '{}').username || 'there' }
  catch { return 'there' }
}

const Dashboard = () => {
  const navigate = useNavigate()
  const [monthlyBudget, setMonthlyBudget] = useState(null)
  const [weeklyBudget, setWeeklyBudget] = useState(null)
  const [monthlyBudgetCurrency, setMonthlyBudgetCurrency] = useState(null)
  const [weeklyBudgetCurrency, setWeeklyBudgetCurrency] = useState(null)
  const [showModal, setShowModal] = useState(null)
  const budgetDialog = useNativeDialog(Boolean(showModal), () => setShowModal(null))
  const [inputValue, setInputValue] = useState('')
  const [todaySpent, setTodaySpent] = useState(0)
  const [thisMonthSpent, setThisMonthSpent] = useState(0)
  const [thisMonthIncome, setThisMonthIncome] = useState(0)
  const [netSavings, setNetSavings] = useState(0)
  const [savingsRate, setSavingsRate] = useState(null)
  const [goalProgress, setGoalProgress] = useState([])
  const [thisWeekSpent, setThisWeekSpent] = useState(0)
  const [recentTransactions, setRecentTransactions] = useState([])
  const [topMerchants, setTopMerchants] = useState([])
  const [pieData, setPieData] = useState([])
  const [categoryTotal, setCategoryTotal] = useState(0)
  const [budgetStatus, setBudgetStatus] = useState({ weekly: null, monthly: null })
  const [needsReviewCount, setNeedsReviewCount] = useState(0)
  const [cashFlow, setCashFlow] = useState(null)
  const [categoryError, setCategoryError] = useState('')
  const [cashFlowError, setCashFlowError] = useState('')
  const [budgetError, setBudgetError] = useState('')
  const [currency, setCurrency] = useState(localStorage.getItem("currency") || "INR")
  const [loading, setLoading] = useState(true)
  const [dashboardError, setDashboardError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const token = getAccessToken()
    if (!token) return navigate('/login')

    const controller = new AbortController()
    const fetchData = async () => {
      setLoading(true)
      setDashboardError('')
      setCategoryError('')
      setCashFlowError('')
      setBudgetError('')
      try {
        const requestConfig = { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal }
        const year = getCurrentCalendarYear()
        const [summaryResult, pieResult, budgetResult, cashFlowResult] = await Promise.allSettled([
          api.get('/dashboard/summary', requestConfig),
          api.get('/dashboard/category-breakdown', requestConfig),
          api.get('/user/budget', requestConfig),
          api.get('/analytics/annual-cash-flow', { ...requestConfig, params: { year } })
        ])
        if (summaryResult.status === 'rejected') throw summaryResult.reason
        const summaryRes = summaryResult.value
        setTodaySpent(summaryRes.data.today)
        if (summaryRes.data.currency) setCurrency(summaryRes.data.currency)
        setThisWeekSpent(summaryRes.data.thisWeek)
        setThisMonthSpent(summaryRes.data.thisMonth)
        setThisMonthIncome(summaryRes.data.thisMonthIncome || 0)
        setNetSavings(summaryRes.data.netSavings || 0)
        setSavingsRate(summaryRes.data.savingsRate ?? null)
        setGoalProgress(summaryRes.data.goalProgress || [])
        setRecentTransactions(summaryRes.data.recentTransactions || (summaryRes.data.recent || []).map((expense) => ({ ...expense, kind: 'expense' })))
        setTopMerchants(summaryRes.data.topMerchants || [])
        setBudgetStatus(summaryRes.data.budgetStatus || { weekly: null, monthly: null })
        setNeedsReviewCount(summaryRes.data.needsReviewCount || 0)
        if (pieResult.status === 'fulfilled') {
          setPieData(pieResult.value.data.categories || [])
          setCategoryTotal(pieResult.value.data.total || 0)
        } else {
          setPieData([])
          setCategoryTotal(0)
          setCategoryError('Category spending could not be loaded.')
        }
        if (cashFlowResult.status === 'fulfilled') setCashFlow(cashFlowResult.value.data)
        else { setCashFlow(null); setCashFlowError('Cash flow could not be loaded.') }
        if (budgetResult.status === 'fulfilled') {
          const budget = budgetResult.value.data
          setWeeklyBudget(budget.weeklyBudget)
          setMonthlyBudget(budget.monthlyBudget)
          setWeeklyBudgetCurrency(budget.weeklyBudgetCurrency || budget.preferredCurrency || summaryRes.data.currency)
          setMonthlyBudgetCurrency(budget.monthlyBudgetCurrency || budget.preferredCurrency || summaryRes.data.currency)
        } else {
          setBudgetError('Budget settings could not be loaded.')
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setDashboardError(err.response?.data?.message || err.response?.data?.error || 'Your dashboard could not be loaded. Check your connection and try again.')
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    fetchData()
    return () => controller.abort()
  }, [navigate, reloadKey])

  const saveBudget = async () => {
    const value = Number(inputValue)
    if (!inputValue.trim() || !Number.isFinite(value) || value < 0 || value > 1_000_000_000_000) return toast.error('Enter a budget from 0 to 1,000,000,000,000.')

    const field = showModal === 'monthly' ? 'monthlyBudget' : 'weeklyBudget'

    try {
      const res = await api.put('/user/budget', {
        [field]: value
      }, {
        headers: { Authorization: `Bearer ${getAccessToken()}` }
      })

      if (field === 'monthlyBudget') setMonthlyBudget(res.data.monthlyBudget)
      else setWeeklyBudget(res.data.weeklyBudget)
      if (res.data.weeklyBudgetCurrency !== undefined) setWeeklyBudgetCurrency(res.data.weeklyBudgetCurrency)
      if (res.data.monthlyBudgetCurrency !== undefined) setMonthlyBudgetCurrency(res.data.monthlyBudgetCurrency)

      setShowModal(null)
      setInputValue('')
      setReloadKey((key) => key + 1)
      toast.success(`${showModal === 'monthly' ? 'Monthly' : 'Weekly'} budget saved!`)
    } catch {
      toast.error('Failed to save budget')
    }
  }

  const handleRemove = async (field) => {
    try {
      await api.put('/user/budget', {
        [field]: null
      }, {
        headers: { Authorization: `Bearer ${getAccessToken()}` }
      })
      if (field === 'monthlyBudget') { setMonthlyBudget(null); setMonthlyBudgetCurrency(null) }
      else { setWeeklyBudget(null); setWeeklyBudgetCurrency(null) }
      setReloadKey((key) => key + 1)
      toast.success(`${field === 'monthlyBudget' ? 'Monthly' : 'Weekly'} budget removed!`)
    } catch {
      toast.error('Failed to remove budget')
    }
  }

  const monthlyStatus = budgetStatus.monthly
  const weeklyStatus = budgetStatus.weekly
  const openBudget = (period) => {
    const amount = period === 'monthly' ? monthlyBudget : weeklyBudget
    const savedCurrency = period === 'monthly' ? monthlyBudgetCurrency : weeklyBudgetCurrency
    setInputValue(savedCurrency && savedCurrency !== currency ? '' : String(amount ?? ''))
    setShowModal(period)
  }

  if (dashboardError && !loading) {
    return (
      <main className="mx-auto grid min-h-[60vh] max-w-3xl place-items-center p-4">
        <section role="alert" className="alert alert-error items-start rounded-2xl shadow-sm">
          <div className="flex-1"><h1 className="font-bold">Dashboard unavailable</h1><p>{dashboardError}</p></div>
          <button className="btn btn-sm" onClick={() => setReloadKey((key) => key + 1)}>Retry</button>
        </section>
      </main>
    )
  }

  return (
    <div className="mx-auto min-h-full max-w-7xl space-y-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div><p className="trac-eyebrow">{greeting()}, {accountName()}</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Your financial overview</h1><p className="mt-2 text-sm text-base-content/55">A clear view of what came in, what went out, and what you’re working toward.</p><p className="mt-1 text-xs text-base-content/40">Figures use transactions you’ve recorded; they are not live account balances.</p></div>
        <div className="flex flex-wrap gap-2"><Link to="/transactions?create=expense" className="btn btn-primary"><Plus size={17} /> Add expense</Link><Link to="/transactions?create=income" className="btn btn-outline border-base-300 bg-base-100"><ArrowDownLeft size={16} /> Add income</Link></div>
      </header>

      <section aria-label="Monthly financial summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { title: 'Income this month', amount: formatCurrency(thisMonthIncome, currency), color: 'text-success' },
          { title: 'Expenses this month', amount: formatCurrency(thisMonthSpent, currency), color: 'text-base-content' },
          { title: 'Net savings', amount: formatCurrency(netSavings, currency), color: netSavings >= 0 ? 'text-success' : 'text-error' },
          { title: 'Savings rate', amount: savingsRate === null ? 'Not available' : `${savingsRate.toFixed(1)}%`, color: 'text-primary' },
        ].map(({ title, amount, color }) => <article key={title} className="trac-panel min-w-0 p-4 sm:p-5">
          <p className="text-sm text-base-content/55">{title}</p>
          {loading ? <div className="skeleton mt-3 h-8 w-3/4" /> : <p className={`mt-3 truncate text-2xl font-semibold tabular-nums ${color}`}>{amount}</p>}
          <p className="mt-2 text-xs text-base-content/40">Recorded in {currency}</p>
        </article>)}
      </section>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-base-300 bg-base-100 px-4 py-3 text-sm">
        <span className="flex items-center gap-2 text-base-content/55"><CalendarDays size={15} /> Today <strong className="font-medium text-base-content">{loading ? '—' : formatCurrency(todaySpent, currency)}</strong></span>
        <span className="hidden h-4 w-px bg-base-300 sm:block" />
        <span className="text-base-content/55">This week <strong className="ml-1 font-medium text-base-content">{loading ? '—' : formatCurrency(thisWeekSpent, currency)}</strong></span>
        <span className="ml-auto text-xs text-base-content/40">Totals reflect recorded transactions.</span>
      </div>

      {!loading && needsReviewCount > 0 && <Link to="/transactions?review=true" className="flex items-center justify-between gap-4 rounded-xl border border-warning/25 bg-warning/[0.06] px-4 py-3 text-sm transition-colors hover:bg-warning/[0.1]"><span><strong className="font-semibold">{needsReviewCount} transaction{needsReviewCount === 1 ? '' : 's'} need review</strong><span className="ml-2 text-base-content/55">Possible duplicates or imported records awaiting confirmation.</span></span><span className="btn btn-sm btn-ghost text-warning">Review now <ArrowRight size={14} /></span></Link>}

      <section className="trac-panel p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between"><h2 className="font-semibold">Goal progress</h2><Link to="/goals" className="btn btn-ghost btn-sm text-base-content/55">View goals <ArrowRight size={14} /></Link></div>
          {loading ? <div className="skeleton h-16 w-full" /> : goalProgress.length ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{goalProgress.map((goal) => <div key={goal.id} className="rounded-2xl bg-base-200 p-4"><div className="flex justify-between gap-3"><span className="font-semibold">{goal.title}</span><span className="text-sm text-base-content/60">{goal.progressPercentage}%</span></div><progress className="progress progress-primary mt-2 w-full" value={goal.progressPercentage} max="100" /><p className="mt-2 text-xs text-base-content/60">{formatCurrency(goal.remainingAmount, goal.currency || currency)} remaining · {goal.requiredMonthlySaving === null ? 'Deadline passed' : `${formatCurrency(goal.requiredMonthlySaving, goal.currency || currency)}/month`}</p></div>)}</div> : <div className="py-4 text-sm text-base-content/60">No active goals yet. <Link to="/goals" className="link text-primary">Create one</Link></div>}
      </section>

      <section className="flex flex-col justify-between gap-4 rounded-2xl border border-primary/20 bg-primary/[0.04] p-5 sm:flex-row sm:items-center sm:p-6">
        <div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-primary/15 bg-primary/10 text-primary"><BrainCircuit size={19} /></span><div><p className="text-xs font-semibold uppercase tracking-[.14em] text-primary">Trac AI</p><h2 className="mt-1 font-semibold">Want to understand a spending pattern?</h2><p className="mt-1 text-sm text-base-content/55">Ask a question about your recorded spending, income, or goals.</p></div></div>
        <Link to="/insights" className="btn btn-primary btn-sm sm:btn-md">Ask Trac <ArrowRight size={15} /></Link>
      </section>

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
        <BudgetCard
          title="Weekly Budget"
          budget={weeklyBudget}
          spent={thisWeekSpent}
          status={weeklyStatus}
          error={budgetError}
          onRetry={() => setReloadKey((key) => key + 1)}
          onEdit={() => openBudget('weekly')}
          onRemove={() => handleRemove('weeklyBudget')}
          currency={currency}
          budgetCurrency={weeklyBudgetCurrency || currency}
        />

        <BudgetCard
          title="Monthly Budget"
          budget={monthlyBudget}
          spent={thisMonthSpent}
          status={monthlyStatus}
          error={budgetError}
          onRetry={() => setReloadKey((key) => key + 1)}
          onEdit={() => openBudget('monthly')}
          onRemove={() => handleRemove('monthlyBudget')}
          currency={currency}
          budgetCurrency={monthlyBudgetCurrency || currency}
        />
      </div>

      <section className="grid gap-4 lg:grid-cols-2">
        <article className="trac-panel min-w-0 p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3"><div><h2 className="font-semibold">Spending by category</h2><p className="mt-1 text-xs text-base-content/45">This month · {currency}</p></div><Link to="/analytics" className="btn btn-ghost btn-sm text-base-content/55">Analytics <ArrowRight size={14} /></Link></div>
          {loading ? <div className="mt-4 grid h-56 place-items-center"><div className="skeleton h-40 w-40 rounded-full" /></div> : categoryError ? <div className="grid min-h-56 place-items-center text-center"><div><p role="alert" className="text-sm text-error">{categoryError}</p><button className="btn btn-ghost btn-sm mt-2" onClick={() => setReloadKey((key) => key + 1)}>Retry dashboard</button></div></div> : pieData.length ? <div className="mt-3 grid items-center gap-3 sm:grid-cols-[minmax(180px,1fr)_minmax(140px,0.9fr)]">
            <div className="relative mx-auto h-56 w-full max-w-[260px]" role="img" aria-label={`Spending by category, total ${formatCurrency(categoryTotal, currency)}`}>
              <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={pieData} dataKey="value" nameKey="name" innerRadius={62} outerRadius={88} paddingAngle={2} stroke="none">{pieData.map((entry, index) => <Cell key={`${entry.name}-${index}`} fill={COLORS[index % COLORS.length]} />)}</Pie><Tooltip formatter={(value, name) => [formatCurrency(value, currency), name]} contentStyle={chartTooltipStyle} /></PieChart></ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"><span className="text-[11px] text-base-content/45">Total spent</span><strong className="mt-1 max-w-[130px] truncate text-base font-semibold tabular-nums">{formatCurrency(categoryTotal, currency)}</strong></div>
            </div>
            <ul className="max-h-56 space-y-2 overflow-y-auto pr-1">{pieData.map((entry, index) => <li key={`${entry.name}-${index}`} className="flex items-center justify-between gap-3 text-xs"><span className="flex min-w-0 items-center gap-2"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: COLORS[index % COLORS.length] }} /><span className="truncate text-base-content/70">{entry.name || 'Uncategorized'}</span></span><span className="shrink-0 tabular-nums text-base-content/60">{entry.sharePercent}%</span></li>)}</ul>
          </div> : <div className="grid min-h-56 place-items-center text-center"><div><p className="text-sm text-base-content/55">No spending has been recorded this month.</p><Link to="/transactions?create=expense" className="btn btn-primary btn-sm mt-3">Add an expense</Link></div></div>}
        </article>

        <article className="trac-panel min-w-0 p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3"><div><h2 className="font-semibold">Cash flow</h2><p className="mt-1 text-xs text-base-content/45">Monthly income and expenses · {cashFlow?.year || getCurrentCalendarYear()}</p></div><Link to="/analytics" className="btn btn-ghost btn-sm text-base-content/55">Full report <ArrowRight size={14} /></Link></div>
          <div className="mt-4 h-56" aria-label="Current year monthly income and expense chart">
            {loading ? <div className="skeleton h-full w-full rounded-xl" /> : cashFlowError ? <div className="grid h-full place-items-center text-center"><div><p role="alert" className="text-sm text-error">{cashFlowError}</p><button className="btn btn-ghost btn-sm mt-2" onClick={() => setReloadKey((key) => key + 1)}>Retry dashboard</button></div></div> : cashFlow?.months?.some((month) => month.income || month.expenses) ? <ResponsiveContainer width="100%" height="100%"><BarChart data={cashFlow.months} margin={{ top: 8, right: 4, left: -22, bottom: 0 }}><CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 4" vertical={false} /><XAxis dataKey="month" tick={{ fill: 'var(--chart-label)', fontSize: 11 }} axisLine={false} tickLine={false} /><YAxis tick={{ fill: 'var(--chart-label)', fontSize: 10 }} tickFormatter={(value) => new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 0 }).format(value)} axisLine={false} tickLine={false} /><Tooltip formatter={(value, name) => [formatCurrency(value, currency), name]} contentStyle={chartTooltipStyle} /><Legend wrapperStyle={{ fontSize: 11, color: 'var(--chart-label)' }} /><Bar dataKey="income" name="Income" fill="var(--chart-income)" radius={[4, 4, 0, 0]} maxBarSize={18} /><Bar dataKey="expenses" name="Expenses" fill="var(--chart-expense)" radius={[4, 4, 0, 0]} maxBarSize={18} /></BarChart></ResponsiveContainer> : <div className="grid h-full place-items-center text-sm text-base-content/55">Income and expense trends will appear when you have records.</div>}
          </div>
        </article>
      </section>

      <section className="trac-panel overflow-hidden">
        <div className="flex items-center justify-between border-b border-base-300 px-4 py-4 sm:px-5"><div><h2 className="font-semibold">Recent transactions</h2><p className="mt-1 text-xs text-base-content/45">Latest recorded activity across income and expenses.</p></div><Link to="/transactions" className="btn btn-ghost btn-sm text-base-content/55">All activity <ArrowRight size={14} /></Link></div>
        {loading ? <ul className="space-y-3 p-4 sm:p-5" aria-label="Loading recent transactions">{Array.from({ length: 4 }, (_, index) => <li key={index} className="skeleton h-12 rounded-xl" />)}</ul> : recentTransactions.length ? <ul className="divide-y divide-base-300/70">{recentTransactions.map((item) => {
          const income = item.kind === 'income'
          return <li key={`${item.kind}:${item.id}`}><Link to={income ? `/income?record=${encodeURIComponent(item.id)}` : `/expenses/${item.id}`} className="flex min-h-[68px] items-center gap-3 px-4 py-3 transition-colors hover:bg-base-200/70 sm:px-5">
            <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-base-300 bg-base-200 ${income ? 'text-success' : 'text-base-content/55'}`}>{income ? <ArrowDownLeft size={17} /> : <ArrowUpRight size={17} />}</span>
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{item.merchant || item.title || (income ? 'Income' : 'Expense')}</span><span className="mt-1 block truncate text-xs text-base-content/45">{item.category || (income ? 'Income' : 'Uncategorized')}{income && item.incomeSource ? ` · ${item.incomeSource}` : ''} · {dateTime(item.date)} · {sourceName(item.ingestionSource)}</span></span>
            <span className={`shrink-0 text-right text-sm font-semibold tabular-nums ${income ? 'text-success' : 'text-base-content'}`}>{income ? '+' : '−'}{formatCurrency(item.amount, item.currency || currency)}</span>
          </Link></li>
        })}</ul> : <div className="grid min-h-40 place-items-center px-4 text-center"><div><p className="text-sm text-base-content/55">No transactions yet.</p><Link to="/transactions?create=expense" className="btn btn-primary btn-sm mt-3">Add your first expense</Link></div></div>}
      </section>

      <section className="trac-panel p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between"><div><h2 className="font-semibold">Top merchants this month</h2><p className="mt-1 text-xs text-base-content/45">Ranked by recorded expense total.</p></div><Link to="/transactions" className="btn btn-ghost btn-sm text-base-content/55">Transactions <ArrowRight size={14} /></Link></div>
          {loading ? <div className="skeleton h-24 w-full" /> : topMerchants.length ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">{topMerchants.map((item) => <div key={item.key} className="rounded-xl border border-base-300 bg-base-200/70 p-4"><p className="truncate text-sm font-medium" title={item.merchant}>{item.merchant}</p><p className="mt-2 text-lg font-semibold tabular-nums">{formatCurrency(item.total, currency)}</p><p className="text-xs text-base-content/45">{item.transactions} transaction{item.transactions === 1 ? '' : 's'}</p></div>)}</div> : <p className="py-4 text-sm text-base-content/60">Merchant totals appear when expenses include recognizable merchant names.</p>}
      </section>

      {showModal && (
        <dialog {...budgetDialog} className="modal modal-open" aria-modal="true" aria-labelledby="budget-dialog-title">
          <form className="modal-box" onSubmit={(event) => { event.preventDefault(); saveBudget(); }}>
            <h3 id="budget-dialog-title" className="font-bold text-lg">Set {showModal === 'weekly' ? 'Weekly' : 'Monthly'} Budget</h3>
            {((showModal === 'weekly' ? weeklyBudgetCurrency : monthlyBudgetCurrency) && (showModal === 'weekly' ? weeklyBudgetCurrency : monthlyBudgetCurrency) !== currency) && <p className="mt-2 text-sm text-warning">The existing amount is in {showModal === 'weekly' ? weeklyBudgetCurrency : monthlyBudgetCurrency}. Enter a new amount in {currency}; no exchange conversion will be applied.</p>}
            <input
              type="number"
              className="input input-bordered w-full mt-4"
              min="0"
              max="1000000000000"
              step="0.01"
              required
              placeholder={`Enter ${showModal} budget in ${currency}`}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
            />
            <p className="mt-2 text-xs text-base-content/60">This budget will use your preferred currency ({currency}). Existing budgets keep their saved currency.</p>
            <div className="modal-action">
              <button type="submit" className="btn btn-primary">Save</button>
              <button type="button" className="btn" onClick={() => setShowModal(null)}>Cancel</button>
            </div>
          </form>
        </dialog>
      )}
    </div>
  )
}

const BudgetCard = ({ title, budget, spent, status, error, onRetry, onEdit, onRemove, currency, budgetCurrency }) => (
  <div className="trac-panel flex h-full flex-col p-4">
      <div>
        <h2 className="mb-2 text-sm font-semibold text-base-content/75">{title}</h2>
        {error ? <div className="alert alert-warning mt-2 py-2 text-sm"><span>{error}</span><button className="btn btn-xs" onClick={onRetry}>Retry</button></div> : budget !== null && budget !== undefined ? (
          <>
            {status === 'currency-mismatch' ? <div role="status" className="alert alert-warning mt-2 py-2 text-sm"><span>Your budget is in {budgetCurrency}; this dashboard reports spending in {currency}. Edit the budget to compare in {currency}.</span></div> : <>
              <p>You've spent <span className="font-semibold">{formatCurrency(spent, currency)}</span> out of <span className="font-semibold">{formatCurrency(budget, budgetCurrency || currency)}</span></p>
              <progress className={`progress w-full mt-1 ${status === 'over' ? 'progress-error' : status === 'warning' ? 'progress-warning' : 'progress-success'}`} value={spent} max={budget || 1} />
            </>}
            {status === 'warning' && (
              <p className="mt-1 text-warning text-sm">You’re approaching this budget limit.</p>
            )}
            {status === 'over' && (
              <p className="mt-1 text-error text-sm">This budget limit has been exceeded.</p>
            )}
          </>
        ) : (
          <p className="text-base-content/80">No budget set.</p>
        )}
      </div>

      <div className="mt-auto flex flex-wrap justify-end gap-2 pt-4">
        <button className="btn btn-sm btn-outline btn-accent" onClick={onEdit}>
          {budget !== null && budget !== undefined ? 'Edit Budget' : 'Set Budget'}
        </button>
        {budget !== null && budget !== undefined && (
          <button className="btn btn-sm btn-outline btn-error" onClick={onRemove}>
            Remove
          </button>
        )}
      </div>
  </div>
)

export default Dashboard
