import "server-only";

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

export const CADENCE_BOOTSTRAP_RUN_DATE = "2026-08-14";

function currentKstDate(): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
}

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
  // A history lookup failure is never replaced with an empty list. That keeps
  // novelty checks fail-closed when the read boundary is unavailable.
  const history = await repositories.publicationHistory.getRecent(365);
  const rawRoutes = createGeminiRawRoutes({
    apiKey: input.environment.GOOGLE_GENERATIVE_AI_API_KEY,
  });
  const naverSources = createNaverPublisherSources();
  const koraiaSource = createKoraiaSource();
  const sources = [...RSS_SOURCE_REGISTRY, ...naverSources, koraiaSource];
  let naverOutcomesPromise:
    | ReturnType<typeof collectNaverNewsSources>
    | undefined;

  const result = await runSupabaseDailyPipeline({
    store: repositories.dailyRun,
    workspace: repositories.workspace,
    contentPersistence: repositories.contentPersistence,
    editorialMaterials: repositories.editorialMaterials,
    approvedSourceIds: new Set(FULL_TEXT_SOURCE_POLICIES.keys()),
    publisher: repositories.publisher,
    publishReceipt: repositories.publishReceipt,
    sources,
    collectSource: async (source, signal) => {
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
              !text.permission.policyReferenceUrls.every((url) => policy.policyReferenceUrls.includes(url)) ||
              fetched > Date.now() || fetched < Date.parse(policy.accessReviewedAt) ||
              Date.parse(text.retentionUntil) > fetched + policy.retentionDays * 86_400_000 ||
              Array.from(text.bodyText).length > policy.maxTextCharacters) {
            throw new TypeError("SOURCE_APPROVAL_CHANGED");
          }
        }
        return buildArticleModelDocuments(input);
      },
    },
    collectionConfigurationId: "official-rss-and-naver-discovery-v7",
    previousPostTitles: history.titles,
    previousContentFingerprints: history.contentFingerprints,
    latestPublicationDateKst: history.latestPublicationDateKst,
    forceCadenceBootstrap: currentKstDate() === CADENCE_BOOTSTRAP_RUN_DATE,
    cadenceMode: input.environment.PUBLICATION_CADENCE_MODE,
    limits: PRODUCTION_RUN_LIMITS,
    ownerId: input.ownerId,
    abortSignal: input.abortSignal,
  });
  if (result.status === "busy") return result;
  const { run, terminalReason } = result.journal;
  const published = run.steps.some((step) => step.stage === "publish" && step.status === "succeeded");
  const missedDeadline = !published && decidePublicationCadence({
    runDate: run.runDate, latestPublicationDateKst: history.latestPublicationDateKst,
  }).forceBestCandidate;
  if (result.status === "executed" && (missedDeadline || run.status === "failed" || run.status === "blocked")) {
    console.error(JSON.stringify({
      event: missedDeadline ? "PUBLICATION_DEADLINE_MISSED" : "AUTOMATION_FAILED",
      runId: run.runId, runDate: run.runDate, terminalReason,
      stage: run.steps.find((step) => step.status === "failed")?.stage ??
        run.currentStage ?? (terminalReason === "NO_ELIGIBLE_TOPIC" ? "score" : "run"),
      action: terminalReason === "NO_ELIGIBLE_TOPIC" && !FULL_TEXT_SOURCE_POLICIES.size
        ? "CHECK_APPROVED_SOURCE_PAIRS" : "CHECK_RUN_JOURNAL",
    }));
  }
  return { ...result, missedDeadline };
}
