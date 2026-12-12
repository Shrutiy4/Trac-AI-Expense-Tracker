const LATENCY_BUCKETS = [10, 50, 100, 500];
const MAX_COMMANDS = 32;

function normalizeCommandName(value) {
  return typeof value === 'string' && /^[a-z][a-zA-Z0-9]{0,31}$/.test(value) ? value : 'other';
}

function rounded(value) {
  return Math.round(value * 100) / 100;
}

/**
 * Collect low-cardinality Mongo driver command latency windows without logging
 * command documents, query filters, replies, database names, or account data.
 */
export function createMongoCommandMetrics(client, { intervalMs = 60_000, logger = (record) => console.log(JSON.stringify(record)) } = {}) {
  if (!client || typeof client.on !== 'function' || typeof client.removeListener !== 'function') throw new TypeError('A MongoDB client event emitter is required.');
  if (!Number.isInteger(intervalMs) || intervalMs < 1_000) throw new TypeError('Metrics interval must be at least 1,000 ms.');
  if (typeof logger !== 'function') throw new TypeError('Metrics logger must be a function.');

  let windowStartedAt = Date.now();
  let commands = new Map();

  const observe = (event, failed) => {
    const durationMs = Number(event?.duration);
    if (!Number.isFinite(durationMs) || durationMs < 0) return;
    let name = normalizeCommandName(event?.commandName);
    if (!commands.has(name) && commands.size >= MAX_COMMANDS) name = 'other';
    const metric = commands.get(name) || { count: 0, errors: 0, totalMs: 0, maxMs: 0, buckets: [0, 0, 0, 0, 0] };
    metric.count += 1;
    if (failed) metric.errors += 1;
    metric.totalMs += durationMs;
    metric.maxMs = Math.max(metric.maxMs, durationMs);
    const bucket = LATENCY_BUCKETS.findIndex((limit) => durationMs < limit);
    metric.buckets[bucket < 0 ? LATENCY_BUCKETS.length : bucket] += 1;
    commands.set(name, metric);
  };

  const onSucceeded = (event) => observe(event, false);
  const onFailed = (event) => observe(event, true);
  client.on('commandSucceeded', onSucceeded);
  client.on('commandFailed', onFailed);

  const flush = () => {
    const endedAt = Date.now();
    const current = commands;
    const elapsedMs = Math.max(0, endedAt - windowStartedAt);
    commands = new Map();
    windowStartedAt = endedAt;
    if (!current.size) return null;

    const record = {
      level: 'info',
      event: 'mongodb_command_latency_window',
      windowMs: elapsedMs,
      commands: [...current.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([command, metric]) => ({
        command,
        count: metric.count,
        errors: metric.errors,
        averageMs: rounded(metric.totalMs / metric.count),
        maxMs: rounded(metric.maxMs),
        bucketsMs: { under10: metric.buckets[0], under50: metric.buckets[1], under100: metric.buckets[2], under500: metric.buckets[3], atLeast500: metric.buckets[4] },
      })),
    };
    logger(record);
    return record;
  };

  const timer = setInterval(flush, intervalMs);
  timer.unref?.();
  return {
    flush,
    stop() {
      clearInterval(timer);
      client.removeListener('commandSucceeded', onSucceeded);
      client.removeListener('commandFailed', onFailed);
      return flush();
    },
  };
}
