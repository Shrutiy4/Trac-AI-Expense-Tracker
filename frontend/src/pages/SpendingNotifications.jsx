import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../lib/axios';

export default function SpendingNotifications() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    api.get('/notifications', { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) { setItems(data.items); setError(''); }
    }).catch(() => { if (!controller.signal.aborted) setError('Notifications could not be loaded.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [revision]);
  const markRead = async (id) => {
    if (busy) return;
    setBusy(id);
    try {
      await api.patch(`/notifications/${id}/read`);
      setRevision((value) => value + 1);
    } catch { setError('Notification could not be updated. Please retry.'); }
    finally { setBusy(null); }
  };
  return <main className="mx-auto max-w-3xl space-y-5">
    <header><p className="trac-eyebrow">Your activity</p><h1 className="mt-2 text-3xl font-semibold">Spending notifications</h1><p className="mt-2 text-sm text-base-content/60">Observations from your recorded expenses. Manage delivery in <Link className="link" to="/settings">Settings</Link>.</p></header>
    {loading && <p role="status">Loading notifications…</p>}
    {error && <div role="alert" className="alert alert-error">{error}<button className="btn btn-sm" onClick={() => setRevision((value) => value + 1)}>Retry</button></div>}
    {!loading && !error && !items.length && <p className="trac-panel p-5">No spending notifications yet. Enable them in Settings to receive observations when rules match.</p>}
    <ul className="space-y-3">{items.map((item) => <li key={item._id} className="trac-panel p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs text-base-content/55">{item.period} · {item.readAt ? 'Read' : 'Unread'}</span>{!item.readAt && <button className="btn btn-ghost btn-sm" disabled={Boolean(busy)} onClick={() => markRead(item._id)}>Mark read</button>}</div>
      <p className="mt-2 text-sm">{item.message}</p><Link className="link mt-3 inline-block text-sm" to="/analytics">View supporting analytics</Link>
    </li>)}</ul>
  </main>;
}
