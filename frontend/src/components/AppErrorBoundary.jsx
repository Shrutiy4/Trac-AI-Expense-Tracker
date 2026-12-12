import { Component } from 'react';
import { Link } from 'react-router-dom';

export default class AppErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return <main className="grid min-h-screen place-items-center bg-base-200 px-5 py-12 text-base-content">
        <section role="alert" className="trac-panel w-full max-w-lg p-7 text-center sm:p-9">
          <p className="trac-eyebrow">Application error</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">This page couldn’t be displayed.</h1>
          <p className="mt-3 text-sm leading-6 text-base-content/60">If this happened after submitting a change, check the related page before trying it again. Reload the app or return to the public home page.</p>
          <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Reload app</button>
            <Link to="/" onClick={() => this.setState({ failed: false })} className="btn btn-ghost border border-base-300">Go to home</Link>
          </div>
        </section>
      </main>;
    }
    return this.props.children;
  }
}
