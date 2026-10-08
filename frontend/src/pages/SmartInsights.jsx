import { getAccessToken } from '../lib/authToken';
import React, { useEffect, useRef, useState } from 'react'
import PieChartComponent from '../components/charts/PieChartComponent'
import LineChartComponent from '../components/charts/LineChartComponent'
import BarChartComponent from '../components/charts/BarChartComponent'
import InsightsPanel from '../components/InsightsPanel'
import VerifiedFinancialFacts from '../components/VerifiedFinancialFacts'
import api from '../lib/axios'
import { useNavigate } from 'react-router-dom'

const SmartInsights = () => {
  const navigate = useNavigate()

  const tips = [
    "💡 Tip: Setting a weekly budget can help curb impulse purchases.",
    "💡 Tip: Group similar expenses to spot overspending patterns.",
    "💡 Tip: Avoid emotional purchases by waiting 24 hours before buying.",
    "💡 Tip: Log your cash expenses too — they add up silently.",
    "💡 Tip: Categorize expenses to improve your saving strategy.",
    "💡 Tip: Compare monthly trends to evaluate progress over time.",
  ];


  const [randomTip] = useState(() => {
    const index = Math.floor(Math.random() * tips.length);
    return tips[index];
  });


  const [pieData, setPieData] = useState([])
  const [lineData, setLineData] = useState([])
  const [barData, setBarData] = useState([])
  const [insights, setInsights] = useState('Loading AI suggestions...')
  const [verifiedFacts, setVerifiedFacts] = useState([])
  const [answerVerified, setAnswerVerified] = useState(null)
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const activeInsightsRequest = useRef(null);
  const [chartsLoading, setChartsLoading] = useState(true);
  const [chartsError, setChartsError] = useState('');

  const currentYear = new Date().getUTCFullYear();
  const currentMonth = new Date().getUTCMonth() + 1;

  const [pieYear, setPieYear] = useState(currentYear);
  const [lineMonth, setLineMonth] = useState(currentMonth);
  const [lineYear, setLineYear] = useState(currentYear);
  const [barYear, setBarYear] = useState(currentYear);


  useEffect(() => {
    const token = getAccessToken();
    if (!token) {
      navigate('/login');
      return;
    }

    const controller = new AbortController();
    const fetchCharts = async () => {
      setChartsLoading(true);
      setChartsError('');
      try {
        const headers = { Authorization: `Bearer ${token}` };

        const [pieRes, lineRes, barRes] = await Promise.all([
          api.get(`/analytics/category-this-year?year=${pieYear}`, { headers, signal: controller.signal }),
          api.get(`/analytics/daily-this-month?month=${lineMonth}&year=${lineYear}`, { headers, signal: controller.signal }),
          api.get(`/analytics/monthly-this-year?year=${barYear}`, { headers, signal: controller.signal })
        ]);

        setPieData(pieRes.data);
        setLineData(lineRes.data);
        setBarData(barRes.data);
      } catch (err) {
        if (!controller.signal.aborted) {
          console.error('Error fetching analytics:', err);
          setChartsError('Unable to load charts. Please try again.');
        }
      } finally {
        if (!controller.signal.aborted) setChartsLoading(false);
      }
    };

    fetchCharts();
    return () => controller.abort();
  }, [navigate, pieYear, lineMonth, lineYear, barYear]);

  useEffect(() => {
    const controller = new AbortController();
    activeInsightsRequest.current = controller;
    const token = getAccessToken();
    if (!token) {
      navigate('/login');
      return () => controller.abort();
    }

    api.post('/ai/suggestions', {}, {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    }).then(({ data }) => {
      const text = data.answer || 'No insights available.';
      const suggestionsArray = text.split('\n').filter(line =>
        line.trim() && (line.startsWith('-') || line.startsWith('•') || line.startsWith('🔹') || line.match(/^\d+[.)]/))
      );
      setInsights(suggestionsArray.length > 0 ? suggestionsArray : [text]);
      setVerifiedFacts(data.facts || []);
      setAnswerVerified(data.answerVerified ?? null);
    }).catch((error) => {
      if (!controller.signal.aborted) {
        console.error('Error generating AI suggestions:', error);
        setInsights([error.response?.data?.message || 'AI insights are temporarily unavailable.']);
        setVerifiedFacts([]);
        setAnswerVerified(null);
      }
    }).finally(() => {
      if (activeInsightsRequest.current === controller) activeInsightsRequest.current = null;
    });
    return () => {
      controller.abort();
      if (activeInsightsRequest.current === controller) activeInsightsRequest.current = null;
    };
  }, [navigate]);

  useEffect(() => () => {
    activeInsightsRequest.current?.abort();
    activeInsightsRequest.current = null;
  }, []);

  const askQuestion = async (event) => {
    event.preventDefault();
    if (!question.trim()) return;
    activeInsightsRequest.current?.abort();
    const controller = new AbortController();
    activeInsightsRequest.current = controller;
    setAsking(true);
    setInsights(['Checking your question…']);
    setVerifiedFacts([]);
    setAnswerVerified(null);
    try {
      const { data } = await api.post('/ai/suggestions', { question: question.trim().slice(0, 500) }, { signal: controller.signal });
      setInsights([data.answer || 'No answer was returned.']);
      setVerifiedFacts(data.facts || []);
      setAnswerVerified(data.answerVerified ?? null);
    } catch (error) {
      if (controller.signal.aborted) return;
      setInsights([error.response?.data?.message || 'AI insights are temporarily unavailable.']);
      setVerifiedFacts([]);
      setAnswerVerified(null);
    } finally {
      if (activeInsightsRequest.current === controller) {
        activeInsightsRequest.current = null;
        setAsking(false);
      }
    }
  };


  return (
    <div className="p-6 bg-base-200 min-h-full space-y-6">
      {/* Page Header */}
      <div className="text-center lg:text-left">
        <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-primary">SMART INSIGHTS</h1>
        <p className="text-sm text-base-content/80 mt-1">
          Visualize your expenses and gain actionable AI suggestions to save more.
        </p>
      </div>

      {/* Tip Box */}
      <div className="bg-warning text-warning-content px-4 py-2 rounded-md text-center font-medium shadow">
        {randomTip}
      </div>

      {/* Graph Section */}
      <div className="flex flex-col lg:flex-row gap-4">
        <div className="bg-base-100 p-4 rounded-xl shadow w-full lg:w-1/3">
          <div className="flex justify-between items-center mb-2">
            <h2 className="font-semibold text-base">Spending by Category</h2>
            <select className="select select-sm" value={pieYear} onChange={(e) => setPieYear(parseInt(e.target.value))}>
              {[...Array(5)].map((_, idx) => {
                const y = currentYear - idx;
                return <option key={y} value={y}>{y}</option>;
              })}
            </select>
          </div>

          <PieChartComponent data={pieData} />
        </div>

        <div className="bg-base-100 p-4 rounded-xl shadow w-full lg:w-1/3">
          <div className="flex justify-between items-center mb-2">
            <h2 className="font-semibold text-base">Daily Expense Trend</h2>
            <div className="flex gap-0">
              <select className="select select-sm" value={lineMonth} onChange={(e) => setLineMonth(parseInt(e.target.value))}>
                {Array.from({ length: 12 }, (_, i) => (
                  <option key={i + 1} value={i + 1}>{new Date(0, i).toLocaleString('default', { month: 'short' })}</option>
                ))}
              </select>
              <select className="select select-sm" value={lineYear} onChange={(e) => setLineYear(parseInt(e.target.value))}>
                {[...Array(5)].map((_, idx) => {
                  const y = currentYear - idx;
                  return <option key={y} value={y}>{y}</option>;
                })}
              </select>
            </div>
          </div>

          <LineChartComponent data={lineData} />
        </div>

        <div className="bg-base-100 p-4 rounded-xl shadow w-full lg:w-1/3">
          <div className="flex justify-between items-center mb-2">
            <h2 className="font-semibold text-base">Monthly Overview</h2>
            <select className="select select-sm" value={barYear} onChange={(e) => setBarYear(parseInt(e.target.value))}>
              {[...Array(5)].map((_, idx) => {
                const y = currentYear - idx;
                return <option key={y} value={y}>{y}</option>;
              })}
            </select>
          </div>

          <BarChartComponent data={barData} />
        </div>
      </div>
      {(chartsLoading || chartsError) && (
        <p role={chartsError ? 'alert' : 'status'} className={chartsError ? 'text-error' : 'text-base-content/70'}>
          {chartsError || 'Loading analytics charts…'}
        </p>
      )}

      {/* AI Insights Panel */}
      <div className="bg-base-100 p-6 rounded-xl shadow">
        <h2 className="text-xl font-bold text-primary mb-4">AI-Powered Suggestions 💡</h2>
        <form onSubmit={askQuestion} className="mb-5 flex flex-col gap-2 sm:flex-row"><input className="input input-bordered min-w-0 flex-1" maxLength="500" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask about spending, savings, or an active goal" aria-label="Ask a finance question" /><button className="btn btn-primary" disabled={asking || !question.trim()}>{asking ? 'Thinking…' : 'Ask'}</button></form>
        <InsightsPanel suggestions={insights} />
        <VerifiedFinancialFacts facts={verifiedFacts} unverifiedAnswer={answerVerified === false} />
      </div>
    </div>
  )
}

export default SmartInsights
