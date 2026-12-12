import { setAccessToken } from '../lib/authToken';
import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, ShieldCheck, Target } from 'lucide-react';
import tracs from '../assets/tracs_dark.png';
import api from '../lib/axios';

const Signup = () => {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    username: '',
    email: '',
    password: ''
  });
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);


  const togglePasswordVisibility = () => {
    setShowPassword((prev) => !prev);
  };


  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!form.username || !form.email || !form.password) {
      setError('Please fill in all fields');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const response = await api.post('/auth/signup', form);
      const data = response.data;

      setAccessToken(data.token);
      localStorage.setItem('user', JSON.stringify(data.user));
      navigate('/dashboard');
    } catch (err) {
      const message =
        err.response?.data?.message ||
        err.response?.data?.error ||
        'Signup failed. Please try again.';
      setError(message);
    } finally {
      setLoading(false);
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
            <div className="mb-5 grid h-11 w-11 place-items-center rounded-xl border border-primary/20 bg-primary/10 text-primary"><Target size={21} /></div>
            <h1 className="text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">Build a money routine that works for you.</h1>
            <p className="mt-4 text-sm leading-6 text-base-content/60">Track the everyday, make progress on a goal, and get context from financial insights grounded in your own records.</p>
          </div>
          <div className="relative flex items-center gap-2 text-xs text-base-content/45"><ShieldCheck size={15} className="text-success" /> Your personal workspace is protected by your account.</div>
        </div>

        {/* Signup Form */}
        <div className="flex flex-col justify-center p-7 sm:p-10 lg:p-12">
          <div className="mb-7">
            <p className="trac-eyebrow">Get started</p>
            <h2 className="mt-2 text-2xl font-semibold">Create your account</h2>
            <p className="mt-1 text-sm text-base-content/55">Keep your income, expenses and goals in one place.</p>
          </div>

          <form className="space-y-4" onSubmit={handleSubmit}>
            {error && <div className="alert alert-warning text-sm py-1 md:py-3" role="alert">{error}</div>}

            <label className="sr-only" htmlFor="signup-username">Username</label>
            <input
              type="text"
              id="signup-username"
              name="username"
              value={form.username}
              onChange={handleChange}
              placeholder="Username"
              autoComplete="username"
              minLength={3}
              maxLength={40}
              required
              className="input input-bordered h-12 w-full border-base-300 bg-base-200 focus:border-primary"
            />
            <label className="sr-only" htmlFor="signup-email">Email</label>
            <input
              type="email"
              id="signup-email"
              name="email"
              value={form.email}
              onChange={handleChange}
              placeholder="Email"
              autoComplete="email"
              maxLength={254}
              required
              className="input input-bordered h-12 w-full border-base-300 bg-base-200 focus:border-primary"
            />
            <div className="relative">
              <label className="sr-only" htmlFor="signup-password">Password</label>
              <input
                type={showPassword ? 'text' : 'password'}
                id="signup-password"
                name="password"
                value={form.password}
                minLength={12}
                maxLength={72}
                required
                onChange={handleChange}
                placeholder="Password"
                autoComplete="new-password"
                className="input input-bordered h-12 w-full border-base-300 bg-base-200 pr-10 focus:border-primary"
              />
              <button
                type="button"
                onClick={togglePasswordVisibility}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                className="absolute right-3 top-1/2 transform -translate-y-1/2 text-base-content/60 hover:text-base-content focus:outline-none"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            <p className="text-xs text-base-content/60">Use at least 12 characters. Passwords are never stored in plain text.</p>

            <button
              className="btn btn-primary w-full"
              type="submit"
              disabled={loading}
              aria-busy={loading}
            >
              {loading ? (
                <><span className="loading loading-spinner loading-sm" aria-hidden="true"></span><span className="sr-only">Creating account…</span></>
              ) : (
                'Create Account'
              )}
            </button>

          </form>

          <p className="text-sm text-center text-base-content">
            Already have an account?{' '}
            <Link to="/login" className="link link-primary">
              Log in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};

export default Signup;
