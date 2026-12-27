import { describe, expect, it, vi } from "vitest";

import {
  collectNaverNewsSources,
  createNaverPublisherSources,
  NAVER_NEWS_QUERIES,
} from "../../src/pipeline/collectors";
import { createRssExcerptEvidenceItem } from "../../src/pipeline/retrieval";
import { normalizeArticle } from "../../src/pipeline/normalize";

function response(items: unknown[]): Response {
  return new Response(JSON.stringify({ items }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

describe("Naver news metadata collector", () => {
  it("runs each bounded query once and separates results by original publisher", async () => {
    const fetchImpl = vi.fn(async () =>
      response([
        {
          rank: 1,
          title: "<b>초등 AI</b> 교육을 다시 묻다",
          description: "교사들이 AI의 답을 검토하는 교육을 제안했다.",
          link: "https://n.news.naver.com/article/001",
          original_link: "https://www.donga.com/news/Society/article/all/20260813/1",
          pub_date: "Thu, 13 Aug 2026 09:00:00 +0900",
          pub_date_iso: "2026-08-13T00:00:00.000Z",
          source: "naver-openapi",
        },
        {
          rank: 2,
          title: "허용되지 않은 매체",
          description: "저장하지 않는다.",
          link: "https://example.com/article",
          original_link: "https://example.com/article",
          pub_date: "Thu, 13 Aug 2026 09:00:00 +0900",
          pub_date_iso: "2026-08-13T00:00:00.000Z",
          source: "naver-openapi",
        },
      ]),
    );
    const sources = createNaverPublisherSources();
    const outcomes = await collectNaverNewsSources({
      sources,
      fetchImpl,
      now: () => new Date("2026-08-13T01:00:00.000Z"),
    });

    expect(fetchImpl).toHaveBeenCalledTimes(NAVER_NEWS_QUERIES.length);
    const donga = outcomes.get("naver-discovery-v2-donga");
    expect(donga?.items).toHaveLength(1);
    expect(donga?.items[0]).toMatchObject({
      title: "초등 AI 교육을 다시 묻다",
      publisher: "동아일보",
      originalUrl: "https://www.donga.com/news/Society/article/all/20260813/1",
      hostedArticleUrl: "https://n.news.naver.com/article/001",
      publishedAt: "2026-08-13T00:00:00.000Z",
      discoveredAt: "2026-08-13T01:00:00.000Z",
      excerpt: null,
    });
    expect(JSON.stringify(donga)).not.toContain("교사들이 AI의 답을 검토");
    expect(
      [...outcomes.values()].flatMap((outcome) => outcome.items),
    ).toHaveLength(1);
  });

  it("uses only API collection sources with a daily request policy", () => {
    const sources = createNaverPublisherSources();
    expect(sources).toHaveLength(13);
    expect(sources.every((source) => source.collectionType === "api")).toBe(true);
    expect(
      sources.every((source) => source.requestPolicy.minIntervalMs === 86_400_000),
    ).toBe(true);
    for (const source of sources) {
      expect(source).toMatchObject({
        sourceId: `naver-discovery-v2-${source.publisherGroupId}`,
        contentUse: "discovery_only",
        sourceRole: "supporting",
        originType: "unknown",
      });
    }
  });

  it("이전 출처 ID와 비활성 설정은 수집을 시작하지 않는다", async () => {
    const [current] = createNaverPublisherSources();
    const fetchImpl = vi.fn(async () => response([]));
    const outcomes = await collectNaverNewsSources({
      sources: [
        { ...current, sourceId: `naver-news-${current.publisherGroupId}` },
        { ...current, sourceId: `naver-summary-${current.publisherGroupId}` },
        { ...current, enabled: false },
      ],
      fetchImpl,
    });
    expect(outcomes.size).toBe(0);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("잘못된 항목은 정렬·중복 제거 전에 제외하고 유효한 같은 매체와 다른 매체는 유지한다", async () => {
    const sources = createNaverPublisherSources();
    const valid = {
      title: "교실에서 AI 사용하기",
      original_link: "https://www.donga.com/news/1",
      link: "https://n.news.naver.com/article/001",
      pub_date_iso: "2026-08-13T00:00:00.000Z",
    };
    const fetchImpl = vi.fn(async () => response([
      valid,
      { ...valid, title: "<b></b>" },
      { ...valid, title: "...", original_link: "https://www.donga.com/news/2" },
      { ...valid, title: "가".repeat(181), original_link: "https://www.donga.com/news/3" },
      { ...valid, title: "a" + "\u0301".repeat(600), original_link: "https://www.donga.com/news/4" },
      { ...valid, title: "<script>실행</script>", original_link: "https://www.donga.com/news/5" },
      { ...valid, original_link: "https://user:example@www.donga.com/news/6" },
      { ...valid, original_link: "https://www.donga.com/\nnews/7" },
      { ...valid, original_link: "http://www.donga.com/news/8" },
      { ...valid, original_link: ["https://www.donga.com/news/9"] },
      { ...valid, title: "다른 매체", original_link: "https://www.hani.co.kr/education/1" },
    ]));
    const outcomes = await collectNaverNewsSources({ sources, fetchImpl });
    expect(outcomes.size).toBe(13);
    const donga = outcomes.get("naver-discovery-v2-donga");
    expect(donga?.items).toHaveLength(1);
    expect(donga?.items[0]).toMatchObject({ title: valid.title, originalUrl: valid.original_link });
    expect(donga?.status).toBe("partial");
    expect(donga?.issues[0]).toMatchObject({ code: "ITEM_SKIPPED", retryable: false });
    expect(outcomes.get("naver-discovery-v2-hani")).toMatchObject({
      status: "succeeded", items: [{ title: "다른 매체" }], issues: [],
    });
    for (const source of sources) {
      const items = outcomes.get(source.sourceId)!.items;
      expect(() => items.map((item) => normalizeArticle(item, source))).not.toThrow();
    }
    expect(JSON.stringify([...outcomes.values()])).not.toContain("user:example");
  });

  it("한 매체의 항목이 전부 무효여도 다른 매체의 수집은 성공한다", async () => {
    const fetchImpl = vi.fn(async () => response([
      { title: "<b></b>", original_link: "https://www.donga.com/1", pub_date_iso: "2026-08-13T00:00:00Z" },
      { title: "잘못된 시각", original_link: "https://www.donga.com/2", pub_date_iso: "2026-02-30T00:00:00Z" },
      { title: "유효한 기사", original_link: "https://www.hani.co.kr/1", pub_date_iso: "2026-08-13T00:00:00Z" },
    ]));
    const outcomes = await collectNaverNewsSources({ sources: createNaverPublisherSources(), fetchImpl });
    expect(outcomes.get("naver-discovery-v2-donga")).toMatchObject({
      status: "failed", items: [], issues: [{ code: "ITEM_SKIPPED" }],
    });
    expect(outcomes.get("naver-discovery-v2-hani")).toMatchObject({
      status: "succeeded", items: [{ title: "유효한 기사" }], issues: [],
    });
  });

  it("출처 ID가 달라져도 재발견한 기사의 정규 ID와 지문은 유지한다", () => {
    const [current] = createNaverPublisherSources();
    const legacy = {
      ...current,
      sourceId: `naver-summary-${current.publisherGroupId}`,
      originType: "original_reporting" as const,
      contentUse: "evidence" as const,
      sourceRole: "independent" as const,
    };
    const metadata = {
      externalId: "naver:test",
      originalUrl: current.siteUrl + "example/article",
      title: "인공지능 평가 기준",
      author: null,
      publisher: current.name,
      publishedAt: "2026-08-13T00:00:00.000Z",
      publishedAtPrecision: "instant" as const,
      discoveredAt: "2026-08-13T01:00:00.000Z",
    };
    const previous = normalizeArticle({
      ...metadata, sourceId: legacy.sourceId, excerpt: "과거 검색 요약",
    }, legacy);
    const discovery = normalizeArticle({
      ...metadata, sourceId: current.sourceId, excerpt: null,
    }, current);
    expect(discovery).toMatchObject({
      articleId: previous.articleId,
      canonicalUrlHash: previous.canonicalUrlHash,
      contentFingerprint: previous.contentFingerprint,
      provenanceGroupKey: previous.provenanceGroupKey,
      originType: "unknown",
      excerpt: null,
    });
  });

  it("기존 발견 기록에 검색 요약이 남아 있어도 사건 근거로 쓰지 않는다", () => {
    const source = createNaverPublisherSources().find(
      (candidate) => candidate.sourceId === "naver-discovery-v2-donga",
    );
    expect(source).toBeDefined();
    const article = normalizeArticle(
      {
        sourceId: source!.sourceId,
        externalId: "naver-test",
        originalUrl: "https://www.donga.com/news/It/article/all/20260813/1",
        title: "AI 에이전트가 개인정보 판단에 미치는 변화",
        excerpt:
          "AI 에이전트가 개인정보를 다루는 방식과 자동화된 판단의 책임을 둘러싼 논의가 이어지고 있다.",
        author: null,
        publisher: source!.name,
        publishedAt: "2026-08-13T00:00:00.000Z",
        publishedAtPrecision: "instant",
        discoveredAt: "2026-08-13T01:00:00.000Z",
      },
      source!,
    );

    expect(createRssExcerptEvidenceItem(article, source!)).toBeNull();
  });

  it("isolates every query failure instead of failing the whole batch", async () => {
    const fetchImpl = vi.fn(async () => new Response("quota", { status: 429 }));
    const outcomes = await collectNaverNewsSources({
      sources: createNaverPublisherSources(),
      fetchImpl,
    });

    expect(fetchImpl).toHaveBeenCalledTimes(NAVER_NEWS_QUERIES.length);
    for (const outcome of outcomes.values()) {
      expect(outcome.status).toBe("failed");
      expect(outcome.items).toHaveLength(0);
      expect(outcome.issues.length).toBeGreaterThan(0);
      expect(outcome.issues[0]?.code).toBe("SOURCE_UNAVAILABLE");
      expect(outcome.issues[0]?.message).toContain("429");
    }
  });

  it("keeps items from queries that succeed when one query fails (partial)", async () => {
    let call = 0;
    const fetchImpl = vi.fn(async () => {
      call += 1;
      if (call === 1) return new Response("quota", { status: 429 });
      return response([
        {
          rank: 1,
          title: "AI 정책 관련 기사",
          link: "https://n.news.naver.com/article/002",
          original_link: "https://www.donga.com/news/Society/article/all/20260813/2",
          pub_date: "Thu, 13 Aug 2026 09:00:00 +0900",
          pub_date_iso: "2026-08-13T00:00:00.000Z",
          source: "naver-openapi",
        },
      ]);
    });
    const outcomes = await collectNaverNewsSources({
      sources: createNaverPublisherSources(),
      fetchImpl,
      now: () => new Date("2026-08-13T01:00:00.000Z"),
    });

    expect(fetchImpl).toHaveBeenCalledTimes(NAVER_NEWS_QUERIES.length);
    const donga = outcomes.get("naver-discovery-v2-donga");
    expect(donga?.status).toBe("partial");
    expect(donga?.items.length).toBeGreaterThan(0);
    expect(donga?.issues.length).toBeGreaterThan(0);
  });

  it("aborts the whole batch immediately when the outer signal is aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchImpl = vi.fn(async () => response([]));
    await expect(
      collectNaverNewsSources({
        sources: createNaverPublisherSources(),
        fetchImpl,
        signal: controller.signal,
      }),
    ).resolves.toBeInstanceOf(Map);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
