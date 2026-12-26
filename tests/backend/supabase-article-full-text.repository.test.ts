import { describe, expect, it } from "vitest";

import type { CollectedArticleFullText } from "../../src/pipeline/collectors";
import {
  buildArticleModelDocuments,
  SupabaseArticleFullTextError,
  SupabaseArticleFullTextRepository,
  type SupabaseArticleFullTextRpcDataSource,
  type SupabaseArticleFullTextRpcName,
  type SupabaseArticleFullTextRpcResult,
} from "../../src/repositories/supabase-article-full-text.repository";
import { validEvidenceItems } from "../fixtures/content/quality";

const fullText: CollectedArticleFullText = {
  articleId: "article-1",
  sourceId: "naver-news-yonhap",
  canonicalUrl: "https://www.yna.co.kr/view/example",
  finalUrl: "https://n.news.naver.com/mnews/article/001/0012345678",
  bodyText: "가".repeat(1_200),
  bodySha256: createHash("sha256").update("가".repeat(1_200)).digest("hex"),
  responseBytes: 3_600,
  collectedAt: "2026-08-13T00:00:00.000Z",
  retentionUntil: "2026-09-12T00:00:00.000Z",
  permission: {
    accessReviewedAt: "2026-08-13T00:00:00+09:00",
    policyReferenceUrls: ["https://policy.example/full-text"],
    fullTextUseAllowed: true,
  },
};

function selectedPair() {
  const evidence = validEvidenceItems()[0];
  evidence.passageHash = createHash("sha256").update(evidence.passage).digest("hex");
  const bodyText = "한국교육학술정보원은 " + evidence.passage + "\n" + fullText.bodyText;
  const row = {
    ...fullText,
    sourceId: evidence.sourceId,
    articleId: evidence.articleId,
    canonicalUrl: evidence.url,
    finalUrl: evidence.url,
    bodyText,
    bodySha256: createHash("sha256").update(bodyText).digest("hex"),
    responseBytes: Buffer.byteLength(bodyText),
    permission: {
      ...fullText.permission,
      policyReferenceUrls: [...fullText.permission.policyReferenceUrls],
    },
  };
  return { evidence, row };
}

class FakeDataSource implements SupabaseArticleFullTextRpcDataSource {
  calls: Array<{ name: SupabaseArticleFullTextRpcName; parameters: Readonly<Record<string, unknown>> }> = [];
  next: SupabaseArticleFullTextRpcResult = { data: null, error: null };
  async rpc(name: SupabaseArticleFullTextRpcName, parameters: Readonly<Record<string, unknown>>) {
    this.calls.push({ name, parameters });
    return this.next;
  }
}

describe("Supabase private 기사 원문 repository", () => {
  it("fenced 쓰기 RPC에 collect lineage와 원문을 전달하고 receipt를 검증한다", async () => {
    const dataSource = new FakeDataSource();
    dataSource.next = {
      data: { createdCount: 1, articleIds: ["article-1"] },
      error: null,
    };
    const repository = new SupabaseArticleFullTextRepository(dataSource);

    await expect(repository.persist({
      runDate: "2026-08-13",
      runId: "run-1",
      leaseToken: "lease-1",
      fence: 2,
      expectedRevision: 4,
      collectOutputReference: "artifact://collect/1",
      fullTexts: [fullText],
    })).resolves.toEqual({ createdCount: 1, articleIds: ["article-1"] });
    expect(dataSource.calls[0]).toMatchObject({
      name: "persist_article_full_texts",
      parameters: {
        p_fence: 2,
        p_expected_revision: 4,
        p_collect_output_reference: "artifact://collect/1",
      },
    });
  });

  it("중복·malformed 입력과 receipt 변조를 fail-closed 처리한다", async () => {
    const dataSource = new FakeDataSource();
    const repository = new SupabaseArticleFullTextRepository(dataSource);
    await expect(repository.persist({
      runDate: "2026-08-13", runId: "run-1", leaseToken: "lease-1",
      fence: 1, expectedRevision: 1, collectOutputReference: "collect",
      fullTexts: [],
    })).rejects.toBeInstanceOf(SupabaseArticleFullTextError);
    await expect(repository.persist({
      runDate: "2026-08-13", runId: "run-1", leaseToken: "lease-1",
      fence: 1, expectedRevision: 1, collectOutputReference: "collect",
      fullTexts: [fullText, fullText],
    })).rejects.toBeInstanceOf(SupabaseArticleFullTextError);

    dataSource.next = { data: { createdCount: 1, articleIds: ["other"] }, error: null };
    await expect(repository.persist({
      runDate: "2026-08-13", runId: "run-1", leaseToken: "lease-1",
      fence: 1, expectedRevision: 1, collectOutputReference: "collect",
      fullTexts: [fullText],
    })).rejects.toMatchObject({ code: "STATE_AMBIGUOUS" });
  });

  it("허용된 article id의 보존기간 내 본문만 읽기 계약으로 반환한다", async () => {
    const dataSource = new FakeDataSource();
    dataSource.next = { data: [{
      articleId: fullText.articleId,
      sourceId: fullText.sourceId,
      canonicalUrl: fullText.canonicalUrl,
      bodyText: fullText.bodyText,
      bodySha256: fullText.bodySha256,
      collectedAt: fullText.collectedAt,
      retentionUntil: fullText.retentionUntil,
      finalUrl: fullText.finalUrl,
      responseBytes: fullText.responseBytes,
      permission: {
        ...fullText.permission,
        policyReferenceUrls: [...fullText.permission.policyReferenceUrls],
      },
    }], error: null };
    const rows = await new SupabaseArticleFullTextRepository(dataSource)
      .getSelected({
        runDate: "2026-08-13", runId: "run-1", leaseToken: "lease-1",
        fence: 2, expectedRevision: 4, scoreOutputReference: "score-ref",
        evidenceIds: ["evidence-1"], articleIds: ["article-1"],
      }, new Date("2026-08-14T00:00:00Z"));
    expect(rows).toHaveLength(1);
    expect(dataSource.calls[0].name).toBe("get_selected_article_full_texts");
    expect(dataSource.calls[0].parameters).toMatchObject({
      p_score_output_reference: "score-ref",
      p_evidence_ids: ["evidence-1"],
    });
  });

  it("조회 응답의 본문 hash 변조와 만료를 애플리케이션 경계에서도 거부한다", async () => {
    const dataSource = new FakeDataSource();
    const row = {
      articleId: fullText.articleId,
      sourceId: fullText.sourceId,
      canonicalUrl: fullText.canonicalUrl,
      bodyText: fullText.bodyText,
      bodySha256: fullText.bodySha256,
      collectedAt: fullText.collectedAt,
      retentionUntil: fullText.retentionUntil,
      finalUrl: fullText.finalUrl,
      responseBytes: fullText.responseBytes,
      permission: {
        ...fullText.permission,
        policyReferenceUrls: [...fullText.permission.policyReferenceUrls],
      },
    };
    const repository = new SupabaseArticleFullTextRepository(dataSource);
    dataSource.next = { data: [], error: null };
    await expect(
      repository.getSelected({
        runDate: "2026-08-13", runId: "run-1", leaseToken: "lease-1",
        fence: 2, expectedRevision: 4, scoreOutputReference: "score-ref",
        evidenceIds: ["evidence-1"], articleIds: ["article-1"],
      }, new Date("2026-08-14T00:00:00Z")),
    ).rejects.toMatchObject({ code: "STATE_AMBIGUOUS" });

    dataSource.next = {
      data: [{ ...row, bodyText: `${row.bodyText}변조` }],
      error: null,
    };
    await expect(
      repository.getSelected({
        runDate: "2026-08-13", runId: "run-1", leaseToken: "lease-1",
        fence: 2, expectedRevision: 4, scoreOutputReference: "score-ref",
        evidenceIds: ["evidence-1"], articleIds: ["article-1"],
      }, new Date("2026-08-14T00:00:00Z")),
    ).rejects.toMatchObject({ code: "STATE_AMBIGUOUS" });

    dataSource.next = { data: [row], error: null };
    await expect(
      repository.getSelected({
        runDate: "2026-08-13", runId: "run-1", leaseToken: "lease-1",
        fence: 2, expectedRevision: 4, scoreOutputReference: "score-ref",
        evidenceIds: ["evidence-1"], articleIds: ["article-1"],
      }, new Date("2026-09-13T00:00:00Z")),
    ).rejects.toMatchObject({ code: "STATE_AMBIGUOUS" });
  });

  it("보존 기한 만료 삭제 receipt의 개수와 식별자를 검증한다", async () => {
    const dataSource = new FakeDataSource();
    dataSource.next = {
      data: { deletedCount: 1, articleIds: ["article-1"] },
      error: null,
    };
    const receipt = await new SupabaseArticleFullTextRepository(dataSource)
      .purgeExpired(100);
    expect(receipt).toEqual({ deletedCount: 1, articleIds: ["article-1"] });
    expect(dataSource.calls[0]).toEqual({
      name: "purge_expired_article_full_texts",
      parameters: { p_limit: 100 },
    });
  });

  it("선정 근거와 원문을 정확히 1:1 결속한 모델 문서로 만든다", () => {
    const { evidence, row } = selectedPair();
    const documents = buildArticleModelDocuments({
      evidenceItems: [evidence],
      fullTexts: [row],
    });
    expect(documents[0]).toMatchObject({
      documentKind: "reviewed_full_text",
      articleId: evidence.articleId,
      evidenceId: evidence.evidenceId,
      contentText: row.bodyText,
      contentHash: row.bodySha256,
      termsReviewedAt: fullText.permission.accessReviewedAt,
    });
    for (const fullTexts of [
      [],
      [{ ...row, canonicalUrl: "https://example.com/other" }],
      [{ ...row, bodyText: row.bodyText + "변조" }],
      [row, { ...row, articleId: "other" }],
    ]) {
      expect(() => buildArticleModelDocuments({ evidenceItems: [evidence], fullTexts }))
        .toThrow("STATE_AMBIGUOUS");
    }
    expect(() => buildArticleModelDocuments({
      evidenceItems: [evidence, { ...evidence, evidenceId: "other" }],
      fullTexts: [row],
    })).toThrow("INVALID_INPUT");
  });

  it("해시만 맞는 원문 밖 구절과 해시가 다른 원문 안 구절은 모두 거부한다", () => {
    const { evidence, row } = selectedPair();
    for (const passage of ["다른 원문의 구절이다.", ""]) {
      const passageHash = createHash("sha256").update(passage).digest("hex");
      expect(() => buildArticleModelDocuments({
        evidenceItems: [{ ...evidence, passage, passageHash }], fullTexts: [row],
      })).toThrow("STATE_AMBIGUOUS");
    }
    expect(() => buildArticleModelDocuments({
      evidenceItems: [{ ...evidence, passageHash: row.bodySha256 }], fullTexts: [row],
    })).toThrow("STATE_AMBIGUOUS");
  });

  it("이전 네이버 검색 요약을 원문 대신 쓰거나 허용 원문과 함께 모델로 보내지 않는다", () => {
    const pair = selectedPair();
    const evidence = {
      ...pair.evidence,
      sourceId: "naver-summary-donga",
      locator: "뉴스 검색 API 요약",
    };
    const row = { ...pair.row, sourceId: evidence.sourceId };
    for (const fullTexts of [[], [row]]) {
      expect(() => buildArticleModelDocuments({ evidenceItems: [evidence], fullTexts }))
        .toThrow("STATE_AMBIGUOUS");
    }
  });
});
import { createHash } from "node:crypto";
