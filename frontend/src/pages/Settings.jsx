import { getAccessToken, clearAccessToken } from '../lib/authToken';
import React, { useEffect, useState } from 'react';
import {
  LogOut,
  Bell,
  Lock,
  Settings as GearIcon,
  Sun,
  User,
  Pencil,
  Check,
  X
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../lib/axios';
import { getPreferredTimeZone } from '../utils/localDate';
import { useNativeDialog } from '../hooks/useNativeDialog';

const timeZoneOptions = [...new Set(['UTC', ...(Intl.supportedValuesOf?.('timeZone') || [])])].sort();

const Settings = () => {
  const navigate = useNavigate();
  const [isDark, setIsDark] = useState(() => localStorage.getItem("theme") === "trac" || localStorage.getItem("theme") === "halloween");
  const [currency, setCurrency] = useState(localStorage.getItem("currency") || "INR");
  const [timeZone, setTimeZone] = useState(getPreferredTimeZone);

  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [step, setStep] = useState(1);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [currencyBusy, setCurrencyBusy] = useState(false);
  const [timeZoneBusy, setTimeZoneBusy] = useState(false);
  const [profileBusy, setProfileBusy] = useState(false);
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [notificationsBusy, setNotificationsBusy] = useState(false);
  const [userInfo, setUserInfo] = useState({ username: '', email: '' });
  const [profileState, setProfileState] = useState('loading');
  const [profileError, setProfileError] = useState('');
  const [profileRetry, setProfileRetry] = useState(0);
  const [editingField, setEditingField] = useState(null);
  const [tempValue, setTempValue] = useState('');

  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletePhrase, setDeletePhrase] = useState('');
  const [deleteAttempted, setDeleteAttempted] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const passwordDialog = useNativeDialog(showPasswordModal, () => { if (!passwordBusy) resetPasswordModal(); });
  const deleteAccountDialog = useNativeDialog(showDeleteModal, () => {
    if (!deleteAttempted && !deleteBusy) { setShowDeleteModal(false); setDeletePhrase(''); }
  });

  useEffect(() => {
    const token = getAccessToken();
    if (!token) return navigate('/login');
    const controller = new AbortController();
    setProfileState('loading');
    setProfileError('');
    const fetchUserInfo = async () => {
      try {
        const res = await api.get('/user/profile', {
          headers: {
            Authorization: `Bearer ${token}`,
          },
          signal: controller.signal,
        });
        setUserInfo(res.data);
        if (res.data.theme) setIsDark(res.data.theme === 'trac' || res.data.theme === 'halloween');
        const activeTimeZone = res.data.timeZone || getPreferredTimeZone();
        setTimeZone(activeTimeZone);
        localStorage.setItem('timeZone', activeTimeZone);
        setNotificationsEnabled(Boolean(res.data.notificationsEnabled));
        if (res.data.currency) setCurrency(res.data.currency);
        setProfileState('loaded');
      } catch (err) {
        if (!controller.signal.aborted) {
          setProfileState('error');
          setProfileError(err?.response?.data?.message || 'Account preferences could not be loaded. Retry to confirm the saved values before changing them.');
        }
      }
    };

    fetchUserInfo();
    return () => controller.abort();
  }, [navigate, profileRetry]);

  useEffect(() => {
    const newTheme = isDark ? 'trac' : 'autumn';
    document.documentElement.setAttribute('data-theme', newTheme);
    localStorage.setItem("theme", newTheme);
    if (profileState === 'loaded' && getAccessToken()) api.put('/user/settings/theme', { theme: newTheme }).catch(() => toast.error('Theme preference could not be saved.'));
  }, [isDark, profileState]);

  const handleCurrencyChange = async (e) => {
    const newCurrency = e.target.value;
    const token = getAccessToken();
    setCurrencyBusy(true);
    try {
      const { data } = await api.put('/user/settings/currency', { currency: newCurrency }, { headers: { Authorization: `Bearer ${token}` } });
      setCurrency(data.currency);
      localStorage.setItem('currency', data.currency);
      toast.success('Preferred currency updated. Existing records and budgets keep their saved currencies.');
    } catch (err) { toast.error(err.response?.data?.message || 'Currency update failed'); }
    finally { setCurrencyBusy(false); }
  };

  const handleNotificationsChange = async (event) => {
    const enabled = event.target.checked;
    setNotificationsBusy(true);
    try {
      const { data } = await api.put('/user/settings/notifications', { enabled });
      setNotificationsEnabled(data.enabled);
      window.dispatchEvent(new CustomEvent('trac:notifications-preference-updated', { detail: data.enabled }));
      toast.success(data.enabled ? 'In-app attention badge enabled.' : 'In-app attention badge disabled.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Notification preference could not be saved.');
    } finally { setNotificationsBusy(false); }
  };

  const handleTimeZoneChange = async (event) => {
    const selected = event.target.value;
    setTimeZoneBusy(true);
    try {
      const { data } = await api.put('/user/settings/time-zone', { timeZone: selected });
      setTimeZone(data.timeZone);
      localStorage.setItem('timeZone', data.timeZone);
      toast.success('Reporting time zone updated.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Time zone preference could not be saved.');
    } finally { setTimeZoneBusy(false); }
  };

  const handleLogout = async () => {
    try {
      await api.post('/auth/logout');
      clearAccessToken();
      localStorage.removeItem('user');
      localStorage.removeItem('timeZone');
      navigate('/login');
    } catch (error) {
      if (error.response?.data?.code === 'SESSION_REVOCATION_UNCONFIRMED') {
        clearAccessToken();
        localStorage.removeItem('user');
        localStorage.removeItem('timeZone');
        navigate('/login');
        toast.error('You are signed out on this device, but server-side session revocation could not be confirmed.');
      } else {
        toast.error('Could not reach the session service. You are still signed in; retry logout when the connection returns.');
      }
    }
  };

  const verifyOldPassword = async () => {
    const token = getAccessToken();
    setPasswordBusy(true);
    try {
      await api.post('/user/verify-password', { oldPassword }, {
        headers: { Authorization: `Bearer ${token}` },
      });
      toast.success("Old password verified!");
      setStep(2);
    } catch (err) {
      toast.error(err?.response?.data?.message || "Incorrect old password");
    } finally { setPasswordBusy(false); }
  };

  const updateNewPassword = async () => {
    if (newPassword.length < 12 || new TextEncoder().encode(newPassword).length > 72) {
      toast.error('Use at least 12 characters and no more than 72 UTF-8 bytes.');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('The new password fields do not match.');
      return;
    }
    const token = getAccessToken();
    setPasswordBusy(true);
    try {
      await api.put('/user/change-password', {
        oldPassword,
        newPassword,
      }, {
        headers: { Authorization: `Bearer ${token}` },
      });
      toast.success("Password updated. Sign in again to continue.");
      setShowPasswordModal(false);
      setStep(1);
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
      clearAccessToken();
      localStorage.removeItem('timeZone');
      navigate('/login', { replace: true });
    } catch (err) {
      toast.error(err?.response?.data?.message || "Password change failed");
    } finally { setPasswordBusy(false); }
  };

  const settings = [
    {
      title: 'Theme',
      description: 'Light / Dark mode',
      icon: <Sun className="text-warning" size={20} />,
      action: (
        <input
          type="checkbox"
          className="toggle toggle-sm toggle-primary"
          checked={isDark}
          onChange={() => setIsDark(!isDark)}
        />
      ),
    },
    {
      title: 'Preferred Currency',
      description: 'Used for new records; existing amounts are not converted',
      icon: <GearIcon className="text-success" size={20} />,
      action: (
        <select
          className="select select-xs select-success w-20 md:w-40"
          value={currency}
          disabled={currencyBusy}
          onChange={handleCurrencyChange}
        >
          <option value="INR">₹ INR – Indian Rupee</option>
          <option value="USD">$ USD – US Dollar</option>
          <option value="EUR">€ EUR – Euro</option>
          <option value="GBP">£ GBP – British Pound</option>
          <option value="JPY">¥ JPY – Japanese Yen</option>
          <option value="AUD">$ AUD – Australian Dollar</option>
          <option value="CAD">$ CAD – Canadian Dollar</option>
          <option value="CHF">CHF – Swiss Franc</option>
          <option value="CNY">¥ CNY – Chinese Yuan</option>
          <option value="SGD">$ SGD – Singapore Dollar</option>
          <option value="NZD">$ NZD – New Zealand Dollar</option>
          <option value="ZAR">R ZAR – South African Rand</option>
          <option value="SEK">kr SEK – Swedish Krona</option>
          <option value="NOK">kr NOK – Norwegian Krone</option>
          <option value="BRL">R$ BRL – Brazilian Real</option>
          <option value="RUB">₽ RUB – Russian Ruble</option>
          <option value="MXN">$ MXN – Mexican Peso</option>
          <option value="HKD">$ HKD – Hong Kong Dollar</option>
          <option value="KRW">₩ KRW – South Korean Won</option>
          <option value="TRY">₺ TRY – Turkish Lira</option>
          <option value="THB">฿ THB – Thai Baht</option>
          <option value="IDR">Rp IDR – Indonesian Rupiah</option>
          <option value="MYR">RM MYR – Malaysian Ringgit</option>
          <option value="PHP">₱ PHP – Philippine Peso</option>
          <option value="VND">₫ VND – Vietnamese Dong</option>
          <option value="PLN">zł PLN – Polish Złoty</option>
          <option value="DKK">kr DKK – Danish Krone</option>
          <option value="HUF">Ft HUF – Hungarian Forint</option>
          <option value="CZK">Kč CZK – Czech Koruna</option>
          <option value="AED">د.إ AED – UAE Dirham</option>
          <option value="SAR">﷼ SAR – Saudi Riyal</option>
          <option value="EGP">£ EGP – Egyptian Pound</option>
          <option value="NGN">₦ NGN – Nigerian Naira</option>
          <option value="PKR">₨ PKR – Pakistani Rupee</option>
          <option value="BDT">৳ BDT – Bangladeshi Taka</option>
          <option value="LKR">Rs LKR – Sri Lankan Rupee</option>
          <option value="KWD">د.ك KWD – Kuwaiti Dinar</option>
          <option value="QAR">ر.ق QAR – Qatari Riyal</option>
          <option value="MAD">د.م MAD – Moroccan Dirham</option>
        </select>
      ),
    },
    {
      title: 'Reporting Time Zone',
      description: 'Controls calendar days and reporting periods across devices',
      icon: <GearIcon className="text-success" size={20} />,
      action: (
        <select aria-label="Reporting time zone" className="select select-xs select-success max-w-48" value={timeZone} disabled={timeZoneBusy} onChange={handleTimeZoneChange}>
          {!timeZoneOptions.includes(timeZone) && <option value={timeZone}>{timeZone}</option>}
          {timeZoneOptions.map((zone) => <option key={zone} value={zone}>{zone.replaceAll('_', ' ')}</option>)}
        </select>
      ),
    },
    {
      title: 'In-app attention badge',
      description: 'Show unresolved review and import counts; no email or push messages are sent',
      icon: <Bell className="text-warning" size={20} />,
      action: <input aria-label="Enable in-app attention badge" type="checkbox" className="toggle toggle-sm toggle-primary" checked={notificationsEnabled} disabled={notificationsBusy} onChange={handleNotificationsChange} />,
    },
    {
      title: 'Change Password',
      description: 'Update login password',
      icon: <Lock className="text-error" size={20} />,
      action: (
        <button
          className="btn btn-xs btn-outline btn-error"
          onClick={() => setShowPasswordModal(true)}
        >
          Change
        </button>
      ),
    },
    {
      title: 'Logout',
      description: 'Sign out of your account',
      icon: <LogOut className="text-secondary" size={20} />,
      action: (
        <button
          className="btn btn-xs btn-outline btn-secondary"
          onClick={handleLogout}
        >
          Logout
        </button>
      ),
    },
    {
      title: 'Delete Account',
      description: 'Permanently delete your account and data',
      icon: <User className="text-error" size={20} />,
      action: (
        <button
          className="btn btn-xs btn-outline btn-error"
          onClick={() => setShowDeleteModal(true)}
        >
          Delete
        </button>
      ),
    },

  ];

  const handleEditClick = (field) => {
    setEditingField(field);
    setTempValue(userInfo[field]);
  };

  const handleSaveEdit = async (field) => {
    const token = getAccessToken();
    setProfileBusy(true);
    try {
      const res = await api.put('/user/profile', {
        [field]: tempValue
      }, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setUserInfo(res.data);
      try { localStorage.setItem('user', JSON.stringify(res.data)); } catch { /* in-memory shell sync still updates this session */ }
      window.dispatchEvent(new CustomEvent('trac:user-profile-updated', { detail: res.data }));
      setEditingField(null);
      toast.success(`${field.charAt(0).toUpperCase() + field.slice(1)} updated successfully!`);
    } catch (err) {
      toast.error(err?.response?.data?.message || `Failed to update ${field}`);
    } finally { setProfileBusy(false); }
  };

  const handleCancelEdit = () => {
    setEditingField(null);
    setTempValue('');
  };

  const resetPasswordModal = () => {
    if (passwordBusy) return;
    setShowPasswordModal(false);
    setStep(1);
    setOldPassword('');
    setNewPassword('');
    setConfirmPassword('');
  };

  const handleDeleteAccount = async () => {
    if (deletePhrase !== 'DELETE' || deleteBusy) return;
    setDeleteAttempted(true);
    setDeleteBusy(true);
    try {
      await api.delete('/user/delete');
      await api.post('/auth/logout').catch(() => {});
      toast.success('Account deleted.');
      clearAccessToken();
      localStorage.removeItem('timeZone');
      navigate('/login', { replace: true });
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Account deletion failed. Retry here after resolving the issue.');
    } finally { setDeleteBusy(false); }
  };

  return (
    <main className="mx-auto max-w-6xl space-y-6">
      <header><p className="trac-eyebrow">Account</p><h2 className="mt-2 text-3xl font-semibold tracking-tight">Settings</h2><p className="mt-2 text-sm text-base-content/60">Manage your profile, preferences, and account security.</p></header>

      <div className="grid gap-4 lg:grid-cols-3">
        {profileState === 'loading' ? <div className="trac-panel grid min-h-48 place-items-center p-6" role="status"><span className="loading loading-spinner loading-md text-primary" aria-label="Loading account profile" /></div> : profileState === 'error' ? <div className="trac-panel flex min-h-48 items-center justify-center p-6 text-center"><p className="text-sm text-base-content/60">Profile details are unavailable until account preferences load.</p></div> : <div className="trac-panel flex items-center justify-center py-6 text-center">
          <div className="flex flex-col items-center space-y-2 w-full px-4">
            <div className="w-16 h-16 rounded-full bg-primary text-white flex items-center justify-center">
              <User size={35} />
            </div>
            
            {/* Username with edit option */}
            <div className="flex items-center gap-0">
              {editingField === 'username' ? (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    className="input input-sm input-bordered w-[80%] text-center"
                    value={tempValue}
                    onChange={(e) => setTempValue(e.target.value)}
                  />
                  <button type="button" disabled={profileBusy}
                    className="btn btn-circle btn-success btn-xs"
                    onClick={() => handleSaveEdit('username')}
                    ><Check size={14} /></button>
                  <button type="button" disabled={profileBusy}
                    className="btn btn-circle btn-error btn-xs"
                    onClick={handleCancelEdit}
                    ><X size={14} /></button>
                </div>
              ) : (
                <>
                  <h2 className="text-md font-semibold">{userInfo.username}</h2>
                  <button type="button" disabled={profileBusy}
                    className="btn btn-circle btn-ghost btn-xs"
                    onClick={() => handleEditClick('username')}
                  >
                    <Pencil size={12} />
                  </button>
                </>
              )}
            </div>
            
            {/* Email with edit option */}
            <div className="flex items-center gap-0">
              {editingField === 'email' ? (
                <div className="flex items-center gap-2">
                  <input
                    type="email"
                    className="input input-sm input-bordered w-[80%] text-center"
                    value={tempValue}
                    onChange={(e) => setTempValue(e.target.value)}
                  />
                  <button type="button" disabled={profileBusy}
                    className="btn btn-circle btn-success btn-xs"
                    onClick={() => handleSaveEdit('email')}
                    ><Check size={14} /></button>
                  <button type="button" disabled={profileBusy}
                    className="btn btn-circle btn-error btn-xs"
                    onClick={handleCancelEdit}
                    ><X size={14} /></button>
                </div>
              ) : (
                <>
                  <p className="text-sm text-base-content/70">{userInfo.email}</p>
                  <button type="button" disabled={profileBusy}
                    className="btn btn-circle btn-ghost btn-xs"
                    onClick={() => handleEditClick('email')}
                  >
                    <Pencil size={12} />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>}

        <div className="space-y-2 lg:col-span-2">
          {profileState === 'loading' ? <div className="space-y-2" role="status" aria-label="Loading saved preferences">{Array.from({ length: 5 }, (_, index) => <div key={index} className="trac-panel h-20 animate-pulse" />)}</div> : profileState === 'error' ? <div role="alert" className="alert alert-error items-start"><div className="flex-1"><p className="font-semibold">Saved preferences unavailable</p><p className="text-sm">{profileError}</p></div><button type="button" className="btn btn-sm" onClick={() => setProfileRetry((value) => value + 1)}>Retry</button></div> : settings.map((item, index) => (
            <div
              key={index}
              className="trac-panel flex items-center justify-between gap-4 p-4"
            >
              <div className="flex items-center gap-3">
                {item.icon}
                <div className="text-md">
                  <div className="font-medium">{item.title}</div>
                  <div className="text-sm text-base-content/70">{item.description}</div>
                </div>
              </div>
              {item.action}
            </div>
          ))}
        </div>
      </div>

      {showPasswordModal && (
        <dialog {...passwordDialog} className="modal modal-open" aria-modal="true" aria-labelledby="change-password-title">
          <div className="modal-box max-w-md">
            <h3 id="change-password-title" className="font-bold text-lg mb-2">Change Password</h3>
            {step === 1 ? (
              <form onSubmit={(event) => { event.preventDefault(); verifyOldPassword(); }}>
                <label className="form-control"><span className="label-text mb-2">Enter your current password</span><input autoFocus required type="password" autoComplete="current-password" className="input input-bordered w-full" value={oldPassword} onChange={(event) => setOldPassword(event.target.value)} /></label>
                <div className="modal-action"><button className="btn btn-primary btn-sm" type="submit" disabled={passwordBusy}>{passwordBusy ? 'Checking…' : 'Continue'}</button><button type="button" className="btn btn-sm" disabled={passwordBusy} onClick={resetPasswordModal}>Cancel</button></div>
              </form>
            ) : (
              <form onSubmit={(event) => { event.preventDefault(); updateNewPassword(); }} className="space-y-3">
                <label className="form-control"><span className="label-text mb-2">New password</span><input autoFocus required type="password" autoComplete="new-password" minLength={12} maxLength={72} className="input input-bordered w-full" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /><span className="mt-1 text-xs text-base-content/50">At least 12 characters and at most 72 UTF-8 bytes.</span></label>
                <label className="form-control"><span className="label-text mb-2">Confirm new password</span><input required type="password" autoComplete="new-password" minLength={12} maxLength={72} className="input input-bordered w-full" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></label>
                <div className="modal-action"><button className="btn btn-primary btn-sm" type="submit" disabled={passwordBusy}>{passwordBusy ? 'Updating…' : 'Update password'}</button><button type="button" className="btn btn-sm" disabled={passwordBusy} onClick={resetPasswordModal}>Cancel</button></div>
              </form>
            )}
          </div>
          <form method="dialog" className="modal-backdrop"><button type="button" aria-label="Close password dialog" disabled={passwordBusy} onClick={resetPasswordModal}>Close</button></form>
        </dialog>
      )}

      {showDeleteModal && (
        <dialog {...deleteAccountDialog} className="modal modal-open" aria-modal="true" aria-labelledby="delete-account-title">
          <div className="modal-box max-w-md">
            <h3 id="delete-account-title" className="font-bold text-lg text-error mb-3">Confirm Account Deletion</h3>
            <p className="text-sm text-base-content/70">This permanently deletes your account and financial data. If an upload or background job is still running, Trac will keep this dialog open so you can retry after it finishes.</p>
            <label className="form-control mt-4"><span className="label-text mb-2">Type DELETE to confirm</span><input autoFocus className="input input-bordered" value={deletePhrase} onChange={(event) => setDeletePhrase(event.target.value)} autoComplete="off" disabled={deleteBusy} /></label>
            {deleteAttempted && <p role="status" className="mt-2 text-xs text-warning">Deletion has been requested. Keep this dialog open and retry until the account is removed.</p>}
            <div className="modal-action"><button type="button" className="btn btn-error btn-sm" disabled={deletePhrase !== 'DELETE' || deleteBusy} onClick={handleDeleteAccount}>{deleteBusy ? 'Deleting…' : deleteAttempted ? 'Retry deletion' : 'Delete account'}</button>{!deleteAttempted && <button type="button" className="btn btn-sm" disabled={deleteBusy} onClick={() => { setShowDeleteModal(false); setDeletePhrase(''); }}>Cancel</button>}</div>
          </div>
          {!deleteAttempted && <form method="dialog" className="modal-backdrop"><button type="button" aria-label="Close delete account dialog" onClick={() => { setShowDeleteModal(false); setDeletePhrase(''); }}>Close</button></form>}
        </dialog>
      )}

    </main>
  );
};

export default Settings;
