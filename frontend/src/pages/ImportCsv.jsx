import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, FileSpreadsheet, RefreshCw, UploadCloud } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/axios';
import { formatInPreferredTimeZone } from '../utils/localDate';
import { createLatestRequest } from '../utils/latestRequest';
import { followStatusStream } from '../utils/statusStream';
import { getAccessToken } from '../lib/authToken';

const optionalColumns = ['None'];

export default function ImportCsv() {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [mapping, setMapping] = useState(null);
  const [amountMode, setAmountMode] = useState('single');
  const [amountFormat, setAmountFormat] = useState('AUTO');
  const [positiveDirection, setPositiveDirection] = useState('DEBIT');
  const [dateFormat, setDateFormat] = useState('DMY');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [job, setJob] = useState(null);
  const [recentJobs, setRecentJobs] = useState([]);
  const [historyError, setHistoryError] = useState('');
  const [historyLoading, setHistoryLoading] = useState(true);
  const [statusStreamConnected, setStatusStreamConnected] = useState(false);
  const jobsLoaded = useRef(false);
  const jobsRequest = useRef(null);
  if (jobsRequest.current === null) jobsRequest.current = createLatestRequest();
  const seenStatuses = useRef(new Map());
  const restoredActiveJob = useRef(false);

  const headerNames = useMemo(() => preview?.headers || [], [preview]);

  const refreshJobs = useCallback(async () => {
    const controller = jobsRequest.current.begin();
    if (!jobsLoaded.current) setHistoryLoading(true);
    setHistoryError('');
    try {
      const { data } = await api.get('/imports/csv?limit=10', { signal: controller.signal });
      if (!jobsRequest.current.isCurrent(controller)) return;
      const items = data.items || [];
      jobsLoaded.current = true;
      setRecentJobs(items);
      const shouldRestore = !restoredActiveJob.current;
      restoredActiveJob.current = true;
      setJob((current) => current || (shouldRestore ? items.find((item) => ['QUEUED', 'PROCESSING'].includes(item.status)) : null));
    } catch {
      if (!controller.signal.aborted && jobsRequest.current.isCurrent(controller)) setHistoryError('Import history could not be refreshed. Your current upload can still continue.');
    } finally {
      if (jobsRequest.current.isCurrent(controller)) setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshJobs();
    return () => jobsRequest.current?.abort();
  }, [refreshJobs]);
  useEffect(() => {
    const pending = recentJobs.some((item) => ['QUEUED', 'PROCESSING'].includes(item.status))
      || ['QUEUED', 'PROCESSING'].includes(job?.status);
    if (!pending || statusStreamConnected) return undefined;
    const timer = window.setTimeout(refreshJobs, 2000);
    return () => window.clearTimeout(timer);
  }, [recentJobs, refreshJobs, job?.status, statusStreamConnected]);

  useEffect(() => {
    if (!job?.id || !['QUEUED', 'PROCESSING'].includes(job.status)) return undefined;
    const controller = new AbortController();
    followStatusStream({
      url: `${api.defaults.baseURL}/imports/csv/${job.id}/events`,
      token: getAccessToken(),
      signal: controller.signal,
      onConnection: setStatusStreamConnected,
      onStatus: (snapshot) => {
        setJob(snapshot);
        setRecentJobs((items) => items.map((item) => item.id === snapshot.id ? { ...item, ...snapshot } : item));
        if (['COMPLETED', 'FAILED', 'CANCELLED'].includes(snapshot.status)) setResult(snapshot.result || null);
      },
    }).catch(() => setStatusStreamConnected(false));
    return () => controller.abort();
  }, [job?.id, job?.status]);

  useEffect(() => {
    for (const item of recentJobs) {
      const previous = seenStatuses.current.get(item.id);
      if (['QUEUED', 'PROCESSING'].includes(previous) && item.status === 'COMPLETED') toast.success('CSV import finished.');
      if (['QUEUED', 'PROCESSING'].includes(previous) && item.status === 'FAILED') toast.error(item.error || 'CSV import failed.');
      seenStatuses.current.set(item.id, item.status);
    }
    if (!job?.id) return;
    const latest = recentJobs.find((item) => item.id === job.id);
    if (latest && latest.status !== job.status) {
      setJob(latest);
      if (['COMPLETED', 'FAILED'].includes(latest.status)) setResult(latest.result);
    }
  }, [recentJobs, job?.id, job?.status]);

  const chooseFile = (event) => {
    if (busy) return;
    const nextFile = event.target.files?.[0];
    if (!nextFile) return;
    if (!nextFile.name.toLowerCase().endsWith('.csv') || nextFile.size === 0 || nextFile.size > 10 * 1024 * 1024) {
      event.target.value = '';
      setFile(null);
      setPreview(null);
      setMapping(null);
      setResult(null);
      setJob(null);
      toast.error('Choose a non-empty CSV file that is 10 MB or smaller.');
      return;
    }
    setFile(nextFile);
    setPreview(null);
    setMapping(null);
    setResult(null);
    setJob(null);
  };

  const previewFile = async () => {
    if (busy) return;
    if (!file) return toast.error('Choose a CSV file first.');
    const data = new FormData();
    data.append('file', file);
    setBusy(true);
    try {
      const { data: response } = await api.post('/imports/csv/preview', data);
      const suggestion = response.suggestedMapping;
      const useDebitCredit = Number.isInteger(suggestion.debitIndex) || Number.isInteger(suggestion.creditIndex);
      setPreview(response);
      setMapping({ ...suggestion, dateFormat: 'DMY', positiveDirection: 'DEBIT' });
      setAmountMode(useDebitCredit ? 'debitCredit' : 'single');
      setAmountFormat('AUTO');
      setResult(null);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not preview this CSV.');
    } finally {
      setBusy(false);
    }
  };

  const setColumn = (key, value) => setMapping((current) => ({ ...current, [key]: value === '' ? null : Number(value) }));
  const columnSelect = (label, key, { optional = false } = {}) => <label className="form-control" key={key}>
    <span className="label-text mb-1">{label}{optional ? ' (optional)' : ''}</span>
    <select className="select select-bordered rounded-xl" value={mapping?.[key] ?? ''} onChange={(event) => setColumn(key, event.target.value)}>
      {optional && <option value="">{optionalColumns[0]}</option>}
      {headerNames.map((name, index) => <option key={`${index}-${name}`} value={index}>{name || `Column ${index + 1}`}</option>)}
    </select>
  </label>;

  const importFile = async () => {
    if (busy) return;
    if (!file || !mapping) return;
    if (!Number.isInteger(mapping.dateIndex) || !Number.isInteger(mapping.descriptionIndex)) return toast.error('Map both date and description columns.');
    if (amountMode === 'single' && !Number.isInteger(mapping.amountIndex)) return toast.error('Map the amount column.');
    if (amountMode === 'debitCredit' && !Number.isInteger(mapping.debitIndex) && !Number.isInteger(mapping.creditIndex)) return toast.error('Map at least one debit or credit column.');
    const mappingPayload = { ...mapping, dateFormat, amountFormat, positiveDirection };
    if (amountMode === 'single') {
      mappingPayload.debitIndex = null;
      mappingPayload.creditIndex = null;
    } else {
      mappingPayload.amountIndex = null;
    }
    const data = new FormData();
    data.append('file', file);
    data.append('mapping', JSON.stringify(mappingPayload));
    setBusy(true);
    try {
      const { data: response } = await api.post('/imports/csv/import', data);
      setJob(response);
      setPreview(null);
      setMapping(null);
      await refreshJobs();
      toast.success('CSV accepted. Processing has started.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'CSV import could not be completed.');
    } finally {
      setBusy(false);
    }
  };

  const openImport = (item) => {
    setJob(item);
    setResult(['COMPLETED', 'FAILED'].includes(item.status) ? item.result : null);
  };

  return (
    <main className="mx-auto max-w-6xl space-y-6">
      <header className="trac-panel p-5 sm:p-7"><p className="trac-eyebrow">Data import</p><h2 className="mt-2 text-3xl font-semibold tracking-tight">Import bank CSV</h2><p className="mt-2 max-w-3xl text-sm leading-6 text-base-content/60">Bring in a statement, review the detected columns, choose how amounts map to income and expenses, then confirm. Processing runs as a background job; uploaded statement files are temporary and deleted when processing ends.</p><div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-xs text-base-content/50"><span>10 MB maximum</span><span>Up to 50,000 rows</span><span>Exact duplicates are skipped</span><span>Likely matches are flagged for review</span></div></header>

      <section className="trac-panel"><div className="card-body gap-5 sm:p-7">
        <div className="flex items-center gap-3"><span className="badge badge-primary badge-lg">1</span><div><h2 className="font-bold">Select a statement</h2><p className="text-sm text-base-content/60">CSV only · up to 10 MB and 50,000 data rows.</p></div></div>
        <label className="flex min-h-40 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-base-300 bg-base-200/50 p-6 text-center hover:border-primary">
          <UploadCloud className="text-primary" size={30} />
          <span className="mt-2 font-semibold">{file?.name || 'Choose a CSV file'}</span>
          <span className="mt-1 text-xs text-base-content/55">The file is streamed from temporary storage, not retained as a financial record.</span>
          <input type="file" className="sr-only" accept=".csv,text/csv" disabled={busy} onChange={chooseFile} />
        </label>
        <div><button className="btn btn-primary rounded-xl" disabled={!file || busy} onClick={previewFile}>{busy ? <span className="loading loading-spinner loading-sm" /> : <FileSpreadsheet size={17} />} Validate and preview</button></div>
      </div></section>

      {preview && mapping && <section className="trac-panel"><div className="card-body gap-5 sm:p-7">
        <div className="flex items-center gap-3"><span className="badge badge-primary badge-lg">2</span><div><h2 className="font-bold">Map your columns</h2><p className="text-sm text-base-content/60">{preview.rowCount.toLocaleString()} data rows detected. Confirm the field mapping before import.</p></div></div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {columnSelect('Date', 'dateIndex')}
          {columnSelect('Description / merchant', 'descriptionIndex')}
          {columnSelect('Category', 'categoryIndex', { optional: true })}
          {columnSelect('Transaction reference', 'referenceIndex', { optional: true })}
          {columnSelect('Income source', 'incomeSourceIndex', { optional: true })}
          <label className="form-control"><span className="label-text mb-1">Date format</span><select className="select select-bordered rounded-xl" value={dateFormat} onChange={(event) => setDateFormat(event.target.value)}><option value="DMY">Day / Month / Year (common in India)</option><option value="MDY">Month / Day / Year</option><option value="YMD">Year / Month / Day</option><option value="AUTO">Auto where unambiguous, otherwise DMY</option></select></label>
        </div>
        <div className="rounded-2xl bg-base-200 p-4">
          <div className="flex flex-wrap items-center gap-3"><span className="font-semibold">Amount columns</span><label className="label cursor-pointer gap-2"><input className="radio radio-primary" type="radio" checked={amountMode === 'single'} onChange={() => setAmountMode('single')} /><span className="label-text">One signed amount column</span></label><label className="label cursor-pointer gap-2"><input className="radio radio-primary" type="radio" checked={amountMode === 'debitCredit'} onChange={() => setAmountMode('debitCredit')} /><span className="label-text">Separate debit and credit columns</span></label></div>
          <label className="form-control mt-4 max-w-xl"><span className="label-text mb-1">Number format</span><select className="select select-bordered rounded-xl" value={amountFormat} onChange={(event) => setAmountFormat(event.target.value)}><option value="AUTO">Automatic; ambiguous values are flagged</option><option value="DECIMAL_DOT">Dot decimal · 1,234.56</option><option value="DECIMAL_COMMA">Comma decimal · 1.234,56</option></select></label>
          <p className="mt-2 text-xs text-base-content/55">Automatic mode rejects ambiguous single-separator values such as “1,234” instead of guessing whether that means 1.234 or 1,234. Choose the format shown by your statement to import those rows correctly.</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {amountMode === 'single' ? <>{columnSelect('Amount', 'amountIndex')}<label className="form-control"><span className="label-text mb-1">Positive amount means</span><select className="select select-bordered rounded-xl" value={positiveDirection} onChange={(event) => setPositiveDirection(event.target.value)}><option value="DEBIT">Expense / debit</option><option value="CREDIT">Income / credit</option></select></label></> : <>{columnSelect('Debit / withdrawal', 'debitIndex', { optional: true })}{columnSelect('Credit / deposit', 'creditIndex', { optional: true })}</>}
          </div>
          {amountMode === 'single' && <p className="mt-2 text-xs text-base-content/55">Negative values are interpreted as the opposite direction. For separate columns, the populated column determines direction.</p>}
        </div>

        <div><h3 className="mb-2 font-semibold">Preview sample</h3><div className="overflow-x-auto rounded-xl border border-base-300"><table className="table table-sm"><thead><tr>{preview.headers.map((name, index) => <th key={`${name}-${index}`}>{name || `Column ${index + 1}`}</th>)}</tr></thead><tbody>{preview.sample.map((row, rowIndex) => <tr key={rowIndex}>{preview.headers.map((_, index) => <td key={index}>{row[index] || '—'}</td>)}</tr>)}</tbody></table></div></div>
        <div className="flex flex-wrap justify-end gap-3"><button className="btn btn-ghost rounded-xl" disabled={busy} onClick={() => { setPreview(null); setMapping(null); setResult(null); }}><ArrowLeft size={16} /> Choose another file</button><button className="btn btn-primary rounded-xl" disabled={busy} onClick={importFile}>{busy ? <><span className="loading loading-spinner loading-sm" /> Queueing import…</> : <>Confirm and import <ArrowRight size={16} /></>}</button></div>
      </div></section>}

      {result && <section className="trac-panel"><div className="card-body gap-5 sm:p-7">
        <div className="flex items-center gap-3"><CheckCircle2 className={job?.status === 'FAILED' ? 'text-warning' : 'text-success'} size={26} /><div><h2 className="text-xl font-bold">{job?.status === 'FAILED' ? 'Last saved partial results' : 'Import finished'}</h2><p className="text-sm text-base-content/60">{result.totalRows.toLocaleString()} data rows were checked.</p></div></div>
        {job?.status === 'FAILED' && <div role="status" className="alert alert-warning"><span>The import stopped after a failure. Counts reflect the last fully saved batch; a batch interrupted by the final failure may have partially saved rows. Reimporting the same statement is safe against exact duplicates.</span></div>}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[
          ['Rows processed', result.imported, 'text-primary'], ['Created', result.created, 'text-success'], ['Duplicates', result.duplicates, 'text-warning'], ['Failed', result.failed, 'text-error'],
        ].map(([label, value, color]) => <div key={label} className="rounded-2xl bg-base-200 p-4"><p className="text-sm text-base-content/60">{label}</p><p className={`mt-1 text-2xl font-bold ${color}`}>{value}</p></div>)}</div>
        {result.likelyDuplicates > 0 && <div role="status" className="alert alert-warning"><span>{result.likelyDuplicates} created row(s) look similar to an existing transaction. They were kept and flagged for review instead of being automatically merged.</span></div>}
        {result.failedRows?.length > 0 && <div><h3 className="font-semibold">Rows needing correction</h3><ul className="mt-2 max-h-52 space-y-2 overflow-auto rounded-xl bg-base-200 p-4 text-sm">{result.failedRows.map((item, index) => <li key={`${item.row}-${index}`}><span className="font-semibold">Row {item.row}:</span> {item.reason}</li>)}</ul>{result.failedRowsTruncated && <p className="mt-2 text-xs text-base-content/55">Only the first 100 failure reasons are shown.</p>}</div>}
        <button className="btn btn-outline w-fit rounded-xl" onClick={() => { setResult(null); setPreview(null); setMapping(null); setFile(null); }}><RefreshCw size={16} /> Import another file</button>
      </div></section>}

      {job && ['QUEUED', 'PROCESSING'].includes(job.status) && <section className="alert border border-primary/20 bg-base-100 shadow-sm"><span className="loading loading-spinner loading-md text-primary" /><div><h2 className="font-bold">{job.status === 'QUEUED' ? 'Import queued' : 'Import processing'}</h2><p className="text-sm text-base-content/60">You can leave this page. The result is saved to your import history.</p></div></section>}
      {job?.status === 'FAILED' && <section role="alert" className="alert alert-error"><div><h2 className="font-bold">Import failed</h2><p>{job.error || 'The server could not complete this import.'}</p></div></section>}
      <section className="trac-panel"><div className="card-body"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Recent imports</h2>{historyError && <button type="button" className="btn btn-sm btn-outline" onClick={refreshJobs}>Retry history</button>}</div>{historyError && <p role="alert" className="text-sm text-error">{historyError}</p>}{historyLoading ? <div className="space-y-3 py-3" role="status" aria-label="Loading import history"><span className="sr-only">Loading import history</span><div className="skeleton h-12 w-full" /><div className="skeleton h-12 w-full" /></div> : recentJobs.length > 0 ? <ul className="divide-y divide-base-300">{recentJobs.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="truncate font-medium">{item.originalName}</p><p className="text-xs text-base-content/55">{formatInPreferredTimeZone(item.createdAt, { dateStyle: 'medium', timeStyle: 'short' })}</p>{item.result && <p className="mt-1 text-xs text-base-content/65">Created {item.result.created} · Duplicates {item.result.duplicates} · Failed {item.result.failed}</p>}{item.status === 'FAILED' && item.error && <p className="mt-1 text-xs text-error">{item.error}</p>}</div><div className="flex items-center gap-2"><span className={`badge ${item.status === 'COMPLETED' ? 'badge-success' : item.status === 'FAILED' ? 'badge-error' : 'badge-warning'}`}>{item.status}</span><button className="btn btn-sm btn-outline rounded-lg" onClick={() => openImport(item)}>{item.status === 'COMPLETED' ? 'View result' : 'Open'}</button></div></li>)}</ul> : !historyError && <p className="py-4 text-sm text-base-content/60">No CSV imports yet. Preview a statement above to start your first import.</p>}</div></section>
    </main>
  );
}
