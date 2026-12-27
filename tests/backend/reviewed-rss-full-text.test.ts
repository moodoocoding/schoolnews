import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FULL_TEXT_COLLECTOR_USER_AGENT, type FullTextSourcePolicy } from "../../src/pipeline/collectors/full-text-policy";
import { collectReviewedRssFullText } from "../../src/pipeline/collectors/reviewed-rss-full-text";
import { RSS_SOURCE_REGISTRY } from "../../src/pipeline/collectors/source-registry";
import { normalizeArticle } from "../../src/pipeline/normalize";

const origin = "https://daily.example.org";
const source = {
  ...RSS_SOURCE_REGISTRY[0], sourceId: "test-publisher", name: "모의 출처",
  siteUrl: origin + "/", feedUrl: origin + "/rss",
};
const input = {
  sourceId: source.sourceId, externalId: "1", originalUrl: origin + "/story/1?utm_source=rss",
  title: "온라인 게시물의 표시 기준", excerpt: null, author: null, publisher: source.name,
  publishedAt: "2026-12-25T23:00:00Z", publishedAtPrecision: "instant" as const,
  discoveredAt: "2026-12-26T01:00:00Z",
};
const article = normalizeArticle(input, source);
const policy: FullTextSourcePolicy = {
  sourceId: source.sourceId, fullTextUseAllowed: true, allowedOrigins: [origin],
  accessReviewedAt: "2026-12-01T00:00:00Z", policyReferenceUrls: [origin + "/terms"],
  retentionDays: 3, timeoutMs: 10_000, maxResponseBytes: 50_000, maxTextCharacters: 5_000,
  maxRedirects: 2, notes: "테스트 전용",
};
const policyRegistry = new Map([[source.sourceId, policy]]);
const approved = { article, source, policyRegistry };
const body = "실제 자료가 아닌 수집기 검증용 가상 본문입니다. ".repeat(45).trim();
const json = {
  "@type": "NewsArticle", "@context": "https://schema.org", headline: input.title,
  url: article.canonicalUrl, datePublished: "2026-12-26T08:00:00+09:00", articleBody: body,
};
const script = (data: unknown) => '<script type="application/ld+json">' + JSON.stringify(data) + "</script>";
const page = (data: unknown = json, visible = body) => "<html><head>" + script(data) +
  "</head><body><article>" + visible + "</article></body></html>";
const now = () => new Date("2026-12-26T04:00:00Z");
function fixture(html: string | Response = page(), rules = "User-agent: *\nAllow: /") {
  return {
    now,
    lookup: vi.fn(async () => [{ address: "1.1.1.1", family: 4 as const }]),
    fetch: vi.fn<typeof fetch>(async (url) => {
      if (String(url).endsWith("/robots.txt")) return new Response(rules);
      return typeof html === "string" ? new Response(html, { headers: { "Content-Type": "text/html" } }) : html;
    }),
  };
}

let clock = now().getTime();
vi.mock("node:timers/promises", async (importOriginal) => ({
  ...await importOriginal<typeof import("node:timers/promises")>(),
  setTimeout: async (ms: number) => { clock += ms; },
}));
beforeEach(() => {
  vi.spyOn(Date, "now").mockImplementation(() => clock);
});
afterEach(() => { vi.restoreAllMocks(); });

describe("별도 허용된 국내 RSS 원문", () => {
  it("정규 주소의 단일 전문을 원문 해시·검토 정보·보존 기한과 함께 반환한다", async () => {
    const deps = fixture();
    const result = await collectReviewedRssFullText(approved, deps);
    expect(result).toEqual({
      articleId: article.articleId, sourceId: source.sourceId,
      canonicalUrl: origin + "/story/1", finalUrl: article.canonicalUrl,
      bodyText: body, bodySha256: createHash("sha256").update(body).digest("hex"),
      responseBytes: Buffer.byteLength(page()), collectedAt: now().toISOString(),
      retentionUntil: "2026-12-29T04:00:00.000Z",
      permission: {
        fullTextUseAllowed: true, accessReviewedAt: policy.accessReviewedAt,
        policyReferenceUrls: policy.policyReferenceUrls,
      },
    });
    expect(deps.fetch.mock.calls.map(([url]) => String(url))).toEqual([origin + "/robots.txt", article.canonicalUrl]);
    for (const [, init] of deps.fetch.mock.calls) {
      expect(init).toMatchObject({ cache: "no-store", redirect: "manual", headers: { "User-Agent": FULL_TEXT_COLLECTOR_USER_AGENT } });
    }
  });

  it("날짜만 제공된 RSS는 한국 시각의 발행일을 비교한다", async () => {
    const dated = normalizeArticle({ ...input, publishedAt: "2026-12-26T00:00:00+09:00", publishedAtPrecision: "date" }, source);
    await expect(collectReviewedRssFullText({ ...approved, article: dated },
      fixture(page({ ...json, "@type": "Article" })))).resolves.toMatchObject({ bodyText: body });
    await expect(collectReviewedRssFullText({ ...approved, article: dated },
      fixture(page({ ...json, datePublished: "2026-12-26" })))).resolves.toMatchObject({ bodyText: body });
    await expect(collectReviewedRssFullText({ ...approved, article: dated },
      fixture(page({ ...json, datePublished: "2026-12-25T13:00:00Z" })))).rejects.toMatchObject({ code: "INVALID_ARTICLE_METADATA" });
  });

  it("기본 미승인 또는 등록부·수집원·출처 정보가 일치하지 않으면 DNS 조회도 하지 않는다", async () => {
    const deps = fixture();
    const invalid: Parameters<typeof collectReviewedRssFullText>[0][] = [
      { article, source },
      { ...approved, source: { ...source, enabled: false } },
      { ...approved, source: { ...source, contentUse: "discovery_only" } },
      { ...approved, source: { ...source, collectionType: "api" } },
      { ...approved, source: { ...source, locale: "en-US" } },
      { ...approved, source: { ...source, originType: "unknown" } },
      { ...approved, article: { ...article, canonicalUrl: origin + "/other" } },
      { ...approved, article: { ...article, publisherGroupId: "other" } },
      { ...approved, policyRegistry: new Map([[source.sourceId, { ...policy, allowedOrigins: ["https://other.example.org"] }]]) },
      { ...approved, policyRegistry: new Map([[source.sourceId, { ...policy, accessReviewedAt: "2030-03-30T00:00:00Z" }]]) },
    ];
    for (const candidate of invalid) {
      await expect(collectReviewedRssFullText(candidate, deps)).rejects.toMatchObject({ code: "FULL_TEXT_NOT_ALLOWED" });
    }
    expect(deps.lookup).not.toHaveBeenCalled();
    expect(deps.fetch).not.toHaveBeenCalled();
  });

  it.each(["User-agent: *\nDisallow: /story/", "User-agent: *\nCrawl-delay: 10", "User-agent: *\nCrawl-delay: invalid", "<html>missing</html>"])(
    "robots가 차단되거나 허용 범위를 판단하지 못하면 본문을 요청하지 않는다: %#", async (rules) => {
      const deps = fixture(page(), rules);
      await expect(collectReviewedRssFullText(approved, deps)).rejects.toMatchObject({ code: "ROBOTS_DISALLOWED" });
      expect(deps.fetch).toHaveBeenCalledTimes(1);
    });

  it.each([
    [page({ ...json, headline: "다른 제목" }), "INVALID_ARTICLE_METADATA"],
    [page({ ...json, url: origin + "/other" }), "INVALID_ARTICLE_METADATA"],
    [page({ ...json, datePublished: "2026-12-26T09:00:00+09:00" }), "INVALID_ARTICLE_METADATA"],
    [page({ ...json, datePublished: "2026-12-26" }), "INVALID_ARTICLE_METADATA"],
    [page({ ...json, "@context": "https://other.example.org" }), "INVALID_ARTICLE_METADATA"],
    [page([json, json]), "INVALID_ARTICLE_METADATA"],
    [page([json, { "@type": "Article" }]), "INVALID_ARTICLE_METADATA"],
    [page({ "@type": "Article" }), "INVALID_ARTICLE_METADATA"],
    [page({ ...json, articleBody: "나".repeat(999) }, "나".repeat(999)), "ARTICLE_BODY_NOT_FOUND"],
    [page({ ...json, articleBody: "나".repeat(5_001) }), "RESPONSE_TOO_LARGE"],
    [page(json, "<div hidden>" + body + "</div>"), "ARTICLE_BODY_NOT_FOUND"],
    [page(json, body.slice(0, 300)), "ARTICLE_BODY_NOT_FOUND"],
    [page(json, body + "<p>JSON-LD에서 빠진 마지막 문단</p>"), "ARTICLE_BODY_NOT_FOUND"],
    [page().replace("<head>", '<head><meta name="free-article" content="false">'), "PAYWALL_DETECTED"],
    [page({ ...json, hasPart: { isAccessibleForFree: false } }), "PAYWALL_DETECTED"],
    [page(json, body + "<div>구독자 <b>전용</b></div>"), "PAYWALL_DETECTED"],
    [page(json, body + "<div>로그인 <b>후</b> 이용</div>"), "AUTHENTICATION_REQUIRED"],
    [page(json, body + "<p>AI 전송 금지</p>"), "FULL_TEXT_NOT_ALLOWED"],
    [page().replace("</body>", "<footer>무단 전재를 금합니다.</footer></body>"), "FULL_TEXT_NOT_ALLOWED"],
    [page().replace("<head>", '<head><meta name="robots" content="noai">'), "FULL_TEXT_NOT_ALLOWED"],
  ])("모호한 기사·부분 본문·접근 제한을 거부한다: %#", async (html, code) => {
    await expect(collectReviewedRssFullText(approved, fixture(html))).rejects.toMatchObject({ code });
  });

  it("리디렉션, 과대 응답, 서버의 AI 사용 금지 지시를 거부한다", async () => {
    const moved = fixture(new Response(null, { status: 302, headers: { location: origin + "/story/2" } }));
    await expect(collectReviewedRssFullText(approved, moved)).rejects.toMatchObject({ code: "REDIRECT_LIMIT_EXCEEDED" });
    expect(moved.fetch).toHaveBeenCalledTimes(2);
    await expect(collectReviewedRssFullText(approved, fixture(page() + "x".repeat(50_000))))
      .rejects.toMatchObject({ code: "RESPONSE_TOO_LARGE" });
    const denied = fixture(new Response(page(), { headers: { "content-type": "text/html", "x-robots-tag": "noai" } }));
    await expect(collectReviewedRssFullText(approved, denied)).rejects.toMatchObject({ code: "FULL_TEXT_NOT_ALLOWED" });
  });

  it("취소, 사설 주소, 외부 오류 세부 정보가 있는 경우에도 본문을 반환하지 않는다", async () => {
    const deps = fixture();
    await expect(collectReviewedRssFullText(approved, { ...deps, signal: AbortSignal.abort() }))
      .rejects.toMatchObject({ code: "COLLECTION_TIMEOUT" });
    deps.lookup.mockResolvedValueOnce([{ family: 4, address: "10.0.0.1" }]);
    await expect(collectReviewedRssFullText(approved, deps)).rejects.toMatchObject({ code: "UNSAFE_SOURCE_URL" });
    expect(deps.fetch).not.toHaveBeenCalled();
    deps.fetch.mockRejectedValueOnce(new Error("DO_NOT_LOG"));
    await expect(collectReviewedRssFullText(approved, deps)).rejects.toMatchObject({ message: "SOURCE_UNAVAILABLE" });
  });

  it("동일 발행사 병렬 요청에서도 robots가 요구한 간격을 유지한다", async () => {
    const deps = fixture(page(), "User-agent: *\nCrawl-delay: 2.5");
    const times: number[] = [];
    const request: typeof fetch = async (url, options) => {
      times.push(Date.now());
      return deps.fetch(url, options);
    };
    const load = () => collectReviewedRssFullText(approved, { ...deps, fetch: request });
    await load();
    await Promise.all([load(), load()]);
    expect(times).toHaveLength(6);
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(2_500);
  });
});
