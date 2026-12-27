import {
  articleInputSchema, sourceRegistryEntrySchema, sourceCollectionOutcomeSchema,
  type EvidenceItem, type NormalizedArticle, type SourceRegistryEntry,
} from "../../contracts";
import { editorialMaterialSchema, type EditorialMaterial } from "../../contracts/editorial";
import { ROLLING_FEEDS, ROLLING_IDS, isRollingId, rollingPolicy, type RollingId } from "../collectors/rolling-policy";
import { collectRollingSource } from "../collectors/rolling-domestic";
import { FullTextCollectionError } from "../collectors/full-text-collector";
import { normalizeArticle, sha256 } from "../normalize";
import { commonIssue, domesticAnchor } from "../retrieval/domestic-issue";
import { createRssExcerptEvidenceItem } from "../retrieval";

// The public listing and feed are watched, not hand-picked article URLs.
export const ROLLING_SOURCES = ROLLING_IDS.map((sourceId) => {
  const official = sourceId === "kmcc-releases";
  const policy = rollingPolicy(sourceId);
  return sourceRegistryEntrySchema.parse({
    sourceId, name: official ? "방송미디어통신위원회 · 대한민국 정책브리핑" : "오픈넷",
    publisherGroupId: official ? "kmcc" : "opennet",
    provenanceGroupPrefix: official ? "kmcc-release" : "opennet-column",
    collectionType: official ? "html" : "rss",
    feedUrl: ROLLING_FEEDS[sourceId], siteUrl: policy.allowedOrigins[0] + "/",
    publisherType: official ? "official" : "research", originType: "primary_document",
    sourceRole: official ? "primary" : "independent", sourceType: official ? "primary" : "research",
    authority: "none", contentUse: "evidence", locale: "ko-KR", enabled: true, accessStatus: "allowed",
    accessReviewedAt: policy.accessReviewedAt, policyReferenceUrls: policy.policyReferenceUrls,
    requestPolicy: { timeoutMs: policy.timeoutMs, minIntervalMs: 86_400_000,
      maxResponseBytes: policy.maxResponseBytes, maxItemsPerRun: 5, maxRedirects: 0 },
    notes: policy.notes,
  });
});

type Reading = Awaited<ReturnType<typeof collectRollingSource>>["items"][number];
const unavailable = (code: string) => ["SOURCE_UNAVAILABLE", "COLLECTION_TIMEOUT"].includes(code);

function prepare(source: SourceRegistryEntry, item: Reading) {
  const { fullText, title, publisher, author, publishedAt, publishedAtPrecision } = item;
  const { sourceId, canonicalUrl, bodyText, bodySha256, collectedAt } = fullText;
  const { passage } = domesticAnchor(title, bodyText);
  if (!passage || sha256(bodyText) !== bodySha256 || sourceId !== source.sourceId ||
      canonicalUrl !== fullText.finalUrl || (sourceId === "opennet-columns" &&
        (!author || publisher !== "오픈넷 · " + author))) return null;
  const input = articleInputSchema.parse({
    sourceId, originalUrl: canonicalUrl, externalId: fullText.articleId,
    title: author ? title + " (" + publisher + ")" : title,
    excerpt: passage, author, publisher, publishedAt, publishedAtPrecision, discoveredAt: collectedAt,
  });
  const article = normalizeArticle(input, source);
  const evidence = createRssExcerptEvidenceItem(article, source);
  if (!evidence || evidence.passage !== passage || article.canonicalUrl !== canonicalUrl) return null;
  return { input, article, evidence, text: { ...fullText, articleId: article.articleId } };
}

type Ready = NonNullable<ReturnType<typeof prepare>>;
async function read(id: RollingId, date: string, collect: typeof collectRollingSource, signal?: AbortSignal) {
  const source = ROLLING_SOURCES.find(s => s.sourceId === id)!;
  const startedAt = new Date().toISOString();
  const { items, discovered, attempted, skipped: failures } = await collect(id, date, { signal });
  const skipped = [...failures];
  const unique = new Map<string, Ready>();
  for (const item of items) {
    let row: Ready | null;
    try {
      row = prepare(source, item);
    } catch {
      skipped.push("INVALID_ARTICLE_METADATA");
      continue;
    }
    if (row && !unique.has(row.article.canonicalUrl)) unique.set(row.article.canonicalUrl, row);
    else skipped.push("INVALID_OR_DUPLICATE");
  }
  const rows = [...unique.values()];
  return { rows, startedAt, report: {
    sourceId: id, discovered, attempted, verified: rows.length, skipped,
    documents: rows.map(({ text, article }) => ({
      title: article.title, url: text.canonicalUrl, characters: Array.from(text.bodyText).length,
      sha256: text.bodySha256, publishedAt: article.publishedAt,
    })),
  } };
}

/** One memory cache per run. No body or raw exception goes into a collect artifact. */
export function createDomesticWatch(date: string, collect = collectRollingSource) {
  const watch = new Map<RollingId, ReturnType<typeof read>>();
  const get = (id: RollingId, signal?: AbortSignal) => {
    const pending = watch.get(id) ?? read(id, date, collect, signal).catch(error => {
      watch.delete(id);
      throw error;
    });
    watch.set(id, pending);
    return pending;
  };
  return {
    async discover(id: RollingId, signal?: AbortSignal) {
      const { rows, startedAt, report } = await get(id, signal);
      return sourceCollectionOutcomeSchema.parse({
        sourceId: id, startedAt, finishedAt: new Date().toISOString(), items: rows.map(row => row.input),
        status: !report.skipped.length ? "succeeded" : rows.length ? "partial" : "failed",
        issues: report.skipped.map(code => ({
          code: unavailable(code) ? "SOURCE_UNAVAILABLE" : "ITEM_SKIPPED", message: code,
          retryable: unavailable(code), itemIndex: null,
        })),
      });
    },
    async isCurrent(evidence: EvidenceItem, hash: string, signal: AbortSignal) {
      const { sourceId, url, title, publishedAt, publishedAtPrecision, passageHash } = evidence;
      if (!isRollingId(sourceId)) return true;
      const { rows, report } = await get(sourceId, signal);
      if (rows.some(row => row.text.canonicalUrl === url && row.text.bodySha256 === hash &&
          row.article.title === title && row.evidence.passageHash === passageHash &&
          Date.parse(row.article.publishedAt) === Date.parse(publishedAt) &&
          row.article.publishedAtPrecision === publishedAtPrecision)) return true;
      if (report.skipped.some(unavailable)) throw new FullTextCollectionError("SOURCE_UNAVAILABLE");
      return false;
    },
    async original(article: NormalizedArticle, signal: AbortSignal) {
      if (!isRollingId(article.sourceId)) throw new FullTextCollectionError("FULL_TEXT_NOT_ALLOWED");
      const { rows, report } = await get(article.sourceId, signal);
      const row = rows.find(r => r.article.articleId === article.articleId);
      if (!row && report.skipped.some(unavailable)) throw new FullTextCollectionError("SOURCE_UNAVAILABLE");
      if (!row || row.article.title !== article.title || row.article.canonicalUrl !== article.canonicalUrl ||
          row.article.author !== article.author || row.article.publisher !== article.publisher ||
          Date.parse(row.article.publishedAt) !== Date.parse(article.publishedAt) ||
          row.article.publishedAtPrecision !== article.publishedAtPrecision || row.article.excerpt !== article.excerpt) {
        throw new FullTextCollectionError("INVALID_ARTICLE_METADATA");
      }
      return row.text;
    },
  };
}

function material(row: Ready, eventId: string): EditorialMaterial {
  const { text, evidence, article } = row;
  const primary = evidence.sourceRole === "primary";
  const evidenceId = text.sourceId + ":" + text.bodySha256.slice(0, 12);
  const common = { articleId: article.articleId, evidenceId, sourceId: text.sourceId,
    sourceName: article.publisher, publishedAt: article.publishedAt, title: row.input.title };
  return editorialMaterialSchema.parse({
    eventId, domestic: true, origin: primary ? "primary_document" : "original_analysis",
    evidence: { ...evidence, ...common, locator: primary
      ? "기관 발표 원문. 조사 결과와 제안을 구별하고, 이 자료의 수치는 이 자료에만 귀속."
      : "독립 분석 원문. 동일 제안에 관한 별도 의견이며 기관 행사나 통계의 확인 자료가 아님." },
    document: {
      ...common, documentKind: "reviewed_full_text", documentId: "doc:" + text.bodySha256,
      contentText: text.bodyText, contentHash: text.bodySha256, fetchedAt: text.collectedAt,
      retentionExpiresAt: text.retentionUntil, rightsBasisUrl: text.permission.policyReferenceUrls[0],
      termsReviewedAt: text.permission.accessReviewedAt,
    },
  });
}

/** Compare approved paragraphs only; Gemini may reject any proposed match. */
export async function collectRollingEdition(date: string, collect = collectRollingSource) {
  const readings = await Promise.all(ROLLING_IDS.map(async id => {
    try {
      return await read(id, date, collect);
    } catch (error) {
      const reason = error instanceof FullTextCollectionError ? error.code : "SOURCE_UNAVAILABLE";
      return { rows: [], report: { sourceId: id, discovered: 0, attempted: 0, verified: 0,
        skipped: [reason], documents: [], failure: reason } };
    }
  }));
  const rows = readings.flatMap(r => r.rows);
  const seen = new Set<string>();
  const materials: EditorialMaterial[] = [];
  for (const issuer of rows.filter(row => row.evidence.sourceRole === "primary")) {
    const partners = rows.filter(row => row.evidence.sourceRole === "independent");
    for (const analysis of partners) {
      const issue = commonIssue(issuer.article, analysis.article);
      if (!issue || seen.has(issuer.text.bodySha256) || seen.has(analysis.text.bodySha256) ||
          issuer.text.bodySha256 === analysis.text.bodySha256 ||
          issuer.evidence.passageHash === analysis.evidence.passageHash) continue;
      const eventId = issue + "-" + issuer.article.canonicalUrlHash.slice(0, 16);
      for (const row of [issuer, analysis]) {
        seen.add(row.text.bodySha256);
        materials.push(material(row, eventId));
      }
    }
  }
  const watch = readings.map(r => r.report);
  const results = materials.map(({evidence, document}) => ({
    sourceId: evidence.sourceId, evidenceId: evidence.evidenceId, status: "verified" as const,
    title: evidence.title, url: evidence.url, publisher: evidence.sourceName, publishedAt: evidence.publishedAt,
    characters: Array.from(document!.contentText).length, sha256: document!.contentHash,
    fetchedAt: document!.fetchedAt,
  }));
  const sourceFailure = watch.some(entry => "failure" in entry ||
    (entry.attempted > 0 && !entry.verified && entry.skipped.length > 0) ||
    (!materials.length && entry.skipped.some(unavailable)));
  return { materials, results, watch, sourceFailure };
}
