const TERMINAL = new Set(['COMPLETED', 'FAILED', 'CANCELLED', 'PROCESSED', 'DELETE_FAILED']);

export async function followStatusStream({ url, token, signal, onStatus, onConnection = () => {}, fetchImpl = fetch }) {
  const response = await fetchImpl(url, {
    credentials: 'include',
    signal,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok || !response.body) throw new Error(`Status stream unavailable (${response.status}).`);
  onConnection(true);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let terminal = false;
  try {
    while (!terminal) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replaceAll('\r\n', '\n');
      let boundary;
      while ((boundary = buffer.indexOf('\n\n')) >= 0) {
        const frame = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const event = frame.match(/^event:\s*([^\n]+)/m)?.[1]?.trim();
        const data = frame.split('\n').filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trim()).join('\n');
        if (event === 'status' && data) {
          const snapshot = JSON.parse(data);
          onStatus(snapshot);
          terminal = TERMINAL.has(snapshot.status);
          if (terminal) break;
        }
        if (event === 'unavailable') throw new Error('The background job is no longer available.');
      }
    }
    return terminal;
  } finally {
    onConnection(false);
    await reader.cancel().catch(() => {});
  }
}
