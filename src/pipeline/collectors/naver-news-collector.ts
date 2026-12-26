import { createHash } from "node:crypto";

import {
  articleInputSchema,
  graphemeLength,
  isoTimestampSchema,
  sourceCollectionOutcomeSchema,
  sourceRegistryEntrySchema,
  type ArticleInput,
  type CollectionIssue,
  type SourceCollectionOutcome,
  type SourceRegistryEntry,
} from "../../contracts";
import { normalizeArticleTitle } from "../normalize";
import { stripMarkupToPlainText } from "./rss-parser";

export const NAVER_NEWS_PROXY_ORIGIN = "https://k-skill-proxy.nomadamas.org";
export const NAVER_NEWS_PROXY_PATH = "/v1/naver-news/search";
export const NAVER_NEWS_QUERY_VERSION = "naver-news-query-v4";
export const NAVER_NEWS_QUERIES = Object.freeze([
  "인공지능 생성형 AI",
  "AI 에이전트 로봇",
  "디지털 플랫폼 알고리즘",
  "개인정보 생체정보 AI",
  "딥페이크 허위정보",
  "AI 저작권 창작자",
  "스마트폰 디지털 웰빙",
  "디지털 격차 접근성",
  "사이버보안 랜섬웨어",
  "가상현실 증강현실 메타버스",
  "에듀테크 AI 교육",
  "교사 학생 학부모 디지털",
]);
export const NAVER_NEWS_MAX_ITEMS_PER_QUERY = 100;
export const NAVER_NEWS_MAX_TITLE_GRAPHEMES = 180;
export const NAVER_NEWS_QUERY_TIMEOUT_MS = 15_000;

const ALLOWED_PUBLISHERS = Object.freeze({
  "news.donga.com": { id: "donga", name: "동아일보" },
  "www.donga.com": { id: "donga", name: "동아일보" },
  "www.ohmynews.com": { id: "ohmynews", name: "오마이뉴스" },
  "news.ebs.co.kr": { id: "ebs-news", name: "EBS 뉴스" },
  "www.yna.co.kr": { id: "yonhap", name: "연합뉴스" },
  "www.hangyo.com": { id: "hangyo", name: "한국교육신문" },
  "www.etnews.com": { id: "etnews", name: "전자신문" },
  "zdnet.co.kr": { id: "zdnet-korea", name: "지디넷코리아" },
  "www.bloter.net": { id: "bloter", name: "블로터" },
  "www.hani.co.kr": { id: "hani", name: "한겨레" },
  "www.khan.co.kr": { id: "khan", name: "경향신문" },
  "www.seoul.co.kr": { id: "seoul-news", name: "서울신문" },
  "www.chosun.com": { id: "chosun", name: "조선일보" },
  "chosun.com": { id: "chosun", name: "조선일보" },
  "www.newsis.com": { id: "newsis", name: "뉴시스" },
} as const);

type PublisherHost = keyof typeof ALLOWED_PUBLISHERS;

type NaverItem = Readonly<{
  title: string;
  link: string;
  original_link: string;
  pub_date_iso: string;
}>;

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

// Persisted source definitions are immutable. Keep publisher and article
// identities stable without reusing the old summary adapter's source ID.
function discoverySourceId(publisherId: string): string {
  return `naver-discovery-v2-${publisherId}`;
}

function publisherForUrl(value: string) {
  const url = new URL(value);
  return ALLOWED_PUBLISHERS[url.hostname.toLowerCase() as PublisherHost];
}

function normalizeOriginalUrl(value: unknown): string | null {
  if (typeof value !== "string" || !/^https:\/\//iu.test(value) || /[\s\p{Cc}\\]/u.test(value)) {
    return null;
  }
  try {
    const url = new URL(value);
    if (url.username || url.password || url.port) return null;
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

function normalizeHostedArticleUrl(value: string): string | null {
  const url = normalizeOriginalUrl(value);
  return url && ["n.news.naver.com", "news.naver.com"].includes(new URL(url).hostname) ? url : null;
}

function cleanTitle(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 4_096) return null;
  const title = stripMarkupToPlainText(value.normalize("NFKC"));
  if (!title || title.length > 500 || graphemeLength(title) > NAVER_NEWS_MAX_TITLE_GRAPHEMES) {
    return null;
  }
  const normalized = normalizeArticleTitle(title);
  return normalized && normalized.length <= 500 ? title : null;
}

export function createNaverPublisherSources(): SourceRegistryEntry[] {
  const uniquePublishers = new Map<
    string,
    { host: string; publisher: (typeof ALLOWED_PUBLISHERS)[PublisherHost] }
  >();
  for (const [host, publisher] of Object.entries(ALLOWED_PUBLISHERS)) {
    if (!uniquePublishers.has(publisher.id)) {
      uniquePublishers.set(publisher.id, {
        host,
        publisher: publisher as (typeof ALLOWED_PUBLISHERS)[PublisherHost],
      });
    }
  }

  return [...uniquePublishers.values()].map(({ host, publisher }) =>
      sourceRegistryEntrySchema.parse({
        sourceId: discoverySourceId(publisher.id),
        name: publisher.name,
        publisherGroupId: publisher.id,
        provenanceGroupPrefix: `naver-search:${publisher.id}`,
        collectionType: "api",
        feedUrl: `${NAVER_NEWS_PROXY_ORIGIN}${NAVER_NEWS_PROXY_PATH}`,
        siteUrl: `https://${host}/`,
        publisherType: publisher.id === "ebs-news" ? "official" : "news",
        // A publisher's domain does not establish independent reporting.
        originType: "unknown",
        sourceRole: "supporting",
        sourceType: "news",
        authority: "none",
        contentUse: "discovery_only",
        locale: "ko-KR",
        enabled: true,
        accessStatus: "allowed",
        accessReviewedAt: "2026-08-13T00:00:00+09:00",
        policyReferenceUrls: [
          "https://developers.naver.com/docs/serviceapi/search/news/news.md",
        ],
        requestPolicy: {
          timeoutMs: 15_000,
          minIntervalMs: 86_400_000,
          maxResponseBytes: 1_000_000,
          maxItemsPerRun: 30,
          maxRedirects: 0,
        },
        notes:
          "네이버 뉴스 검색은 제목·매체·링크·발행일과 발견 시각만 보존합니다. 전재 여부를 확인할 수 없어 독립 출처로 세지 않으며 검색 요약을 저장하거나 근거로 쓰지 않습니다.",
      }),
    );
}

/**
 * One shared batch of NAVER_NEWS_QUERIES.length sequential upstream calls
 * feeds every active discovery source. Each query is isolated: a single
 * timeout or upstream error is recorded as a CollectionIssue and the loop
 * continues, so one bad call degrades coverage instead of failing all
 * publishers at once. Only an outer abort (input.signal) stops the loop.
 */
export async function collectNaverNewsSources(input: {
  sources: readonly SourceRegistryEntry[];
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  now?: () => Date;
}): Promise<Map<string, SourceCollectionOutcome>> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const now = input.now ?? (() => new Date());
  const startedAt = now().toISOString();
  const sourceById = new Map<string, SourceRegistryEntry>();
  for (const entry of input.sources) {
    const source = sourceRegistryEntrySchema.parse(entry);
    if (
      source.enabled && source.sourceId === discoverySourceId(source.publisherGroupId) &&
      source.contentUse === "discovery_only" && source.sourceRole === "supporting" &&
      source.originType === "unknown"
    ) {
      sourceById.set(source.sourceId, source);
    }
  }
  if (!sourceById.size) return new Map();
  const itemsBySource = new Map<string, Map<string, ArticleInput>>();
  const skippedBySource = new Map<string, number>();
  const queryIssues: CollectionIssue[] = [];

  for (const query of NAVER_NEWS_QUERIES) {
    if (input.signal?.aborted) break;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), NAVER_NEWS_QUERY_TIMEOUT_MS);
    const signal = input.signal
      ? AbortSignal.any([input.signal, controller.signal])
      : controller.signal;
    try {
      const url = new URL(NAVER_NEWS_PROXY_PATH, NAVER_NEWS_PROXY_ORIGIN);
      url.searchParams.set("q", query);
      url.searchParams.set("display", String(NAVER_NEWS_MAX_ITEMS_PER_QUERY));
      url.searchParams.set("sort", "date");
      const response = await fetchImpl(url, {
        method: "GET",
        headers: { accept: "application/json" },
        cache: "no-store",
        signal,
      });
      if (!response.ok) throw new Error(`NAVER_NEWS_PROXY_HTTP_${response.status}`);
      const payload = (await response.json()) as { items?: unknown };
      if (!Array.isArray(payload.items)) throw new Error("NAVER_NEWS_RESPONSE_INVALID");
      for (const raw of payload.items) {
        if (raw === null || typeof raw !== "object") continue;
        const candidate = raw as Partial<NaverItem>;
        const link = typeof candidate.link === "string" ? candidate.link : "";
        const originalUrl = normalizeOriginalUrl(candidate.original_link ?? link);
        if (!originalUrl) continue;
        const publisher = publisherForUrl(originalUrl);
        if (!publisher) continue;
        const sourceId = discoverySourceId(publisher.id);
        const source = sourceById.get(sourceId);
        if (!source) continue;
        const published = isoTimestampSchema.safeParse(candidate.pub_date_iso);
        const timestamp = published.success ? Date.parse(published.data) : NaN;
        const parsed = articleInputSchema.safeParse({
          sourceId,
          externalId: "naver:" + sha256(originalUrl).slice(0, 32),
          originalUrl,
          hostedArticleUrl: normalizeHostedArticleUrl(link),
          title: cleanTitle(candidate.title),
          excerpt: null,
          author: null,
          publisher: source.name,
          publishedAt: Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null,
          publishedAtPrecision: "instant",
          discoveredAt: now().toISOString(),
        });
        if (!parsed.success) {
          skippedBySource.set(sourceId, (skippedBySource.get(sourceId) ?? 0) + 1);
          continue;
        }
        const items = itemsBySource.get(sourceId) ?? new Map<string, ArticleInput>();
        items.set(originalUrl, parsed.data);
        itemsBySource.set(sourceId, items);
      }
    } catch (error) {
      if (input.signal?.aborted) throw error;
      const code: CollectionIssue["code"] = controller.signal.aborted
        ? "COLLECTION_TIMEOUT"
        : "SOURCE_UNAVAILABLE";
      const detail =
        error instanceof Error ? `${error.name}: ${error.message}` : String(error);
      queryIssues.push({
        code,
        message: `네이버 뉴스 검색 쿼리("${query}") 호출 실패: ${detail}`.slice(0, 500),
        retryable: true,
        itemIndex: null,
      });
    } finally {
      clearTimeout(timeout);
    }
  }

  const outcomes = new Map<string, SourceCollectionOutcome>();
  for (const [sourceId, source] of sourceById) {
    const items = [...(itemsBySource.get(sourceId)?.values() ?? [])]
      .sort((left, right) => Date.parse(right.publishedAt) - Date.parse(left.publishedAt) || left.title.localeCompare(right.title, "ko"))
      .slice(0, source.requestPolicy.maxItemsPerRun);
    const issues = [...queryIssues];
    const skipped = skippedBySource.get(sourceId);
    if (skipped) {
      issues.push({
        code: "ITEM_SKIPPED",
        message: `제목 또는 발행일이 올바르지 않은 검색 결과 ${skipped}건을 제외했습니다.`,
        retryable: false,
        itemIndex: null,
      });
    }
    const status = !issues.length ? "succeeded" : items.length ? "partial" : "failed";
    outcomes.set(
      sourceId,
      sourceCollectionOutcomeSchema.parse({
        sourceId,
        status,
        startedAt,
        finishedAt: now().toISOString(),
        items,
        issues,
      }),
    );
  }
  return outcomes;
}
