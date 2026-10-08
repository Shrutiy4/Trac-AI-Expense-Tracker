import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, FileImage, Trash2, UploadCloud } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/axios';

const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];
const statusCopy = { UPLOADED: 'Saved · waiting for OCR', PROCESSING: 'Reading receipt details', PROCESSED: 'Ready to review', FAILED: 'Processing failed', DELETING: 'Deleting receipt' };
const dateValue = (date) => date ? new Date(date).toISOString().slice(0, 10) : '';

export default function UploadBill() {
  const navigate = useNavigate();
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [receipt, setReceipt] = useState(null);
  const [history, setHistory] = useState({ items: [], hasMore: false, nextCursor: null });
  const [historyPage, setHistoryPage] = useState(1);
  const [historyCursors, setHistoryCursors] = useState({ 1: null });
  const [categories, setCategories] = useState([]);
  const [fields, setFields] = useState({ title: '', amount: '', date: '', merchant: '', category: 'Other' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);

  useEffect(() => { api.get('/meta/categories').then(({ data }) => setCategories(data)).catch(() => {}); }, []);
  const loadHistory = useCallback(async () => {
    try { const { data } = await api.get('/ocr', { params: { limit: 10, cursor: historyCursors[historyPage] || undefined } }); setHistory(data); }
    catch { setError('Receipt history could not be loaded.'); }
  }, [historyCursors, historyPage]);
  useEffect(() => { loadHistory(); }, [loadHistory]);
  useEffect(() => { if (!file) { setPreview(''); return undefined; } const url = URL.createObjectURL(file); setPreview(url); return () => URL.revokeObjectURL(url); }, [file]);
  useEffect(() => {
    if (!receipt || !['UPLOADED', 'PROCESSING'].includes(receipt.status)) return undefined;
    const timer = window.setTimeout(async () => {
      try { const { data } = await api.get(`/ocr/${receipt.id}`); setReceipt(data.receipt); setError(''); }
      catch (err) { setError(err.response?.data?.message || 'Receipt status could not be refreshed.'); }
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [receipt]);

  const chooseFile = (event) => {
    const nextFile = event.target.files?.[0];
    if (!nextFile) return;
    if (!ACCEPTED.includes(nextFile.type) || nextFile.size > 5 * 1024 * 1024) { toast.error('Choose a JPEG, PNG, or WebP image under 5 MB.'); return; }
    setReceipt(null); setError(''); setFile(nextFile);
  };

  const upload = async (event) => {
    event.preventDefault();
    if (!file) return;
    setBusy(true); setError('');
    const formData = new FormData(); formData.append('document', file);
    try {
      const { data } = await api.post('/ocr/upload', formData);
      setReceipt(data.receipt);
      await loadHistory();
      toast.success('Receipt saved. OCR is processing in the background.');
    } catch (err) { setError(err.response?.data?.message || 'Receipt could not be uploaded.'); }
    finally { setBusy(false); }
  };

  useEffect(() => {
    if (receipt?.status !== 'PROCESSED') return;
    const extracted = receipt.extracted || {};
    setFields({ title: extracted.title || '', amount: extracted.amount ?? '', date: dateValue(extracted.date), merchant: extracted.merchant || '', category: extracted.category || 'Other' });
  }, [receipt?.id, receipt?.status, receipt?.extracted]);

  const confirm = async (event) => {
    event.preventDefault();
    if (!receipt) return;
    setBusy(true);
    try {
      const { data } = await api.post(`/ocr/${receipt.id}/confirm`, { ...fields, amount: Number(fields.amount) });
      toast.success(data.likelyDuplicate ? 'Expense saved and marked to review as a likely duplicate.' : data.idempotentReplay || data.exactDuplicate ? 'Existing matching expense linked.' : 'Expense added from receipt.');
      navigate('/expenses');
    } catch (err) { setError(err.response?.data?.message || 'Expense could not be confirmed.'); }
    finally { setBusy(false); }
  };

  const removeReceipt = async () => {
    if (!deleteTarget) return;
    const item = deleteTarget;
    try {
      await api.delete(`/ocr/${item.id}`);
      setHistory((current) => ({ ...current, items: current.items.filter((receiptItem) => receiptItem.id !== item.id) }));
      if (receipt?.id === item.id) { setReceipt(null); setFile(null); setPreview(''); }
      setDeleteTarget(null);
      toast.success(item.confirmedExpense ? 'Receipt image and record deleted. The confirmed expense remains.' : 'Receipt deleted.');
    } catch (err) { setError(err.response?.data?.message || 'Receipt could not be deleted.'); }
  };

  return <main className="mx-auto max-w-3xl space-y-6 p-2 sm:p-4">
    <button onClick={() => navigate(-1)} className="btn btn-sm btn-ghost"><ArrowLeft size={18} /> Back</button>
    <header className="rounded-3xl bg-base-100 p-6 shadow-sm"><p className="text-sm font-semibold uppercase tracking-[0.18em] text-primary">Receipt capture</p><h1 className="mt-1 text-3xl font-bold">Upload receipt</h1><p className="mt-2 text-base-content/60">OCR runs in the background. Check the extracted fields before adding an expense.</p></header>
    {!receipt && <section className="card border border-base-300 bg-base-100 shadow-sm"><form className="card-body gap-5" onSubmit={upload}>
      <div className="rounded-2xl border-2 border-dashed border-base-300 bg-base-200 p-8 text-center"><UploadCloud className="mx-auto text-primary" size={38} /><p className="mt-3 font-semibold">Choose a receipt image</p><p className="mt-1 text-sm text-base-content/60">JPEG, PNG, or WebP · up to 5 MB</p><input aria-label="Receipt image file" type="file" accept="image/jpeg,image/png,image/webp" onChange={chooseFile} className="file-input file-input-bordered mt-5 w-full max-w-md" /></div>
      {preview && <div className="rounded-2xl bg-base-200 p-3"><img src={preview} alt="Receipt preview" className="mx-auto max-h-96 rounded-lg object-contain" /><p className="mt-2 flex items-center justify-center gap-2 text-sm text-base-content/65"><FileImage size={16} />{file?.name}</p></div>}
      {error && <div role="alert" className="alert alert-error">{error}</div>}
      <button className="btn btn-primary rounded-xl" disabled={!file || busy}>{busy ? 'Uploading…' : 'Upload and process'}</button>
    </form></section>}
    {receipt && <section className="card border border-base-300 bg-base-100 shadow-sm"><div className="card-body">
      <div className="flex items-center gap-3"><span className={`badge ${receipt.status === 'FAILED' ? 'badge-error' : receipt.status === 'PROCESSED' ? 'badge-success' : 'badge-info'} badge-lg`}>{statusCopy[receipt.status]}</span>{['UPLOADED', 'PROCESSING'].includes(receipt.status) && <span className="loading loading-spinner loading-sm" />}</div>
      {receipt.status === 'FAILED' && <div role="alert" className="alert alert-error mt-3"><span>{receipt.lastError || 'OCR could not process this receipt.'}</span><button className="btn btn-sm" onClick={async () => { try { const { data } = await api.post(`/ocr/${receipt.id}/retry`); setReceipt(data.receipt); setError(''); } catch (err) { setError(err.response?.data?.message || 'Receipt retry could not be queued.'); } }}>Retry OCR</button><button className="btn btn-sm btn-ghost" onClick={() => { setReceipt(null); setFile(null); }}>Upload another</button></div>}
      {receipt.status === 'PROCESSED' && <>
        <div className="alert alert-info mt-3"><CheckCircle2 size={18} /><span>Review the extracted values. OCR can misread receipts; nothing is added until you confirm.</span></div>
        {preview && <img src={preview} alt="Uploaded receipt" className="mx-auto max-h-64 rounded-xl object-contain" />}
        <form onSubmit={confirm} className="mt-3 grid gap-4 sm:grid-cols-2">
          <label className="form-control sm:col-span-2"><span className="label-text mb-1">Expense title</span><input className="input input-bordered rounded-xl" maxLength="120" required value={fields.title} onChange={(event) => setFields({ ...fields, title: event.target.value })} /></label>
          <label className="form-control"><span className="label-text mb-1">Total amount ({receipt.extracted?.currency || 'INR'})</span><input className="input input-bordered rounded-xl" type="number" min="0.01" step="0.01" required value={fields.amount} onChange={(event) => setFields({ ...fields, amount: event.target.value })} /></label>
          <label className="form-control"><span className="label-text mb-1">Purchase date</span><input className="input input-bordered rounded-xl" type="date" required value={fields.date} onChange={(event) => setFields({ ...fields, date: event.target.value })} /></label>
          <label className="form-control"><span className="label-text mb-1">Merchant</span><input className="input input-bordered rounded-xl" maxLength="120" value={fields.merchant} onChange={(event) => setFields({ ...fields, merchant: event.target.value })} /></label>
          <label className="form-control"><span className="label-text mb-1">Category</span><select className="select select-bordered rounded-xl" value={fields.category} onChange={(event) => setFields({ ...fields, category: event.target.value })}>{categories.map((item) => <option key={item}>{item}</option>)}</select></label>
          {error && <div role="alert" className="alert alert-error sm:col-span-2">{error}</div>}
          <div className="sm:col-span-2 flex flex-col-reverse justify-end gap-2 sm:flex-row"><button type="button" className="btn btn-ghost rounded-xl" onClick={() => { setReceipt(null); setFile(null); }}>Discard review</button><button className="btn btn-primary rounded-xl" disabled={busy}>{busy ? 'Saving…' : 'Confirm and add expense'}</button></div>
        </form>
      </>}
      {['UPLOADED', 'PROCESSING'].includes(receipt.status) && <p className="mt-2 text-sm text-base-content/60">The upload request has finished. This page checks processing status automatically.</p>}
    </div></section>}
    <section className="card border border-base-300 bg-base-100 shadow-sm"><div className="card-body"><h2 className="card-title">Recent receipts</h2>
      {history.items.length === 0 ? <p className="py-5 text-sm text-base-content/60">Uploaded receipts and their processing states will appear here.</p> : <ul className="divide-y divide-base-200">{history.items.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-medium">{item.extracted?.merchant || item.extracted?.title || `Receipt ${item.id.slice(-6)}`}</p><p className="text-xs text-base-content/60">{new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(new Date(item.createdAt))}</p></div><div className="flex items-center gap-2"><span className={`badge ${item.status === 'FAILED' ? 'badge-error' : item.status === 'PROCESSED' ? 'badge-success' : item.status === 'DELETING' ? 'badge-ghost' : 'badge-info'}`}>{item.status}</span><button className="btn btn-sm btn-ghost" disabled={item.status === 'DELETING'} onClick={async () => { try { const { data } = await api.get(`/ocr/${item.id}`); setReceipt(data.receipt); setError(''); } catch (err) { setError(err.response?.data?.message || 'Receipt could not be opened.'); } }}>{item.status === 'PROCESSED' ? 'Review' : 'View'}</button><button className="btn btn-sm btn-ghost text-error" disabled={item.status === 'PROCESSING' || item.status === 'DELETING'} aria-label={`Delete receipt ${item.extracted?.merchant || item.originalName || item.id}`} title="Delete receipt image and record" onClick={() => setDeleteTarget(item)}><Trash2 size={16} /></button></div></li>)}</ul>}
      <div className="flex items-center justify-between border-t border-base-200 pt-3"><span className="text-xs text-base-content/60">Page {historyPage}</span><div className="join"><button className="btn btn-sm join-item" disabled={historyPage <= 1} onClick={() => setHistoryPage((value) => Math.max(1, value - 1))}>Previous</button><button className="btn btn-sm join-item" disabled={!history.hasMore} onClick={() => { setHistoryCursors((value) => ({ ...value, [historyPage + 1]: history.nextCursor })); setHistoryPage((value) => value + 1); }}>Next</button></div></div>
    </div></section>
    {deleteTarget && <dialog className="modal modal-open" aria-labelledby="delete-receipt-title"><div className="modal-box rounded-3xl"><h2 id="delete-receipt-title" className="text-xl font-bold">Delete this receipt?</h2><p className="mt-2 text-base-content/65">This removes the uploaded image and receipt record. {deleteTarget.confirmedExpense ? 'The confirmed expense will remain in your expense history.' : 'It will not create or remove an expense.'}</p><div className="modal-action"><button className="btn btn-ghost rounded-xl" onClick={() => setDeleteTarget(null)}>Cancel</button><button className="btn btn-error rounded-xl" onClick={removeReceipt}>Delete receipt</button></div></div><form method="dialog" className="modal-backdrop"><button aria-label="Close dialog" onClick={() => setDeleteTarget(null)}>Close</button></form></dialog>}
  </main>;
}
