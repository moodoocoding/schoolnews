import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { getPublicationDateKst, graphemeLength } from "../src/contracts";
import { parseEnvironment } from "../src/lib/config/env";
import { createConfiguredSupabasePublishedPostRepository } from "../src/db/supabase/configured-published-post.repository";
import { PRODUCTION_GENERATION_BUDGET } from "../src/lib/ops/configured-supabase-automation";
import { REVIEWED_DOMESTIC_POLICIES } from "../src/pipeline/collectors/reviewed-domestic";
import { collectReviewedEdition } from "../src/pipeline/orchestrator/reviewed-domestic-edition";
import { prepareEditorialEvents } from "../src/pipeline/orchestrator/editorial-preview";
import { readEditorialHistory } from "../src/pipeline/orchestrator/editorial-history";
import { runPrivateEditorialDay, type PrivateEditorOptions } from "../src/lib/ai/private-editor";
import { privateGemini, PRIVATE_CALL_SECONDS } from "../src/lib/ai/private-gemini";
import { PRIVATE_FOLDER as folder, checkManuscriptParent, readPrivateFile, readPrivateHistory, writePrivateRecord } from "../src/lib/ai/private-journal";
import { MANUSCRIPT_VERSION, prepareManuscript } from "../src/lib/ai/private-manuscript";
import { decidePublicationCadence } from "../src/pipeline/orchestrator/publication-cadence";
import { sha256 } from "../src/pipeline/normalize/article-normalizer";

const runId = randomUUID();
const runDate = getPublicationDateKst(new Date().toISOString());
const report = { runId, runDate, published: false, databaseWrites: 0 };
let stage = "config";

async function main() {
  const args = process.argv.slice(2);
  const proof = args.length === 2 && args[0] === "--private-manuscript";
  const generate = proof || (args.length === 1 && args[0] === "--generate");
  if (!generate && args.length) throw new Error("INVALID_ARGUMENTS");

  // No secret DB client, publication RPC or Cron entry point in this command.
  const env = parseEnvironment({
    NODE_ENV: process.env.NODE_ENV, DATASTORE_PROVIDER: "supabase",
    SUPABASE_URL: process.env.SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_PUBLISHABLE_KEY,
    ...generate && {
      LLM_ENABLED: process.env.LLM_ENABLED, LLM_PROVIDER: process.env.LLM_PROVIDER,
      GEMINI_FREE_TIER_DATA_USE_ACKNOWLEDGED: process.env.GEMINI_FREE_TIER_DATA_USE_ACKNOWLEDGED,
      GOOGLE_GENERATIVE_AI_API_KEY: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
    },
  });
  if (env.SUPABASE_URL !== "https://vrjuvozmnaufzvrzzbnd.supabase.co" ||
      (generate && (env.LLM_ENABLED !== "true" || !env.GOOGLE_GENERATIVE_AI_API_KEY))) {
    throw new Error("INVALID_CONFIGURATION");
  }
  stage = "sources";
  const { materials, results } = await collectReviewedEdition();
  stage = "public_history";
  const repository = createConfiguredSupabasePublishedPostRepository(env);
  const { comparedPosts, ...history } = await readEditorialHistory(repository, materials);
  stage = "private_history";
  const { carried, reviewedEventIds, latestValidatedDateKst, unfinishedDates } = await readPrivateHistory(
    runDate, history.latestPublicationDateKst, (date) => readPrivateFile(date, "audit"),
  );
  for (const id of reviewedEventIds) history.coveredEventIds.add(id);
  const input = { runDate, materials, ...history, latestPublicationDateKst: latestValidatedDateKst, carried };
  const preflight = prepareEditorialEvents(input, REVIEWED_DOMESTIC_POLICIES);
  const base = { ...report, results, comparedPosts, unfinishedDates, recentPosts: input.recentPosts.length,
    lastPublished: history.latestPublicationDateKst, privateCadenceFrom: latestValidatedDateKst };
  const sourceFailure = results.some((item) => item.status !== "verified");
  if (!generate) {
    console.log(JSON.stringify({ ...base, status: preflight.status, skips: preflight.skips,
      reason: sourceFailure ? "SOURCE_UNAVAILABLE" : preflight.status === "withheld" ? preflight.reason : null,
      modelCalls: 0 }));
    if (preflight.status !== "ready") process.exitCode = 1;
    return;
  }
  stage = "preflight";
  await mkdir(folder, { recursive: true, mode: 0o700 });
  if (proof) {
    stage = "manual_preflight";
    if (sourceFailure || preflight.status !== "ready" || preflight.events.length !== 1 ||
        await readPrivateFile(runDate, "draft")) throw new Error("PROOF_UNAVAILABLE");
    const prior = checkManuscriptParent(await readPrivateFile(runDate, "audit"), runDate, args[1],
      results.flatMap(({sourceId, sha256}) => sha256 ? [{sourceId, sha256}] : []));
    const prepared = prepareManuscript(preflight.events[0]);
    const { reservation } = prepared;
    if (prior.modelCalls + 1 > PRODUCTION_GENERATION_BUDGET.maxModelCalls ||
        prior.inputTokens + reservation.inputTokens > PRODUCTION_GENERATION_BUDGET.maxInputTokens ||
        prior.outputTokens + reservation.outputTokens > PRODUCTION_GENERATION_BUDGET.maxOutputTokens ||
        prior.estimatedCostUsd + reservation.costUsd > PRODUCTION_GENERATION_BUDGET.maxEstimatedCostUsd ||
        reservation.costUsd > 0.10 || getPublicationDateKst(new Date().toISOString()) !== runDate) {
      throw new Error("PROOF_LIMIT");
    }
    const gemini = privateGemini(env.GOOGLE_GENERATIVE_AI_API_KEY!, fetch, 1);
    const {modelId, model} = gemini.model();
    const meta = { ...base, modelId, promptVersion: MANUSCRIPT_VERSION, manual: true,
      parentId: args[1], prior, reservation, externalReview: false, eligibleForPublication: false };
    stage = "manuscript_reserve";
    await writePrivateRecord(runDate, "manuscript-reservation", meta);
    stage = "manuscript_write";
    try {
      const {post, ...summary} = await prepared.write(model);
      const audit = {...meta, ...summary, calls: gemini.calls, postHash: sha256(JSON.stringify(post))};
      await writePrivateRecord(runDate, "manuscript", {...audit, post});
      await writePrivateRecord(runDate, "manuscript-audit", audit);
      console.log(JSON.stringify(audit));
      if (summary.status !== "pending_review") process.exitCode = 1;
    } catch {
      const audit = {...meta, status: "failed", reason: "MANUSCRIPT_INCOMPLETE", calls: gemini.calls};
      await writePrivateRecord(runDate, "manuscript-audit", audit);
      console.error(JSON.stringify(audit));
      process.exitCode = 1;
    }
    return;
  }
  if (preflight.status !== "ready" || sourceFailure) {
    const zero = { ...base, status: sourceFailure ? "failed" : "withheld",
      reason: sourceFailure ? "SOURCE_UNAVAILABLE" : preflight.status === "withheld" ? preflight.reason : null,
      missedDeadline: decidePublicationCadence(input).forceBestCandidate, skips: preflight.skips,
      modelCalls: 0, unpriced: false, approvedInputsOnly: true };
    // Keep outages for diagnosis without consuming the unused model reservation.
    await writePrivateRecord(runDate, sourceFailure ? `${runId}.failure` : "hold", zero);
    console.log(JSON.stringify(zero));
    if (sourceFailure || zero.missedDeadline) process.exitCode = 1;
    return;
  }
  stage = "reserve";
  // A second process must not spend a second daily allowance, even after an ambiguous failure.
  await writePrivateRecord(runDate, "reservation", base);
  const gemini = privateGemini(env.GOOGLE_GENERATIVE_AI_API_KEY!);
  // Bounded local streaming only; the public Cron keeps its original deadline.
  const budget = { ...PRODUCTION_GENERATION_BUDGET, maxCallSeconds: PRIVATE_CALL_SECONDS };
  stage = "gemini";
  const checkpoint: PrivateEditorOptions["checkpoint"] = async (item) => {
    stage = "checkpoint";
    try {
      await writePrivateRecord(runDate, `pending-${item.attemptNumber}`, {runId, runDate, ...item});
    } finally {
      stage = "gemini";
    }
  };
  let result = await runPrivateEditorialDay(input, {
    ...gemini.model(), budget, policies: REVIEWED_DOMESTIC_POLICIES, checkpoint,
  });
  let rejectedEvidenceIds: string[] | undefined;
  if (result.status === "withheld" && result.reason === "EDITOR_CALL_FAILED" && gemini.canRetryEditor()) {
    // The next model may reuse an approved proposal without making its own editor call.
    rejectedEvidenceIds = result.evidenceIds;
    result = await runPrivateEditorialDay(input, {
      ...gemini.model(true), policies: REVIEWED_DOMESTIC_POLICIES, checkpoint,
      budget: { ...budget, maxModelCalls: budget.maxModelCalls - 1 },
    });
  }
  const audit = {
    ...base, status: result.status, modelId: result.modelId, promptVersion: result.promptVersion,
    usage: { ...result.usage, modelCalls: gemini.calls.length }, calls: gemini.calls, skips: result.skips,
    missedDeadline: result.missedDeadline, evidenceIds: result.evidenceIds, rejectedEvidenceIds,
    modelCalls: gemini.calls.length, unpriced: result.usage.hasUnpricedCalls,
    approvedInputsOnly: !sourceFailure,
    ...("audits" in result && {
      selectionId: result.selectionId, score: result.total,
      attempts: result.audits.map(({ purpose, promptVersion, usage, evidenceIds, modelId }) =>
        ({ purpose, promptVersion, usage, evidenceIds, modelId })),
    }),
    ...(result.status === "validated" ? {
      eventId: result.eventId, reason: null,
      postHash: sha256(JSON.stringify(result.post)),
      bodyLength: result.post.body.flatMap((p) => p.sentences).reduce((n, s) => n + graphemeLength(s.text), 0),
    } : { reason: result.reason, ...("blockingReasons" in result && {
      blockingReasons: result.blockingReasons, checks: result.checks, failedStage: result.failedStage,
    }) }),
  };
  stage = "output";
  if (result.status === "validated") {
    await writePrivateRecord(runDate, "draft", {
      runId, runDate, published: false, post: result.post, sources: result.sources,
    });
  } else if (result.reason !== "NO_ELIGIBLE_TOPIC" || result.missedDeadline) process.exitCode = 1;
  const saved = result.status === "withheld" && result.reason === "NO_ELIGIBLE_TOPIC"
    ? { ...audit, carried: result.carried } : audit;
  await writePrivateRecord(runDate, "audit", saved);
  console.log(JSON.stringify(audit));
}

main().catch((error) => {
  const reason = error?.code === "EEXIST" ? "ALREADY_RESERVED" : "PRIVATE_DRAFT_FAILED";
  console.error(JSON.stringify({ ...report, stage, reason }));
  process.exitCode = 1;
});
