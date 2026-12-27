import "server-only";
import { createHash } from "node:crypto";
import { getPublicationDateKst } from "../../contracts";
import { isRollingId } from "../../pipeline/collectors/rolling-policy";
import { createDomesticWatch, ROLLING_SOURCES } from "../../pipeline/orchestrator/rolling-supply";

import { createConfiguredSupabasePipelineRepositories } from "../../db/supabase/server";
import type { Environment } from "../config/env";
import { createGeminiRawRoutes } from "../ai/gemini-factory";
import {
  collectKoraiaNewsSource,
  collectNaverNewsSources,
  collectRssSource,
  createKoraiaSource,
  createNaverPublisherSources,
  KORAIA_SOURCE_ID,
  RSS_SOURCE_REGISTRY,
} from "../../pipeline/collectors";
import {
  decidePublicationCadence,
  mapSupabasePublicationForGeneration,
  runSupabaseDailyPipeline,
} from "../../pipeline/orchestrator";
import type { ConfiguredSupabasePipelineRepositories } from "../../db/supabase/configured-pipeline.repositories";
import { buildArticleModelDocuments } from "../../repositories";
import { FULL_TEXT_SOURCE_POLICIES, fullTextSourcePolicySchema } from "../../pipeline/collectors/full-text-policy";
import { collectReviewedRssFullText } from "../../pipeline/collectors/reviewed-rss-full-text";
import type { DailyTopicAssessment } from "../../pipeline/orchestrator/daily-full-text";

export const PRODUCTION_GENERATION_BUDGET = Object.freeze({
  maxModelCalls: 4,
  maxInputTokens: 80_000,
  maxOutputTokens: 4_000,
  maxEstimatedCostUsd: 1,
  // The daily runner also caps each stage at the remaining run deadline.
  maxCallSeconds: 60,
});

export const PRODUCTION_RUN_LIMITS = Object.freeze({
  maxModelCalls: 4,
  maxInputTokens: 80_000,
  maxOutputTokens: 4_000,
  maxEstimatedCostUsd: 1,
  // Leaves at least one minute for authenticated initialization, terminal
  // checkpointing, and the HTTP response before the 300s function ceiling.
  maxRunSeconds: 240,
});

function createRepositories(environment: Environment) {
  const repositories: ConfiguredSupabasePipelineRepositories =
    createConfiguredSupabasePipelineRepositories(environment, {
    writeAuthority: () => {
      throw new Error("Explicit stage authority is required.");
    },
    publicationPostMapper: async (input) => {
      return mapSupabasePublicationForGeneration({
        workspace: repositories.workspace,
        runDate: input.runDate,
        runId: input.runId,
        generationOutputReference: input.generationOutputReference,
        generatedPost: input.generatedPost,
        qualityResult: input.qualityResult,
      });
    },
    });
  return repositories;
}

export async function runConfiguredSupabaseAutomation(input: {
  environment: Environment;
  ownerId: string;
  abortSignal?: AbortSignal;
}) {
  if (
    input.environment.AUTOMATION_MODE !== "live" ||
    input.environment.LLM_ENABLED !== "true" ||
    input.environment.GOOGLE_GENERATIVE_AI_API_KEY === undefined
  ) {
    throw new Error("LIVE_AUTOMATION_NOT_ENABLED");
  }

  const repositories = createRepositories(input.environment);
  // Expiry must not depend on an unrelated publication history or model lookup.
  const retentionEnabled = input.environment.FULL_TEXT_RETENTION_ENABLED === "true";
  if (retentionEnabled) {
    // Retention must still run if permission was withdrawn yesterday.
    // This RPC targets only expired private originals, not posts or evidence.
    try {
      input.abortSignal?.throwIfAborted();
      const { deletedCount } = await repositories.articleFullText.purgeExpired(500);
      if (deletedCount === 500) throw new Error("RETENTION_BACKLOG");
    } catch {
      console.error(JSON.stringify({
        event: "RETENTION_FAILED", stage: "retention", action: "CHECK_EXPIRED_ORIGINALS",
      }));
      throw new Error("RETENTION_FAILED");
    }
  }
  // A history lookup failure is never replaced with an empty list. That keeps
  // novelty checks fail-closed when the read boundary is unavailable.
  const history = await repositories.publicationHistory.getRecent(365);
  const rawRoutes = createGeminiRawRoutes({
    apiKey: input.environment.GOOGLE_GENERATIVE_AI_API_KEY,
  });
  const naverSources = createNaverPublisherSources();
  const koraiaSource = createKoraiaSource();
  const runDate = getPublicationDateKst(new Date().toISOString());
  const watch = createDomesticWatch(runDate);
  const configuredPolicies = [...RSS_SOURCE_REGISTRY, ...ROLLING_SOURCES].flatMap((source) => {
    const policy = FULL_TEXT_SOURCE_POLICIES.get(source.sourceId);
    if (!policy || !source.enabled || source.contentUse !== "evidence" ||
        source.locale !== "ko-KR" || source.sourceRole === "supporting") return [];
    if (policy.sourceId !== source.sourceId) throw new TypeError("SOURCE_APPROVAL_CHANGED");
    return [fullTextSourcePolicySchema.parse(policy)];
  });
  // The watch verifies originals during discovery, before normal score-time checks.
  const current = new Set(retentionEnabled && configuredPolicies.some(p => isRollingId(p.sourceId))
    ? await repositories.articleFullText.getApprovedDomesticSources() : []);
  const policies = configuredPolicies.filter(p => !isRollingId(p.sourceId) || current.has(p.sourceId));
  const approvedSourceIds = new Set(retentionEnabled ? policies.map((policy) => policy.sourceId) : []);
  const sourceHold = configuredPolicies.length && !retentionEnabled ? "RETENTION_DISABLED"
    : !approvedSourceIds.size ? "NO_APPROVED_SOURCES" : null;
  const sources = [...RSS_SOURCE_REGISTRY, ...naverSources, koraiaSource,
    ...ROLLING_SOURCES.filter(source => approvedSourceIds.has(source.sourceId))];
  let assessment: DailyTopicAssessment | undefined;
  let naverOutcomesPromise:
    | ReturnType<typeof collectNaverNewsSources>
    | undefined;

  const result = await runSupabaseDailyPipeline({
    runDate,
    store: repositories.dailyRun,
    workspace: repositories.workspace,
    contentPersistence: repositories.contentPersistence,
    editorialMaterials: repositories.editorialMaterials,
    approvedSourceIds,
    fullTextAcquisition: {
      configurationId: "reviewed-watch-v2:" + createHash("sha256").update(JSON.stringify(policies)).digest("hex"),
      repository: repositories.articleFullText,
      isCurrent: watch.isCurrent,
      collect: (article, source, signal) => isRollingId(article.sourceId)
        ? watch.original(article, signal) : collectReviewedRssFullText({ article, source }, { signal }),
    },
    onAssessment: (value) => {
      assessment = { ...value, reason: sourceHold ?? value.reason };
    },
    publisher: repositories.publisher,
    publishReceipt: repositories.publishReceipt,
    sources,
    collectSource: async (source, signal) => {
      if (isRollingId(source.sourceId)) {
        if (!approvedSourceIds.has(source.sourceId)) throw new TypeError("SOURCE_APPROVAL_CHANGED");
        return watch.discover(source.sourceId, signal);
      }
      if (source.collectionType === "rss") {
        return collectRssSource(source, { signal });
      }
      if (source.sourceId === KORAIA_SOURCE_ID) {
        return collectKoraiaNewsSource({ source, signal });
      }
      naverOutcomesPromise ??= collectNaverNewsSources({
        sources: naverSources,
        signal,
      });
      const outcome = (await naverOutcomesPromise).get(source.sourceId);
      if (outcome === undefined) {
        throw new Error("NAVER_NEWS_SOURCE_OUTCOME_MISSING");
      }
      return outcome;
    },
    generation: {
      configurationId: `gemini-free-ledgered:${rawRoutes.modelChain.join(",")}`,
      ledger: repositories.modelInvocation,
      budget: PRODUCTION_GENERATION_BUDGET,
      generatedRoutes: rawRoutes.generatedRoutes,
      semanticRoutes: rawRoutes.semanticRoutes,
      articleFullText: repositories.articleFullText,
      buildArticleDocuments: (input) => {
        for (const text of input.fullTexts) {
          const policy = fullTextSourcePolicySchema.parse(FULL_TEXT_SOURCE_POLICIES.get(text.sourceId));
          const fetched = Date.parse(text.collectedAt);
          if (policy.sourceId !== text.sourceId ||
              !policy.allowedOrigins.includes(new URL(text.canonicalUrl).origin) ||
              !policy.allowedOrigins.includes(new URL(text.finalUrl).origin) ||
              policy.accessReviewedAt !== text.permission.accessReviewedAt ||
              JSON.stringify(text.permission.policyReferenceUrls) !== JSON.stringify(policy.policyReferenceUrls) ||
              text.responseBytes > policy.maxResponseBytes ||
              fetched > Date.now() || fetched < Date.parse(policy.accessReviewedAt) ||
              Date.parse(text.retentionUntil) > fetched + policy.retentionDays * 86_400_000 ||
              Array.from(text.bodyText).length > policy.maxTextCharacters) {
            throw new TypeError("SOURCE_APPROVAL_CHANGED");
          }
        }
        return buildArticleModelDocuments(input);
      },
    },
    collectionConfigurationId: "domestic-watch-rss-and-naver-discovery-v8",
    previousPostTitles: history.titles,
    previousContentFingerprints: history.contentFingerprints,
    latestPublicationDateKst: history.latestPublicationDateKst,
    limits: PRODUCTION_RUN_LIMITS,
    ownerId: input.ownerId,
    abortSignal: input.abortSignal,
  });
  if (result.status === "busy") return result;
  const { run, terminalReason } = result.journal;
  const published = run.steps.some((step) => step.stage === "publish" && step.status === "succeeded");
  const cadence = decidePublicationCadence({
    runDate: run.runDate, latestPublicationDateKst: history.latestPublicationDateKst,
  });
  const missedDeadline = !published && cadence.forceBestCandidate;
  const reason = published ? "PUBLISHED" : cadence.reason === "already_published" ? "ALREADY_PUBLISHED" :
    terminalReason === "NO_ELIGIBLE_TOPIC" ? assessment?.reason ?? sourceHold ?? terminalReason : terminalReason;
  if (result.status === "executed" && (missedDeadline || run.status === "failed" || run.status === "blocked")) {
    console.error(JSON.stringify({
      event: missedDeadline ? "PUBLICATION_DEADLINE_MISSED" : "AUTOMATION_FAILED",
      runId: run.runId, runDate: run.runDate, terminalReason, reason, assessment,
      stage: run.steps.find((step) => step.status === "failed")?.stage ??
        run.currentStage ?? (terminalReason === "NO_ELIGIBLE_TOPIC" ? "score" : "run"),
      action: reason === "RETENTION_DISABLED" ? "CHECK_FULL_TEXT_RETENTION"
        : reason === "NO_APPROVED_SOURCES" || reason === "NO_QUALIFYING_PAIR"
        ? "CHECK_APPROVED_SOURCE_PAIRS" : reason === "ORIGINALS_BLOCKED" || assessment?.unavailable
          ? "CHECK_FULL_TEXT_ACCESS" : "CHECK_RUN_JOURNAL",
    }));
  } else if (result.status === "executed") {
    console.info(JSON.stringify({
      event: "DAILY_EVALUATION", runId: run.runId, runDate: run.runDate,
      reason, assessment, published, modelCalls: run.usage?.modelCalls,
    }));
  }
  return { ...result, missedDeadline, reason, assessment, published };
}
