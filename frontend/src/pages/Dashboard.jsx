import { getAccessToken } from '../lib/authToken';
import React, { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  PieChart, Pie, Cell, Tooltip, ResponsiveContainer
} from 'recharts'
import api from '../lib/axios'
import { toast } from 'react-hot-toast'
import { formatCurrency } from '../utils/formatCurrency.js'

const COLORS = [
  '#4E79A7', '#F28E2B', '#76B7B2', '#E15759',
  '#59A14F', '#EDC949', '#AF7AA1', '#FF9DA7'
]

const Dashboard = () => {
  const navigate = useNavigate()
  const [monthlyBudget, setMonthlyBudget] = useState(null)
  const [weeklyBudget, setWeeklyBudget] = useState(null)
  const [monthlyBudgetCurrency, setMonthlyBudgetCurrency] = useState(null)
  const [weeklyBudgetCurrency, setWeeklyBudgetCurrency] = useState(null)
  const [showModal, setShowModal] = useState(null)
  const [inputValue, setInputValue] = useState('')
  const [todaySpent, setTodaySpent] = useState(0)
  const [thisMonthSpent, setThisMonthSpent] = useState(0)
  const [thisMonthIncome, setThisMonthIncome] = useState(0)
  const [netSavings, setNetSavings] = useState(0)
  const [savingsRate, setSavingsRate] = useState(null)
  const [goalProgress, setGoalProgress] = useState([])
  const [thisWeekSpent, setThisWeekSpent] = useState(0)
  const [recentExpenses, setRecentExpenses] = useState([])
  const [topMerchants, setTopMerchants] = useState([])
  const [pieData, setPieData] = useState([])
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
      try {
        const requestConfig = { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal }
        const [summaryRes, pieRes, budgetRes] = await Promise.all([
          api.get('/dashboard/summary', requestConfig),
          api.get('/dashboard/category-breakdown', requestConfig),
          api.get('/user/budget', requestConfig)
        ])
        setTodaySpent(summaryRes.data.today)
        if (summaryRes.data.currency) setCurrency(summaryRes.data.currency)
        setThisWeekSpent(summaryRes.data.thisWeek)
        setThisMonthSpent(summaryRes.data.thisMonth)
        setThisMonthIncome(summaryRes.data.thisMonthIncome || 0)
        setNetSavings(summaryRes.data.netSavings || 0)
        setSavingsRate(summaryRes.data.savingsRate ?? null)
        setGoalProgress(summaryRes.data.goalProgress || [])
        setRecentExpenses(summaryRes.data.recent)
        setTopMerchants(summaryRes.data.topMerchants || [])
        setPieData(pieRes.data)
        setWeeklyBudget(budgetRes.data.weeklyBudget)
        setMonthlyBudget(budgetRes.data.monthlyBudget)
        setWeeklyBudgetCurrency(budgetRes.data.weeklyBudgetCurrency || budgetRes.data.preferredCurrency || summaryRes.data.currency)
        setMonthlyBudgetCurrency(budgetRes.data.monthlyBudgetCurrency || budgetRes.data.preferredCurrency || summaryRes.data.currency)
      } catch (err) {
        if (!controller.signal.aborted) {
          console.error('Error loading dashboard:', err)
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
    const value = parseFloat(inputValue)
    if (isNaN(value)) return toast.error('Please enter a valid number')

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
      toast.success(`${showModal === 'monthly' ? 'Monthly' : 'Weekly'} budget saved!`)
    } catch (err) {
      console.error('Failed to save budget:', err)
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
      toast.success(`${field === 'monthlyBudget' ? 'Monthly' : 'Weekly'} budget removed!`)
    } catch (err) {
      console.error('Failed to remove budget:', err)
      toast.error('Failed to remove budget')
    }
  }

  const getBudgetStatus = (spent, budget, budgetCurrency) => {
    if (budget === null || budget === undefined) return null
    if (budgetCurrency && budgetCurrency !== currency) return 'currency-mismatch'
    if (budget === 0) return spent > 0 ? 'over' : 'ok'
    const percent = (spent / budget) * 100
    if (percent >= 100) return 'over'
    if (percent >= 80) return 'warning'
    return 'ok'
  }

  const monthlyStatus = getBudgetStatus(thisMonthSpent, monthlyBudget, monthlyBudgetCurrency)
  const weeklyStatus = getBudgetStatus(thisWeekSpent, weeklyBudget, weeklyBudgetCurrency)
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
    <div className="min-h-full bg-base-200 p-4">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-primary">DASHBOARD</h1>
        <Link to="/add-expense" className="btn lg:btn-wide btn-primary">
          <span className="text-md lg:text-lg font-bold">+ Add Expense</span>
        </Link>
      </div>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        {loading ? (
          Array(4).fill(0).map((_, idx) => (
            <div key={idx} className="card bg-base-100 shadow-sm p-4">
              <div className="space-y-2">
                <div className="skeleton h-4 w-1/3"></div>
                <div className="skeleton h-6 w-1/2"></div>
              </div>
            </div>
          ))
        ) : ([
          { title: 'Today', amount: formatCurrency(todaySpent, currency), color: 'text-warning' },
          { title: 'This Week', amount: formatCurrency(thisWeekSpent, currency), color: 'text-accent' },
          { title: 'Month Income', amount: formatCurrency(thisMonthIncome, currency), color: 'text-success' },
          { title: 'Month Expenses', amount: formatCurrency(thisMonthSpent, currency), color: 'text-primary' },
          { title: 'Net Savings', amount: formatCurrency(netSavings, currency), color: netSavings >= 0 ? 'text-success' : 'text-error' },
          { title: 'Savings Rate', amount: savingsRate === null ? '—' : `${savingsRate.toFixed(2)}%`, color: 'text-secondary' },
        ].map((item, idx) => (
          <div key={idx} className="card bg-base-100 shadow-sm p-2">
            <div className="card-body p-4">
              <h2 className="text-md font-semibold">{item.title}</h2>
              <p className={`text-xl font-bold ${item.color}`}>{item.amount}</p>
            </div>
          </div>
        )))}
      </div>

      <section className="mt-6 card bg-base-100 shadow-sm">
        <div className="card-body">
          <div className="flex items-center justify-between"><h2 className="card-title">Goal progress</h2><Link to="/goals" className="link link-hover text-sm text-primary">View goals →</Link></div>
          {loading ? <div className="skeleton h-16 w-full" /> : goalProgress.length ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{goalProgress.map((goal) => <div key={goal.id} className="rounded-2xl bg-base-200 p-4"><div className="flex justify-between gap-3"><span className="font-semibold">{goal.title}</span><span className="text-sm text-base-content/60">{goal.progressPercentage}%</span></div><progress className="progress progress-primary mt-2 w-full" value={goal.progressPercentage} max="100" /><p className="mt-2 text-xs text-base-content/60">{formatCurrency(goal.remainingAmount, goal.currency || currency)} remaining · {formatCurrency(goal.requiredMonthlySaving || 0, goal.currency || currency)}/month</p></div>)}</div> : <div className="py-4 text-sm text-base-content/60">No active goals yet. <Link to="/goals" className="link text-primary">Create one</Link></div>}
        </div>
      </section>

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
        <BudgetCard
          title="Weekly Budget"
          budget={weeklyBudget}
          spent={thisWeekSpent}
          status={weeklyStatus}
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
          onEdit={() => openBudget('monthly')}
          onRemove={() => handleRemove('monthlyBudget')}
          currency={currency}
          budgetCurrency={monthlyBudgetCurrency || currency}
        />
      </div>

      <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="card bg-base-100 shadow-md">
          <div className="card-body">
            <div className="flex justify-between items-center mb-2">
              <h2 className="card-title text-accent">Categories this Month</h2>
              <Link to="/insights" className="link link-hover text-sm text-primary">Smart Insights→</Link>
            </div>
            <div className="h-[270px]">
              {loading ? (
                <div className="h-full flex items-center justify-center">
                  <div className="skeleton h-48 w-48 rounded-full"></div>
                </div>
              ) : pieData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={pieData} dataKey="value" nameKey="name" outerRadius={90} label>
                      {pieData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-center text-sm md:text-lg text-base-content/70">
                  No expense data available for this month.
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="card bg-base-100 shadow-md">
          <div className="card-body">
            <div className="flex justify-between items-center mb-2">
              <h2 className="card-title text-accent">Recent Expenses</h2>
              <Link to="/expenses" className="link link-hover text-sm text-primary">Expenses→</Link>
            </div>
            {loading ? (
              <ul className="space-y-2">
                {Array(4).fill(0).map((_, i) => (
                  <li key={i} className="skeleton h-10 rounded-md"></li>
                ))}
              </ul>
            ) : recentExpenses.length > 0 ? (
              <ul className="divide-y divide-accent">
                {recentExpenses.map(exp => (
                  <li key={exp.id}>
                    <Link
                      to={`/expenses/${exp.id}`}
                      className="py-2 flex justify-between items-center hover:bg-base-300 px-4 rounded-lg transition-colors duration-150"
                    >
                      <div className="flex flex-col">
                        <p className="font-medium text-base-content">{exp.title}</p>
                        <p className="text-sm text-primary">{exp.date}</p>
                      </div>
                      <p className="text-right text-warning font-semibold min-w-fit">{formatCurrency(exp.amount, exp.currency || currency)}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="h-full flex items-center justify-center text-sm md:text-lg text-base-content/70">
                No recent expenses found.
              </div>
            )}
          </div>
        </div>
      </div>

      <section className="mt-6 card bg-base-100 shadow-sm">
        <div className="card-body">
          <div className="flex items-center justify-between"><h2 className="card-title">Top merchants this month</h2><Link to="/expenses" className="link text-sm text-primary">Review expenses →</Link></div>
          {loading ? <div className="skeleton h-24 w-full" /> : topMerchants.length ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">{topMerchants.map((item) => <div key={item.key} className="rounded-2xl bg-base-200 p-4"><p className="truncate font-semibold" title={item.merchant}>{item.merchant}</p><p className="mt-2 text-lg font-bold text-primary">{formatCurrency(item.total, currency)}</p><p className="text-xs text-base-content/55">{item.transactions} transaction{item.transactions === 1 ? '' : 's'}</p></div>)}</div> : <p className="py-4 text-sm text-base-content/60">Merchant totals appear when expenses include recognizable merchant names.</p>}
        </div>
      </section>

      {showModal && (
        <div className="modal modal-open">
          <div className="modal-box">
            <h3 className="font-bold text-lg">Set {showModal === 'weekly' ? 'Weekly' : 'Monthly'} Budget</h3>
            {((showModal === 'weekly' ? weeklyBudgetCurrency : monthlyBudgetCurrency) && (showModal === 'weekly' ? weeklyBudgetCurrency : monthlyBudgetCurrency) !== currency) && <p className="mt-2 text-sm text-warning">The existing amount is in {showModal === 'weekly' ? weeklyBudgetCurrency : monthlyBudgetCurrency}. Enter a new amount in {currency}; no exchange conversion will be applied.</p>}
            <input
              type="number"
              className="input input-bordered w-full mt-4"
              min="0"
              step="0.01"
              placeholder={`Enter ${showModal} budget in ${currency}`}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
            />
            <p className="mt-2 text-xs text-base-content/60">This budget will use your preferred currency ({currency}). Existing budgets keep their saved currency.</p>
            <div className="modal-action">
              <button className="btn btn-primary" onClick={saveBudget}>Save</button>
              <button className="btn" onClick={() => setShowModal(null)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

const BudgetCard = ({ title, budget, spent, status, onEdit, onRemove, currency, budgetCurrency }) => (
  <div className="card bg-base-100 shadow-sm p-4 h-full">
    <div className="flex flex-col h-full">
      <div>
        <h2 className="text-lg font-semibold text-primary mb-2">{title}</h2>
        {budget !== null && budget !== undefined ? (
          <>
            {status === 'currency-mismatch' ? <div role="status" className="alert alert-warning mt-2 py-2 text-sm"><span>Your budget is in {budgetCurrency}; this dashboard reports spending in {currency}. Edit the budget to compare in {currency}.</span></div> : <>
              <p>You've spent <span className="font-semibold">{formatCurrency(spent, currency)}</span> out of <span className="font-semibold">{formatCurrency(budget, budgetCurrency || currency)}</span></p>
              <progress className={`progress w-full mt-1 ${status === 'over' ? 'progress-error' : status === 'warning' ? 'progress-warning' : 'progress-success'}`} value={spent} max={budget || 1} />
            </>}
            {status === 'warning' && (
              <p className="mt-1 text-warning text-sm">⚠️ You're nearing your budget!</p>
            )}
            {status === 'over' && (
              <p className="mt-1 text-error text-sm">😬💸 You've exceeded your budget!</p>
            )}
          </>
        ) : (
          <p className="text-base-content/80">No budget set.</p>
        )}
      </div>

      <div className="mt-auto flex gap-2 pt-2 self-end">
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
  </div>
)

export default Dashboard
