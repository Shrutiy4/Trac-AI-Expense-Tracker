import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle, BarChart3, Bell, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, CreditCard,
  FileImage, FileSpreadsheet, LayoutDashboard, LogOut, Menu, Plus, Settings,
  Tags, Target, TrendingUp, X,
} from 'lucide-react';
import { clearAccessToken, getAccessToken, setAccessToken } from '../lib/authToken';
import api from '../lib/axios';
import toast from 'react-hot-toast';
import logo from '../assets/tracs_dark.png';

const groups = [
  { label: 'Workspace', items: [
    { name: 'Overview', path: '/dashboard', icon: LayoutDashboard },
    { name: 'Transactions', path: '/transactions', icon: CreditCard },
    { name: 'Goals', path: '/goals', icon: Target },
  ] },
  { label: 'Insights', items: [
    { name: 'Analytics', path: '/analytics', icon: BarChart3 },
    { name: 'AI Assistant', path: '/insights', icon: CircleHelp },
  ] },
  { label: 'Import', items: [
    { name: 'Import CSV', path: '/import-csv', icon: FileSpreadsheet },
    { name: 'Upload Receipt', path: '/upload-bill', icon: FileImage },
  ] },
  { label: 'System', items: [
    { name: 'Categories', path: '/categories', icon: Tags },
    { name: 'Settings', path: '/settings', icon: Settings },
  ] },
];
const allItems = groups.flatMap((group) => group.items);
const activePath = (pathname, itemPath) => itemPath === '/dashboard'
  ? pathname === '/dashboard'
  : pathname === itemPath || pathname.startsWith(`${itemPath}/`);

let sessionRestorePromise = null;
function restoreSessionAndCurrency() {
  if (!sessionRestorePromise) {
    sessionRestorePromise = (async () => {
      if (!getAccessToken()) {
        const { data } = await api.post('/auth/refresh');
        setAccessToken(data.token);
        if (data.user) localStorage.setItem('user', JSON.stringify(data.user));
      }
      const { data: profile } = await api.get('/user/profile');
      if (profile.currency) localStorage.setItem('currency', profile.currency);
      if (profile.timeZone) localStorage.setItem('timeZone', profile.timeZone);
      if (profile.theme) {
        localStorage.setItem('theme', profile.theme);
        document.documentElement.setAttribute('data-theme', profile.theme);
      }
      try {
        const { data } = await api.get('/user/settings/currency');
        localStorage.setItem('currency', data.currency || 'INR');
      } catch (error) {
        if (error.response?.status === 401) throw error;
      }
    })().finally(() => { sessionRestorePromise = null; });
  }
  return sessionRestorePromise;
}

function readUser() {
  try { return JSON.parse(localStorage.getItem('user') || '{}'); }
  catch { return {}; }
}

export default function Navbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [mobileMore, setMobileMore] = useState(false);
  const [user, setUser] = useState(readUser);
  const [loggingOut, setLoggingOut] = useState(false);
  const [attentionOpen, setAttentionOpen] = useState(false);
  const [attention, setAttention] = useState({ enabled: false, count: 0, items: [] });
  const [attentionLoading, setAttentionLoading] = useState(false);
  const [attentionError, setAttentionError] = useState('');
  const [pageTitle, setPageTitle] = useState('Overview');

  useEffect(() => {
    let active = true;
    restoreSessionAndCurrency().then(() => {
      if (active) { setUser(readUser()); setAuthReady(true); }
    }).catch((error) => {
      if (error.response?.status === 401) clearAccessToken();
      if (active && error.response?.status === 401) navigate('/login', { replace: true });
      else if (active) setAuthReady(true);
    });
    return () => { active = false; };
  }, [navigate]);

  useEffect(() => {
    const syncProfile = (event) => setUser(event.detail || readUser());
    window.addEventListener('trac:user-profile-updated', syncProfile);
    return () => window.removeEventListener('trac:user-profile-updated', syncProfile);
  }, []);

  useEffect(() => {
    const syncAttentionPreference = (event) => setAttention((current) => ({ ...current, enabled: Boolean(event.detail) }));
    window.addEventListener('trac:notifications-preference-updated', syncAttentionPreference);
    return () => window.removeEventListener('trac:notifications-preference-updated', syncAttentionPreference);
  }, []);

  useEffect(() => {
    const item = allItems.find(({ path }) => activePath(location.pathname, path));
    if (location.pathname.startsWith('/expenses/')) setPageTitle('Transaction details');
    else if (location.pathname === '/add-expense') setPageTitle('Add transaction');
    else setPageTitle(item?.name || 'Overview');
    setMobileMore(false);
    setAttentionOpen(false);
  }, [location.pathname]);

  const initials = useMemo(() => (user.username || user.email || 'T').trim().slice(0, 1).toUpperCase(), [user]);

  const logout = async () => {
    setLoggingOut(true);
    try {
      await api.post('/auth/logout');
      clearAccessToken();
      localStorage.removeItem('user');
      localStorage.removeItem('timeZone');
      setUser({});
      navigate('/login', { replace: true });
    } catch (error) {
      if (error.response?.data?.code === 'SESSION_REVOCATION_UNCONFIRMED') {
        clearAccessToken();
        localStorage.removeItem('user');
        localStorage.removeItem('timeZone');
        setUser({});
        navigate('/login', { replace: true });
        toast.error('You are signed out on this device, but server-side session revocation could not be confirmed.');
      } else {
        toast.error('Could not reach the session service. You are still signed in; retry logout when the connection returns.');
      }
    } finally { setLoggingOut(false); }
  };

  const loadAttention = useCallback(async () => {
    setAttentionLoading(true);
    setAttentionError('');
    try {
      const { data } = await api.get('/dashboard/attention');
      setAttention(data);
    } catch (error) {
      setAttentionError(error.response?.data?.message || 'Attention items could not be loaded.');
    } finally {
      setAttentionLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authReady) loadAttention();
  }, [authReady, location.pathname, loadAttention]);

  const toggleAttention = async () => {
    if (attentionOpen) { setAttentionOpen(false); return; }
    setAttentionOpen(true);
    await loadAttention();
  };

  if (!authReady) return <div className="grid min-h-screen place-items-center bg-base-200"><span className="loading loading-spinner loading-lg text-primary" aria-label="Restoring session" /></div>;

  const renderNavItem = (item, compact = false) => {
    const Icon = item.icon;
    const isActive = activePath(location.pathname, item.path);
    return <Link key={item.path} to={item.path} aria-current={isActive ? 'page' : undefined} title={compact ? item.name : undefined}
      className={`group flex min-h-10 items-center rounded-xl px-3 text-sm font-medium transition-colors ${compact ? 'justify-center' : 'gap-3'} ${isActive ? 'bg-primary/10 text-primary' : 'text-base-content/60 hover:bg-base-300/70 hover:text-base-content'}`}>
      <Icon size={18} strokeWidth={1.8} className={isActive ? 'text-primary' : 'text-base-content/45 group-hover:text-base-content/80'} />
      {!compact && <span>{item.name}</span>}
    </Link>;
  };

  return <div className="flex min-h-screen w-full bg-base-200 text-base-content">
    <aside className={`fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-base-300 bg-base-100 px-3 py-4 transition-[width] duration-200 lg:flex ${collapsed ? 'w-[76px]' : 'w-[248px]'}`}>
      <div className={`mb-8 flex h-10 items-center ${collapsed ? 'justify-center' : 'justify-between px-2'}`}>
        <Link to="/dashboard" aria-label="Trac overview" className="flex items-center">
          <img src={logo} alt="Trac" className={collapsed ? 'h-8 w-8 object-cover object-left' : 'h-8 w-auto max-w-[110px] object-contain'} />
        </Link>
        {!collapsed && <button className="btn btn-ghost btn-xs text-base-content/40" onClick={() => setCollapsed(true)} aria-label="Collapse sidebar"><ChevronLeft size={16} /></button>}
        {collapsed && <button className="absolute right-1 top-7 hidden rounded-md p-1 text-base-content/50 hover:bg-base-300 group-hover:block" onClick={() => setCollapsed(false)} aria-label="Expand sidebar"><ChevronRight size={15} /></button>}
      </div>
      {collapsed && <button className="mb-3 self-center rounded-md p-1 text-base-content/45 hover:bg-base-300" onClick={() => setCollapsed(false)} aria-label="Expand sidebar"><ChevronRight size={15} /></button>}
      <nav aria-label="Primary navigation" className="flex-1 space-y-6 overflow-y-auto">
        {groups.map((group) => <div key={group.label}>
          {!collapsed && <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[.17em] text-base-content/35">{group.label}</p>}
          <div className="space-y-1">{group.items.map((item) => renderNavItem(item, collapsed))}</div>
        </div>)}
      </nav>
      <div className={`mt-4 border-t border-base-300 pt-4 ${collapsed ? 'text-center' : ''}`}>
        {!collapsed ? <div className="flex items-center gap-3 px-2">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-base-300 bg-base-200 text-xs font-semibold text-primary">{initials}</div>
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{user.username || 'Your account'}</p><p className="truncate text-xs text-base-content/45">{user.email || 'Personal workspace'}</p></div>
          <button className="btn btn-ghost btn-xs text-base-content/45" onClick={logout} disabled={loggingOut} aria-label="Log out" title="Log out"><LogOut size={15} /></button>
        </div> : <button className="btn btn-ghost btn-sm btn-circle" onClick={logout} disabled={loggingOut} aria-label="Log out"><LogOut size={16} /></button>}
      </div>
    </aside>

    <div className={`flex min-h-screen min-w-0 flex-1 flex-col transition-[margin] duration-200 ${collapsed ? 'lg:ml-[76px]' : 'lg:ml-[248px]'}`}>
      <header className="sticky top-0 z-30 flex h-[68px] items-center justify-between border-b border-base-300 bg-base-200/95 px-4 backdrop-blur sm:px-7">
        <div className="flex items-center gap-3">
          <Link to="/dashboard" className="lg:hidden"><img src={logo} alt="Trac" className="h-7 w-auto max-w-[92px] object-contain" /></Link>
          <span className="hidden h-5 w-px bg-base-300 lg:block" />
          <h1 className="hidden text-sm font-medium text-base-content/70 sm:block">{pageTitle}</h1>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <button type="button" onClick={toggleAttention} aria-label={`Notifications${attention.enabled && attention.count ? `, ${attention.count} items need attention` : ''}`} aria-expanded={attentionOpen} aria-controls="trac-attention-panel" className="btn btn-ghost btn-sm btn-square relative text-base-content/65 sm:btn-md">
              <Bell size={18} />{attention.enabled && attention.count > 0 && <span className="absolute -right-1 -top-1 grid min-h-5 min-w-5 place-items-center rounded-full bg-warning px-1 text-[10px] font-bold text-warning-content">{attention.count > 99 ? '99+' : attention.count}</span>}
            </button>
            {attentionOpen && <section id="trac-attention-panel" aria-label="Notifications" className="absolute right-0 top-full z-[60] mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-base-300 bg-base-100 p-4 shadow-2xl">
              <div className="flex items-start justify-between gap-3"><div><h2 className="text-sm font-semibold">Needs attention</h2><p className="mt-1 text-xs text-base-content/45">Open items from your financial workspace.</p></div><button className="btn btn-ghost btn-xs" onClick={() => setAttentionOpen(false)} aria-label="Close notifications">×</button></div>
              {attentionLoading ? <div className="space-y-2 py-4" role="status"><span className="sr-only">Loading notifications</span><div className="skeleton h-12 w-full" /><div className="skeleton h-12 w-full" /></div> : attentionError ? <div className="py-4"><p role="alert" className="text-sm text-error">{attentionError}</p><button className="btn btn-ghost btn-sm mt-2" onClick={loadAttention}>Retry</button></div> : attention.items.length ? <ul className="mt-3 divide-y divide-base-300">{attention.items.map((item) => <li key={item.id}><Link to={item.href} onClick={() => setAttentionOpen(false)} className="flex items-start gap-3 rounded-lg px-2 py-3 hover:bg-base-200"><span className="mt-0.5 text-warning"><AlertTriangle size={16} /></span><span className="min-w-0 flex-1"><span className="block text-sm font-medium">{item.title}</span>{item.latestFile && <span className="mt-1 block truncate text-xs text-base-content/45" title={item.latestFile}>{item.latestFile}</span>}</span><span className="badge badge-warning badge-sm">{item.count}</span></Link></li>)}</ul> : <div className="py-7 text-center"><p className="text-sm font-medium">You’re all caught up</p><p className="mt-1 text-xs text-base-content/45">No transactions or imports need attention.</p></div>}
              <p className="mt-2 border-t border-base-300 pt-3 text-[11px] text-base-content/40">These are current unresolved items, not a stored notification history.</p>
            </section>}
          </div>
          <details className="dropdown dropdown-end">
            <summary className="btn btn-primary btn-sm min-h-10 border-0 px-3 font-semibold sm:btn-md sm:px-4"><Plus size={17} /><span className="hidden sm:inline">Add transaction</span><span className="sm:hidden">Add</span><ChevronDown size={14} /></summary>
            <ul className="menu dropdown-content z-50 mt-2 w-48 rounded-xl border border-base-300 bg-base-100 p-2 shadow-xl">
              <li><Link to="/transactions?create=expense"><CreditCard size={16} /> Add expense</Link></li>
              <li><Link to="/transactions?create=income"><TrendingUp size={16} /> Add income</Link></li>
            </ul>
          </details>
          <div className="ml-1 hidden h-8 w-8 place-items-center rounded-full border border-base-300 bg-base-100 text-xs font-semibold text-primary sm:grid" title={user.email || user.username}>{initials}</div>
        </div>
      </header>

      <main className="flex-1 px-4 py-5 pb-24 sm:px-6 sm:py-7 lg:px-8 lg:pb-8"><Outlet /></main>
      <footer className="hidden border-t border-base-300 px-8 py-3 text-[11px] text-base-content/35 lg:block">Trac · Private financial workspace</footer>
    </div>

    <nav aria-label="Mobile primary navigation" className="fixed inset-x-0 bottom-0 z-50 border-t border-base-300 bg-base-100/95 px-2 pb-[max(env(safe-area-inset-bottom),0.4rem)] pt-2 backdrop-blur lg:hidden">
      <div className="mx-auto grid max-w-lg grid-cols-5 gap-1">
        {[groups[0].items[0], groups[0].items[1], groups[0].items[2], groups[1].items[0]].map((item) => {
          const Icon = item.icon; const active = activePath(location.pathname, item.path);
          return <Link key={item.path} to={item.path} aria-current={active ? 'page' : undefined} className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg text-[10px] ${active ? 'text-primary' : 'text-base-content/45'}`}><Icon size={18} strokeWidth={1.8} /><span>{item.name === 'Overview' ? 'Home' : item.name === 'Transactions' ? 'Activity' : item.name}</span></Link>;
        })}
        <button onClick={() => setMobileMore((value) => !value)} aria-expanded={mobileMore} aria-label={mobileMore ? 'Close more navigation' : 'More navigation'} className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg text-[10px] ${mobileMore ? 'text-primary' : 'text-base-content/45'}`}>{mobileMore ? <X size={18} /> : <Menu size={18} />}<span>More</span></button>
      </div>
      {mobileMore && <div className="absolute inset-x-3 bottom-full mb-2 grid grid-cols-2 gap-2 rounded-2xl border border-base-300 bg-base-100 p-3 shadow-2xl">
        {allItems.slice(4).map((item) => renderNavItem(item))}
        <Link to="/transactions?create=income" className="flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm text-base-content/60 hover:bg-base-300"><TrendingUp size={18} /> Income</Link>
        <div className="col-span-2 mt-1 flex items-center justify-between border-t border-base-300 pt-2">
          <div className="min-w-0 px-3"><p className="truncate text-sm font-medium">{user.username || 'Your account'}</p><p className="truncate text-xs text-base-content/45">{user.email || 'Personal workspace'}</p></div>
          <button type="button" onClick={() => { setMobileMore(false); logout(); }} disabled={loggingOut} aria-busy={loggingOut} className="btn btn-ghost btn-sm text-error">
            <LogOut size={16} />{loggingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      </div>}
    </nav>
  </div>;
}
