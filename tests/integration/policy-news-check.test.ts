import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ArticleInput } from "../../src/contracts";
import { FullTextCollectionError } from "../../src/pipeline/collectors/full-text-collector";
import { KOREA_POLICY_NEWS_POLICY as policy } from "../../src/pipeline/collectors/korea-policy-news";
import { sha256 } from "../../src/pipeline/normalize/article-normalizer";
import { checkPolicyNews, preparePolicyDocument } from "../../src/pipeline/orchestrator/policy-news-check";

const now = "2026-12-12T09:00:00Z";
const id = "148000001";
const base = "https://www.korea.kr/news/policyNewsView.do?newsId=";

function record(key = id, date = "2026-12-11"): ArticleInput {
  return {
    sourceId: policy.sourceId, externalId: key, originalUrl: base + key,
    title: "AI와 교육에 관한 가상 기사", author: null, excerpt: null, publisher: "가상부",
    publishedAt: date + "T00:00:00+09:00", publishedAtPrecision: "date", discoveredAt: now,
  };
}

function article(key = id, prefix = "첫 문단입니다.", date = "2026-12-11") {
  const bodyText = prefix + "\n" + "로그에 나오지 않아야 할 가상의 본문입니다. ".repeat(55).trim();
  const { title, publisher, originalUrl } = record(key);
  return {
    title, publisher, publishedAt: date + "T16:05:00+09:00",
    fullText: {
      sourceId: policy.sourceId, articleId: policy.sourceId + ":" + key,
      canonicalUrl: originalUrl, finalUrl: originalUrl, bodyText, bodySha256: sha256(bodyText),
      collectedAt: now, responseBytes: Buffer.byteLength(bodyText), retentionUntil: "2026-12-13T09:00:00Z",
      permission: {
        accessReviewedAt: policy.accessReviewedAt, fullTextUseAllowed: true as const,
        policyReferenceUrls: policy.policyReferenceUrls,
      },
    },
  };
}

describe("정책뉴스 비공개 점검", () => {
  beforeEach(() => { vi.useFakeTimers({ now: new Date(now), toFake: ["Date"] }); });
  afterEach(() => { vi.useRealTimers(); });

  it("실제 프롬프트 검사에 본문 전부를 넣되 독립 취재나 사건 근거로 승격하지 않는다", () => {
    const item = article();
    const { evidence, document } = preparePolicyDocument(item);
    expect(evidence).toMatchObject({ sourceRole: "supporting", passage: "첫 문단입니다." });
    expect(document.contentText).toBe(item.fullText.bodyText);
    expect(document.contentHash).toBe(sha256(document.contentText));
    expect(document.evidenceId).toBe(evidence.evidenceId);
  });

  it("긴 첫 문단에서 인용 위치만 짧게 잡고 모델에 보낼 전문은 보존한다", () => {
    const item = article(id, "문장입니다. " + "가".repeat(2_001));
    const { evidence, document } = preparePolicyDocument(item);
    expect(evidence.passage).toBe("문장입니다.");
    expect(document.contentText).toBe(item.fullText.bodyText);
  });

  it("본문 변조, 허용 조건 불일치, 만료 및 학생 식별 가능 원문을 차단한다", () => {
    const corrupt = article();
    corrupt.fullText.bodyText += "변조";
    const unlicensed = article();
    unlicensed.fullText.permission.policyReferenceUrls = [];
    for (const input of [corrupt, unlicensed, article(id, "학생 이름: 홍길동")]) {
      expect(() => preparePolicyDocument(input)).toThrow();
    }
    vi.setSystemTime(new Date("2026-12-13T09:00:00Z"));
    expect(() => preparePolicyDocument(article())).toThrow();
  });

  it("목록 메타데이터만 사용하고 KST 직전 7일 범위·주소와 내용 중복을 확인한다", async () => {
    const list = vi.fn(async () => [
      record(), record(), record("148000002", "2026-12-05"), record("148000003", "2026-12-12"),
      record("148000004", "2026-12-04"), { ...record("148000005"), title: "다른 소식" },
    ]);
    const collect = vi.fn(async (url: string) => url === base + id ? article() :
      article("148000002", "첫 문단입니다.", "2026-12-05"));
    const result = await checkPolicyNews([], { list, collect });
    expect(result).toMatchObject({
      discovered: 3, attempts: 2, retrieved: 2, inputChecksPassed: 1, retrievalRate: 1,
      results: [{ status: "INPUT_CHECK_PASSED" }, { status: "DUPLICATE_TEXT" }],
    });
    expect(collect).toHaveBeenCalledTimes(2);
  });

  it("목록과 상세가 다르면 거부하고 목록 오류 이전의 유효한 발견 기록은 검사한다", async () => {
    const list = vi.fn(async (page = 1) => {
      if (page === 2) throw new FullTextCollectionError("COLLECTION_TIMEOUT");
      return [record()];
    });
    const result = await checkPolicyNews([], { list, collect: async () => ({ ...article(), title: "다른 제목" }) });
    expect(result.pages.at(-1)).toMatchObject({ page: 2, reason: "COLLECTION_TIMEOUT" });
    expect(result.results).toEqual([{ id, status: "INVALID_ARTICLE_METADATA" }]);
  });

  it("번호를 중복 요청하지 않고, 부분 실패·개인정보를 격리하며 본문과 오류 원문은 출력하지 않는다", async () => {
    const list = vi.fn(async () => []);
    const collect = vi.fn(async (url: string) => {
      const key = url.slice(-9);
      if (key === id) throw new Error("비공개 오류 메시지");
      if (key === "148000002") return article(key, "학생 이름: 홍길동");
      return article(key);
    });
    const result = await checkPolicyNews([id, id, "148000002", "148000003"], { list, collect });
    expect(list).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      attempts: 3, retrieved: 2, inputChecksPassed: 1, independence: "NOT_VERIFIED",
      results: [{ status: "SOURCE_UNAVAILABLE" }, { status: "INPUT_CHECK_BLOCKED" }, { status: "INPUT_CHECK_PASSED" }],
      modelCalls: 0, databaseWrites: 0, published: false,
    });
    expect(JSON.stringify(result)).not.toMatch(/비공개|홍길동|가상|문단|본문|가상부/);
  });

  it("잘못된 인수는 요청 전에 거절하고 미시도의 성공률은 null로 둔다", async () => {
    const list = vi.fn(async () => []), collect = vi.fn(async () => article());
    for (const args of [[base + id], Array(6).fill(id), ["123"]]) {
      await expect(checkPolicyNews(args, { list, collect })).rejects.toThrow();
    }
    expect(list).not.toHaveBeenCalled();
    expect(await checkPolicyNews([], { list, collect })).toMatchObject({ retrievalRate: null, attempts: 0 });
    expect(collect).not.toHaveBeenCalled();
  });
});
