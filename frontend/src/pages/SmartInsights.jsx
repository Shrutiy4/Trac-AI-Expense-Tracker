import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Bot, CheckCircle2, CircleAlert, LoaderCircle, Sparkles } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import VerifiedFinancialFacts from '../components/VerifiedFinancialFacts';
import api from '../lib/axios';

const starterQuestions = [
  'How much did I spend this month?',
  'How much did I spend on food this month?',
  'What are my biggest expenses this month?',
  'How much did I save last month?',
  'Where am I overspending?',
  'Can I afford my laptop goal in six months?',
  'Am I saving well this month?',
];

function friendlyError(error) {
  const status = error.response?.status;
  if (status === 422) return error.response?.data?.message || 'I could not find enough verified data to answer that. Try a supported question about this month, categories, or goals.';
  if (status === 503) return error.response?.data?.message || 'Financial facts or Trac AI are temporarily unavailable. Your analytics are still available.';
  if (status === 504) return 'Trac AI took too long to respond. Please try again.';
  return error.response?.data?.message || 'Trac AI is temporarily unavailable. Please try again.';
}

export default function SmartInsights() {
  const navigate = useNavigate();
  const activeRequest = useRef(null);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [facts, setFacts] = useState([]);
  const [answerVerified, setAnswerVerified] = useState(null);
  const [answerSource, setAnswerSource] = useState('');
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => () => activeRequest.current?.abort(), []);

  async function ask(value = question) {
    const prompt = value.trim().slice(0, 500);
    if (!prompt || asking) return;
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    setQuestion(prompt);
    setAsking(true);
    setAnswer('');
    setFacts([]);
    setAnswerVerified(null);
    setAnswerSource('');
    setError('');
    try {
      const { data } = await api.post('/ai/suggestions', { question: prompt }, { signal: controller.signal });
      setAnswer(data.answer || 'No answer was returned.');
      setFacts(Array.isArray(data.facts) ? data.facts : []);
      setAnswerVerified(data.answerVerified ?? null);
      setAnswerSource(data.source || '');
    } catch (requestError) {
      if (controller.signal.aborted) return;
      if (requestError.response?.status === 401) {
        navigate('/login', { replace: true });
        return;
      }
      setError(friendlyError(requestError));
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = null;
        setAsking(false);
      }
    }
  }

  return <div className="mx-auto max-w-5xl space-y-7">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="trac-eyebrow flex items-center gap-2"><Sparkles size={14} className="text-primary" /> Trac AI</p>
        <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Ask about your finances.</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-base-content/60">Get a clear explanation grounded in your recorded income, spending and goals. Verified figures come directly from your account data.</p>
      </div>
      <Link to="/analytics" className="btn btn-ghost btn-sm gap-2 text-base-content/65">Open Analytics <ArrowUpRight size={15} /></Link>
    </header>

    <section className="trac-panel overflow-hidden" aria-labelledby="assistant-heading">
      <div className="border-b border-base-300 px-5 py-4 sm:px-7">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl border border-primary/20 bg-primary/10 text-primary"><Bot size={20} strokeWidth={1.7} /></div>
          <div><h3 id="assistant-heading" className="font-semibold">Financial assistant</h3><p className="text-xs text-base-content/50">Private to your authenticated account</p></div>
        </div>
      </div>

      <div className="space-y-6 p-5 sm:p-7">
        <form onSubmit={(event) => { event.preventDefault(); ask(); }} className="space-y-3">
          <label htmlFor="finance-question" className="text-sm font-medium">What would you like to understand?</label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input id="finance-question" className="input input-bordered h-12 min-w-0 flex-1 border-base-300 bg-base-200 focus:border-primary" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={500} placeholder="Ask about this month's spending, a category, or a goal…" disabled={asking} />
            <button className="btn btn-primary min-h-12 px-6" type="submit" disabled={asking || !question.trim()}>{asking ? <><LoaderCircle size={16} className="animate-spin" /> Analyzing</> : <><Sparkles size={16} /> Ask Trac</>}</button>
          </div>
          <p className="text-xs text-base-content/45">Trac uses approved financial summaries; the AI cannot query your database or create transactions.</p>
        </form>

        {!answer && !error && !asking && <div>
          <p className="mb-3 text-xs font-medium text-base-content/50">TRY A QUESTION</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {starterQuestions.map((item) => <button type="button" key={item} onClick={() => ask(item)} className="group flex min-h-12 items-center justify-between gap-3 rounded-xl border border-base-300 bg-base-200/60 px-4 text-left text-sm text-base-content/75 transition-colors hover:border-primary/40 hover:bg-base-200"><span>{item}</span><ArrowUpRight size={15} className="shrink-0 text-base-content/35 group-hover:text-primary" /></button>)}
          </div>
        </div>}

        {asking && <div role="status" aria-live="polite" className="flex items-center gap-3 rounded-xl border border-base-300 bg-base-200/60 p-4 text-sm text-base-content/65"><LoaderCircle size={17} className="animate-spin text-primary" /> Trac is checking your financial data and preparing an explanation…</div>}

        {error && <div role="alert" className="flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/5 p-4 text-sm"><CircleAlert size={17} className="mt-0.5 shrink-0 text-warning" /><div><p className="font-medium">Couldn’t answer that yet</p><p className="mt-1 text-base-content/65">{error}</p><button type="button" className="btn btn-ghost btn-xs mt-2" onClick={() => ask()}>Try again</button></div></div>}

        {answer && <div className="space-y-4" aria-live="polite">
          <article className="rounded-xl border border-base-300 bg-base-200/60 p-4 sm:p-5">
              <div className="mb-3 flex items-center gap-2 text-xs font-medium text-base-content/50"><Bot size={15} className="text-primary" /> TRAC AI {answerVerified === true && <span className="ml-auto flex items-center gap-1 text-income"><CheckCircle2 size={13} /> {answerSource === 'backend-fact-explanation' ? 'Based on account summaries' : 'Account figures available'}</span>}</div>
            <p className="whitespace-pre-wrap text-sm leading-7 text-base-content/85">{answer}</p>
          </article>
          <VerifiedFinancialFacts facts={facts} unverifiedAnswer={answerVerified === false} />
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setAnswer(''); setFacts([]); setError(''); setAnswerVerified(null); }}>Ask another question</button>
        </div>}
      </div>
    </section>

    <aside className="rounded-xl border border-base-300/80 px-4 py-3 text-xs leading-5 text-base-content/50">
      <strong className="font-medium text-base-content/65">How answers work:</strong> your question is sent to the authenticated API. The backend selects from limited financial tools, derives your account ID from the verified session, runs owner-scoped calculations, and gives only those structured facts to the model for explanation. Unsupported personal questions fail closed.
    </aside>
  </div>;
}
