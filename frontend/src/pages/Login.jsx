import { setAccessToken } from '../lib/authToken';
import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, BrainCircuit, ShieldCheck } from 'lucide-react';
import tracs from '../assets/tracs_dark.png';
import api from '../lib/axios';

const Login = () => {
  const navigate = useNavigate();
  const [form, setForm] = useState({ identifier: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!form.identifier || !form.password) {
      setError('Please fill in all fields');
      return;
    }

    setLoading(true); // Start loading
    setError('');

    try {
      const response = await api.post('/auth/login', form, {
        headers: {
          'Content-Type': 'application/json',
        },
      });

      const data = response.data;
      setAccessToken(data.token);
      localStorage.setItem('user', JSON.stringify(data.user));

      navigate('/dashboard');
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        'Login failed. Please try again.';
      setError(msg);
    } finally {
      setLoading(false); // Stop loading in both success/failure
    }
  };


  return (
    <div
      data-theme="trac"
      className="flex min-h-screen items-center justify-center bg-base-200 px-4 py-8"
    >
      <div className="grid w-full max-w-5xl overflow-hidden rounded-3xl border border-base-300 bg-base-100 shadow-2xl shadow-black/20 lg:grid-cols-[1.05fr_.95fr]">
        {/* Info Side */}
        <div className="relative flex flex-col justify-between overflow-hidden border-b border-base-300 bg-base-200 p-7 sm:p-10 lg:border-b-0 lg:border-r lg:p-12">
          <div className="absolute -right-20 -top-20 h-64 w-64 rounded-full bg-primary/5 blur-3xl" aria-hidden="true" />
          <Link to="/" className="relative"><img src={tracs} className="h-9 w-auto" alt="Trac" /></Link>
          <div className="relative my-10 max-w-md lg:my-0">
            <div className="mb-5 grid h-11 w-11 place-items-center rounded-xl border border-primary/20 bg-primary/10 text-primary"><BrainCircuit size={21} /></div>
            <h1 className="text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">A clearer view of your money starts here.</h1>
            <p className="mt-4 text-sm leading-6 text-base-content/60">Keep income, expenses and goals connected. Trac AI helps explain supported summaries while the backend remains the source of every financial figure.</p>
          </div>
          <div className="relative flex items-center gap-2 text-xs text-base-content/45"><ShieldCheck size={15} className="text-success" /> Your personal workspace is protected by your account.</div>
        </div>

        {/* Login Form */}
        <div className="flex flex-col justify-center p-7 sm:p-10 lg:p-12">
          <div className="mb-7">
            <p className="trac-eyebrow">Welcome back</p>
            <h2 className="mt-2 text-2xl font-semibold">Log in to Trac</h2>
            <p className="mt-1 text-sm text-base-content/55">Continue to your financial overview.</p>
          </div>

          <form className="space-y-4" onSubmit={handleSubmit}>
            {error && (
              <div className="alert alert-warning text-sm py-1 md:py-3" role="alert">{error}</div>
            )}

            <label className="sr-only" htmlFor="login-identifier">Email or username</label>
            <input
              type="text"
              id="login-identifier"
              name="identifier"
              value={form.identifier}
              onChange={handleChange}
              placeholder="Email or username"
              autoComplete="username"
              required
              className="input input-bordered h-12 w-full border-base-300 bg-base-200 focus:border-primary"
            />
            <label className="sr-only" htmlFor="login-password">Password</label>
            <input
              type="password"
              id="login-password"
              name="password"
              value={form.password}
              onChange={handleChange}
              placeholder="Password"
              autoComplete="current-password"
              required
              className="input input-bordered h-12 w-full border-base-300 bg-base-200 focus:border-primary"
            />
            <button
              className="btn btn-primary w-full"
              type="submit"
              disabled={loading}
              aria-busy={loading}
            >
              {loading ? (
                <><span className="loading loading-spinner loading-sm" aria-hidden="true"></span><span className="sr-only">Logging in…</span></>
              ) : (
                'Login'
              )}
            </button>

          </form>

          <p className="text-sm text-center text-base-content">
            Don’t have an account?{' '}
            <Link to="/register" className="link link-primary">
              Create an account <ArrowRight size={14} className="inline" />
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};

export default Login;
