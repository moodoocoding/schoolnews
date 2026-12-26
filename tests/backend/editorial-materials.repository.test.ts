import { describe, expect, it, vi } from "vitest";

import {
  SupabaseEditorialMaterialsError,
  SupabaseEditorialMaterialsRepository,
  type SupabaseEditorialMaterialsRpcDataSource,
} from "../../src/repositories";
import { normalizedArticleSchema } from "../../src/contracts";

const article = normalizedArticleSchema.parse({
  sourceId: "source-one",
  externalId: "one",
  originalUrl: "https://example.com/one",
  title: "AI 기술과 교육의 변화",
  excerpt: "확인된 요약입니다.",
  author: null,
  publisher: "테스트",
  publishedAt: "2026-08-13T12:00:00+09:00",
  publishedAtPrecision: "instant",
  discoveredAt: "2026-08-13T13:00:00+09:00",
  articleId: "article-one",
  publisherGroupId: "publisher-one",
  provenanceGroupKey: "provenance:one",
  canonicalUrl: "https://example.com/one",
  canonicalUrlHash: "a".repeat(64),
  normalizedTitle: "AI 기술과 교육의 변화",
  contentFingerprint: "b".repeat(64),
  canonicalizationVersion: "test-v1",
  fingerprintVersion: "test-v1",
  originType: "original_reporting",
});

class FakeSource implements SupabaseEditorialMaterialsRpcDataSource {
  calls: Array<Record<string, unknown>> = [];
  constructor(readonly data: unknown) {}
  async rpc(...[name, parameters]: Parameters<SupabaseEditorialMaterialsRpcDataSource["rpc"]>) {
    this.calls.push({ name, parameters });
    return { data: this.data, error: null };
  }
}

describe("SupabaseEditorialMaterialsRepository", () => {
  it("run date와 7일 창을 exact RPC로 읽는다", async () => {
    const source = new FakeSource({ articles: [article], evidenceItems: [] });
    await expect(
      new SupabaseEditorialMaterialsRepository(source).getRolling({
        runDate: "2026-08-14",
        windowDays: 7,
      }),
    ).resolves.toEqual({ articles: [article], evidenceItems: [] });
    expect(source.calls).toEqual([{
      name: "get_rolling_editorial_materials",
      parameters: { p_run_date: "2026-08-14", p_window_days: 7 },
    }]);
  });

  it("잘못된 입력·응답은 RPC 전후 fail closed 한다", async () => {
    const source = new FakeSource({ articles: "bad", evidenceItems: [] });
    await expect(
      new SupabaseEditorialMaterialsRepository(source).getRolling({ runDate: "bad", windowDays: 8 }),
    ).rejects.toBeInstanceOf(SupabaseEditorialMaterialsError);
    expect(source.calls).toHaveLength(0);
    await expect(
      new SupabaseEditorialMaterialsRepository(source).getRolling({ runDate: "2026-08-14", windowDays: 7 }),
    ).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });
});

describe("getExistingArticleIds", () => {
  const second = {
    ...article, articleId: "article-two", externalId: null,
    canonicalUrlHash: "c".repeat(64), contentFingerprint: "d".repeat(64),
  };

  it("날짜·제목·본문 없이 식별 필드만 일괄 조회하고 요청 쪽 ID만 받는다", async () => {
    const source = new FakeSource([second.articleId]);
    const repository = new SupabaseEditorialMaterialsRepository(source);
    await expect(repository.getExistingArticleIds([article, second])).resolves.toEqual([second.articleId]);
    expect(source.calls).toStrictEqual([{
      name: "get_existing_article_ids",
      parameters: {
        p_identities: [article, second].map(({
          articleId, sourceId, externalId, canonicalUrlHash, contentFingerprint,
        }) => ({ articleId, sourceId, externalId, canonicalUrlHash, contentFingerprint })),
      },
    }]);
  });

  it("빈 입력은 조회하지 않고 2,000건까지 한 번에 조회한다", async () => {
    const source = new FakeSource([]);
    const repository = new SupabaseEditorialMaterialsRepository(source);
    await expect(repository.getExistingArticleIds([])).resolves.toEqual([]);
    const batch = Array.from({ length: 2_000 }, (_, i) => ({ ...article, articleId: "item-" + i }));
    await expect(repository.getExistingArticleIds([...batch, article])).rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect(source.calls).toHaveLength(0);
    await expect(repository.getExistingArticleIds(batch)).resolves.toEqual([]);
    expect(source.calls).toHaveLength(1);
  });

  it("잘못된 식별자·해시·중복 ID를 호출 전에 거부한다", async () => {
    const source = new FakeSource([]);
    const repository = new SupabaseEditorialMaterialsRepository(source);
    for (const input of [
      [article, article],
      [{ ...article, articleId: "bad id" }],
      [{ ...article, sourceId: "" }],
      [{ ...article, externalId: "" }],
      [{ ...article, externalId: "x".repeat(513) }],
      [{ ...article, canonicalUrlHash: "not-a-hash" }],
      [{ ...article, contentFingerprint: "A".repeat(64) }],
    ]) {
      await expect(repository.getExistingArticleIds(input)).rejects.toMatchObject({ code: "INVALID_INPUT" });
    }
    expect(source.calls).toHaveLength(0);
  });

  it("RPC 미적용·연결 실패를 충돌 없음으로 대체하지 않는다", async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ data: [], error: { code: "PGRST202" } })
      .mockRejectedValueOnce(new Error("비공개 응답"));
    const repository = new SupabaseEditorialMaterialsRepository({ rpc });
    await expect(repository.getExistingArticleIds([article])).rejects.toMatchObject({ code: "LOOKUP_UNAVAILABLE" });
    await expect(repository.getExistingArticleIds([article])).rejects.toThrow(/^LOOKUP_UNAVAILABLE$/);
  });

  it("다른 ID·중복·순서 변경·형식 불일치를 거부한다", async () => {
    for (const data of [
      null, { articles: [], evidenceItems: [] }, [1], ["stored-other-id"],
      [article.articleId, article.articleId], [second.articleId, article.articleId], [" article-one "],
    ]) {
      const repository = new SupabaseEditorialMaterialsRepository(new FakeSource(data));
      await expect(repository.getExistingArticleIds([article, second]))
        .rejects.toMatchObject({ code: "INVALID_RESPONSE" });
    }
  });
});
