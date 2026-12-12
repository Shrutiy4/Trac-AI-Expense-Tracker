import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, FileImage, Trash2, UploadCloud } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/axios';
import { formatInPreferredTimeZone, formatReceiptDateInput } from '../utils/localDate';
import { useNativeDialog } from '../hooks/useNativeDialog';
import { createLatestRequest } from '../utils/latestRequest';
import { followStatusStream } from '../utils/statusStream';
import { getAccessToken } from '../lib/authToken';

const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];
const statusCopy = { UPLOADED: 'Saved · waiting for OCR', PROCESSING: 'Reading receipt details', PROCESSED: 'Ready to review', FAILED: 'Processing failed', DELETING: 'Deleting receipt', DELETE_FAILED: 'Deletion failed · retry available' };

export default function UploadBill() {
  const navigate = useNavigate();
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [receipt, setReceipt] = useState(null);
  const receiptId = receipt?.id;
  const receiptStatus = receipt?.status;
  const [history, setHistory] = useState({ items: [], hasMore: false, nextCursor: null });
  const [historyPage, setHistoryPage] = useState(1);
  const [historyCursors, setHistoryCursors] = useState({ 1: null });
  const [historyLoading, setHistoryLoading] = useState(true);
  const [statusStreamConnected, setStatusStreamConnected] = useState(false);
  const historyLoaded = useRef(false);
  const historyRequest = useRef(null);
  if (historyRequest.current === null) historyRequest.current = createLatestRequest();
  const [categories, setCategories] = useState([]);
  const [categoryError, setCategoryError] = useState('');
  const [fields, setFields] = useState({ title: '', amount: '', date: '', merchant: '', category: 'Other' });
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const receiptDeleteDialog = useNativeDialog(Boolean(deleteTarget), () => { if (!deleting) setDeleteTarget(null); });

  const loadCategories = useCallback(async () => {
    setCategoryError('');
    try {
      const { data } = await api.get('/meta/categories');
      setCategories(data);
    } catch {
      setCategories([]);
      setCategoryError('Categories could not be loaded. Retry or keep the receipt’s current category.');
    }
  }, []);
  useEffect(() => { loadCategories(); }, [loadCategories]);
  const loadHistory = useCallback(async () => {
    const controller = historyRequest.current.begin();
    if (!historyLoaded.current) setHistoryLoading(true);
    setHistoryError('');
    try {
      const { data } = await api.get('/ocr', { params: { limit: 10, cursor: historyCursors[historyPage] || undefined }, signal: controller.signal });
      if (historyRequest.current.isCurrent(controller)) {
        historyLoaded.current = true;
        setHistory(data);
      }
    } catch {
      if (!controller.signal.aborted && historyRequest.current.isCurrent(controller)) setHistoryError('Receipt history could not be loaded.');
    } finally {
      if (historyRequest.current.isCurrent(controller)) setHistoryLoading(false);
    }
  }, [historyCursors, historyPage]);
  useEffect(() => {
    loadHistory();
    return () => historyRequest.current?.abort();
  }, [loadHistory]);
  useEffect(() => {
    const hasPendingReceipt = history.items.some((item) => ['UPLOADED', 'PROCESSING'].includes(item.status));
    if (!hasPendingReceipt || statusStreamConnected) return undefined;
    const timer = window.setTimeout(loadHistory, 2000);
    return () => window.clearTimeout(timer);
  }, [history.items, loadHistory, statusStreamConnected]);
  useEffect(() => { if (!file) { setPreview(''); return undefined; } const url = URL.createObjectURL(file); setPreview(url); return () => URL.revokeObjectURL(url); }, [file]);
  useEffect(() => {
    if (!receiptId || !['UPLOADED', 'PROCESSING'].includes(receiptStatus)) return undefined;
    const controller = new AbortController();
    followStatusStream({
      url: `${api.defaults.baseURL}/ocr/${receiptId}/events`,
      token: getAccessToken(),
      signal: controller.signal,
      onConnection: setStatusStreamConnected,
      onStatus: (snapshot) => {
        setReceipt(snapshot);
        setError(snapshot.lastError || '');
        setHistory((current) => ({ ...current, items: current.items.map((item) => item.id === snapshot.id ? { ...item, ...snapshot } : item) }));
      },
    }).catch(() => setStatusStreamConnected(false));
    return () => controller.abort();
  }, [receiptId, receiptStatus]);
  useEffect(() => {
    if (!receiptId || !['UPLOADED', 'PROCESSING'].includes(receiptStatus) || statusStreamConnected) return undefined;
    const timer = window.setTimeout(async () => {
      try {
        const { data } = await api.get(`/ocr/${receiptId}`);
        setReceipt(data.receipt);
        setError(data.receipt.lastError || '');
      } catch (err) {
        setError(err.response?.data?.message || 'Receipt status could not be refreshed.');
      }
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [receiptId, receiptStatus, statusStreamConnected]);

  const chooseFile = (event) => {
    const nextFile = event.target.files?.[0];
    if (!nextFile) return;
    if (!ACCEPTED.includes(nextFile.type) || nextFile.size === 0 || nextFile.size > 5 * 1024 * 1024) {
      event.target.value = '';
      setFile(null);
      setPreview('');
      toast.error('Choose a non-empty JPEG, PNG, or WebP image that is 5 MB or smaller.');
      return;
    }
    setReceipt(null); setError(''); setFile(nextFile);
  };

  const upload = async (event) => {
    event.preventDefault();
    if (!file || busy) return;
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
    setFields({ title: extracted.title || '', amount: extracted.amount ?? '', date: formatReceiptDateInput(extracted.date), merchant: extracted.merchant || '', category: extracted.category || 'Other' });
  }, [receipt?.id, receipt?.status, receipt?.extracted]);

  const confirm = async (event) => {
    event.preventDefault();
    if (!receipt || busy) return;
    setBusy(true);
    try {
      const { data } = await api.post(`/ocr/${receipt.id}/confirm`, { ...fields, amount: Number(fields.amount) });
      toast.success(data.likelyDuplicate ? 'Expense saved and marked to review as a likely duplicate.' : data.idempotentReplay || data.exactDuplicate ? 'Existing matching expense linked.' : 'Expense added from receipt.');
      navigate('/expenses');
    } catch (err) { setError(err.response?.data?.message || 'Expense could not be confirmed.'); }
    finally { setBusy(false); }
  };

  const retryOcr = async () => {
    if (!receipt || busy) return;
    setBusy(true); setError('');
    try {
      const { data } = await api.post(`/ocr/${receipt.id}/retry`);
      setReceipt(data.receipt);
    } catch (err) { setError(err.response?.data?.message || 'Receipt retry could not be queued.'); }
    finally { setBusy(false); }
  };

  const removeReceipt = async () => {
    if (!deleteTarget || deleting) return;
    const item = deleteTarget;
    setDeleting(true);
    try {
      await api.delete(`/ocr/${item.id}`);
      setHistory((current) => ({ ...current, items: current.items.filter((receiptItem) => receiptItem.id !== item.id) }));
      if (receipt?.id === item.id) { setReceipt(null); setFile(null); setPreview(''); }
      setDeleteTarget(null);
      toast.success(item.confirmedExpense ? 'Receipt image and record deleted. The confirmed expense remains.' : 'Receipt deleted.');
    } catch (err) {
      setError(err.response?.data?.message || 'Receipt could not be deleted.');
      if (err.response?.status === 503) {
        setHistory((current) => ({ ...current, items: current.items.map((receiptItem) => receiptItem.id === item.id ? { ...receiptItem, status: 'DELETE_FAILED', deletionError: err.response?.data?.message || 'Receipt deletion failed. Retry later.' } : receiptItem) }));
        setDeleteTarget((current) => current?.id === item.id ? { ...current, status: 'DELETE_FAILED', deletionError: err.response?.data?.message || 'Receipt deletion failed. Retry later.' } : current);
      }
    }
    finally { setDeleting(false); }
  };

  return <main className="mx-auto max-w-4xl space-y-6">
    <header className="trac-panel p-5 sm:p-7"><p className="trac-eyebrow">Receipt capture</p><h2 className="mt-2 text-3xl font-semibold tracking-tight">Upload receipt</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-base-content/60">OCR runs in the background. Review every extracted field before adding an expense. Receipts help record cash purchases and keep purchase evidence for reimbursements, even when a bank statement is unavailable.</p></header>
    {!receipt && <section className="trac-panel"><form className="card-body gap-5 sm:p-7" onSubmit={upload}>
      <div className="rounded-2xl border-2 border-dashed border-base-300 bg-base-200 p-8 text-center"><UploadCloud className="mx-auto text-primary" size={38} /><p className="mt-3 font-semibold">Choose a receipt image</p><p className="mt-1 text-sm text-base-content/60">JPEG, PNG, or WebP · up to 5 MB</p><input aria-label="Receipt image file" type="file" accept="image/jpeg,image/png,image/webp" onChange={chooseFile} className="file-input file-input-bordered mt-5 w-full max-w-md" /></div>
      {preview && <div className="rounded-2xl bg-base-200 p-3"><img src={preview} alt="Receipt preview" className="mx-auto max-h-96 rounded-lg object-contain" /><p className="mt-2 flex items-center justify-center gap-2 text-sm text-base-content/65"><FileImage size={16} />{file?.name}</p></div>}
      {error && <div role="alert" className="alert alert-error">{error}</div>}
      <button className="btn btn-primary rounded-xl" disabled={!file || busy}>{busy ? 'Uploading…' : 'Upload and process'}</button>
    </form></section>}
    {receipt && <section className="trac-panel"><div className="card-body sm:p-7">
      <div className="flex items-center gap-3"><span className={`badge ${receipt.status === 'FAILED' ? 'badge-error' : receipt.status === 'PROCESSED' ? 'badge-success' : 'badge-info'} badge-lg`}>{statusCopy[receipt.status]}</span>{['UPLOADED', 'PROCESSING'].includes(receipt.status) && <span className="loading loading-spinner loading-sm" />}</div>
      {error && !['PROCESSED', 'FAILED'].includes(receipt.status) && <div role="alert" className="alert alert-error mt-3"><span>{error}</span>{['UPLOADED', 'PROCESSING'].includes(receipt.status) && <button className="btn btn-sm" onClick={async () => { try { const { data } = await api.get(`/ocr/${receipt.id}`); setReceipt(data.receipt); setError(''); } catch (err) { setError(err.response?.data?.message || 'Receipt status could not be refreshed.'); } }}>Refresh status</button>}</div>}
      {receipt.status === 'FAILED' && <div role="alert" className="alert alert-error mt-3"><span>{error || receipt.lastError || 'OCR could not process this receipt.'}</span><button className="btn btn-sm" disabled={busy} onClick={retryOcr}>{busy ? 'Queueing…' : 'Retry OCR'}</button><button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => { setReceipt(null); setFile(null); }}>Upload another</button></div>}
      {receipt.status === 'PROCESSED' && <>
        <div className="alert alert-info mt-3"><CheckCircle2 size={18} /><span>Review the extracted values. OCR can misread receipts; nothing is added until you confirm.</span></div>
        {preview && <img src={preview} alt="Uploaded receipt" className="mx-auto max-h-64 rounded-xl object-contain" />}
        <form onSubmit={confirm} className="mt-3 grid gap-4 sm:grid-cols-2">
          <label className="form-control sm:col-span-2"><span className="label-text mb-1">Expense title</span><input className="input input-bordered rounded-xl" maxLength="120" required value={fields.title} onChange={(event) => setFields({ ...fields, title: event.target.value })} /></label>
          <label className="form-control"><span className="label-text mb-1">Total amount ({receipt.extracted?.currency || 'INR'})</span><input className="input input-bordered rounded-xl" type="number" min="0.01" step="0.01" required value={fields.amount} onChange={(event) => setFields({ ...fields, amount: event.target.value })} /></label>
          <label className="form-control"><span className="label-text mb-1">Purchase date</span><input className="input input-bordered rounded-xl" type="date" required value={fields.date} onChange={(event) => setFields({ ...fields, date: event.target.value })} /></label>
          <label className="form-control"><span className="label-text mb-1">Merchant</span><input className="input input-bordered rounded-xl" maxLength="120" value={fields.merchant} onChange={(event) => setFields({ ...fields, merchant: event.target.value })} /></label>
          <label className="form-control"><span className="label-text mb-1">Category</span><select className="select select-bordered rounded-xl" value={fields.category} onChange={(event) => setFields({ ...fields, category: event.target.value })}>{fields.category && !categories.includes(fields.category) && <option value={fields.category}>{fields.category} (current)</option>}{categories.map((item) => <option key={item}>{item}</option>)}</select></label>
          {categoryError && <div className="alert alert-warning sm:col-span-2"><span>{categoryError}</span><button type="button" className="btn btn-sm" onClick={loadCategories}>Retry categories</button></div>}
          {error && <div role="alert" className="alert alert-error sm:col-span-2">{error}</div>}
          <div className="sm:col-span-2 flex flex-col-reverse justify-end gap-2 sm:flex-row"><button type="button" className="btn btn-ghost rounded-xl" onClick={() => { setReceipt(null); setFile(null); }}>Discard review</button><button className="btn btn-primary rounded-xl" disabled={busy}>{busy ? 'Saving…' : 'Confirm and add expense'}</button></div>
        </form>
      </>}
      {['UPLOADED', 'PROCESSING'].includes(receipt.status) && <p className="mt-2 text-sm text-base-content/60">The upload request has finished. This page checks processing status automatically.</p>}
    </div></section>}
    <section className="trac-panel"><div className="card-body"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Recent receipts</h2>{historyError && <button className="btn btn-sm btn-outline" onClick={loadHistory}>Retry history</button>}</div>{historyError && <p role="alert" className="text-sm text-error">{historyError}</p>}
      {historyLoading ? <div className="space-y-3 py-4" role="status" aria-label="Loading receipt history"><span className="sr-only">Loading receipt history</span><div className="skeleton h-12 w-full" /><div className="skeleton h-12 w-full" /></div> : history.items.length === 0 ? <p className="py-5 text-sm text-base-content/60">Uploaded receipts and their processing states will appear here.</p> : <ul className="divide-y divide-base-200">{history.items.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-medium">{item.extracted?.merchant || item.extracted?.title || `Receipt ${item.id.slice(-6)}`}</p><p className="text-xs text-base-content/60">{formatInPreferredTimeZone(item.createdAt, { dateStyle: 'medium' })}</p>{item.deletionError && <p className="mt-1 text-xs text-error">{item.deletionError}</p>}</div><div className="flex items-center gap-2"><span className={`badge ${item.status === 'FAILED' || item.status === 'DELETE_FAILED' ? 'badge-error' : item.status === 'PROCESSED' ? 'badge-success' : item.status === 'DELETING' ? 'badge-ghost' : 'badge-info'}`}>{statusCopy[item.status] || item.status}</span><button className="btn btn-sm btn-ghost" disabled={item.status === 'DELETING'} onClick={async () => { try { const { data } = await api.get(`/ocr/${item.id}`); setReceipt(data.receipt); setError(''); } catch (err) { setError(err.response?.data?.message || 'Receipt could not be opened.'); } }}>{item.status === 'PROCESSED' ? 'Review' : 'View'}</button><button className="btn btn-sm btn-ghost text-error" disabled={deleting || item.status === 'PROCESSING'} aria-label={`${item.status === 'DELETING' || item.status === 'DELETE_FAILED' ? 'Retry deletion of' : 'Delete receipt'} ${item.extracted?.merchant || item.originalName || item.id}`} title={item.status === 'DELETING' || item.status === 'DELETE_FAILED' ? 'Retry receipt deletion' : 'Delete receipt image and record'} onClick={() => setDeleteTarget(item)}><Trash2 size={16} /></button></div></li>)}</ul>}
      <div className="flex items-center justify-between border-t border-base-200 pt-3"><span className="text-xs text-base-content/60">Page {historyPage}</span><div className="join"><button className="btn btn-sm join-item" disabled={historyPage <= 1} onClick={() => { historyLoaded.current = false; setHistoryPage((value) => Math.max(1, value - 1)); }}>Previous</button><button className="btn btn-sm join-item" disabled={!history.hasMore} onClick={() => { historyLoaded.current = false; setHistoryCursors((value) => ({ ...value, [historyPage + 1]: history.nextCursor })); setHistoryPage((value) => value + 1); }}>Next</button></div></div>
    </div></section>
    {deleteTarget && <dialog {...receiptDeleteDialog} className="modal modal-open" aria-modal="true" aria-labelledby="delete-receipt-title"><div className="modal-box rounded-3xl"><h2 id="delete-receipt-title" className="text-xl font-bold">Delete this receipt?</h2><p className="mt-2 text-base-content/65">This removes the uploaded image and receipt record. {deleteTarget.confirmedExpense ? 'The confirmed expense will remain in your expense history.' : 'It will not create or remove an expense.'}</p>{(deleteTarget.status === 'DELETING' || deleteTarget.status === 'DELETE_FAILED') && <p className="mt-3 text-sm text-warning">A previous deletion did not finish. Retrying is safe; an already removed image will be treated as complete.</p>}{deleteTarget.deletionError && <p role="alert" className="alert alert-error mt-3 py-2 text-sm">{deleteTarget.deletionError}</p>}<div className="modal-action"><button type="button" className="btn btn-ghost rounded-xl" disabled={deleting} onClick={() => setDeleteTarget(null)}>Cancel</button><button type="button" className="btn btn-error rounded-xl" disabled={deleting} onClick={removeReceipt}>{deleting ? 'Deleting…' : deleteTarget.status === 'DELETE_FAILED' || deleteTarget.status === 'DELETING' ? 'Retry deletion' : 'Delete receipt'}</button></div></div><form method="dialog" className="modal-backdrop"><button type="button" disabled={deleting} aria-label="Close delete receipt dialog" onClick={() => setDeleteTarget(null)}>Close</button></form></dialog>}
  </main>;
}
