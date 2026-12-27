import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MockLanguageModelV4 } from "ai/test";
import { MemoryPublishedPostRepository } from "../../src/repositories/memory-published-post.repository";
import { readEditorialHistory } from "../../src/pipeline/orchestrator/editorial-history";
import { runPrivateEditorialDay } from "../../src/lib/ai/private-editor";
import { checkRollingCoverage, replayDates, replayEditorialFortnight } from "../../src/lib/ai/editorial-replay";
import { editorialEventId } from "../../src/pipeline/orchestrator/editorial-preview";
import type { EditorialMaterial, EditorialProposal } from "../../src/contracts/editorial";
import type { FullTextSourcePolicy } from "../../src/pipeline/collectors/full-text-policy";
import { previewEditorialSelection } from "../../src/pipeline/orchestrator/editorial-preview";
import { validateGeneratedPost } from "../../src/pipeline/quality";
import { DeterministicFakeGeneratedPostProvider } from "../../src/pipeline/generation";
import { validArticleDocuments, validEvidenceItems, validGeneratedPost } from "../fixtures/content/quality";

const sha = (value: string) => createHash("sha256").update(value).digest("hex");
vi.mock("server-only", () => ({}));
const runDate = "2026-08-12";
const at = "2026-08-12T00:00:00.000Z";
const expires = "2026-08-19T00:00:00.000Z";

function pair(): EditorialMaterial[] {
  const docs = validArticleDocuments();
  return validEvidenceItems().map((evidence, i) => ({
    eventId: "guide",
    domestic: true,
    origin: i === 0 ? "primary_document" : "original_reporting",
    evidence: { ...evidence, passageHash: sha(evidence.passage) },
    document: {
      ...docs[i], fetchedAt: at, retentionExpiresAt: expires,
      contentText: docs[i].contentText.repeat(10),
      contentHash: sha(docs[i].contentText.repeat(10)),
    },
  }));
}

function approvals(materials: EditorialMaterial[]) {
  const policies = new Map<string, FullTextSourcePolicy>();
  for (const { evidence, document } of materials) {
    if (!document) continue;
    policies.set(evidence.sourceId, {
      sourceId: evidence.sourceId,
      allowedOrigins: [new URL(evidence.url).origin],
      policyReferenceUrls: [document.rightsBasisUrl],
      accessReviewedAt: at,
      fullTextUseAllowed: true,
      retentionDays: 7,
      timeoutMs: 10_000,
      maxResponseBytes: 200_000,
      maxTextCharacters: 50_000,
      maxRedirects: 0,
      notes: "테스트 전용 승인",
    });
  }
  return policies;
}

function proposal(materials: EditorialMaterial[]): EditorialProposal {
  return {
    eventId: materials[0].eventId,
    newFact: "학생 발달 단계에 따른 AI 활용 안내 자료가 나왔다.",
    benefit: "바로 답을 확인할 수 있다.",
    tradeoff: "다른 자료와 비교할 기회를 잃을 수 있다.",
    question: "AI가 먼저 답하면 아이가 판단하는 순간은 어디로 갈까요?",
    reason: "자동화가 판단을 대신하는 순간을 다룬다.",
    scores: { perspective: 25, education: 20, interest: 15, social: 15, novelty: 10 },
    evidenceIds: materials.map((item) => item.evidence.evidenceId),
  };
}

function extra(item: EditorialMaterial, suffix: string) {
  const copy = structuredClone(item);
  const ids = { evidenceId: "ev-" + suffix, sourceId: "src-" + suffix, articleId: "art-" + suffix };
  const passage = suffix + " " + copy.evidence.passage;
  const contentText = passage + copy.document!.contentText;
  Object.assign(copy.evidence, ids, {
    publisherGroupId: "pub-" + suffix, provenanceGroupKey: "origin-" + suffix,
    url: "https://" + suffix + ".example.org/story", passage, passageHash: sha(passage),
  });
  Object.assign(copy.document!, ids, { documentId: "doc-" + suffix, contentText, contentHash: sha(contentText) });
  return copy;
}

function scenario(materials = pair()) {
  return {
    runDate, latestPublicationDateKst: "2026-08-05", coveredEventIds: new Set<string>(),
    materials, rankedProposals: [proposal(materials)],
  };
}

describe("v2 로컬 편집 사전 검사", () => {
  beforeEach(() => { vi.useFakeTimers({ now: new Date(at), toFake: ["Date"] }); });
  afterEach(() => { vi.useRealTimers(); });

  it("최근 4편만 편집자에게 보내되 둘째 페이지의 원문 별칭·같은 원제도 중복으로 본다", async () => {
    const repository = new MemoryPublishedPostRepository();
    const original = repository.getBySlug.bind(repository);
    const items = pair();
    const url = "https://www.korea.kr/briefing/pressReleaseView.do?newsId=123456789";
    items[0].evidence.url = url.replace("www.", "m.");
    items[1].eventId = "another-event";
    let count = 0;
    repository.getBySlug = async (slug) => {
      const post = await original(slug);
      if (++count === 13 && post) {
        post.sources[0].originalUrl = url + "&utm_source=rss#section";
        post.sources[1].title = items[1].evidence.title;
      }
      return post;
    };
    const history = await readEditorialHistory(repository, items);
    expect(history.recentPosts).toHaveLength(4);
    expect(history.latestPublicationDateKst).toBe("2026-08-12");
    expect(history.coveredEventIds).toEqual(new Set(["guide", "another-event"]));
    expect(count).toBeGreaterThan(12);
    count=0;
    const earlier = await readEditorialHistory(repository, items, "2026-07-01");
    expect(earlier.recentPosts).toEqual([]);
    expect(earlier.coveredEventIds.size).toBe(0);
    expect(earlier.latestPublicationDateKst).toBeNull();
    repository.getBySlug = async () => null;
    await expect(readEditorialHistory(repository, items)).rejects.toThrow("HISTORY_CHANGED");
  });

  it("승인된 원문만 기존 초안 생성과 구조·출처 검사로 넘긴다", async () => {
    const input = scenario();
    const result = previewEditorialSelection(input, approvals(input.materials));
    expect(result.status).toBe("ready");
    if (result.status !== "ready") throw new Error(result.skips.join());
    const provider = new DeterministicFakeGeneratedPostProvider({
      post: validGeneratedPost(), metadata: { providerId: "fake", modelId: "preview" },
    });
    const draft = await provider.generate({
      purpose: "draft", attemptNumber: 1, articleDocuments: result.articleDocuments,
      evidenceItems: result.evidenceItems, timeoutMs: 10_000, maxOutputTokens: 4_000,
    });
    expect(validateGeneratedPost({
      post: draft.post, evidenceItems: result.evidenceItems, evidencePolicy: result.evidencePolicy,
    }).passed).toBe(true);
    expect(provider.calls).toHaveLength(1);
  });

  it("220건 중 앞 218건이 미승인이라도 끝의 독립 원문 두 건을 찾는다", () => {
    const valid = pair();
    const unapproved = Array.from({ length: 218 }, (_, i) => ({
      ...valid[0], document: null,
      evidence: { ...valid[0].evidence, evidenceId: `rss-${i}`, articleId: `article-${i}` },
    }));
    const result = previewEditorialSelection(scenario([...unapproved, ...valid]), approvals(valid));
    expect(result.status).toBe("ready");
    if (result.status !== "ready") throw new Error(result.skips.join());
    expect(result.articleDocuments.map((item) => item.evidenceId).sort()).toEqual(["evidence-1", "evidence-2"]);
  });

  it("7일 마감에도 원문 미승인은 보류로 남기고 원문을 노출하지 않는다", () => {
    const input = scenario();
    const result = previewEditorialSelection(input, new Map());
    expect(result).toMatchObject({
      status: "withheld", reason: "NO_ELIGIBLE_TOPIC", missedDeadline: true,
      skips: expect.arrayContaining(["NO_APPROVED_TEXT"]),
    });
    expect(result).not.toHaveProperty("articleDocuments");
  });

  it("승인 원문이 많아도 4건까지만 선택한다", () => {
    const materials = pair();
    for (let i = 3; i <= 8; i++) materials.push(extra(materials[1], String(i)));
    const result = previewEditorialSelection(scenario(materials), approvals(materials));
    if (result.status !== "ready") throw new Error(result.skips.join());
    expect(result.articleDocuments).toHaveLength(4);
    expect(result.evidenceItems).toHaveLength(4);
  });

  it.each<[string, (item: EditorialMaterial, primary: EditorialMaterial) => void]>([
    ["같은 정보원", (m, p) => { m.evidence.provenanceGroupKey = p.evidence.provenanceGroupKey; }],
    ["같은 소유 그룹", (m, p) => { m.evidence.publisherGroupId = p.evidence.publisherGroupId; }],
    ["통신사 전재", (m) => { m.origin = "wire"; }],
    ["해외 사건", (m) => { m.domestic = false; }],
    ["검색 요약", (m) => { m.document!.documentKind = "licensed_api_summary"; }],
    ["원문 해시 불일치", (m) => { m.document!.contentHash = sha("변경"); }],
    ["원문에 없는 근거", (m) => {
      m.evidence.passage = "추측"; m.evidence.passageHash = sha("추측");
    }],
    ["발행 전 수집", (m) => { m.document!.fetchedAt = "2026-08-10T00:00:00Z"; }],
    ["실행 후 수집", (m) => { m.document!.fetchedAt = "2026-08-12T00:00:01Z"; }],
    ["만료", (m) => {
      m.document!.fetchedAt = "2026-08-11T22:00:00Z"; m.document!.retentionExpiresAt = at;
    }],
    ["저장 하한 미달", (m) => {
      m.document!.contentText = m.evidence.passage; m.document!.contentHash = m.evidence.passageHash;
    }],
    ["로컬 주소", (m) => { m.evidence.url = "https://localhost/story"; }],
    ["당일 기사", (m) => { m.evidence.publishedAt = m.document!.publishedAt = at; }],
    ["이전 7일 밖", (m) => { m.evidence.publishedAt = m.document!.publishedAt = "2026-08-04T14:59:59Z"; }],
  ])("%s 자료를 제외한다", (_, change) => {
    const materials = pair();
    change(materials[1], materials[0]);
    const policies = approvals(materials);
    policies.get(materials[1].evidence.sourceId)!.accessReviewedAt =
      materials[1].document!.termsReviewedAt = "2026-08-01T00:00:00Z";
    expect(previewEditorialSelection(scenario(materials), policies)).toMatchObject({
      status: "withheld", missedDeadline: true,
      skips: expect.arrayContaining(["INSUFFICIENT_INDEPENDENT_SOURCES"]),
    });
  });

  it("서로 다른 사건을 섞은 제안을 거절하고 차순위 주제를 사용한다", () => {
    const input = scenario();
    const other = pair()[0];
    other.eventId = "chips";
    other.evidence.evidenceId = "extra";
    input.materials.push(other);
    input.rankedProposals.unshift(proposal(input.materials));
    expect(previewEditorialSelection(input, approvals(input.materials))).toMatchObject({
      status: "ready", eventId: "guide", skips: ["EVENT_MISMATCH"],
    });
  });

  it("같은 주제라도 실행일별로 다른 선택 ID를 만든다", () => {
    const input = scenario();
    const policies = approvals(input.materials);
    const a = previewEditorialSelection(input, policies);
    const b = previewEditorialSelection({ ...input, runDate: "2026-08-13" }, policies);
    if (a.status !== "ready" || b.status !== "ready") throw new Error("not ready");
    expect(a.selectionId).not.toEqual(b.selectionId);
    expect(a).toEqual(previewEditorialSelection(input, policies));
  });

  it("1~6일의 보류와 7일째 재평가, 이미 공개한 날을 구분한다", () => {
    const input = scenario();
    const policies = approvals(input.materials);
    input.rankedProposals[0].scores.perspective = 24;
    const early = { ...input, latestPublicationDateKst: "2026-08-06", mode: "daily_force" };
    expect(previewEditorialSelection(early, policies)).toMatchObject({
      status: "withheld", missedDeadline: false, skips: ["NOT_IMMEDIATE"],
    });
    expect(previewEditorialSelection(input, policies).status).toBe("ready");
    expect(previewEditorialSelection({ ...input, latestPublicationDateKst: runDate }, policies))
      .toMatchObject({ status: "withheld", reason: "ALREADY_PUBLISHED" });
  });

  it("9시 이후 실제 검사 시각까지 수집한 원문을 인정한다", () => {
    vi.setSystemTime(new Date("2026-08-12T00:01:00Z"));
    const input = scenario();
    input.materials[1].document!.fetchedAt = "2026-08-12T00:00:01Z";
    expect(previewEditorialSelection(input, approvals(input.materials)).status).toBe("ready");
  });

  it("독립성이 있어도 두 전문을 온전히 넣을 수 없을 때는 입력 상한만 보고한다", () => {
    const input = scenario();
    for (const { document } of input.materials) {
      document!.contentText = document!.contentText.padEnd(16_001, "가");
      document!.contentHash = sha(document!.contentText);
    }
    expect(previewEditorialSelection(input, approvals(input.materials))).toMatchObject({
      status: "withheld", skips: ["PROMPT_REJECTED"],
    });
  });

  it.each([[6, 84, false], [6, 85, true], [7, 69, false], [7, 70, true]] as const)(
    "%i일째 %i점의 경계를 지킨다", (days, total, ready) => {
      const input = scenario();
      input.latestPublicationDateKst = days === 7 ? "2026-08-05" : "2026-08-06";
      input.rankedProposals[0].scores.perspective = total - 60;
      expect(previewEditorialSelection(input, approvals(input.materials)).status === "ready").toBe(ready);
    },
  );
});

function response(output: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(output) }],
    finishReason: { unified: "stop" as const, raw: "stop" },
    usage: {
      inputTokens: { total: 321, noCache: 321, cacheRead: 0, cacheWrite: 0 },
      outputTokens: { total: 123, text: 123, reasoning: 0 },
    },
    warnings: [],
  };
}

function privateRun(materials = pair(), selected = proposal(materials)) {
  const model = new MockLanguageModelV4({
    doGenerate: [
      response({ proposals: [selected], declined: [] }),
      response(validGeneratedPost()),
      response({ passed: true, evaluatorVersion: "semantic-v2", findings: [] }),
    ],
  });
  const budget = { maxModelCalls: 4, maxInputTokens: 80_000, maxOutputTokens: 4_000,
    maxEstimatedCostUsd: 1, maxCallSeconds: 30 };
  return {
    input: { ...scenario(materials), recentPosts: Array.from({ length: 5 }, (_, i) => ({
      title: "주제" + i, questions: ["과거질문" + i],
    })) },
    options: { model, modelId: "test-only", budget, policies: approvals(materials) },
  };
}

describe("비공개 AI 편집·작성·의미 검증", () => {
  beforeEach(() => { vi.useFakeTimers({ now: new Date(at), toFake: ["Date"] }); });
  afterEach(() => { vi.useRealTimers(); });

  it("원문에서 확인된 구절로 비교하고 편집 질문과 전문을 작성·검증에 전달한다", async () => {
    const { input, options } = privateRun();
    const result = await runPrivateEditorialDay(input, options);
    expect(result).toMatchObject({
      status: "validated", published: false, eventId: "guide", total: 85,
      usage: { modelCalls: 3, inputTokens: 963, outputTokens: 369, hasUnpricedCalls: false },
    });
    const [editor, writer, reviewer] = options.model.doGenerateCalls.map((call) => JSON.stringify(call.prompt));
    expect(editor).toContain("과거질문3");
    expect(editor).not.toContain("과거질문4");
    expect(editor).toContain(input.materials[0].evidence.passage);
    for (const prompt of [writer, reviewer]) {
      expect(prompt).toContain(input.rankedProposals[0].question);
      expect(prompt).toContain(input.materials[0].document!.contentText);
    }
  });

  it("심사 시간 초과 시 공개용 post 없이 비공개 검토본과 완료된 작성 감사를 보전한다", async () => {
    const { input, options } = privateRun();
    const checkpoint = vi.fn();
    let index = 0;
    options.model = new MockLanguageModelV4({ doGenerate: async ({ abortSignal }) => {
      if (++index === 1) return response({ proposals: input.rankedProposals, declined: [] });
      if (index === 2) return response(validGeneratedPost());
      return new Promise<never>((_, reject) => abortSignal!.addEventListener("abort", () => reject(abortSignal!.reason)));
    } });
    const result = await runPrivateEditorialDay(input, {
      ...options, budget: { ...options.budget, maxCallSeconds: 1 }, checkpoint,
    });
    expect(result).toMatchObject({
      status: "withheld", published: false, reason: "PROVIDER_TIMEOUT",
      usage: { modelCalls: 3, hasUnpricedCalls: true },
    });
    expect(result).not.toHaveProperty("post");
    expect(checkpoint).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      post: validGeneratedPost(), status: "pending_review", published: false,
    }));
    expect(result).toMatchObject({ audits: [{ purpose: "draft" }], failedStage: "semantic_review" });
  });

  it("비공개 중간 저장 실패는 작성 비용과 출처를 남기고 심사 없이 보류한다", async () => {
    const { input, options } = privateRun();
    const result = await runPrivateEditorialDay(input, {
      ...options, checkpoint: async () => { throw new Error("disk error"); },
    });
    expect(result).toMatchObject({
      status: "withheld", reason: "CHECKPOINT_FAILED", failedStage: "checkpoint",
      usage: { modelCalls: 2, hasUnpricedCalls: false },
      audits: [{ purpose: "draft", evidenceIds: expect.arrayContaining(["evidence-1", "evidence-2"]) }],
    });
    expect(options.model.doGenerateCalls).toHaveLength(2);
    expect(result).not.toHaveProperty("post");
    expect(JSON.stringify(result)).not.toContain("disk error");
  });

  it("긴 기사 조합을 먼저 발견해도 예약 예산에 들어가는 두 원문으로 편집한다", async () => {
    const small = pair();
    const large = small.map((item, i) => {
      const big = extra(item, "long-" + i);
      big.document!.contentText = big.document!.contentText.padEnd(14_000, "가");
      big.document!.contentHash = sha(big.document!.contentText);
      return big;
    });
    const { input, options } = privateRun([...large, ...small], proposal(small));
    const result = await runPrivateEditorialDay(input, options);
    expect(result).toMatchObject({ status: "validated", usage: { modelCalls: 3 } });
    expect(JSON.stringify(options.model.doGenerateCalls[0].prompt)).not.toContain("ev-long");
  });

  it("가짜 근거 ID가 섞이면 편집자 사용량만 남기고 초안 생성을 막는다", async () => {
    const items = pair();
    const { input, options } = privateRun(items, { ...proposal(items), evidenceIds: ["unknown", "evidence-2"] });
    expect(await runPrivateEditorialDay(input, options)).toMatchObject({
      reason: "INVALID_EDITOR_OUTPUT", usage: { modelCalls: 1 }, missedDeadline: true,
    });
    expect(options.model.doGenerateCalls).toHaveLength(1);
  });

  it("같은 쟁점을 별도 분석한 원문은 연구 결과나 동일 행사 취재로 바꾸지 않는다", async () => {
    const items = pair();
    items[1].origin = "original_analysis";
    items[1].evidence.sourceType = "research";
    const { input, options } = privateRun(items);
    const result = await runPrivateEditorialDay(input, options);
    expect(result.status).toBe("validated");
    const editor = JSON.stringify(options.model.doGenerateCalls[0].prompt);
    expect(editor).toContain("original_analysis");
    expect(editor).toContain("별도");
    const modified = pair();
    modified[1].origin = "original_analysis";
    expect(previewEditorialSelection(scenario(modified), approvals(modified)).status).toBe("withheld");
    for (const item of modified) {
      item.origin = "original_analysis";
      item.evidence.sourceRole = "independent";
      item.evidence.sourceType = "research";
    }
    expect(previewEditorialSelection(scenario(modified), approvals(modified)).status).toBe("withheld");
  });

  it("제안한 질문이 달라지면 작성 입력도 달라지고 모델 예산은 하루 단위로 적용한다", async () => {
    const items = pair();
    const question = "학교가 먼저 판단해야 할 기준은 무엇일까요?";
    const { input, options } = privateRun(items, { ...proposal(items), question });
    expect((await runPrivateEditorialDay(input, options)).status).toBe("validated");
    expect(JSON.stringify(options.model.doGenerateCalls[1].prompt)).toContain(question);
    const retry = privateRun();
    retry.options.budget.maxOutputTokens = 123;
    expect(await runPrivateEditorialDay(retry.input, retry.options)).toMatchObject({
      reason: "BUDGET_EXCEEDED", usage: { modelCalls: 1 },
    });
  });

  it("당시에는 아직 수집하지 않은 원문으로 과거 실적을 채우지 않는다", async () => {
    vi.setSystemTime(new Date("2026-08-13T10:00:00+09:00"));
    const { input, options } = privateRun();
    input.materials[1].document!.fetchedAt = "2026-08-13T00:00:00+09:00";
    expect((await runPrivateEditorialDay(input, options)).status).toBe("withheld");
    expect(options.model.doGenerateCalls).toHaveLength(0);
  });

  it("14일 재생에서 중간 빈 날을 건너뛰고 마감에만 84점 후보를 재사용한다", async () => {
    const items = pair();
    const selected = proposal(items);
    selected.scores.perspective = 24;
    const { input, options } = privateRun(items, selected);
    const report = await replayEditorialFortnight({
      through: "2026-08-25", options,
      history: { ...input, latestPublicationDateKst: "2026-08-11" },
      read: async (date) => ({
        discovered: 2, materials: [runDate, "2026-08-18"].includes(date) ? items : [],
      }),
    });
    expect(report.days).toHaveLength(14);
    expect(report.days[0]).toMatchObject({ status: "withheld", modelCalls: 1 });
    expect(report.days[6]).toMatchObject({ status: "validated", modelCalls: 2 });
    expect(report.days[13]).toMatchObject({ missedDeadline: true, modelCalls: 0 });
    expect(report.validatedPerSevenDays).toEqual([1, 1, 1, 1, 1, 1, 1, 0]);
    expect(report.coverageMet).toBe(false);
    expect(JSON.stringify(report)).not.toContain(selected.newFact);
    expect(options.model.doGenerateCalls).toHaveLength(3);
  });

  it("미승인·예산 부족·기발행·중복 사건은 물리 호출을 하지 않는다", async () => {
    const { input, options } = privateRun();
    expect((await runPrivateEditorialDay(input, { ...options, policies: new Map() })).status).toBe("withheld");
    expect(await runPrivateEditorialDay(input, { ...options, budget: { ...options.budget, maxEstimatedCostUsd: 0 } }))
      .toMatchObject({ reason: "BUDGET_EXCEEDED" });
    expect(await runPrivateEditorialDay({ ...input, latestPublicationDateKst: runDate }, options))
      .toMatchObject({ reason: "ALREADY_PUBLISHED" });
    input.coveredEventIds.add("guide");
    expect(await runPrivateEditorialDay(input, options)).toMatchObject({ skips: ["ALREADY_COVERED"] });
    expect(options.model.doGenerateCalls).toHaveLength(0);
  });

  it("14일을 한 번에 돌려도 실제 호출 한도는 초기화하지 않는다", async () => {
    const { input, options } = privateRun();
    options.budget.maxModelCalls = 3;
    const report = await replayEditorialFortnight({
      through: "2026-08-25", history: input, options,
      read: async () => ({ discovered: 2, materials: pair() }),
    });
    expect(report.days.at(-1)).toMatchObject({ reason: "BUDGET_EXCEEDED", modelCalls: 0 });
    expect(report.coverageMet).toBe(false);
    expect(options.model.doGenerateCalls).toHaveLength(3);
  });

  it("연속된 14일만 판정하고 7일 창 8개 모두 확인한다", () => {
    const days = replayDates("2026-08-25").map((date, i) => ({
      runDate: date, status: i % 7 ? "withheld" as const : "validated" as const,
      reason: i % 7 ? "NO_ELIGIBLE_TOPIC" : null, modelCalls: i % 7 ? 0 : 3,
      missedDeadline: false, unpriced: false,
      eventId: i % 7 ? undefined : "event-" + i,
      approvedInputsOnly: true, published: false,
    }));
    expect(checkRollingCoverage(days)).toEqual({
      coverageMet: true, validatedPerSevenDays: Array(8).fill(1),
    });
    for (const update of [
      { eventId: undefined }, { eventId: days[0].eventId }, { approvedInputsOnly: false },
      { published: true }, { modelCalls: 0 }, { modelCalls: 5 }, { reason: "UNKNOWN_ERROR" },
    ]) {
      const changed = days.map((day, i) => i === 7 ? { ...day, ...update } : day);
      expect(checkRollingCoverage(changed).coverageMet).toBe(false);
    }
    expect(checkRollingCoverage(days.map((day) => ({ ...day, approvedInputsOnly: undefined }))).coverageMet)
      .toBe(false);
    days[2].runDate = days[1].runDate;
    expect(checkRollingCoverage(days).coverageMet).toBe(false);
  });

  it("새 사실 버전은 구분하고 같은 사건에 대한 중복 공백은 무시한다", () => {
    const key = { actor: "주관 기관", subject: "학습 도구", announcement: "정책 발표", factVersion: "v1" };
    expect(editorialEventId(key)).toEqual(editorialEventId({ ...key, actor: "주관    기관" }));
    expect(editorialEventId(key)).not.toEqual(editorialEventId({ ...key, factVersion: "v2" }));
  });

  it("마감 때 여섯 번째로 들어온 84점이 71~80점보다 앞선다", () => {
    const groups = [71, 73, 77, 78, 80, 84].map((score, i) => {
      const items = pair().map((ref, j) => ({ ...extra(ref, "item-" + i + "-" + j), eventId: "e-" + i }));
      const candidate = proposal(items);
      candidate.scores.perspective = score - 60;
      return { items, candidate };
    });
    const input = scenario(groups.flatMap((group) => group.items));
    input.rankedProposals = groups.map((group) => group.candidate);
    expect(previewEditorialSelection(input, approvals(input.materials))).toMatchObject({
      status: "ready", eventId: "e-5", total: 84,
    });
  });

  it("이월된 다섯 편과 새 여섯 번째 제안을 합쳐 최고점 한 편만 작성한다", async () => {
    const groups = Array.from({ length: 5 }, (_, i) => pair().map((ref, j) => ({
      ...extra(ref, "old-" + i + "-" + j), eventId: "old-" + i,
    })));
    const past = groups.flat();
    const first = privateRun(past);
    first.input.latestPublicationDateKst = "2026-08-06";
    first.options.model = new MockLanguageModelV4({ doGenerate: response({
      proposals: groups.map((items, i) => {
        const proposed = proposal(items);
        proposed.scores.perspective = 11 + i;
        return proposed;
      }), declined: [],
    }) });
    const held = await runPrivateEditorialDay(first.input, first.options);
    expect(held.carried).toHaveLength(5);
    vi.setSystemTime(new Date("2026-08-13T00:00:00Z"));
    const today = pair();
    const nextProposal = proposal(today);
    nextProposal.scores.perspective = 24;
    const next = privateRun([...past, ...today], nextProposal);
    const result = await runPrivateEditorialDay({
      ...next.input, runDate: "2026-08-13", latestPublicationDateKst: "2026-08-06", carried: held.carried,
    }, next.options);
    expect(result).toMatchObject({ status: "validated", eventId: "guide", total: 84 });
    expect(result.compared).toHaveLength(6);
    expect(next.options.model.doGenerateCalls).toHaveLength(3);
  });

  it("초안 예약량이 부족하면 긴 배경 자료부터 빼고 사건 원문은 그대로 쓴다", async () => {
    const items = pair();
    const background = extra(items[1], "heavy");
    background.evidence.sourceRole = "supporting";
    background.document!.contentText = background.document!.contentText.padEnd(17_900, "나");
    background.document!.contentHash = sha(background.document!.contentText);
    const { input, options } = privateRun([...items, background], proposal(items));
    const result = await runPrivateEditorialDay(input, options);
    if (result.status !== "validated") throw new Error(result.reason);
    expect(result.sources).toHaveLength(2);
    expect(JSON.stringify(options.model.doGenerateCalls[1].prompt)).not.toContain("ev-heavy");
  });

  it("최근 독립 연구는 사건 근거, 지난달 연구는 배경으로만 최대 세 건 사용한다", () => {
    const items = pair();
    items[1].origin = "original_research";
    items[1].evidence.sourceType = "research";
    for (let i = 0; i < 5; i++) {
      const context = extra(items[1], "study-" + i);
      context.evidence.sourceRole = "supporting";
      context.evidence.publishedAt = context.document!.publishedAt =
        (i === 0 ? "2025-08-11" : "2026-07-10") + "T11:00:00+09:00";
      items.push(context);
    }
    const result = previewEditorialSelection(scenario(items), approvals(items));
    if (result.status !== "ready") throw new Error(result.skips.join());
    expect(result.evidenceItems.map((item) => item.evidenceId)).toEqual([
      "evidence-2", "evidence-1", "ev-study-1", "ev-study-2", "ev-study-3",
    ]);
    items.splice(1, 1);
    expect(previewEditorialSelection(scenario(items), approvals(items)).status).toBe("withheld");
  });
});
