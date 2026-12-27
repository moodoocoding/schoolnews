import { setTimeout as delay } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";
import type { CheerioAPI } from "cheerio";
import robotsParser from "robots-parser";
import { z } from "zod";

import {
  articleInputSchema, getPublicationDateKst, isoTimestampSchema, normalizedArticleSchema, publicationDateKstSchema,
  sourceRegistryEntrySchema, type NormalizedArticle, type SourceRegistryEntry,
} from "../../contracts";
import { normalizeArticle, sha256 } from "../normalize";
import { CollectorError } from "./collector-error";
import {
  fetchFullTextResource, FullTextCollectionError, readLimitedBytes, readReviewedHtml,
  rejectGatedHtml, type CollectedArticleFullText, type FullTextCollectorDependencies,
} from "./full-text-collector";
import {
  FULL_TEXT_COLLECTOR_USER_AGENT, FULL_TEXT_SOURCE_POLICIES,
  fullTextSourcePolicySchema, type FullTextSourcePolicy,
} from "./full-text-policy";
import { lookupPublicAddresses } from "./network-safety";
import { isRollingId } from "./rolling-policy";

type Input = Readonly<{
  article: NormalizedArticle;
  source: SourceRegistryEntry;
  /** Test-only override. RSS access alone is not permission to collect a body. */
  policyRegistry?: ReadonlyMap<string, FullTextSourcePolicy>;
}>;

function approvedInput(input: Input, now: Date) {
  const source = sourceRegistryEntrySchema.parse(input.source);
  const article = normalizedArticleSchema.parse(input.article);
  const registry = input.policyRegistry ?? FULL_TEXT_SOURCE_POLICIES;
  const policy = fullTextSourcePolicySchema.parse(registry.get(source.sourceId));
  const origin = new URL(article.canonicalUrl).origin;
  if (isRollingId(source.sourceId) || !source.enabled || source.accessStatus !== "allowed" || source.locale !== "ko-KR" ||
      source.collectionType !== "rss" || source.contentUse !== "evidence" ||
      source.sourceRole === "supporting" ||
      !["primary_document", "original_reporting"].includes(source.originType) ||
      policy.sourceId !== source.sourceId || !policy.allowedOrigins.includes(origin) ||
      new URL(source.siteUrl).origin !== origin || article.publisher !== source.name ||
      !isDeepStrictEqual(article, normalizeArticle(articleInputSchema.strip().parse(article), source)) ||
      !Number.isFinite(now.getTime()) || [source.accessReviewedAt, policy.accessReviewedAt,
        article.publishedAt, article.discoveredAt].some((time) => Date.parse(time) > now.getTime())) {
    throw new FullTextCollectionError("FULL_TEXT_NOT_ALLOWED");
  }
  // A redirect would require a fresh robots check and an independent identity check.
  return { article, origin, policy: { ...policy, maxRedirects: 0 } };
}

type OriginLimit = { nextRequestAt: number; intervalMs: number };
const limits = new Map<string, OriginLimit>();
async function requestWithinLimit(limit: OriginLimit, signal: AbortSignal, request: () => Promise<Response>) {
  while (true) {
    const remaining = limit.nextRequestAt - Date.now();
    if (remaining <= 0) break;
    await delay(remaining, undefined, { signal });
  }
  signal.throwIfAborted();
  limit.nextRequestAt = Date.now() + limit.intervalMs;
  return request();
}

async function requiredInterval(
  response: Response, robotsUrl: string, url: string, userAgent: string, policy: FullTextSourcePolicy,
) {
  if (response.status !== 200 || !/^text\/plain(?:;|$)/i.test(response.headers.get("content-type") ?? "")) {
    throw new FullTextCollectionError("ROBOTS_DISALLOWED");
  }
  const { text } = await readLimitedBytes(response, Math.min(128_000, policy.maxResponseBytes));
  if (/^\s*crawl-delay\s*:(?![ \t]*\d+(?:\.\d+)?[ \t]*(?:#.*)?$)/imu.test(text)) {
    throw new FullTextCollectionError("ROBOTS_DISALLOWED");
  }
  const rules = robotsParser(robotsUrl, text);
  const ms = Math.max(1_000, Math.ceil((rules.getCrawlDelay(userAgent) ?? 0) * 1_000));
  if (!/^user-agent[ \t]*:[ \t]*[^\s#]+/imu.test(text) || rules.isAllowed(url, userAgent) !== true ||
      !Number.isFinite(ms) || ms >= policy.timeoutMs) {
    throw new FullTextCollectionError("ROBOTS_DISALLOWED");
  }
  return ms;
}

const schema = z.object({
  "@context": z.string().regex(/^https?:\/\/schema\.org\/?$/u),
  "@type": z.enum(["Article", "NewsArticle"]),
  headline: z.string(),
  url: z.string(),
  datePublished: z.union([isoTimestampSchema, publicationDateKstSchema]),
  articleBody: z.string().trim(),
});

function structuredArticle($: CheerioAPI) {
  const articles: unknown[] = [];
  for (const script of $('script[type="application/ld+json" i]')) {
    try {
      JSON.parse($(script).text(), (key: string, value: unknown) => {
        if (key === "isAccessibleForFree" && value !== true && value !== "true") {
          throw new FullTextCollectionError("PAYWALL_DETECTED");
        }
        if (typeof value === "object" && value &&
            ("articleBody" in value || ("@type" in value && (value["@type"] === "Article" || value["@type"] === "NewsArticle")))) {
          articles.push(value);
        }
        return value;
      });
    } catch (error) {
      if (error instanceof FullTextCollectionError) throw error;
      throw new FullTextCollectionError("INVALID_ARTICLE_METADATA");
    }
  }
  const parsed = schema.safeParse(articles[0]);
  if (articles.length !== 1 || !parsed.success) {
    throw new FullTextCollectionError("INVALID_ARTICLE_METADATA");
  }
  return parsed.data;
}

function compact(text: string) {
  return text.normalize("NFC").replace(/[\s\p{Cf}]/gu, "");
}

function readBody($: CheerioAPI, article: NormalizedArticle, now: Date, maxCharacters: number) {
  const data = structuredArticle($);
  const dateOnly = publicationDateKstSchema.safeParse(data.datePublished).success;
  const day = dateOnly ? data.datePublished : getPublicationDateKst(data.datePublished);
  if (data.url !== article.canonicalUrl || data.headline !== article.title ||
      (!dateOnly && Date.parse(data.datePublished) > now.getTime()) ||
      (article.publishedAtPrecision === "instant"
        ? dateOnly || Date.parse(data.datePublished) !== Date.parse(article.publishedAt)
        : day !== getPublicationDateKst(article.publishedAt)) ||
      $('link[rel="canonical" i],meta[property="og:url" i]').toArray().some((tag) =>
        ($(tag).attr("href") ?? $(tag).attr("content")) !== article.canonicalUrl)) {
    throw new FullTextCollectionError("INVALID_ARTICLE_METADATA");
  }
  if (/["']isAccessibleForFree["']\s*:\s*["']?false/i.test($.html())) {
    throw new FullTextCollectionError("PAYWALL_DETECTED");
  }
  for (const tag of $('[itemprop="isAccessibleForFree" i],meta[name="isAccessibleForFree" i],meta[property="isAccessibleForFree" i],meta[name="free-article" i]')) {
    if (($(tag).attr("content") ?? $(tag).text()).trim().toLowerCase() !== "true") {
      throw new FullTextCollectionError("PAYWALL_DETECTED");
    }
  }
  $("script,style,template,noscript").remove();
  rejectGatedHtml($.html());
  const notice = compact($("body").text());
  rejectGatedHtml(notice);
  if ($('input[type="password"],.members-only,.login-required,.login-wall').length ||
      /로그인(?:이?필요|한후|하셔야|해야|하세요)|회원(?:가입후|전용)|(?:log|sign)intoread/iu.test(notice)) {
    throw new FullTextCollectionError("AUTHENTICATION_REQUIRED");
  }
  if (/유료(?:기사|콘텐츠)|구독(?:자전용|이?필요|후|하셔야|해야)|결제후|subscribetoread/iu.test(notice)) {
    throw new FullTextCollectionError("PAYWALL_DETECTED");
  }
  if (/(?:AI|인공지능|자동수집|크롤링|본문수집|전재|재배포|복제|저장).{0,16}(?:금지|불허|금합니다|허용하지않|제한함)/iu.test(notice) ||
      /무단(?:복제|배포|전재|활용|사용|이용|수집|전송|게시|가공)|notforaitraining/iu.test(notice)) {
    throw new FullTextCollectionError("FULL_TEXT_NOT_ALLOWED");
  }
  // Never substitute a DOM excerpt for articleBody, or use text hidden in metadata alone.
  $('[hidden],[inert],[aria-hidden="true" i],iframe,form,nav,aside,footer,header').remove();
  $("[style]").filter((_, tag) => /display\s*:\s*none|visibility\s*:\s*hidden/iu.test($(tag).attr("style") ?? "")).remove();
  const text = data.articleBody;
  const count = Array.from(text).length;
  if (count > maxCharacters) throw new FullTextCollectionError("RESPONSE_TOO_LARGE");
  const declared = $('[itemprop="articleBody" i]');
  const visible = declared.length ? declared : $("article").length ? $("article") : $("body");
  if (count < 1_000 || /[<>\p{Cs}\p{Cf}\p{Cc}]/u.test(text.replace(/[\n\r\t]/gu, "")) ||
      !/[가-힣]/u.test(text) || visible.length !== 1 || compact(visible.text()) !== compact(text)) {
    throw new FullTextCollectionError("ARTICLE_BODY_NOT_FOUND");
  }
  return text;
}

/** Fetch only the approved RSS publisher's exact, publicly accessible canonical article. */
export async function collectReviewedRssFullText(
  input: Input, dependencies: FullTextCollectorDependencies = {},
): Promise<CollectedArticleFullText> {
  const now = dependencies.now ?? (() => new Date());
  let approved;
  try {
    approved = approvedInput(input, now());
  } catch {
    throw new FullTextCollectionError("FULL_TEXT_NOT_ALLOWED");
  }
  const { article, origin, policy } = approved;
  const deadline = AbortSignal.timeout(policy.timeoutMs);
  const signal = dependencies.signal ? AbortSignal.any([dependencies.signal, deadline]) : deadline;
  const limit = limits.get(origin) ?? { nextRequestAt: 0, intervalMs: 1_000 };
  limits.set(origin, limit);
  const request = {
    // Pace the actual request, not the DNS lookup that precedes it.
    fetch: (url: RequestInfo | URL, init?: RequestInit) =>
      requestWithinLimit(limit, signal, () => (dependencies.fetch ?? fetch)(url, init)),
    lookup: dependencies.lookup ?? lookupPublicAddresses,
    userAgent: dependencies.userAgent ?? FULL_TEXT_COLLECTOR_USER_AGENT,
  };
  try {
    const robotsUrl = origin + "/robots.txt";
    signal.throwIfAborted();
    const robots = await fetchFullTextResource(robotsUrl, policy, request, signal, "text/plain");
    const ms = await requiredInterval(robots.response, robotsUrl, article.canonicalUrl, request.userAgent, policy);
    limit.intervalMs = Math.max(limit.intervalMs, ms);
    limit.nextRequestAt = Math.max(limit.nextRequestAt, Date.now() + limit.intervalMs);
    signal.throwIfAborted();
    const { response } = await fetchFullTextResource(article.canonicalUrl, policy, request, signal, "text/html");
    const { $, byteLength } = await readReviewedHtml(response, policy.maxResponseBytes, signal);
    const collected = now();
    const bodyText = readBody($, article, collected, policy.maxTextCharacters);
    signal.throwIfAborted();
    return {
      articleId: article.articleId, sourceId: article.sourceId,
      canonicalUrl: article.canonicalUrl, finalUrl: article.canonicalUrl,
      bodyText, bodySha256: sha256(bodyText), responseBytes: byteLength,
      collectedAt: collected.toISOString(),
      retentionUntil: new Date(collected.getTime() + policy.retentionDays * 86_400_000).toISOString(),
      permission: {
        fullTextUseAllowed: true, accessReviewedAt: policy.accessReviewedAt,
        policyReferenceUrls: policy.policyReferenceUrls,
      },
    };
  } catch (error) {
    if (signal.aborted) throw new FullTextCollectionError("COLLECTION_TIMEOUT");
    if (error instanceof FullTextCollectionError) throw error;
    if (error instanceof CollectorError && error.code === "UNSAFE_SOURCE_URL") {
      throw new FullTextCollectionError("UNSAFE_SOURCE_URL");
    }
    throw new FullTextCollectionError("SOURCE_UNAVAILABLE");
  }
}
