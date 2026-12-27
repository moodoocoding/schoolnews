import type { EvidenceItem, NormalizedArticle, SourceRegistryEntry } from "../../contracts";
import {
  assertArticleDocumentsSafeForModel, assertEvidenceSafeForModel,
  MAX_MODEL_ARTICLE_DOCUMENT_GRAPHEMES, MAX_MODEL_ARTICLE_TOTAL_GRAPHEMES,
} from "../../prompts";
import {
  buildArticleModelDocuments, SupabaseArticleFullTextError, type PersistArticleFullTextsInput,
  type SupabaseArticleFullTextRepository,
} from "../../repositories";
import { FullTextCollectionError, type CollectedArticleFullText } from "../collectors/full-text-collector";
import { DailyStepError } from "./run-daily-pipeline";
import { selectDailyTopic, type SelectDailyTopicInput } from "./select-daily-topic";

export interface DailyTextAcquisition {
  configurationId: string;
  repository: Pick<SupabaseArticleFullTextRepository, "getAvailability" | "persist">;
  isCurrent?(evidence: EvidenceItem, hash: string, signal: AbortSignal): Promise<boolean>;
  collect(article: NormalizedArticle, source: SourceRegistryEntry, signal: AbortSignal): Promise<CollectedArticleFullText>;
}

export interface DailyTopicAssessment {
  reason: "NO_APPROVED_SOURCES" | "RETENTION_DISABLED" | "NO_APPROVED_ARTICLES" | "NO_QUALIFYING_PAIR" |
    "BELOW_IMMEDIATE_SCORE" | "ORIGINALS_BLOCKED" | "ORIGINALS_UNAVAILABLE" | "READY";
  windowDays: number;
  windowCount: number;
  approvedCount: number;
  fetched: number;
  reused: number;
  blocked: number;
  unavailable: number;
}

type Authority = Omit<PersistArticleFullTextsInput, "fullTexts">;

function verifyOriginal(text: CollectedArticleFullText, evidence: EvidenceItem) {
  // The feed provides a locator, never the model's article. Check the exact
  // passage and digest against the complete article before any private write.
  const fullTexts = [{ ...text, permission: {
    ...text.permission, policyReferenceUrls: [...text.permission.policyReferenceUrls],
  } }];
  const documents = buildArticleModelDocuments({ fullTexts, evidenceItems: [evidence] });
  assertEvidenceSafeForModel([evidence]);
  assertArticleDocumentsSafeForModel(documents, [evidence]);
}

/** Compare the whole date window first; the network limit is not a ranking limit. */
export async function selectWithFullText(options: {
  input: SelectDailyTopicInput;
  acquisition: DailyTextAcquisition;
  authority: Authority;
  signal: AbortSignal;
  windowDays: number;
  windowCount: number;
  onAssessment?: (assessment: DailyTopicAssessment) => void;
}) {
  const { input, acquisition, authority, signal } = options;
  const { repository } = acquisition;
  const sources = new Map(input.sources.map((source) => [source.sourceId, source]));
  const articles = new Map(input.articles.map((article) => [article.articleId, article]));
  const ready = new Map<string, { bodySha256: string; bodyCharacters: number }>();
  const excluded = new Set<string>();
  const counts = {
    windowDays: options.windowDays, windowCount: options.windowCount,
    approvedCount: articles.size, fetched: 0, reused: 0, blocked: 0, unavailable: 0,
  };
  const report = (reason: DailyTopicAssessment["reason"]) => options.onAssessment?.({ ...counts, reason });
  const fail = (retryable = false): never => {
    report("ORIGINALS_UNAVAILABLE");
    throw new DailyStepError("SOURCE_UNAVAILABLE", retryable);
  };
  const budget = AbortSignal.any([signal, AbortSignal.timeout(45_000)]);
  let attempts = 0;
  let incompatible = false;
  function pairAllowed(left: NormalizedArticle, right: NormalizedArticle) {
    const a = ready.get(left.articleId);
    const b = ready.get(right.articleId);
    if (!a || !b) return true;
    const ok = a.bodySha256 !== b.bodySha256 &&
      a.bodyCharacters + b.bodyCharacters <= MAX_MODEL_ARTICLE_TOTAL_GRAPHEMES;
    if (!ok) incompatible = true;
    return ok;
  }
  for (;;) {
    signal.throwIfAborted();
    if (budget.aborted) return fail();
    const pool = { ...input, pairAllowed, articles: input.articles.filter((item) => !excluded.has(item.articleId)) };
    const selection = selectDailyTopic(pool);
    if (selection.status === "none") {
      if (counts.unavailable) return fail();
      if (counts.blocked || incompatible) report("ORIGINALS_BLOCKED");
      else if (!articles.size) report("NO_APPROVED_ARTICLES");
      else if (input.publicationMode === "immediate" &&
          selectDailyTopic({ ...pool, publicationMode: "deadline" }).status === "selected") {
        report("BELOW_IMMEDIATE_SCORE");
      } else report("NO_QUALIFYING_PAIR");
      return selection;
    }
    const articleIds = selection.candidate.articleIds.filter((id) => !ready.has(id));
    if (!articleIds.length) {
      report("READY");
      return selection;
    }
    // The RPC checks the current lease, collect snapshot, DB-side permissions
    // and retention. A failed read never authorizes a fetch or overwrite.
    const state = await repository.getAvailability({ ...authority, articleIds }).catch(() => fail());
    signal.throwIfAborted();
    const pending = state.filter((row) => row.status === "missing");
    for (const row of state) {
      if (row.status === "blocked" || (row.status === "stored" && row.bodyCharacters > MAX_MODEL_ARTICLE_DOCUMENT_GRAPHEMES)) {
        excluded.add(row.articleId);
        counts.blocked++;
      } else if (row.status === "stored") {
        const evidence = selection.evidenceItems.find(item => item.articleId === row.articleId);
        if (!evidence || (acquisition.isCurrent &&
            !await acquisition.isCurrent(evidence, row.bodySha256, budget).catch(() => fail()))) {
          excluded.add(row.articleId);
          counts.blocked++;
          continue;
        }
        ready.set(row.articleId, row);
        counts.reused++;
      }
    }
    if (state.some((row) => excluded.has(row.articleId))) continue;
    if (attempts + pending.length > 12 || budget.aborted) return fail();
    attempts += pending.length;
    const results = await Promise.all(pending.map(async ({ articleId }) => {
      const article = articles.get(articleId)!;
      const evidence = selection.evidenceItems.find((item) => item.articleId === articleId)!;
      try {
        const text = await acquisition.collect(article, sources.get(article.sourceId)!, budget);
        verifyOriginal(text, evidence);
        return text;
      } catch (error) {
        signal.throwIfAborted();
        excluded.add(articleId);
        if ((error instanceof FullTextCollectionError &&
            !["SOURCE_UNAVAILABLE", "COLLECTION_TIMEOUT"].includes(error.code)) ||
            error instanceof SupabaseArticleFullTextError || error instanceof TypeError) {
          counts.blocked++;
        } else counts.unavailable++;
        return null;
      }
    }));
    signal.throwIfAborted();
    const fullTexts = results.filter((text) => text !== null);
    if (fullTexts.length) {
      // A lost write receipt must be reconciled via availability on the next
      // attempt, never by blindly repeating an immutable insert.
      await repository.persist({ ...authority, fullTexts }).catch((error) =>
        fail(error instanceof SupabaseArticleFullTextError && error.code === "STATE_AMBIGUOUS"));
      for (const text of fullTexts) ready.set(text.articleId, {
        bodySha256: text.bodySha256, bodyCharacters: Array.from(text.bodyText).length,
      });
      counts.fetched += fullTexts.length;
    }
  }
}
