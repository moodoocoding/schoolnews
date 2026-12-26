import { articleModelDocumentSchema, evidenceItemSchema, getPublicationDateKst, type ArticleInput } from "../../contracts";
import { z } from "zod";
import {
  collectKoreaPolicyNews, collectKoreaPolicyNewsList, KOREA_POLICY_NEWS_POLICY, policyNewsId,
} from "../collectors/korea-policy-news";
import { FullTextCollectionError } from "../collectors/full-text-collector";
import { sha256 } from "../normalize/article-normalizer";
import { buildGeneratedPostPrompt } from "../../prompts";
import { getEditorialWindowKst } from "./editorial-source-date";

type PolicyNews = Awaited<ReturnType<typeof collectKoreaPolicyNews>>;

// Only checks the ability to prepare a document. Neither the issuer nor the
// page's KOGL mark establishes independent reporting about a particular event.
export function preparePolicyDocument(item: PolicyNews) {
  const { title, publisher, publishedAt, fullText: text } = item;
  const { sourceId, articleId } = text;
  const policy = KOREA_POLICY_NEWS_POLICY;
  const id = policyNewsId(text.canonicalUrl);
  const collected = Date.parse(text.collectedAt);
  if (
    !id || sourceId !== policy.sourceId || articleId !== sourceId + ":" + id ||
    text.canonicalUrl !== text.finalUrl || text.permission.fullTextUseAllowed !== true ||
    text.permission.accessReviewedAt !== policy.accessReviewedAt ||
    !policy.policyReferenceUrls.every((url) => text.permission.policyReferenceUrls.includes(url)) ||
    collected < Date.parse(policy.accessReviewedAt) || collected > Date.now() ||
    Date.parse(publishedAt) > collected ||
    Date.parse(text.retentionUntil) > collected + policy.retentionDays * 86_400_000 ||
    Array.from(text.bodyText).length < 1_000
  ) throw new TypeError("INVALID_POLICY_DOCUMENT");

  const first = text.bodyText.split("\n", 1)[0].trim();
  // The anchor has a shorter storage limit than the unabridged article.
  const passage = first.length <= 2_000 ? first :
    first.slice(0, 2_000).match(/^.*?[.!?。](?=\s|$)/u)?.[0] ??
    Array.from(first).slice(0, 1_000).join("").trimEnd();
  const shared = {
    sourceId, articleId, title, publishedAt, evidenceId: "evidence:" + articleId,
    sourceName: publisher + " · 대한민국 정책브리핑",
  };
  const evidence = evidenceItemSchema.parse({
    ...shared, url: text.canonicalUrl, publishedAtPrecision: "instant",
    passage, passageHash: sha256(passage), passageId: "first:" + articleId,
    locator: passage === first ? "본문 첫 문단" : "본문 첫 문단 앞부분",
    publisherGroupId: sourceId, provenanceGroupKey: sourceId + ":" + sha256(publisher),
    sourceRole: "supporting", sourceType: "news", authority: "none",
  });
  const document = articleModelDocumentSchema.parse({
    ...shared, documentKind: "reviewed_full_text", documentId: "document:" + articleId,
    contentText: text.bodyText, contentHash: text.bodySha256, fetchedAt: text.collectedAt,
    retentionExpiresAt: text.retentionUntil, rightsBasisUrl: policy.policyReferenceUrls[0],
    termsReviewedAt: policy.accessReviewedAt,
  });
  buildGeneratedPostPrompt({ purpose: "draft", evidenceItems: [evidence], articleDocuments: [document] });
  return { evidence, document };
}

const discoveryFilter = /AI(?![a-z])|인공지능|디지털|스마트폰|온라인|방문예약|알고리즘|딥페이크|개인정보|로봇/iu;
const source = KOREA_POLICY_NEWS_POLICY.sourceId;

function failure(error: unknown) {
  return error instanceof FullTextCollectionError ? error.code : "SOURCE_UNAVAILABLE";
}

export class PolicyNewsInputError extends TypeError {}

export async function checkPolicyNews(
  ids: readonly string[] = [],
  { list = collectKoreaPolicyNewsList, collect = collectKoreaPolicyNews } = {},
) {
  const parsed = z.array(z.string().regex(/^\d{9}$/)).max(5).safeParse(ids);
  if (!parsed.success) throw new PolicyNewsInputError("INVALID_POLICY_NEWS_IDS");
  const requested = parsed.data;
  const runDate = getPublicationDateKst(new Date().toISOString());
  const window = getEditorialWindowKst({ runDate, windowDays: 7 });
  const inWindow = (date: string) => date >= window.startDateKst && date < runDate;
  const pages = [];
  const discovered = new Map<string, ArticleInput>();
  const targets = new Set(requested);
  if (!requested.length) {
    for (let page = 1; page <= 7; page++) {
      try {
        const items = await list(page);
        pages.push({ page, count: items.length });
        for (const item of items) {
          const id = item.externalId;
          if (!id || !/^\d{9}$/.test(id) || discovered.has(id) ||
              !inWindow(getPublicationDateKst(item.publishedAt))) continue;
          discovered.set(id, item);
          if (targets.size < 5 && discoveryFilter.test(item.title)) targets.add(id);
        }
        if (targets.size === 5 || !items.length ||
            items.every((row) => getPublicationDateKst(row.publishedAt) < window.startDateKst)) break;
      } catch (error) {
        pages.push({ page, reason: failure(error) });
        break;
      }
    }
  }
  const hashes = new Set<string>();
  const results = [];
  for (const id of targets) {
    const url = "https://www.korea.kr/news/policyNewsView.do?newsId=" + id;
    try {
      const item = await collect(url);
      const { fullText, publishedAt } = item;
      const date = getPublicationDateKst(publishedAt);
      const listing = discovered.get(id);
      if (fullText.canonicalUrl !== url || (listing && (
        date !== getPublicationDateKst(listing.publishedAt) ||
        listing.publisher !== item.publisher || listing.title !== item.title
      ))) throw new FullTextCollectionError("INVALID_ARTICLE_METADATA");
      const row = { id, date, characters: Array.from(fullText.bodyText).length };
      if (!inWindow(date)) {
        results.push({ ...row, status: "OUTSIDE_WINDOW" });
      } else if (hashes.has(fullText.bodySha256)) {
        results.push({ ...row, status: "DUPLICATE_TEXT" });
      } else {
        try {
          preparePolicyDocument(item);
          hashes.add(fullText.bodySha256);
          results.push({ ...row, status: "INPUT_CHECK_PASSED" });
        } catch (error) {
          if (!(error instanceof TypeError || error instanceof z.ZodError)) throw error;
          results.push({ ...row, status: "INPUT_CHECK_BLOCKED" });
        }
      }
    } catch (error) {
      results.push({ id, status: failure(error) });
    }
  }
  const retrieved = results.filter((r) => "characters" in r).length;
  return {
    source, runDate, window, pages, discovered: discovered.size,
    attempts: targets.size, retrieved, retrievalRate: targets.size ? retrieved / targets.size : null,
    inputChecksPassed: hashes.size, results,
    independence: "NOT_VERIFIED", modelCalls: 0, databaseWrites: 0, published: false,
  };
}
