import { createHash, randomUUID } from 'node:crypto';
import { hasNumericClaim } from '../../src/services/aiAnswerSafety.js';

const get = (obj, key) => key.split('.').reduce((v, k) => v?.[k], obj);
export function writeQualityRow({ c, body, status, events, elapsed, benchmark, results, quality, latency, checks }) {
  const fact = body.facts?.[0];
  const checked = c.checks.map(([path, expected]) => ({ path, expected, actual: get(fact?.result, path),
    match: get(fact?.result, path) === expected }));
  const generated = events.find((e) => e.outcome === 'ok')?.generated || '';
  const rejected = Boolean(generated && hasNumericClaim(generated));
  const classification = status >= 500 || status === 429
    ? (events.some((e) => e.outcome !== 'ok') ? 'provider_failure' : 'application_failure')
    : rejected ? 'live_rejected' : ['backend-fact-explanation', 'general-ai-explanation'].includes(body.source)
      ? 'live_accepted' : body.source === 'deterministic-fallback' ? 'deterministic_fallback' : 'deterministic_or_abstention';
  benchmark.push({ id: c.id, scenario: c.scenario, question: c.question, expectedTool: c.tool || '',
    fixture: c.empty ? 'empty' : 'eight_month_inr', expectedFacts: c.checks, currency: c.currency,
    period: c.period, requiredPoints: c.points, prohibitedClaims: c.prohibited, expectedType: c.expectedType });
  results.push({ id: c.id, scenario: c.scenario, status, classification, source: body.source || '',
    answer: body.answer || body.message || '', facts: body.facts || [], checks: checked,
    generated, numericRejected: rejected, providerEvents: events.map(({ outcome, ms }) => ({ outcome, ms })) });
  quality.push({ id: c.id, classification, expectedTool: c.tool || '', observedTool: fact?.name || '',
    factChecks: checked.length, matchingChecks: checked.filter((x) => x.match).length });
  latency.push({ id: c.id, endToEndMs: Math.round(elapsed), providerMs: Math.round(events.reduce((s, e) => s + e.ms, 0)) });
}

export async function writeQualityReports({ cases, benchmark, results, latency, csv, write, provider, model }) {
  const runId = randomUUID();
  const hash = createHash('sha256').update(JSON.stringify(benchmark)).digest('hex');
  const claims = [], filters = [], attempts = [], rubric = [];
  for (const r of results) {
    const c = cases.find((x) => x.id === r.id);
    // Numeric fact checks are independently specified. Qualitative prose requires review.
    for (const [i, check] of r.checks.entries()) claims.push({
      claimId: `${r.id}-F${i + 1}`, questionId: r.id, claim: `${check.path} = ${check.actual ?? 'missing'}`,
      factId: `${r.id}/facts/0/${check.path}`, supports: check.match, correct: check.match,
      unsupported: !check.match, contradiction: check.match ? false : 'review', severity: check.match ? 'none' : 'review',
      scope: 'structured fact, not prose claim',
    });
    if (r.generated) filters.push({ id: r.id, generated: r.generated, rejected: r.numericRejected,
      validity: 'human_review_required', falsePositive: 'unscored', falseNegative: 'unscored' });
    for (const [i, e] of r.providerEvents.entries()) attempts.push({ id: r.id, attempt: i + 1, outcome: e.outcome, ms: Math.round(e.ms) });
    rubric.push({ id: r.id, scenario: r.scenario, classification: r.classification, answer: r.answer,
      requiredPoints: c.points, prohibitedClaims: c.prohibited, numerical: 'review', grounding: 'review',
      completeness: 'review', intent: 'review', abstention: 'review', contradictions: 'review', clarity: 'review' });
  }
  const counts = Object.fromEntries([...new Set(results.map((r) => r.classification))]
    .map((k) => [k, results.filter((r) => r.classification === k).length]));
  const times = latency.map((r) => r.endToEndMs).sort((a,b) => a-b);
  const q = (p) => times[Math.ceil(times.length * p) - 1];
  await Promise.all([
    write('question_benchmark.csv', csv(benchmark)), write('http_answer_results.csv', csv(results)),
    write('claim_level_grounding.csv', csv(claims)), write('numeric_filter_evaluation.csv', csv(filters)),
    write('provider_attempts.csv', csv(attempts)), write('latency_results.csv', csv(latency)),
    write('rubric_scores.csv', csv(rubric)),
    write('architecture_and_run_manifest.md', `# Run manifest\n\nRun ${runId}, ${new Date().toISOString()}. Provider ${provider}, model ${model}. Prompt version is the current aiController.js system prompt. Temperature 0.2, max tokens 400, bounded provider retries. Benchmark SHA-256 ${hash}. Synthetic UTC INR fixture, eight months, five expenses per month, one income per month and a goal.\n\nActual authenticated router → intent → allowlisted tool → Mongo aggregation → bounded facts → provider → numeric filter → response. Deterministic responses and fallbacks are excluded from accepted live prose.\n`),
    write('rubric.md', '# Rubric\n\nFor each accepted live answer score numerical correctness, grounding, completeness, intent alignment, abstention, contradictions and clarity separately. 0 means incorrect or absent, 1 means partial, 2 means fully supported. Mark non-applicable dimensions explicitly. Record critical unsupported financial claims separately. Review each claim against the fixture and retrieved fact, including period and currency. Numeric filter validity requires independent semantic review.\n'),
    write('baseline_reconciliation.md', '# Baseline reconciliation\n\nHistorical 20/32 provider successes refers to the original 61 questions. The 25/37 figure includes the additional 38 questions, which contributed 5/5. Attempts include retries. Thus 20+5=25 successes and 32+5=37 attempts, with 12 HTTP 429 attempts. Both figures describe different subsets of the same paced run. Earlier unpaced runs are separate.\n'),
    write('test_validation.md', '# Validation\n\nThe harness uses the actual AI router, auth middleware, database and provider. A separate synthetic account is used for empty data. Provider responses are captured only in evaluation memory for synthetic questions. Semantic scores require independent review.\n'),
    write('error_analysis.md', '# Error analysis\n\nReview http_answer_results.csv for each question and numeric_filter_evaluation.csv for generated text. A numeric filter rejects numbers even when correct and can accept unsupported qualitative statements. Without independent validity labels, false-positive and false-negative rates remain unmeasured.\n'),
    write('final_report.md', `# Answer quality evaluation\n\nRun ${runId}. ${results.length} HTTP requests across ${new Set(cases.map((c) => c.scenario)).size} scenarios. Response classes ${JSON.stringify(counts)}. Provider attempts ${attempts.length}, successful ${attempts.filter((a) => a.outcome === 'ok').length}, HTTP 429 ${attempts.filter((a) => a.outcome === 'http_429').length}. Median ${q(.5)} ms, P95 ${q(.95)} ms.\n\nStructured fact checks ${claims.filter((c) => c.correct).length}/${claims.length}. This measures retrieved fields, not prose correctness. Accepted live answers require independent semantic scoring. Repeated questions share scenarios and are not independent. Deterministic and rejected responses do not enter the live quality denominator.\n`),
  ]);
}
