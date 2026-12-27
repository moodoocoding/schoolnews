import { generateText, Output } from "ai";
import { describe, expect, it, vi } from "vitest";
import { privateGemini } from "../../src/lib/ai/private-gemini";
import { prepareManuscript } from "../../src/lib/ai/private-manuscript";
import { checkManuscriptParent } from "../../src/lib/ai/private-journal";
import { validArticleDocuments, validEvidenceItems } from "../fixtures/content/quality";
import { GEMINI_FREE_MODEL_CHAIN } from "../../src/lib/ai/gemini-factory";
import { editorialDecisionSchema } from "../../src/contracts/editorial";
import { collectReviewedEdition } from "../../src/pipeline/orchestrator/reviewed-domestic-edition";
import { FullTextCollectionError } from "../../src/pipeline/collectors/full-text-collector";

vi.mock("server-only", () => ({}));

const decision = { proposals: [], declined: [{ eventId: "example", reason: "중복" }] };
function response(complete = true, example: unknown = decision) {
  const json = JSON.stringify(example);
  const events = [json.slice(0, 13), json.slice(13)].map((text, index) => {
    const done = index === 1 && complete;
    return "data: " + JSON.stringify({
      candidates: [{ content: { role: "model", parts: [{ text }] }, ...(done && {finishReason: "STOP"}) }],
      ...(done && { usageMetadata: { promptTokenCount: 130, candidatesTokenCount: 98,
        thoughtsTokenCount: 2, totalTokenCount: 230 } }),
    }) + "\n\n";
  });
  return new Response(events.join(""), { headers: {"content-type": "text/event-stream"} });
}
const request = (connection: ReturnType<typeof privateGemini>, backup = false) => generateText({
  model: connection.model(backup).model, prompt: "test", maxRetries: 0,
  output: Output.object({ schema: editorialDecisionSchema }),
});

describe("비공개 SDK 연결", () => {
  it("전송 직전 한 번만 선점하고 선점 실패 시 전송하지 않는다", async () => {
    const runDate = new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Seoul"}).format(new Date());
    const send = vi.fn(async () => response());
    const reserve = vi.fn(async () => { expect(send).not.toHaveBeenCalled(); });
    const connection = privateGemini("test", send, 4, {runDate,reserve});
    expect(reserve).not.toHaveBeenCalled();
    await request(connection);
    await request(connection);
    expect(reserve).toHaveBeenCalledTimes(1);
    const loser = privateGemini("test", send, 4, {runDate,reserve:async () => {throw new Error("EEXIST");}});
    await expect(request(loser)).rejects.toThrow();
    expect(loser.calls).toHaveLength(0);
    expect(send).toHaveBeenCalledTimes(2);
  });
  it("예약한 한국 날짜가 지나면 실제 요청은 전송하지 않는다", async () => {
    const send = vi.fn(async () => response());
    const connection = privateGemini("test", send, 4, { runDate:"2020-01-01" });
    await expect(request(connection)).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
    expect(connection.calls).toHaveLength(0);
  });
  it("자동 보류를 바꾸지 않는 시험 원고는 같은 후보·같은 원문·완료된 심사 한 건에만 허용한다", () => {
    const runId = crypto.randomUUID();
    const results = ["a","b"].map(sourceId => ({ sourceId, status: "verified", sha256:sourceId.repeat(64) }));
    const parent = {runDate:"2026-12-27",runId,results,published:false,databaseWrites:0,
      reason:"NO_ELIGIBLE_TOPIC",status:"withheld", candidateCount:1,approvedInputsOnly:true,unpriced:false,
      modelCalls:1,carried:[],compared:[{eventId:"pair",total:null}],
      calls:[{model:"test",status:200,completed:true,inputTokens:100,outputTokens:20}],
      usage:{modelCalls:1,inputTokens:100,outputTokens:20,estimatedCostUsd:0.02,hasUnpricedCalls:false}};
    const check = (changes: object) => checkManuscriptParent({...parent,...changes},parent.runDate,runId,results,"pair");
    expect(check({})).toEqual(parent.usage);
    for (const changes of [{candidateCount:2},{carried:[{}]},{compared:[{eventId:"other",total:null}]},
      {results:[results[0],{...results[1],sha256:"c".repeat(64)}]}, {usage:{...parent.usage,hasUnpricedCalls:true}},
      {calls:[{...parent.calls[0],completed:false}]},{reason:"SOURCE_UNAVAILABLE"}]) expect(() => check(changes)).toThrow();
  });
  it("실패한 실행과 날짜·출처가 같은 경우만 수동 요청을 허용하고 기존 미상량은 남긴다", () => {
    const runId = crypto.randomUUID();
    const results = ["a","b"].map((sourceId) => ({ sourceId, status: "verified", sha256:sourceId.repeat(64) }));
    const parent = {runDate:"2026-12-26",runId, results, published:false, databaseWrites:0,
      reason:"PROVIDER_TIMEOUT",status:"withheld", calls:Array(3).fill({model:"test"}),
      usage:{modelCalls:3,inputTokens:100,outputTokens:20,estimatedCostUsd:0.02,hasUnpricedCalls:true}};
    const check = (changes: object) => checkManuscriptParent({...parent,...changes},parent.runDate,runId,results);
    expect(check({}).hasUnpricedCalls).toBe(true);
    for (const changes of [{published:true},{reason:"OTHER"},{runDate:"2026-12-25"},{runId:crypto.randomUUID()},
      {calls:Array(4).fill({model:"test"})}, {results:[results[0],results[0]]}]) expect(() => check(changes)).toThrow();
  });
  it("수동 한 건은 공개 불가로 유지하고 두 원문과 모델이 고른 근거를 문장마다 보존한다", async () => {
    const evidenceItems = validEvidenceItems();
    const articleDocuments = validArticleDocuments();
    const prepared = prepareManuscript({ evidenceItems, articleDocuments });
    const sentences = evidenceItems.map(({evidenceId}, i) => ({
      text: articleDocuments[i].contentText.slice(0, 82), kind: "fact", sources: [evidenceId],
    }));
    const body = Array.from({length: 3}, () => ({ sentences }));
    const send = vi.fn(async (_url, init) => {
      const content = JSON.parse(String(init.body)).contents[0].parts[0].text;
      for (const doc of articleDocuments) expect(content).toContain(doc.contentText);
      expect(content).not.toContain("rightsBasisUrl");
      return response(true, {title:"자료를 확인하는 시간", summary:sentences[0], body,
        question:"무엇을 먼저 확인할까요?"});
    });
    const result = await prepared.write(privateGemini("test", send, 1).model().model);
    expect(send).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({status:"pending_review",bodyLength:492,blockingReasons:[]});
    expect(result.post.claims[2].evidenceRefs[0].evidenceId).toBe(evidenceItems[1].evidenceId);
    expect(() => prepareManuscript({ evidenceItems: evidenceItems.slice(1), articleDocuments })).toThrow();
  });
  it("키를 URL에 넣지 않고 구조화된 결과 및 사고 토큰을 반영한다", async () => {
    const connection = privateGemini("unit-test", async (url, init) => {
      expect(String(url)).not.toContain("unit-test");
      expect(String(url)).toMatch(/:streamGenerateContent\?alt=sse$/);
      expect(init?.redirect).toBe("error");
      expect(JSON.parse(String(init?.body)).generationConfig).toMatchObject({
        responseMimeType: "application/json", thinkingConfig: { thinkingLevel: "minimal" },
        responseSchema: { properties: { proposals: { type: "array" } } },
      });
      return response();
    });
    const result = await request(connection);
    expect(result.output).toEqual(decision);
    expect(result.usage.outputTokens).toBe(100);
    expect(connection.calls).toMatchObject([{ model: GEMINI_FREE_MODEL_CHAIN[0], status: 200,
      chunks: 2, firstTextMs: expect.any(Number), elapsedMs: expect.any(Number), completed: true }]);
  });
  it("HTTP 200과 문법상 완전한 JSON만으로 끊긴 응답을 승인하지 않는다", async () => {
    const connection = privateGemini("unit-test", async () => response(false));
    await expect(request(connection)).rejects.toThrow();
    expect(connection.calls).toMatchObject([{status: 200, completed: false}]);
    expect(connection.canRetryEditor()).toBe(false);
  });
  it("응답 시작 후 멈춘 스트림은 취소하고 한 건으로 제한한 작업은 재호출을 막는다", async () => {
    const cancel = vi.fn();
    const send = vi.fn(async () => new Response(new ReadableStream({cancel}), {
      headers: {"content-type":"text/event-stream"},
    }));
    const connection = privateGemini("unit-test", send, 1);
    const controller = new AbortController();
    const pending = generateText({ model: connection.model().model, prompt: "test",
      maxRetries: 0, abortSignal: controller.signal });
    await vi.waitFor(() => expect(connection.calls[0]?.status).toBe(200));
    controller.abort();
    await expect(pending).rejects.toThrow();
    await expect(request(connection)).rejects.toThrow();
    expect(send).toHaveBeenCalledTimes(1);
    expect(connection.calls).toMatchObject([{completed: false}]);
    await vi.waitFor(() => expect(cancel).toHaveBeenCalled());
  });
  it.each([
    [429, "RESOURCE_EXHAUSTED", true], [404, "NOT_FOUND", true], [503, "UNAVAILABLE", false],
    [403, "PERMISSION_DENIED", false], [429, "UNKNOWN", false], [400, "INVALID_ARGUMENT", false],
  ] as const)("첫 요청 %i %s 에서만 허용한 대체 모델을 판별한다", async (code, status, allowed) => {
    const send = vi.fn().mockResolvedValueOnce(Response.json({
      error: { status, message: "no access", code },
    }, { status: code })).mockResolvedValueOnce(response());
    const connection = privateGemini("unit-test", send);
    await expect(request(connection)).rejects.toThrow();
    expect(connection.canRetryEditor()).toBe(allowed);
    if (allowed) {
      await request(connection, true);
      expect(connection.canRetryEditor()).toBe(false);
      expect(connection.calls[1].model).toBe(GEMINI_FREE_MODEL_CHAIN[1]);
    }
  });

  it("사용량이 붙거나 HTTP 코드가 맞지 않는 거절로 재시도 권한을 만들지 않는다", async () => {
    for (const body of [
      { error: { status: "RESOURCE_EXHAUSTED", code: 429 }, usageMetadata: { totalTokenCount: 1 } },
      { error: { status: "RESOURCE_EXHAUSTED", code: 400 } },
    ]) {
      const connection = privateGemini("unit-test", async () => Response.json(body, { status: 429 }));
      await expect(request(connection)).rejects.toThrow();
      expect(connection.canRetryEditor()).toBe(false);
    }
  });

  it("한 곳의 권한과 다른 곳의 본문 대조에 실패하면 원문·오류 본문은 반환하지 않는다", async () => {
    const checked = await collectReviewedEdition(async (id) => {
      if (id === "kmcc-briefing") throw new FullTextCollectionError("ROBOTS_DISALLOWED");
      return {
        title: "수정된 글", publisher: "기관", publishedAt: "2026-12-23T00:00:00+09:00",
        publishedAtPrecision: "date",
        fullText: {
          sourceId: id, articleId: "test", canonicalUrl: "https://www.opennet.or.kr/28171",
          finalUrl: "https://www.opennet.or.kr/28171", bodyText: "첨부 원문", bodySha256: "a".repeat(64),
          responseBytes: 512, collectedAt: "2026-12-26T07:00:00Z", retentionUntil: "2026-12-27T07:00:00Z",
          permission: { fullTextUseAllowed: true, accessReviewedAt: "2026-12-26T06:50:00Z",
            policyReferenceUrls: ["https://www.opennet.or.kr/28171"] },
        },
      };
    });
    expect(checked).toEqual({ materials: [], results: [
      { sourceId: "kmcc-briefing", status: "ROBOTS_DISALLOWED" },
      { sourceId: "opennet-analysis", status: "REVIEW_REQUIRED" },
    ] });
  });
});
