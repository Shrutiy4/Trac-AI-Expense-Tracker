import { ArrowDownLeft, ArrowRight, ArrowUpRight, BarChart3, BrainCircuit, Check, ShieldCheck, Target, Upload } from 'lucide-react';
import { Link } from 'react-router-dom';
import logo from '../assets/tracs_dark.png';

const capabilities = [
  { icon: <BarChart3 size={19} />, title: 'See the whole picture', body: 'Understand income, spending, and savings from one clear financial overview.' },
  { icon: <Target size={19} />, title: 'Make room for your goals', body: 'Set a target, track what you have saved, and see the next step.' },
  { icon: <BrainCircuit size={19} />, title: 'Ask better questions', body: 'Get grounded explanations based on your own financial summaries.' },
  { icon: <Upload size={19} />, title: 'Bring your records with you', body: 'Import a bank statement or review receipt details before they become an expense.' },
];

export default function Landing() {
  return <main className="min-h-screen overflow-hidden bg-base-200 text-base-content">
    <header className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-8">
      <Link to="/" aria-label="Trac home"><img src={logo} alt="Trac" className="h-9 w-auto" /></Link>
      <nav className="flex items-center gap-2 sm:gap-4" aria-label="Public navigation">
        <Link to="/login" className="btn btn-ghost btn-sm sm:btn-md">Log in</Link>
        <Link to="/register" className="btn btn-primary btn-sm px-4 text-sm font-semibold sm:btn-md">Create account <ArrowRight size={16} /></Link>
      </nav>
    </header>

    <section className="relative mx-auto grid max-w-7xl items-center gap-12 px-5 pb-20 pt-12 sm:px-8 sm:pt-20 lg:grid-cols-[1.05fr_.95fr] lg:gap-16 lg:pb-28">
      <div className="relative z-10 max-w-2xl">
        <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-base-300 bg-base-100 px-3 py-1.5 text-xs font-medium text-base-content/70"><span className="h-1.5 w-1.5 rounded-full bg-primary" /> A clearer view of your money</div>
        <h1 className="text-5xl font-semibold leading-[1.04] tracking-[-0.055em] sm:text-6xl lg:text-7xl">Your money,<br /><span className="text-primary">with a plan.</span></h1>
        <p className="mt-6 max-w-xl text-base leading-7 text-base-content/65 sm:text-lg sm:leading-8">Track what comes in and goes out. Make progress on the things that matter. Ask Trac AI to explain your financial picture using your actual summaries.</p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Link to="/register" className="btn btn-primary px-5 font-semibold">Start tracking <ArrowRight size={17} /></Link>
          <Link to="/login" className="btn btn-outline border-base-300 bg-base-100 px-5">I already have an account</Link>
        </div>
        <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-xs text-base-content/50"><span className="inline-flex items-center gap-2"><Check size={14} className="text-success" /> Your data stays account-scoped</span><span className="inline-flex items-center gap-2"><Check size={14} className="text-success" /> AI explains verified summaries</span></div>
      </div>

      <div className="relative mx-auto w-full max-w-xl lg:ml-auto">
        <div className="absolute -inset-8 rounded-full bg-primary/5 blur-3xl" aria-hidden="true" />
        <div className="trac-panel relative overflow-hidden p-4 shadow-2xl shadow-black/30 sm:p-6">
          <div className="flex items-center justify-between border-b border-base-300 pb-4"><div><p className="text-sm font-semibold">Product preview</p><p className="mt-1 text-xs text-base-content/50">Illustrative layout · no account data</p></div><span className="rounded-lg border border-base-300 bg-base-200 px-2.5 py-1.5 text-xs text-base-content/60">Overview</span></div>
          <div className="grid grid-cols-2 gap-3 py-5 sm:grid-cols-3">
            {[['Income', <ArrowDownLeft size={14} className="text-success" />], ['Expenses', <ArrowUpRight size={14} className="text-error" />], ['Goals', <Target size={14} className="text-primary" />]].map(([label, icon]) => <div key={label} className="rounded-xl border border-base-300 bg-base-200 p-3"><div className="flex items-center gap-2 text-xs text-base-content/55">{icon}{label}</div><div className="mt-3 h-5 w-20 rounded bg-base-300" /><div className="mt-2 h-2 w-14 rounded bg-base-300/70" /></div>)}
          </div>
          <div className="rounded-xl border border-base-300 bg-base-200 p-4">
            <div className="flex items-start justify-between"><div><p className="text-sm font-medium">Cash flow</p><p className="mt-1 text-xs text-base-content/50">Income and expenses over time</p></div><span className="h-2 w-2 rounded-full bg-primary" /></div>
            <div className="mt-5 h-36 w-full" aria-hidden="true"><svg viewBox="0 0 520 145" className="h-full w-full" preserveAspectRatio="none"><defs><linearGradient id="landing-area" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#B6FF3B" stopOpacity=".2" /><stop offset="1" stopColor="#B6FF3B" stopOpacity="0" /></linearGradient></defs><path d="M0 118 C36 110 42 102 75 105 S130 62 166 76 S221 100 255 73 S310 50 346 63 S393 36 428 48 S484 20 520 28 L520 145 L0 145Z" fill="url(#landing-area)" /><path d="M0 118 C36 110 42 102 75 105 S130 62 166 76 S221 100 255 73 S310 50 346 63 S393 36 428 48 S484 20 520 28" fill="none" stroke="#B6FF3B" strokeWidth="2.5" /></svg></div>
            <div className="mt-3 border-t border-base-300 pt-3 text-xs text-base-content/45">Illustrative chart shape only. Your charts use your records after sign-in.</div>
          </div>
          <div className="mt-3 flex items-center gap-3 rounded-xl border border-base-300 bg-base-200 p-3"><div className="grid h-9 w-9 place-items-center rounded-lg bg-primary/10 text-primary"><BrainCircuit size={18} /></div><div className="min-w-0 flex-1"><p className="text-xs font-semibold">Trac AI</p><p className="mt-1 truncate text-xs text-base-content/55">Clear answers from your financial summaries</p></div><ArrowRight size={15} className="text-base-content/40" /></div>
        </div>
        <div className="absolute -right-3 top-1/3 hidden rounded-xl border border-base-300 bg-base-100 p-3 shadow-xl sm:block"><div className="flex items-center gap-2 text-xs text-base-content/60"><ShieldCheck size={15} className="text-success" /> Private by account</div></div>
      </div>
    </section>

    <section className="border-y border-base-300 bg-base-100/70">
      <div className="mx-auto grid max-w-7xl gap-4 px-5 py-6 sm:grid-cols-3 sm:px-8"><p className="text-xs font-semibold uppercase tracking-[.14em] text-base-content/40 sm:col-span-3">One calm place for the money decisions you make every day</p><div className="text-sm text-base-content/70">01 <span className="ml-2 text-base-content">Track transactions</span></div><div className="text-sm text-base-content/70">02 <span className="ml-2 text-base-content">Make progress on goals</span></div><div className="text-sm text-base-content/70">03 <span className="ml-2 text-base-content">Understand your patterns</span></div></div>
    </section>

    <section className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-24">
      <div className="max-w-2xl"><p className="trac-eyebrow">Built around real financial habits</p><h2 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">From daily records to a plan you can act on.</h2><p className="mt-4 text-base leading-7 text-base-content/60">No disconnected tools or opaque numbers. Keep your records organized, see what is changing, and decide what to do next.</p></div>
      <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{capabilities.map(({ icon, title, body }) => <article key={title} className="trac-panel p-5 transition-colors hover:border-primary/40"><div className="grid h-10 w-10 place-items-center rounded-xl border border-base-300 bg-base-200 text-primary">{icon}</div><h3 className="mt-5 font-semibold">{title}</h3><p className="mt-2 text-sm leading-6 text-base-content/55">{body}</p></article>)}</div>
    </section>

    <section className="mx-auto max-w-7xl px-5 pb-20 sm:px-8"><div className="relative overflow-hidden rounded-3xl border border-base-300 bg-base-100 px-6 py-10 sm:px-10 sm:py-14"><div className="absolute right-0 top-0 h-64 w-64 rounded-full bg-primary/5 blur-3xl" aria-hidden="true" /><div className="relative max-w-2xl"><p className="trac-eyebrow">A more intentional money routine</p><h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Start with a clearer picture.</h2><p className="mt-3 text-base text-base-content/60">Add transactions manually, import a statement, or review receipt details before saving them.</p><Link to="/register" className="btn btn-primary mt-6">Create your account <ArrowRight size={17} /></Link></div></div></section>
    <footer className="border-t border-base-300 px-5 py-6 text-center text-xs text-base-content/45">Trac · Personal finance, made clearer.</footer>
  </main>;
}
