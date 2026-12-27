import { describe, expect, it } from "vitest";

import type { GeneratedPost } from "../../src/contracts";
import { validateGeneratedPost } from "../../src/pipeline/quality";
import {
  authoritativeSingleSourcePost,
  validEvidenceItems,
  validGeneratedPost,
} from "../fixtures/content/quality";

describe("생성 게시물 1차 품질 게이트", () => {
  it("공식 1차 자료와 독립 보도로 근거화된 게시물을 통과시킨다", () => {
    const result = validateGeneratedPost({
      post: validGeneratedPost(),
      evidenceItems: validEvidenceItems(),
      evidencePolicy: "primary_plus_independent",
    });

    expect(result.passed).toBe(true);
    expect(result.blockingReasons).toEqual([]);
  });

  it.each<[string, string, (post: GeneratedPost, value: string) => void]>([
    ["제목", "문의 test@example.org", (post, value) => { post.title = value; }],
    ["제목", "가상중학교 1학년 홍길동 학생", (post, value) => { post.title = value; }],
    ["제목", "문의 010-1234-5678", (post, value) => { post.title = value; }],
    ["요약", "문의 02 123 4567", (post, value) => { post.oneLineSummary.text = value; }],
    ["본문", "가상고등학교 2학년 홍길동 군", (post, value) => {
      post.body[2].sentences[1].text += " " + value;
    }],
    ["질문", "test＠example.org로 문의할까요?", (post, value) => { post.questions.push(value); }],
    ["주장", "문의 +82-10-1234-5678", (post, value) => { post.claims[3].text = value; }],
  ])("%s에 식별 정보가 있으면 원문을 검사 결과에 남기지 않고 차단한다 (%#)", (_, value, set) => {
    const post = validGeneratedPost();
    set(post, value);
    const result = validateGeneratedPost({
      post, evidenceItems: validEvidenceItems(), evidencePolicy: "primary_plus_independent",
    });
    expect(result.passed).toBe(false);
    expect(result.blockingReasons).toContain("FORMAT_INVALID");
    expect(result.checks).toContainEqual(expect.objectContaining({
      type: "public_post_privacy", passed: false,
    }));
    expect(JSON.stringify(result)).not.toContain(value);
  });

  it("공개 문장의 정상 일시, 내부 식별자와 출처 메타데이터는 원고 내 연락처로 보지 않는다", () => {
    const post = validGeneratedPost();
    post.title = "2026-12-13 오전 9시 AI 교육 소식";
    post.oneLineSummary.text = "2026-01-01T09:00:00+09:00에 안내가 나왔습니다.";
    post.body[0].sentences[0].sentenceId = "sentence-01012345678";
    const evidenceItems = validEvidenceItems();
    evidenceItems[0].title = "공지 문의처 test@example.org";
    const result = validateGeneratedPost({
      post, evidenceItems, evidencePolicy: "primary_plus_independent",
    });
    expect(result.passed).toBe(true);
  });

  it("스키마 오류를 FORMAT_INVALID로 차단한다", () => {
    const post = validGeneratedPost();
    post.body = post.body.slice(0, 2);

    const result = validateGeneratedPost({
      post,
      evidenceItems: validEvidenceItems(),
      evidencePolicy: "primary_plus_independent",
    });

    expect(result.passed).toBe(false);
    expect(result.blockingReasons).toContain("FORMAT_INVALID");
    expect(result.blockingReasons).not.toContain("CONTENT_TOO_LONG");
  });

  it("허용 길이를 넘는 콘텐츠를 CONTENT_TOO_LONG으로 차단한다", () => {
    const post = validGeneratedPost();
    post.body[0].sentences[0].text = "가".repeat(261);

    const result = validateGeneratedPost({
      post,
      evidenceItems: validEvidenceItems(),
      evidencePolicy: "primary_plus_independent",
    });

    expect(result.passed).toBe(false);
    expect(result.blockingReasons).toContain("CONTENT_TOO_LONG");
  });

  it("제목·요약·질문을 제외한 body가 400자 미만이면 차단한다", () => {
    const post = validGeneratedPost();
    post.body.forEach((paragraph, index) => {
      paragraph.sentences = [
        {
          sentenceId: `short-sentence-${index + 1}`,
          text: "핵심 내용을 확인합니다.",
          claimIds: [`claim-${index + 1}`],
        },
      ];
    });

    const result = validateGeneratedPost({
      post,
      evidenceItems: validEvidenceItems(),
      evidencePolicy: "primary_plus_independent",
    });

    expect(result.passed).toBe(false);
    expect(result.blockingReasons).toContain("CONTENT_TOO_SHORT");
    expect(result.blockingReasons).not.toContain("CONTENT_TOO_LONG");
  });

  it("순수 body가 400자이면 통과하고 650자를 넘으면 차단한다", () => {
    const minimum = validGeneratedPost();
    minimum.body = [
      {
        sentences: [
          {
            sentenceId: "minimum-1",
            text: "가".repeat(134),
            claimIds: ["claim-1"],
          },
        ],
      },
      {
        sentences: [
          {
            sentenceId: "minimum-2",
            text: "나".repeat(133),
            claimIds: ["claim-2"],
          },
        ],
      },
      {
        sentences: [
          {
            sentenceId: "minimum-3",
            text: "다".repeat(133),
            claimIds: ["claim-3"],
          },
        ],
      },
    ];
    const minimumResult = validateGeneratedPost({
      post: minimum,
      evidenceItems: validEvidenceItems(),
      evidencePolicy: "primary_plus_independent",
    });

    const oversized = structuredClone(minimum);
    oversized.body[0].sentences = [
      {
        sentenceId: "oversized-1a",
        text: "가".repeat(220),
        claimIds: ["claim-1"],
      },
      {
        sentenceId: "oversized-1b",
        text: "라".repeat(220),
        claimIds: ["claim-1"],
      },
      {
        sentenceId: "oversized-1c",
        text: "마".repeat(220),
        claimIds: ["claim-1"],
      },
    ];
    const oversizedResult = validateGeneratedPost({
      post: oversized,
      evidenceItems: validEvidenceItems(),
      evidencePolicy: "primary_plus_independent",
    });

    expect(minimumResult.passed).toBe(true);
    expect(oversizedResult.passed).toBe(false);
    expect(oversizedResult.blockingReasons).toContain("CONTENT_TOO_LONG");
  });

  it("존재하지 않는 evidence ID를 MISSING_EVIDENCE로 차단한다", () => {
    const post = validGeneratedPost();
    post.claims[1].evidenceRefs = [
      { evidenceId: "evidence-missing", support: "direct" },
    ];
    post.usedEvidenceIds = ["evidence-1", "evidence-2", "evidence-missing"];

    const result = validateGeneratedPost({
      post,
      evidenceItems: validEvidenceItems(),
      evidencePolicy: "primary_plus_independent",
    });

    expect(result.passed).toBe(false);
    expect(result.blockingReasons).toContain("MISSING_EVIDENCE");
  });

  it("독립적인 출처가 부족하면 차단한다", () => {
    const evidenceItems = validEvidenceItems();
    evidenceItems[1].publisherGroupId = evidenceItems[0].publisherGroupId;
    evidenceItems[1].provenanceGroupKey = evidenceItems[0].provenanceGroupKey;

    const result = validateGeneratedPost({
      post: validGeneratedPost(),
      evidenceItems,
      evidencePolicy: "primary_plus_independent",
    });

    expect(result.passed).toBe(false);
    expect(result.blockingReasons).toContain("INSUFFICIENT_INDEPENDENT_SOURCES");
  });

  it.each(["주장 분류", "근거 역할"] as const)("첫 문단에 사건을 직접 확인하는 사실 주장이 필요하다: %s", (field) => {
    const post = validGeneratedPost();
    if (field === "주장 분류") post.claims[1].kind = "context";
    else post.claims[1].evidenceRefs[0].support = "context";
    const result = validateGeneratedPost({
      post, evidenceItems: validEvidenceItems(), evidencePolicy: "primary_plus_independent",
    });
    expect(result.blockingReasons).toContain("UNSUPPORTED_CLAIM");
    expect(result.checks.find((check) => check.type === "evidence_links")?.reasons.join())
      .toContain("첫 문단");
  });

  it.each(["primary_plus_independent", "two_independent_sources"] as const)(
    "두 번째 출처가 요약과 해석에만 직접 연결되면 독립 근거가 아니다: %s",
    (evidencePolicy) => {
      const post = validGeneratedPost();
      const evidenceItems = validEvidenceItems();
      if (evidencePolicy === "two_independent_sources") evidenceItems[0].sourceRole = "independent";
      post.claims[0].evidenceRefs[1].support = "direct";
      post.claims[2].evidenceRefs[0].support = "context";
      post.claims[3].evidenceRefs[0].support = "direct";
      const validate = () => validateGeneratedPost({ post, evidenceItems, evidencePolicy });
      expect(validate().blockingReasons).toEqual(["INSUFFICIENT_INDEPENDENT_SOURCES"]);
      post.claims[2].evidenceRefs[0].support = "direct";
      expect(validate().passed).toBe(true);
    },
  );

  it("독립 출처 두 건 정책에서 별도의 배경 자료는 사건 근거가 아니다", () => {
    const evidenceItems = validEvidenceItems();
    const input = {
      post: validGeneratedPost(), evidenceItems, evidencePolicy: "two_independent_sources" as const,
    };
    evidenceItems[0].sourceRole = "independent";
    expect(validateGeneratedPost(input).passed).toBe(true);
    evidenceItems[0].sourceRole = "supporting";
    expect(validateGeneratedPost(input).blockingReasons).toContain("INSUFFICIENT_INDEPENDENT_SOURCES");
  });

  it("기술과 교육을 언급해도 정답을 유도하거나 수업 지시로 끝내면 보류한다", () => {
    const post = validGeneratedPost();
    const validate = () => validateGeneratedPost({
      post, evidenceItems: validEvidenceItems(), evidencePolicy: "primary_plus_independent",
    });
    post.questions = ["학생은 AI의 정답을 따라야 하지 않을까요？"];
    expect(validate().checks.find((item) => item.type === "open_question")?.passed).toBe(false);
    post.questions = ["자동 판정의 기준은 누가 정하고, 언제 바꿀 수 있을까요?"];
    expect(validate().passed).toBe(true);
    post.body[2].sentences[1].text += " 다음 수업에서 이 도구를 반드시 활용해 보세요.";
    expect(validate().blockingReasons).toEqual(["FORMAT_INVALID"]);
  });

  it.each(["publisherGroupId", "provenanceGroupKey", "sourceId", "articleId", "url"] as const)(
    "동일한 %s를 배경 자료로 보충해도 독립 출처 두 건이 되지 않는다",
    (key) => {
      const evidenceItems = validEvidenceItems();
      evidenceItems[0].sourceRole = "independent";
      evidenceItems[1][key] = evidenceItems[0][key];
      evidenceItems.push({
        ...evidenceItems[1], sourceRole: "supporting", evidenceId: "background",
        publisherGroupId: "other-publisher", provenanceGroupKey: "other-origin",
      });
      const post = validGeneratedPost();
      post.claims[3].evidenceRefs.push({ evidenceId: "background", support: "context" });
      post.usedEvidenceIds.push("background");
      expect(validateGeneratedPost({
        post, evidenceItems, evidencePolicy: "two_independent_sources",
      }).blockingReasons).toContain("INSUFFICIENT_INDEPENDENT_SOURCES");
    },
  );

  it("독립된 사건 근거가 충분해도 배경 자료는 맥락으로만 쓴다", () => {
    const evidenceItems = validEvidenceItems();
    evidenceItems.push({ ...evidenceItems[1], evidenceId: "background", sourceRole: "supporting" });
    const post = validGeneratedPost();
    post.claims[3].evidenceRefs = [{ evidenceId: "background", support: "context" }];
    post.usedEvidenceIds.push("background");
    const input = { post, evidenceItems, evidencePolicy: "primary_plus_independent" as const };
    expect(validateGeneratedPost(input).passed).toBe(true);
    post.claims[1].evidenceRefs = [{ evidenceId: "background", support: "direct" }];
    expect(validateGeneratedPost(input).blockingReasons).toContain("UNSUPPORTED_CLAIM");
    post.claims[1].evidenceRefs[0].support = "context";
    expect(validateGeneratedPost(input).blockingReasons).toContain("UNSUPPORTED_CLAIM");
  });

  it("단일 출처 예외을 기본적으로 허용하지 않는다", () => {
    const result = validateGeneratedPost({
      post: authoritativeSingleSourcePost(),
      evidenceItems: [validEvidenceItems()[0]],
      evidencePolicy: "authoritative_single_source",
    });

    expect(result.passed).toBe(false);
    expect(result.blockingReasons).toContain("INSUFFICIENT_INDEPENDENT_SOURCES");
  });

  it("권한 있는 1차 자료임이 확인된 단일 출처만 예외로 통과시킨다", () => {
    const result = validateGeneratedPost({
      post: authoritativeSingleSourcePost(),
      evidenceItems: [validEvidenceItems()[0]],
      evidencePolicy: "authoritative_single_source",
      allowAuthoritativeSingleSource: true,
    });

    expect(result.passed).toBe(true);
  });

  it("승인된 단일 출처로도 해석 주장은 허용하지 않는다", () => {
    const post = authoritativeSingleSourcePost();
    post.claims[3].kind = "interpretation";

    const result = validateGeneratedPost({
      post,
      evidenceItems: [validEvidenceItems()[0]],
      evidencePolicy: "authoritative_single_source",
      allowAuthoritativeSingleSource: true,
    });

    expect(result.passed).toBe(false);
    expect(result.blockingReasons).toContain("INSUFFICIENT_INDEPENDENT_SOURCES");
  });

  it("구버전의 단일 출처 예외도 같은 기관의 배경 자료에 직접 사실 권한을 주지 않는다", () => {
    const source = validEvidenceItems()[0];
    const post = authoritativeSingleSourcePost();
    post.usedEvidenceIds.push("background");
    post.claims[0].evidenceRefs.push({ evidenceId: "background", support: "direct" });
    const result = validateGeneratedPost({
      post,
      evidenceItems: [source, { ...source, evidenceId: "background", sourceRole: "supporting" }],
      evidencePolicy: "authoritative_single_source",
      allowAuthoritativeSingleSource: true,
    });
    expect(result.blockingReasons).toContain("INSUFFICIENT_INDEPENDENT_SOURCES");
  });

  it("usedEvidenceIds가 주장의 근거와 다르면 차단한다", () => {
    const post = validGeneratedPost();
    post.usedEvidenceIds = ["evidence-1"];

    const result = validateGeneratedPost({
      post,
      evidenceItems: validEvidenceItems(),
      evidencePolicy: "primary_plus_independent",
    });

    expect(result.passed).toBe(false);
    expect(result.blockingReasons).toContain("FORMAT_INVALID");
  });

  it("usedEvidenceIds의 중복을 형식 오류로 차단한다", () => {
    const post = validGeneratedPost();
    post.usedEvidenceIds = ["evidence-1", "evidence-2", "evidence-2"];

    const result = validateGeneratedPost({
      post,
      evidenceItems: validEvidenceItems(),
      evidencePolicy: "primary_plus_independent",
    });

    expect(result.passed).toBe(false);
    expect(result.blockingReasons).toContain("FORMAT_INVALID");
  });

  it("근거 연결이 없는 사실 주장을 차단한다", () => {
    const post = validGeneratedPost();
    post.claims[1].evidenceRefs = [];

    const result = validateGeneratedPost({
      post,
      evidenceItems: validEvidenceItems(),
      evidencePolicy: "primary_plus_independent",
    });

    expect(result.passed).toBe(false);
    expect(result.blockingReasons).toContain("UNSUPPORTED_CLAIM");
  });

  it("공개 문장에 쓰인 해석 주장도 하나 이상의 근거 연결을 요구한다", () => {
    const post = validGeneratedPost();
    post.claims[1].kind = "interpretation";
    post.claims[1].evidenceRefs = [];

    const result = validateGeneratedPost({
      post,
      evidenceItems: validEvidenceItems(),
      evidencePolicy: "primary_plus_independent",
    });

    expect(result.passed).toBe(false);
    expect(result.blockingReasons).toContain("UNSUPPORTED_CLAIM");
  });
});
