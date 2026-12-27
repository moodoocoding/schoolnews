import { createHash } from "node:crypto";

import {
  topicCandidateSchema,
  publicationDateKstSchema,
  type EvidenceItem,
  type NormalizedArticle,
  type SourceRegistryEntry,
  type TopicCandidate,
} from "../../contracts";
import {
  deriveTopicSignals,
  evaluateTopicScoreThresholds,
  scoreTopicSignals,
} from "../scoring";
import { hasIndependentEventPair } from "../quality/event-evidence";
import { commonIssue } from "../retrieval/domestic-issue";
import { isRollingId } from "../collectors/rolling-policy";
import { IMMEDIATE_PUBLICATION_SCORE } from "./publication-cadence";

export const DAILY_TOPIC_SELECTION_VERSION = "daily-topic-selection-v6";
export const RELATED_TITLE_SIMILARITY_THRESHOLD = 0.42;
export const IMMEDIATE_PUBLICATION_THRESHOLDS = Object.freeze({
  total: IMMEDIATE_PUBLICATION_SCORE,
});

const BILINGUAL_TITLE_CONCEPTS = [
  ["초등학교", "초등교육", "초등학생", "primary school", "elementary school", "primary education", "schoolchildren"],
  ["인공지능", "ai", "artificial intelligence"],
  ["디지털 교육", "디지털 학습", "digital education", "digital learning"],
  ["개인정보", "privacy", "data protection"],
  ["지침", "guideline", "guidelines", "guidance"],
  ["교사", "teacher", "teachers"],
  ["학생", "student", "students", "pupil", "pupils"],
  ["학교", "school", "schools"],
  ["디지털 리터러시", "digital literacy"],
  ["안전", "safety"],
] as const;

export type DailyTopicSelectionResult =
  | {
      status: "selected";
      candidate: TopicCandidate;
      evidenceItems: EvidenceItem[];
      assessedGroupCount: number;
      selectionVersion: typeof DAILY_TOPIC_SELECTION_VERSION;
    }
  | {
      status: "none";
      candidate: null;
      evidenceItems: [];
      assessedGroupCount: number;
      selectionVersion: typeof DAILY_TOPIC_SELECTION_VERSION;
    };

export interface SelectDailyTopicInput {
  runDate?: string;
  articles: readonly NormalizedArticle[];
  evidenceItems: readonly EvidenceItem[];
  sources: readonly SourceRegistryEntry[];
  previousPostTitles?: readonly string[];
  previousContentFingerprints?: readonly string[];
  publicationMode?: "immediate" | "deadline";
  /** Private full-text preflight can reject a specific pair without dropping both sources. */
  pairAllowed?: (left: NormalizedArticle, right: NormalizedArticle) => boolean;
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function titleBigrams(value: string): Set<string> {
  const normalized = value
    .normalize("NFKC")
    .toLocaleLowerCase("ko")
    .replace(/[^\p{Letter}\p{Number}]+/gu, "");
  if (normalized.length < 2) {
    return new Set(normalized ? [normalized] : []);
  }
  return new Set(
    Array.from({ length: normalized.length - 1 }, (_, index) =>
      normalized.slice(index, index + 2),
    ),
  );
}

function normalizedTitleWords(value: string): string {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase("ko")
    .replace(/[^\p{Letter}\p{Number}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function containsConceptPhrase(value: string, phrase: string): boolean {
  const normalizedPhrase = normalizedTitleWords(phrase);
  return /[a-z0-9]/.test(normalizedPhrase)
    ? ` ${value} `.includes(` ${normalizedPhrase} `)
    : value.includes(normalizedPhrase);
}

function titleConcepts(value: string): Set<string> {
  const normalized = normalizedTitleWords(value);
  return new Set(
    BILINGUAL_TITLE_CONCEPTS.flatMap((phrases, index) =>
      phrases.some((phrase) => containsConceptPhrase(normalized, phrase))
        ? [`concept-${index}`]
        : [],
    ),
  );
}

function jaccardSimilarity(left: Set<string>, right: Set<string>): number {
  if (left.size === 0 || right.size === 0) return 0;
  const intersection = [...left].filter((item) => right.has(item)).length;
  return intersection / (left.size + right.size - intersection);
}

function titleSimilarity(left: string, right: string): number {
  const leftBigrams = titleBigrams(left);
  const rightBigrams = titleBigrams(right);
  if (leftBigrams.size === 0 || rightBigrams.size === 0) return 0;
  const leftConcepts = titleConcepts(left);
  const rightConcepts = titleConcepts(right);
  // A generic word like "AI" alone is not evidence of a common event.
  const conceptSimilarity = Math.min(leftConcepts.size, rightConcepts.size) >= 2
    ? jaccardSimilarity(leftConcepts, rightConcepts) : 0;
  const intersection = [...leftBigrams].filter((item) =>
    rightBigrams.has(item),
  ).length;
  return Math.max(
    (2 * intersection) / (leftBigrams.size + rightBigrams.size),
    conceptSimilarity,
  );
}

function groupRelatedArticles(
  articles: readonly NormalizedArticle[],
): NormalizedArticle[][] {
  const sorted = [...articles].sort(
    (left, right) =>
      Date.parse(right.publishedAt) - Date.parse(left.publishedAt) ||
      left.articleId.localeCompare(right.articleId, "en"),
  );
  const groups: NormalizedArticle[][] = [];
  for (const article of sorted) {
    const group = groups.find((candidate) =>
      candidate.every(
        (member) =>
          isRollingId(member.sourceId) || isRollingId(article.sourceId)
            ? isRollingId(member.sourceId) && isRollingId(article.sourceId) && !!commonIssue(member, article)
            : titleSimilarity(member.normalizedTitle, article.normalizedTitle) >= RELATED_TITLE_SIMILARITY_THRESHOLD,
      ),
    );
    if (group) group.push(article);
    else groups.push([article]);
  }
  return groups;
}

function uniqueById<T extends { sourceId: string }>(items: readonly T[]): T[] {
  return [...new Map(items.map((item) => [item.sourceId, item])).values()];
}

function* independentPackets(group: NormalizedArticle[], refs: ReadonlyMap<string, EvidenceItem>,
  pairAllowed: SelectDailyTopicInput["pairAllowed"]) {
  for (const [i, left] of group.entries()) {
    for (let j = i + 1; j < group.length; j++) {
      const right = group[j];
      if (isRollingId(left.sourceId) && refs.get(left.articleId)?.passageHash === refs.get(right.articleId)?.passageHash) continue;
      if (!hasIndependentEventPair([refs.get(left.articleId)!, refs.get(right.articleId)!])) continue;
      if (!pairAllowed || pairAllowed(left, right)) yield [left, right];
    }
  }
}

function buildCandidate(input: {
  runDate?: string;
  articles: readonly NormalizedArticle[];
  evidenceItems: readonly EvidenceItem[];
  sources: readonly SourceRegistryEntry[];
  previousPostTitles: readonly string[];
  previousContentFingerprints: readonly string[];
}): { candidate: TopicCandidate; evidenceItems: EvidenceItem[] } | null {
  const articleIds = new Set(input.articles.map((article) => article.articleId));
  const evidenceItems = input.evidenceItems
    .filter((item) => articleIds.has(item.articleId) &&
      item.locator !== "뉴스 검색 API 요약" && !item.sourceId.startsWith("naver-summary-"))
    .sort(
      (left, right) =>
        left.evidenceId.localeCompare(right.evidenceId, "en") ||
        left.articleId.localeCompare(right.articleId, "en"),
    );
  if (evidenceItems.length === 0) return null;

  const sourceIds = new Set(input.articles.map((article) => article.sourceId));
  const sources = uniqueById(
    input.sources.filter((source) => sourceIds.has(source.sourceId)),
  );
  if (sources.length !== sourceIds.size) return null;

  const score = scoreTopicSignals(
    deriveTopicSignals({
      articles: input.articles,
      sourceRegistryEntries: sources,
      previousPostTitles: input.previousPostTitles,
      previousContentFingerprints: input.previousContentFingerprints,
    }),
  );
  if (!evaluateTopicScoreThresholds(score).passed) return null;

  const publisherGroups = new Set(
    evidenceItems.map((item) => item.publisherGroupId),
  );
  const provenanceGroups = new Set(
    evidenceItems.map((item) => item.provenanceGroupKey),
  );
  const qualifyingGroupCount = Math.min(
    publisherGroups.size,
    provenanceGroups.size,
  );
  const hasPrimaryAndIndependent = hasIndependentEventPair(evidenceItems, "primary_plus_independent");
  const hasTwoIndependentSources = hasIndependentEventPair(evidenceItems, "two_independent_sources");
  const evidencePolicy = hasPrimaryAndIndependent
    ? "primary_plus_independent"
    : hasTwoIndependentSources
      ? "two_independent_sources"
      : null;
  if (evidencePolicy === null) return null;

  const identity = input.articles
    .map((article) => article.articleId)
    .sort()
    .join("\n");
  const evidenceIds = [...new Set(evidenceItems.map((item) => item.evidenceId))]
    .sort();
  const candidate = topicCandidateSchema.parse({
    topicId: `topic:daily:${input.runDate ? input.runDate + ":" : ""}${sha256(identity).slice(0, 32)}`,
    articleIds: [...articleIds].sort(),
    evidenceIds,
    score,
    independence: {
      qualifyingGroupCount,
      hasPrimaryAndIndependent,
      passed: true,
      reasons: ["independent"],
    },
    evidencePolicy,
    evidencePolicyReason:
      evidencePolicy === "primary_plus_independent"
        ? "서로 다른 원출처의 공식 자료와 독립 기관·연구·보도가 함께 확인되었습니다."
        : "소유와 원출처가 다른 독립 기관·연구·보도 두 건 이상이 확인되었습니다.",
    newFactEvidenceIds: evidenceIds,
    selectionReason:
      "관련 기사 묶음이 주제 점수와 독립 출처 기준을 모두 충족했습니다.",
  });
  return { candidate, evidenceItems: structuredClone(evidenceItems) };
}

/**
 * Selects exactly one deterministic topic. An isolated official RSS excerpt is
 * never sufficient because RSS evidence is not an authoritative direct passage.
 */
export function selectDailyTopic(
  input: Readonly<SelectDailyTopicInput>,
): DailyTopicSelectionResult {
  const allowed = new Map(input.sources
    .filter((source) => source.enabled && source.accessStatus === "allowed" &&
      source.contentUse === "evidence" && source.locale === "ko-KR" &&
      ((source.sourceRole === "primary" && source.originType === "primary_document") ||
        (source.sourceRole === "independent" && (source.originType === "original_reporting" ||
          (source.sourceType === "research" && source.originType === "primary_document")))))
    .map((source) => [source.sourceId, source]));
  const covered = new Set(input.previousContentFingerprints);
  const refs = new Map<string, EvidenceItem>();
  const ambiguous = new Set<string>();
  for (const item of input.evidenceItems) {
    if (refs.has(item.articleId)) ambiguous.add(item.articleId);
    refs.set(item.articleId, item);
  }
  const groups = groupRelatedArticles(input.articles.filter((article) =>
    allowed.has(article.sourceId) && !article.sourceId.startsWith("naver-summary-") &&
    !covered.has(article.contentFingerprint)));
  const runDate = publicationDateKstSchema.optional().parse(input.runDate);
  const eligible = groups.flatMap((group) => {
    // Prefer a complete independent pair over extra, potentially redundant copies.
    const packets = independentPackets(group.filter((article) => {
      const ref = refs.get(article.articleId);
      const source = allowed.get(article.sourceId)!;
      return !ambiguous.has(article.articleId) && ref?.sourceId === article.sourceId &&
        ref.sourceRole === source.sourceRole && ref.sourceType === source.sourceType &&
        ref.publisherGroupId === article.publisherGroupId && ref.provenanceGroupKey === article.provenanceGroupKey &&
        ref.url === article.canonicalUrl && ref.locator !== "뉴스 검색 API 요약";
    }), refs, input.pairAllowed);
    let best: ReturnType<typeof buildCandidate> = null;
    for (const articles of packets) {
      const built = buildCandidate({
        runDate, articles,
        evidenceItems: articles.map((article) => refs.get(article.articleId)!),
        sources: articles.map((article) => allowed.get(article.sourceId)!),
        previousPostTitles: input.previousPostTitles ?? [],
        previousContentFingerprints: input.previousContentFingerprints ?? [],
      });
      if (built && (!best || built.candidate.score.total > best.candidate.score.total)) best = built;
    }
    return best ? [best] : [];
  });
  const publishable =
    input.publicationMode === "immediate"
      ? eligible.filter(
          ({ candidate }) =>
            candidate.score.total >= IMMEDIATE_PUBLICATION_THRESHOLDS.total,
        )
      : eligible;
  publishable.sort(
    (left, right) =>
      right.candidate.score.total - left.candidate.score.total ||
      left.candidate.topicId.localeCompare(right.candidate.topicId, "en"),
  );
  const selected = publishable[0];
  return selected
    ? {
        status: "selected",
        candidate: selected.candidate,
        evidenceItems: selected.evidenceItems,
        assessedGroupCount: groups.length,
        selectionVersion: DAILY_TOPIC_SELECTION_VERSION,
      }
    : {
        status: "none",
        candidate: null,
        evidenceItems: [],
        assessedGroupCount: groups.length,
        selectionVersion: DAILY_TOPIC_SELECTION_VERSION,
      };
}
