import { createHash } from "node:crypto";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";

import type { EditorialBrief } from "../../src/contracts/editorial";
import {
  AiSdkGeneratedPostProvider,
  createGenerationRequestFingerprint,
  DeterministicFakeGeneratedPostProvider,
  type GeneratedPostGenerationRequest,
} from "../../src/pipeline/generation";
import {
  buildGeneratedPostPrompt,
  GENERATED_POST_PROMPT_VERSION,
  GENERATED_POST_SYSTEM_PROMPT,
} from "../../src/prompts";
import {
  validArticleDocuments,
  validEvidenceItems,
  validGeneratedPost,
} from "../fixtures/content/quality";

const metadata = { providerId: "test-provider", modelId: "test-model" };
const brief: EditorialBrief = {
  newFact: "학생의 발달 단계에 맞춘 AI 활용 안내가 나왔다.",
  benefit: "필요한 정보를 빨리 찾을 수 있다.",
  tradeoff: "학생이 직접 비교해 볼 기회가 줄 수 있다.",
  question: "답을 찾는 시간이 줄면 아이의 판단은 어떻게 달라질까요?",
};

function request(events = 2, supporting = 0) {
  const evidenceItems = validEvidenceItems().slice(0, events);
  const articleDocuments = validArticleDocuments().slice(0, events);
  for (let i = evidenceItems.length; i < events + supporting; i++) {
    const ids = { evidenceId: "e-" + i, articleId: "a-" + i, sourceId: "s-" + i };
    const passage = "별도 자료 " + i;
    const hash = createHash("sha256").update(passage).digest("hex");
    evidenceItems.push({
      ...validEvidenceItems()[1], ...ids, passage, passageHash: hash,
      sourceRole: i < events ? "independent" : "supporting",
      provenanceGroupKey: "origin-" + i, publisherGroupId: "group-" + i,
      url: "https://example.com/" + i,
    });
    articleDocuments.push({
      ...validArticleDocuments()[1], ...ids, documentId: "doc-" + i,
      contentText: passage, contentHash: hash,
    });
  }
  return {
    attemptNumber: 1 as const, purpose: "draft" as const,
    evidenceItems, articleDocuments, editorialBrief: { ...brief },
    timeoutMs: 1_000, maxOutputTokens: 1_200,
  };
}

async function expectBlocked(input: GeneratedPostGenerationRequest) {
  const model = new MockLanguageModelV4();
  const sdk = new AiSdkGeneratedPostProvider({ model, metadata });
  const fake = new DeterministicFakeGeneratedPostProvider({ metadata, post: validGeneratedPost() });
  for (const provider of [sdk, fake]) {
    await expect(provider.generate(input)).rejects.toMatchObject({ code: "INVALID_GENERATION_INPUT" });
  }
  expect(model.doGenerateCalls).toHaveLength(0);
  expect(fake.calls).toHaveLength(0);
}

describe("편집 후보의 생성 입력", () => {
  it("초안과 수정 모두 별도 발표의 귀속·수치·주장 연결 규칙과 원문별 근거를 함께 전달한다", async () => {
    const model = new MockLanguageModelV4({
      doGenerate: {
        content: [{ type: "text", text: JSON.stringify(validGeneratedPost()) }],
        finishReason: { unified: "stop", raw: "stop" },
        usage: {
          inputTokens: { total: 80, noCache: 80, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 40, text: 40, reasoning: 0 },
        },
        warnings: [],
      },
    });
    const sdk = new AiSdkGeneratedPostProvider({ model, metadata });
    const draft = request();
    const revision = {
      ...draft, purpose: "revision" as const, attemptNumber: 2 as const,
      revisionReasons: ["각 발표의 출처를 구분하세요."],
    };
    for (const input of [draft, revision]) {
      const { audit } = await sdk.generate(input);
      expect(audit.promptVersion).toBe("generated-post-v11-education-link");
      const messages = model.doGenerateCalls.at(-1)!.prompt;
      const rules = messages.find((m) => m.role === "system")?.content;
      expect(rules).toContain("같은 행사");
      expect(rules).toContain("조사 수치");
      expect(rules).toContain("시행");
      expect(rules).toContain("passageAnchor");
      expect(rules).toContain("evidenceRefs");
      expect(rules).toContain("독립된 두 사건 원문은 본문의 사실·맥락에 각각 직접 연결");
      expect(rules).toContain("교사나 학생의 어떤 선택");
      expect(rules).toContain("기술을 빼도 같은 결론");
      const data = messages.find((m) => m.role === "user")?.content;
      expect(data).toMatchObject([{ type: "text", text: buildGeneratedPostPrompt(input) }]);
    }
  });

  it.each([1, 2])("검색 요약이 %i건 섞이면 전체 요청을 거절한다", async (count) => {
    const input = request();
    for (const doc of input.articleDocuments.slice(0, count)) doc.documentKind = "licensed_api_summary";
    expect(() => buildGeneratedPostPrompt(input)).toThrow("허용 원문");
    await expectBlocked(input);
  });

  it("사건 근거 4건에 배경 3건까지 구분해 넣고 원문 밖의 사실을 금지한다", () => {
    const prompt = buildGeneratedPostPrompt(request(4, 3));
    expect(prompt.match(/"sourceRole":"supporting"/g)).toHaveLength(3);
    expect(prompt.match(/"documentKind":"reviewed_full_text"/g)).toHaveLength(7);
    expect(GENERATED_POST_SYSTEM_PROMPT).toContain("배경 자료");
    expect(GENERATED_POST_SYSTEM_PROMPT).not.toContain("licensed_api_summary");
    expect(prompt).not.toContain("API 요약");
  });

  it("사건 원문을 다른 ID로 배경 자료에 중복해도 거절한다", async () => {
    const input = request(2, 1);
    const [original, , duplicate] = input.articleDocuments;
    duplicate.contentText = original.contentText;
    duplicate.contentHash = original.contentHash;
    await expectBlocked(input);
  });

  it.each([[5, 0], [2, 4], [1, 3]])(
    "사건 근거 %i건과 배경 자료 %i건으로는 편집 원고를 만들지 않는다",
    async (events, supporting) => {
      const input = request(events, supporting);
      expect(() => buildGeneratedPostPrompt(input)).toThrow();
      await expectBlocked(input);
    },
  );

  it.each([
    "가상초등학교 4학년 홍길동 어린이",
    "가상중학교 1학년 홍길동 학생",
    "가상중학교 １학년 홍길동 학생".normalize("NFD"),
    "가상고등학교 2학년 3반 홍길동 군",
    "홍길동(14·가상중)",
    "홍길동(가상고 2학년)",
  ])("학교급·학년과 학생 이름이 결합된 제목을 거절한다: %s", async (identity) => {
    const input = request();
    input.evidenceItems[0].title = input.articleDocuments[0].title = identity;
    expect(() => buildGeneratedPostPrompt(input)).toThrow("식별 가능 정보");
    await expectBlocked(input);
  });

  it("학교급·학년만 있고 이름이 없는 자료는 차단하지 않는다", () => {
    const input = request();
    input.evidenceItems[0].title = input.articleDocuments[0].title =
      "중학교 1학년 학생들이 참여한 수업(검토중)";
    expect(() => buildGeneratedPostPrompt(input)).not.toThrow();
  });

  it("본문, 편집 방향, 수정 사유에도 동일한 개인정보 검사를 한다", async () => {
    const identity = "가상중학교 1학년 홍길동 학생";
    const input = request();
    input.articleDocuments[0].contentText = identity;
    input.articleDocuments[0].contentHash = createHash("sha256").update(identity).digest("hex");
    await expectBlocked(input);
    for (const key of Object.keys(brief)) {
      await expectBlocked({ ...request(), editorialBrief: { ...brief, [key]: identity } });
    }
    await expectBlocked({
      ...request(), purpose: "revision", attemptNumber: 2, revisionReasons: [identity],
    });
  });

  it("편집 방향의 길이와 원문·제안·수정 사유를 합친 토큰 상한을 검사한다", async () => {
    await expectBlocked({ ...request(), editorialBrief: { ...brief, question: "가".repeat(81) } });
    const input = request();
    for (const [index, doc] of input.articleDocuments.entries()) {
      doc.contentText = String(index).repeat(16_000);
      doc.contentHash = createHash("sha256").update(doc.contentText).digest("hex");
    }
    const revision = {
      ...input, purpose: "revision" as const, attemptNumber: 2 as const,
      revisionReasons: Array<string>(10).fill("가".repeat(500)),
    };
    expect(() => buildGeneratedPostPrompt(revision)).toThrow("토큰");
    await expectBlocked(revision);
  });

  it("초안과 수정에 편집 방향을 별도 JSON으로 전달하며 연락처를 제거한다", async () => {
    const fake = new DeterministicFakeGeneratedPostProvider({ metadata, post: validGeneratedPost() });
    const draft = request();
    const revision = {
      ...draft, purpose: "revision" as const, attemptNumber: 2 as const,
      revisionReasons: ["문장을 짧게 줄이세요. 연락처: contact@example.com"],
    };
    for (const input of [draft, revision]) {
      const { audit } = await fake.generate(input);
      expect(audit.promptVersion).toBe(GENERATED_POST_PROMPT_VERSION);
      const recorded = fake.calls.at(-1)!;
      expect(recorded.editorialBrief).toEqual(brief);
      const prompt = buildGeneratedPostPrompt(recorded);
      expect(prompt).toContain("EDITORIAL_BRIEF_BEGIN\n" + JSON.stringify(brief) + "\nEDITORIAL_BRIEF_END");
      expect(prompt).not.toContain("contact@example.com");
    }
    const withContact = { ...brief, tradeoff: "사용자에게 문의: contact@example.com" };
    expect(buildGeneratedPostPrompt({ ...draft, editorialBrief: withContact })).not.toContain("contact@example.com");
  });

  it("같은 사건이라도 질문이 달라지면 프롬프트와 호출 지문이 모두 달라진다", () => {
    const a = request();
    const b = { ...a, editorialBrief: { ...brief, question: "어느 순간에 아이가 출처를 확인할까요?" } };
    const fingerprint = (input: GeneratedPostGenerationRequest) =>
      createGenerationRequestFingerprint({
        runId: "run-1", routeAttempt: 1, scoreOutputReference: "score-1", metadata,
        promptVersion: GENERATED_POST_PROMPT_VERSION, request: input,
      });
    expect(buildGeneratedPostPrompt(a)).not.toBe(buildGeneratedPostPrompt(b));
    expect(fingerprint(a)).not.toBe(fingerprint(b));
  });

  it("편집 방향과 수정 사유에서 연락처의 일부만 남기지 않는다", () => {
    const prompt = buildGeneratedPostPrompt({
      ...request(), purpose: "revision",
      editorialBrief: { ...brief, tradeoff: "연락: con\u200dtact@example.com" },
      revisionReasons: ["문의처: ＋８２ １０ １２\u200b３４ ５６７８"],
    });
    expect(prompt.includes('"tradeoff":"연락: [이메일 제거]"')).toBe(true);
    expect(prompt.includes('"revisionReasons":["문의처: [전화번호 제거]"]')).toBe(true);
  });
});
