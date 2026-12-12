/** Authenticated SSE stream for one owner's persisted background-job status. */
const activeStreams = new Set();

export function closeOwnerStatusStreams() {
  for (const close of [...activeStreams]) close();
}

export function createOwnerStatusStream({ loadStatus, terminalStatuses, isValidId, pollMs = 1500, setIntervalFn = setInterval, clearIntervalFn = clearInterval }) {
  const terminal = new Set(terminalStatuses);
  return async function streamOwnerStatus(req, res, next) {
    const id = String(req.params.id || '');
    if (!isValidId(id)) return res.status(404).json({ message: 'Job not found.' });
    let snapshot;
    try { snapshot = await loadStatus(id, req.user.id); }
    catch (error) { return next(error); }
    if (!snapshot) return res.status(404).json({ message: 'Job not found.' });

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    let closed = false;
    let loading = false;
    let timer = null;
    let previous = '';
    let lastHeartbeat = Date.now();
    const writeSnapshot = (value) => {
      const serialized = JSON.stringify(value);
      if (serialized !== previous) {
        res.write(`event: status\ndata: ${serialized}\n\n`);
        previous = serialized;
      }
      if (terminal.has(value.status)) close();
    };
    const close = () => {
      if (closed) return;
      closed = true;
      activeStreams.delete(close);
      if (timer !== null) clearIntervalFn(timer);
      res.end();
    };
    activeStreams.add(close);
    res.on('close', close);
    writeSnapshot(snapshot);
    if (closed) return;
    timer = setIntervalFn(async () => {
      if (closed || loading) return;
      loading = true;
      try {
        const latest = await loadStatus(id, req.user.id);
        if (!latest) {
          res.write('event: unavailable\ndata: {}\n\n');
          close();
          return;
        }
        writeSnapshot(latest);
        if (!closed && Date.now() - lastHeartbeat >= 15_000) {
          res.write(': keep-alive\n\n');
          lastHeartbeat = Date.now();
        }
      } catch {
        // A transient read failure leaves the stream open; the next tick retries.
      } finally { loading = false; }
    }, pollMs);
    timer.unref?.();
  };
}
