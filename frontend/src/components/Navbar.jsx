import { getAccessToken, setAccessToken, clearAccessToken } from '../lib/authToken';
import { useState, useEffect } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  CreditCard,
  BarChart3,
  Settings as SettingsIcon,
  LayoutDashboardIcon,
  TrendingUp,
  Target,
  FileSpreadsheet,
  FileImage,
  Tags,
  PieChart,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

import tracs from '../assets/tracs.png';
import tracs_dark from '../assets/tracs_dark.png';
import tracs_short from '../assets/tracs_short.png';
import api from '../lib/axios';

const navItems = [
  { name: "Dashboard", path: "/", icon: <LayoutDashboardIcon size={20} /> },
  { name: "Expenses", path: "/expenses", icon: <CreditCard size={20} /> },
  { name: "Income", path: "/income", icon: <TrendingUp size={20} /> },
  { name: "Goals", path: "/goals", icon: <Target size={20} /> },
  { name: "Import CSV", path: "/import-csv", icon: <FileSpreadsheet size={20} /> },
  { name: "Upload Receipt", path: "/upload-bill", icon: <FileImage size={20} /> },
  { name: "Categories", path: "/categories", icon: <Tags size={20} /> },
  { name: "Analytics", path: "/analytics", icon: <PieChart size={20} /> },
  { name: "Smart Insights", path: "/insights", icon: <BarChart3 size={20} /> },
  { name: "Settings", path: "/settings", icon: <SettingsIcon size={20} /> },
];

const isNavItemActive = (pathname, itemPath) => itemPath === '/'
  ? pathname === '/'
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

const Navbar = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [theme, setTheme] = useState(
    document.documentElement.getAttribute('data-theme') || 'autumn'
  );

  useEffect(() => {
    const observer = new MutationObserver(() => {
      const currentTheme = document.documentElement.getAttribute('data-theme');
      setTheme(currentTheme);
    });

    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });

    return () => observer.disconnect();
  }, []);

  const logo = theme === 'halloween' ? tracs_dark : tracs;

  useEffect(() => {
    let active = true;
    restoreSessionAndCurrency().then(() => { if (active) setAuthReady(true); }).catch((error) => {
      clearAccessToken();
      if (active && error.response?.status === 401) navigate('/login', { replace: true });
      else if (active) setAuthReady(true);
    });
    return () => { active = false; };
  }, [navigate]);

  if (!authReady) return <div className="grid min-h-screen place-items-center bg-base-200"><span className="loading loading-spinner loading-lg text-primary" aria-label="Restoring session" /></div>;

  return (
    <div className="flex lg:flex-row h-screen w-full">
      {/* Sidebar */}
      <div
        className={`hidden lg:flex flex-col h-screen bg-base-100 shadow-md transition-all duration-300 ${
          collapsed ? "w-20 items-center px-4" : "w-60 items-start px-4"
        }`}
      >
        {/* Toggle Button */}
        <div className="w-full flex justify-end py-2">
          <button
            className="btn btn-xs btn-ghost"
            onClick={() => setCollapsed(!collapsed)}
            aria-label="Toggle Sidebar"
          >
            {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
        </div>

        {/* Logo */}
        <div className="mb-6 w-full flex justify-center">
          {!collapsed ? (
            <img src={logo} alt="App Logo" className="w-25 mx-auto" />
          ) : (
            <img src={tracs_short} alt="App Logo" className="w-24" />
          )}
        </div>

        {/* Navigation */}
        <nav className="flex flex-col gap-2 w-full">
          {navItems.map((item) => {
            const isActive = isNavItemActive(location.pathname, item.path);
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`flex items-center ${
                  collapsed ? "justify-center" : "justify-start gap-3"
                } w-full px-2 py-2 rounded-lg transition-all font-medium ${
                  isActive ? "bg-primary text-primary-content" : "text-base-content hover:bg-base-300"
                }`}
              >
                {item.icon}
                {!collapsed && <span>{item.name}</span>}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-y-auto bg-base-200">

        {/* Mobile Topbar */}
        <div className="lg:hidden bg-base-100 shadow-md p-2 border-b sticky top-0 z-40 text-center">
          <img src={logo} alt="App Logo" className="w-24 mx-auto" />
        </div>

        {/* Page Content */}
        <div className="flex-1 p-4 pb-20 lg:pb-4">
          <Outlet />
        </div>

        {/* Bottom Navbar for Mobile */}
        <nav aria-label="Primary navigation" className="lg:hidden fixed bottom-0 left-0 right-0 z-50 flex gap-1 overflow-x-auto border-t bg-base-100 p-1 shadow-inner overscroll-x-contain">
          {navItems.map((item) => {
            const isActive = isNavItemActive(location.pathname, item.path);
            return (
              <Link
                key={item.path}
                to={item.path}
                aria-current={isActive ? 'page' : undefined}
                className={`btn btn-ghost min-w-[4.75rem] flex-none flex-col items-center gap-1 px-2 text-[10px] ${
                  isActive ? "bg-primary text-primary-content" : "text-base-content"
                }`}
              >
                {item.icon}
                <span className="max-w-[4.25rem] truncate">{item.name}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
};

export default Navbar;
