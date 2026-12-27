import { afterAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { type ArticleInput } from "../../src/contracts";
import { KOREA_POLICY_NEWS_POLICY as policy } from "../../src/pipeline/collectors/korea-policy-news";
import { sha256 } from "../../src/pipeline/normalize/article-normalizer";
import { collectWeeklySupply, weeklyWindow } from "../../src/pipeline/orchestrator/weekly-supply";
import {
  weeklyCandidates,
  writeWeeklyComparison,
  type WeeklyProgress,
} from "../../src/pipeline/orchestrator/weekly-editor";
import { weeklyRequests, type WeeklyInvoker } from "../../src/lib/ai/weekly-requests";

vi.mock("server-only", () => ({}));
const week = weeklyWindow("2026-09-01", "2026-09-06", new Date("2026-12-26T03:00:00Z"));
function example(n: number) {
  const publishedAt = "2026-09-03T08:00:00+09:00";
  const address = "https://www.korea.kr/news/policyNewsView.do?newsId=12345678" + n;
  const publisher = n === 1 ? "모의기관갑" : "모의기관을";
  const title = "모의 디지털 기록 " + n;
  const bodyText = (n === 1 ? "가상 수집 자료의 알파 내용입니다. " : "또 하나의 다른 모의 문헌 베타입니다. ")
    .repeat(75)
    .trim();
  const row: ArticleInput = {
    sourceId: policy.sourceId,
    originalUrl: address,
    externalId: "12345678" + n,
    excerpt: null,
    title,
    publisher,
    publishedAt,
    publishedAtPrecision: "date",
    discoveredAt: publishedAt,
    author: null,
  };
  const fullText = {
    sourceId: policy.sourceId,
    canonicalUrl: address,
    finalUrl: address,
    articleId: policy.sourceId + ":" + row.externalId,
    bodyText,
    bodySha256: sha256(bodyText),
    responseBytes: 12345,
    collectedAt: "2026-12-26T05:00:00Z",
    retentionUntil: "2026-12-27T05:00:00Z",
    permission: {
      accessReviewedAt: policy.accessReviewedAt,
      fullTextUseAllowed: true as const,
      policyReferenceUrls: policy.policyReferenceUrls,
    },
  };
  return { row, item: { title, publisher, publishedAt, fullText } };
}
const mixed = [example(1), example(2)];
const fetchItems = async () =>
  collectWeeklySupply(week, [], {
    list: async () => mixed.map((e) => e.row),
    read: async (url) => mixed.find((e) => e.row.originalUrl === url)!.item,
  });
const proposal = {
  pair: ["D1", "D2"],
  scores: { perspective: 25, education: 21, interest: 15, social: 12, novelty: 8 },
  reason: "모의 선정 사유",
  question: "어떻게 다른가요?",
};
const choose = { proposals: [proposal] };
const sentence = (text: string, n = 1) => ({ text, kind: "fact", sources: ["D" + n] });
const exampleDraft = {
  title: "가상 자료를 읽는 방식",
  summary: sentence("비공개 모의 원고입니다."),
  body: ["기록", "전달", "학생"].map((key, n) => ({
    sentences: ["빨강", "노랑", "초록", "파랑"].map((label, i) =>
      sentence(
        (n === 0 && i < 2 ? mixed[i].row.publisher + " " : "") +
          key +
          "의 " +
          label +
          " 예시에서만 나오는 서로 다른 문장을 검사하는 가상 테스트입니다.",
        i === 1 && n === 0 ? 2 : 1,
      ),
    ),
  })),
  question: "어떤 조건이 다를까요?",
};
const checked = [
  "title",
  "summary",
  ...exampleDraft.body.flatMap((p, i) => p.sentences.map((_, j) => "p" + (i + 1) + "s" + (j + 1))),
  "question",
];
const passed = { checked, editing: [], facts: [] };

async function run(replies: unknown[], onCheck = vi.fn()) {
  const progress: WeeklyProgress = { stage: "", checks: [], reviews: [] };
  const invoke = vi.fn<WeeklyInvoker>(async () => replies.shift());
  const ctx = {
    week,
    sources: (await fetchItems()).documents,
    recent: [],
    progress,
    invoke,
    checkpoint: onCheck,
  };
  return { ctx, attempt: () => writeWeeklyComparison(ctx) };
}

describe("비공개 주간 기사", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-26T05:15:00Z"));
  it("한국 시각 완료일만 허용하고 검색 기간 밖으로 넘어가지 않는다", () => {
    expect(week).toMatchObject({ runDate: "2026-09-07", days: 6 });
    for (const [a, b] of [
      ["2026-02-30", "2026-03-01"],
      ["2026-09-02", "2026-09-01"],
      ["2026-09-01", "2026-09-08"],
      ["2026-12-25", "2026-12-26"],
    ])
      expect(() => weeklyWindow(a, b)).toThrow();
  });
  it("전문과 목록이 불일치하면 그 자료만 제외하고 원문을 보고서에 남기지 않는다", async () => {
    const result = await collectWeeklySupply(week, [], {
      list: async () => mixed.map((e) => e.row),
      read: async () => mixed[0].item,
    });
    expect(result.stats).toMatchObject({ accepted: 1, rejected: { METADATA_MISMATCH: 1 } });
    expect(JSON.stringify(result.stats)).not.toContain("알파");
  });
  it("같은 기관, 동일 문서, 같은 내용의 전재는 조합하지 않는다", async () => {
    const [a, b] = (await fetchItems()).documents;
    expect(weeklyCandidates([a, b])).toHaveLength(1);
    expect(weeklyCandidates([a, a])).toHaveLength(0);
    expect(weeklyCandidates([a, { ...b, issuer: a.issuer }])).toHaveLength(0);
    expect(
      weeklyCandidates([a, { ...b, document: { ...b.document, contentText: a.document.contentText + "다." } }]),
    ).toHaveLength(0);
  });

  afterAll(() => vi.useRealTimers());
  it("선정부터 모든 문장 검토까지 자동 진행하고 검증본도 발행하지 않는다", async () => {
    const { ctx, attempt } = await run([choose, exampleDraft, { ...passed, rewrite: null }]);
    expect(await attempt()).toMatchObject({
      published: false,
      independentPair: false,
      eligibleForPublication: false,
    });
    expect(ctx.progress.selected?.total).toBe(81);
    expect(ctx.progress.checks[0].writing.passed).toBe(true);
    expect(ctx.invoke.mock.calls.map(([c]) => c.task)).toEqual(["select", "draft", "edit_and_check"]);
    for (const [step] of ctx.invoke.mock.calls) {
      expect(step.input).toMatchObject({
        documents: [{ text: mixed[0].item.fullText.bodyText }, { text: mixed[1].item.fullText.bodyText }],
      });
    }
  });
  it("편집 지적을 반영한 새 원고는 재검증해야 한다", async () => {
    const revision = { ...exampleDraft, title: "다른 가상 제목" };
    const { ctx, attempt } = await run([
      choose,
      exampleDraft,
      { ...passed, editing: ["제목"], rewrite: revision },
      passed,
    ]);
    expect((await attempt()).post.title).toBe(revision.title);
    expect(ctx.progress.reviews).toHaveLength(2);
    expect(ctx.checkpoint).toHaveBeenCalledTimes(2);
    expect(ctx.invoke.mock.calls[3][0].task).toBe("recheck");
  });
  it("수정 후 한 문장이라도 누락된 심사는 통과할 수 없다", async () => {
    const { attempt } = await run([
      choose,
      exampleDraft,
      { ...passed, facts: ["근거 누락"], rewrite: { ...exampleDraft, title: "수정" } },
      { ...passed, checked: checked.slice(1) },
    ]);
    await expect(attempt()).rejects.toMatchObject({ code: "INCOMPLETE_REVIEW" });
  });
  it("근거가 없는 조합, 낮은 점수, 임의 출처를 차단한다", async () => {
    for (const [input, code] of [
      [[{ proposals: [{ ...proposal, pair: ["D1", "D3"] }] }], "INVALID_PAIR"],
      [
        [{ proposals: [{ ...proposal, scores: { ...proposal.scores, perspective: 3 } }] }],
        "NO_ELIGIBLE_COMPARISON",
      ],
      [[choose, { ...exampleDraft, summary: sentence("모의 문장입니다.", 3) }], "UNKNOWN_REFERENCE"],
    ] as [unknown[], string][]) {
      const { attempt, ctx } = await run(input);
      await expect(attempt()).rejects.toMatchObject({ code });
      expect(ctx.checkpoint).not.toHaveBeenCalled();
    }
  });
  it("여러 문장을 검증 한 항목에 넣거나 원문을 길게 복사하면 저장 전 차단한다", async () => {
    for (const [text, code] of [
      ["모의 문장입니다. 다른 문장입니다.", "MULTIPLE_SENTENCES"],
      ["가상 수집 자료의 알파 내용입니다 ".repeat(5) + ".", "SOURCE_COPY"],
    ]) {
      const { attempt, ctx } = await run([choose, { ...exampleDraft, summary: sentence(text) }]);
      await expect(attempt()).rejects.toMatchObject({ code });
      expect(ctx.checkpoint).not.toHaveBeenCalled();
    }
  });
  it("기관명 없는 귀속은 기계적으로도 보완을 요구한다", async () => {
    const draft = structuredClone(exampleDraft);
    draft.body[0].sentences[0].text = "첫 발표의 출처를 쓰지 않았습니다.";
    const { ctx, attempt } = await run([choose, draft, { ...passed, rewrite: null }]);
    await expect(attempt()).rejects.toMatchObject({ code: "REVIEW_REJECTED" });
    expect(ctx.progress.checks[0].corrections.join()).toContain("issuer");
  });
  it("SDK에 가짜 스트림을 주입해 실제 스키마와 4회 상한을 검증한다", async () => {
    const payloads = [
      choose,
      exampleDraft,
      { ...passed, facts: ["시험"], rewrite: { ...exampleDraft, title: "재심사" } },
      passed,
    ];
    const send = vi.fn(
      async () =>
        new Response(
          "data: " +
            JSON.stringify({
              candidates: [
                {
                  content: { role: "model", parts: [{ text: JSON.stringify(payloads.shift()) }] },
                  finishReason: "STOP",
                },
              ],
              usageMetadata: {
                promptTokenCount: 200,
                candidatesTokenCount: 90,
                thoughtsTokenCount: 10,
                totalTokenCount: 300,
              },
            }) +
            "\n\n",
          { headers: { "content-type": "text/event-stream" } },
        ),
    );
    const model = weeklyRequests("test", new AbortController().signal, send);
    const { ctx } = await run([]);
    const final = await writeWeeklyComparison({ ...ctx, invoke: model.invoke });
    expect(final.post.title).toBe("재심사");
    expect(model.trace().map((x) => x.task)).toEqual(["select", "draft", "edit_and_check", "recheck"]);
    await expect(
      model.invoke({
        task: "draft",
        instructions: "test",
        input: {},
        maxOutput: 500,
        schema: z.object({ ok: z.boolean() }),
      }),
    ).rejects.toMatchObject({ code: "BUDGET_EXCEEDED" });
    expect(send).toHaveBeenCalledTimes(4);
  });
  it("스트림이 끊기면 추정 사용량 미확정으로 더 이상 요청하지 않는다", async () => {
    const send = vi.fn(
      async () => new Response("data: [DONE]\n\n", { headers: { "content-type": "text/event-stream" } }),
    );
    const model = weeklyRequests("test", new AbortController().signal, send);
    const step = {
      task: "draft" as const,
      instructions: "test",
      input: {},
      maxOutput: 500,
      schema: z.object({ ok: z.boolean() }),
    };
    await expect(model.invoke(step)).rejects.toMatchObject({ code: "INCOMPLETE_MODEL_OUTPUT" });
    await expect(model.invoke(step)).rejects.toMatchObject({ code: "BUDGET_EXCEEDED" });
    expect(send).toHaveBeenCalledTimes(1);
    expect(model.usage.unpriced).toBe(true);
  });
});
