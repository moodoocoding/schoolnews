import { describe, expect, it } from "vitest";
import { graphemeLength, type GeneratedPost } from "../../src/contracts";
import {
  inspectWeeklyWriting, WEEKLY_EDIT_INSTRUCTIONS, WEEKLY_FACT_INSTRUCTIONS, WEEKLY_WRITING_INSTRUCTIONS,
} from "../../src/pipeline/quality/weekly-writing";

// Synthetic lengths isolate the writing checks from source and claim validation.
function sample(length = 450): GeneratedPost {
  const sentences = Array.from({ length: 9 }, (_, i) => {
    const size = Math.floor(length / 9) + Number(i < length % 9);
    const text = (i === 8 ? "교사의 선택" : String(i)).padEnd(size - 1, "가") + ".";
    return { sentenceId: "s" + i, text, claimIds: ["c"] };
  });
  return {
    title: "검토용 제목",
    oneLineSummary: { sentenceId: "summary", text: "요약입니다.", claimIds: ["c"] },
    body: [0, 3, 6].map((i) => ({ sentences: sentences.slice(i, i + 3) })),
    questions: ["누가 어떤 기준으로 결정할까요?"],
    claims: [{
      claimId: "c", text: "검사 대상", kind: "context", importance: "key", displayCitation: true,
      evidenceRefs: [{ evidenceId: "e", support: "context" }],
    }],
    usedEvidenceIds: ["e"],
  };
}

describe("주간 비공개 원고의 문장 점검", () => {
  it.each([400, 450, 550, 650])("본문 %i자는 권장 범위와 별개로 허용한다", (length) => {
    const post = sample(length);
    post.oneLineSummary.text = "나".repeat(99) + ".";
    post.questions = ["첫 번째 선택이 달라지는 조건은 무엇일까요?", "다른 길도 있을까요?"];
    expect(inspectWeeklyWriting(post)).toEqual({
      passed: true, reasons: [], bodyLength: length, sentences: 9,
      meanLength: length / 9, longest: Math.ceil(length / 9),
    });
  });

  it.each([399, 651])("본문 %i자는 제목과 질문의 길이와 무관하게 보류한다", (length) => {
    expect(inspectWeeklyWriting(sample(length)).reasons.join()).toContain("400~650");
  });

  it("문장 안 소수점, 인용부호와 조합 글자를 보존하고 한 항목 속 두 문장을 센다", () => {
    const post = sample();
    const first = "조건이 ‘3.14 이상’으로 바뀌었습니다.";
    const second = "가와 나 중 누가 고를까요?";
    post.body[0].sentences[0].text = first + " " + second;
    const chars = graphemeLength(first) + graphemeLength(second);
    expect(inspectWeeklyWriting(post)).toMatchObject({
      passed: true, bodyLength: 400 + chars + 1, sentences: 10,
      meanLength: (400 + chars) / 10, longest: 50,
    });
  });

  it("정확히 세 문단이어야 하며 한 문장뿐인 문단은 나눈다", () => {
    const post = sample();
    post.body[1].sentences.push(...post.body[0].sentences.splice(1));
    expect(inspectWeeklyWriting(post).reasons.join()).toContain("두 문장");
    post.body.shift();
    expect(inspectWeeklyWriting(post).reasons.join()).toContain("세 문단");
    post.body = [];
    expect(inspectWeeklyWriting(post)).toMatchObject({ passed: false, meanLength: 0, longest: 0 });
  });

  it("평균이 짧아도 지나치게 긴 한 문장은 따로 검출한다", () => {
    const post = sample();
    post.body[1].sentences[1].text = "긴".repeat(120) + ".";
    expect(inspectWeeklyWriting(post)).toMatchObject({ passed: false, longest: 121, bodyLength: 521 });
  });

  it("중복 문장 및 반복되는 긴 도입은 원고를 사유에 복사하지 않는다", () => {
    const post = sample();
    const fragment = "다른 선택을 생각해 볼 수 있는 까닭은";
    post.body.forEach((p) => { p.sentences[0].text = fragment + p.sentences[0].text; });
    const reason = inspectWeeklyWriting(post).reasons.join();
    expect(reason).toContain("반복");
    expect(reason).not.toContain(fragment);
    const repeated = sample();
    repeated.body[0].sentences[1].text = repeated.body[0].sentences[0].text;
    expect(inspectWeeklyWriting(repeated).passed).toBe(false);
  });

  it.each(["효과가 무조건 나타나고 문제가 해결됩니다.", "반드시 성과가 좋아집니다."])(
    "효과를 단정할 때 기존 검사를 대체하지 않고 별도 사유만 반환한다: %s", (claim) => {
      const post = sample();
      post.body[1].sentences[0].text = claim;
      expect(inspectWeeklyWriting(post).reasons.join()).toContain("단정");
    },
  );

  it("단정에 대한 유보나 부정은 과장으로 보지 않는다", () => {
    const post = sample();
    post.body[1].sentences[0].text = "효과가 반드시 좋아진다고 단정할 수는 없습니다.";
    expect(inspectWeeklyWriting(post).passed).toBe(true);
  });

  it.each(["이것이 정답 아닌가요?", "모두 그렇게 해야 하지 않을까요?", "바꾸는 게 맞지 않나요?"])(
    "특정 답을 유도하는 문장을 보류한다: %s", (question) => {
      const post = sample();
      post.questions = [question];
      expect(inspectWeeklyWriting(post).reasons.join()).toContain("유도");
    },
  );

  it("교육적 선택을 맺음말이나 질문에서 찾아야 한다", () => {
    const post = sample();
    post.body[2].sentences[2].text = "마지막".padEnd(49, "다") + ".";
    expect(inspectWeeklyWriting(post).reasons.join()).toContain("교육적 선택");
    post.questions = ["학생이 선택할 수 있는 범위는 어디까지일까요?"];
    expect(inspectWeeklyWriting(post).passed).toBe(true);
    post.questions = [];
    expect(inspectWeeklyWriting(post).passed).toBe(false);
  });

  it("당시 관점을 지키고 편집 검토와 원문 대조를 분리한다", () => {
    for (const text of [WEEKLY_WRITING_INSTRUCTIONS, WEEKLY_EDIT_INSTRUCTIONS, WEEKLY_FACT_INSTRUCTIONS]) {
      expect(text).toContain("마지막 날");
      expect(text).toContain("정정");
    }
    expect(WEEKLY_WRITING_INSTRUCTIONS).toContain("450~550자");
    expect(WEEKLY_EDIT_INSTRUCTIONS).toContain("가독성");
    expect(WEEKLY_FACT_INSTRUCTIONS).toContain("근거 ID");
    expect(WEEKLY_FACT_INSTRUCTIONS).toContain("인과");
  });
});
