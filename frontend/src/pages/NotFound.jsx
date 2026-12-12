import { Link } from 'react-router-dom';
import { ArrowLeft, CircleHelp } from 'lucide-react';

export default function NotFound() {
  return <main className="grid min-h-[70vh] place-items-center px-5 py-12">
    <section className="trac-panel w-full max-w-xl p-8 text-center sm:p-10">
      <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-base-300 bg-base-200 text-primary">
        <CircleHelp size={22} aria-hidden="true" />
      </div>
      <p className="trac-eyebrow mt-5">Page not found</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">We couldn’t find that page.</h1>
      <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-base-content/60">The address may be incorrect, or the page may have moved. Your financial records are not affected.</p>
      <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
        <Link to="/dashboard" className="btn btn-primary rounded-xl">Go to dashboard</Link>
        <Link to="/" className="btn btn-ghost rounded-xl"><ArrowLeft size={16} /> Back to Trac home</Link>
      </div>
    </section>
  </main>;
}
