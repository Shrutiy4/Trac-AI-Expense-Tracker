import { readFile } from 'node:fs/promises';
import path from 'node:path';

export async function writeReliabilityReports({ root, cases, baselineCount, results, latency, csv, write }) {
  const baselineDir = path.join(root, 'reports/evaluation/assistant_end_to_end');
  const original = await readFile(path.join(baselineDir, 'http_integration_results.csv'), 'utf8');
  if (!original.includes('"Q61"') || baselineCount !== 61) throw new Error('Unexpected baseline.');
  const metrics = (rows) => {
    const factRows = rows.filter((r) => r.allExpectedFactsMatch !== null);
    const checks = rows.flatMap((r) => r.factChecks).filter((c) => typeof c.expected === 'number');
    const abstentions = rows.filter((r) => cases.find((c) => c.id === r.id)?.expectedType === 'abstain');
    const events = rows.flatMap((r) => r.providerEvents);
    const ok = rows.filter((r) => r.status >= 200 && r.status < 300).length;
    return {
      requests: rows.length, routing: rows.filter((r) => r.toolOrAbstentionCorrect).length,
      factCases: factRows.length, factCorrect: factRows.filter((r) => r.allExpectedFactsMatch).length,
      numericChecks: checks.length, numericCorrect: checks.filter((c) => c.match).length,
      abstentions: abstentions.length, abstentionCorrect: abstentions.filter((r) => r.toolOrAbstentionCorrect).length,
      httpSuccess: ok, httpFailure: rows.length - ok, providerAttempts: events.length,
      providerSuccess: events.filter((e) => e.outcome === 'ok').length,
      liveExplanations: rows.filter((r) => ['backend-fact-explanation', 'general-ai-explanation'].includes(r.source)).length,
    };
  };
  const old = metrics(results.slice(0, baselineCount));
  const fresh = metrics(results.slice(baselineCount));
  const baseline = { requests: 61, routing: 56, factCases: 46, factCorrect: 45, numericChecks: 73,
    numericCorrect: 71, abstentions: 14, abstentionCorrect: 11, httpSuccess: 49, httpFailure: 12,
    providerAttempts: 27, providerSuccess: 0, liveExplanations: 0 };
  const comparison = Object.keys(baseline).map((metric) => ({ metric, historical: baseline[metric], original61Rerun: old[metric], newRegression: fresh[metric] }));
  const quantile = (arr, p) => [...arr].sort((a, b) => a - b)[Math.ceil(arr.length * p) - 1];
  const previousLatency = await readFile(path.join(baselineDir, 'latency_results.csv'), 'utf8');
  // Historical CSV contains a quoted endToEndMs column.
  const prevLines = previousLatency.trim().split(/\r?\n/);
  const prevTimes = prevLines.slice(1).map((line) => Number(line.match(/^"[^"]*","(\d+)"/)?.[1])).filter(Number.isFinite);
  const times = latency.map((r) => r.endToEndMs);
  await write('baseline_comparison.csv', csv(comparison));
  await write('regression_benchmark.csv', csv(cases.slice(baselineCount).map((c) => ({
    id: c.id, question: c.question, intent: c.intent, tool: c.tool || '', expectedFacts: c.checks, answerType: c.expectedType,
  }))));
  await write('regression_results.csv', csv(results.map((r) => ({ ...r, benchmark: r.id.startsWith('Q') ? 'original61' : 'regression' }))));
  await write('latency_comparison.csv', csv([
    { benchmark: 'historical61', count: prevTimes.length, medianMs: quantile(prevTimes, .5), p95Ms: quantile(prevTimes, .95) },
    { benchmark: 'original61', count: baselineCount, medianMs: quantile(times.slice(0, baselineCount), .5), p95Ms: quantile(times.slice(0, baselineCount), .95) },
    { benchmark: 'regression', count: fresh.requests, medianMs: quantile(times.slice(baselineCount), .5), p95Ms: quantile(times.slice(baselineCount), .95) },
  ]));
  await write('provider_resilience_results.csv', csv(results.filter((r) => r.providerEvents.length).map((r) => ({
    id: r.id, status: r.status, source: r.source, providerEvents: r.providerEvents,
  }))));
  await write('final_report.md', `# Assistant reliability evaluation\n\nHistorical baseline remains unchanged. The original 61 questions and ${fresh.requests} additional questions were sent through the real authenticated router against a disposable synthetic database.\n\n## Original benchmark\n\n| Metric | Historical | Rerun |\n| --- | ---: | ---: |\n| Routing | 56/61 | ${old.routing}/${old.requests} |\n| Fact cases | 45/46 | ${old.factCorrect}/${old.factCases} |\n| Numeric checks | 71/73 | ${old.numericCorrect}/${old.numericChecks} |\n| Correct abstentions | 11/14 | ${old.abstentionCorrect}/${old.abstentions} |\n| HTTP success | 49/61 | ${old.httpSuccess}/${old.requests} |\n| Provider success | 0/27 | ${old.providerSuccess}/${old.providerAttempts} |\n\n## Additional regression benchmark\n\nRouting ${fresh.routing}/${fresh.requests}. Fact cases ${fresh.factCorrect}/${fresh.factCases}. Numeric checks ${fresh.numericCorrect}/${fresh.numericChecks}. Correct abstentions ${fresh.abstentionCorrect}/${fresh.abstentions}. HTTP success ${fresh.httpSuccess}/${fresh.requests}. Provider success ${fresh.providerSuccess}/${fresh.providerAttempts}.\n\nLive explanations: original ${old.liveExplanations}/${old.requests}, regression ${fresh.liveExplanations}/${fresh.requests}. Successful provider requests alone do not establish answer quality. Review the per-question answers and facts. Latencies and exact denominators are in the CSVs.\n\nThe benchmark uses UTC synthetic INR records. Relative date interpretation uses the current clock, and named months without a year mean the most recent occurrence. Unknown or ambiguous names require clarification. No production data was used.\n\nRemaining failures and limits are in error_analysis.md. The generated run directory contains intermediate artifacts. No claim of comprehensive natural-language accuracy is made.\n`);
  const failures = results.filter((r) => !r.toolOrAbstentionCorrect || r.allExpectedFactsMatch === false || r.failureStage);
  await write('error_analysis.md', `# Remaining contract failures\n\n${failures.map((r) => `- ${r.id}: expected ${r.expectedTool || 'abstention/general'}, observed ${r.observedTool || 'no facts'}, HTTP ${r.status}. Stage ${r.failureStage || 'fact or routing mismatch'}.`).join('\n') || 'No automated contract failures.'}\n\nSee regression_results.csv for evidence. A matching tool family does not prove that the prose answers the question. Provider failures are recorded separately.\n`);
}
