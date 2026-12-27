import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MockLanguageModelV4 } from "ai/test";
import { runPrivateEditorialDay } from "../../src/lib/ai/private-editor";
import type { collectRollingSource } from "../../src/pipeline/collectors/rolling-domestic";
import { rollingPolicy, type RollingId } from "../../src/pipeline/collectors/rolling-policy";
import { normalizeArticle, sha256 } from "../../src/pipeline/normalize";
import { collectRollingEdition, createDomesticWatch, ROLLING_SOURCES } from "../../src/pipeline/orchestrator/rolling-supply";
import { selectDailyTopic } from "../../src/pipeline/orchestrator/select-daily-topic";
import { createRssExcerptEvidenceItem } from "../../src/pipeline/retrieval";

vi.mock("server-only", () => ({}));
const date = "2027-01-10";
const now = date + "T01:00:00Z";
const first = "kmcc-releases";
const second = "opennet-columns";
const signal = new AbortController().signal;
const anchors = {
  [first]: "교육 현장의 학생이 생성형 AI 서비스를 쓸 때 개인정보 수집 동의 절차를 바꾸는 정책을 논의했다.",
  [second]: "생성형 AI 기업이 학생의 개인정보를 수집하려면 동의 절차와 거부할 권리가 왜 중요한지 살펴본다.",
};
function fixture(id: RollingId, paragraph = anchors[id]): Awaited<ReturnType<typeof collectRollingSource>> {
  const official = id === first;
  const title = official ? "초등학교 학생의 생성형 AI 개인정보 보호 기준" : "인공지능과 초등학생 데이터 수집 동의의 의미";
  const url = official ? "https://m.korea.kr/briefing/pressReleaseView.do?newsId=156765432" : "https://www.opennet.or.kr/12345";
  const bodyText = paragraph + "\n" + (official ? "후속 검토 절차를 논의했다. " : "당사자의 선택을 생각한다. ").repeat(80).trim();
  const { accessReviewedAt, policyReferenceUrls } = rollingPolicy(id);
  return { discovered: 1, attempted: 1, skipped: [], items: [{
    title, author: official ? null : "테스트 연구원",
    publisher: official ? ROLLING_SOURCES[0].name : "오픈넷 · 테스트 연구원",
    publishedAt: "2027-01-08T09:00:00+09:00", publishedAtPrecision: "instant",
    fullText: {
      articleId: id + ":test", sourceId: id, canonicalUrl: url, finalUrl: url,
      bodyText, bodySha256: sha256(bodyText), collectedAt: now, retentionUntil: "2027-01-11T01:00:00Z",
      responseBytes: 12_345, permission: { fullTextUseAllowed: true, accessReviewedAt, policyReferenceUrls },
    },
  }] };
}

describe("목록에서 발견한 국내 원문과 두 편집 경로", () => {
  beforeEach(() => { vi.useFakeTimers({ now: new Date(now), toFake: ["Date"] }); });
  afterEach(() => { vi.useRealTimers(); });

  it("제목이 다른 자료의 같은 조치를 찾아 두 원문을 편집자에게도 전송하고 거절을 존중한다", async () => {
    const { materials, watch } = await collectRollingEdition(date, async id => fixture(id));
    expect(watch.map(r => r.verified)).toEqual([1,1]);
    expect(materials).toHaveLength(2);
    expect(materials[1].origin).toBe("original_analysis");
    const decision = { proposals: [], declined: [{eventId:materials[0].eventId,reason:"근거 부족"}] };
    const model = new MockLanguageModelV4({ doGenerate: async () => ({
      content: [{type:"text",text:JSON.stringify(decision)}], finishReason:{unified:"stop",raw:"stop"},
      usage:{inputTokens:{total:200,noCache:200,cacheRead:0,cacheWrite:0},outputTokens:{total:50,text:50,reasoning:0}},
      warnings:[],
    }) });
    const result = await runPrivateEditorialDay({
      runDate: date, latestPublicationDateKst:null, coveredEventIds:new Set(), recentPosts:[], materials,
    }, { model, modelId:"test", budget: {maxModelCalls:4,maxInputTokens:80_000,maxOutputTokens:4_000,
      maxEstimatedCostUsd:1,maxCallSeconds:60} });
    expect(result).toMatchObject({status:"withheld",reason:"NO_ELIGIBLE_TOPIC",published:false});
    expect(model.doGenerateCalls).toHaveLength(1);
    const prompt = JSON.stringify(model.doGenerateCalls[0].prompt);
    expect(prompt).toContain("후속 검토 절차");
    expect(prompt).toContain("당사자의 선택");
    expect(prompt).not.toContain("rightsBasisUrl");
  });

  it("중복 본문 요청 없이 같은 시각의 UTC 이월 기사를 복구하고 바뀐 본문을 거부한다", async () => {
    const collect = vi.fn<typeof collectRollingSource>(async id => fixture(id));
    const watch = createDomesticWatch(date, collect);
    const outcome = await watch.discover(first);
    expect(JSON.stringify(outcome)).not.toContain("후속 검토 절차");
    const article = normalizeArticle(outcome.items[0], ROLLING_SOURCES[0]);
    const text = await watch.original({...article, publishedAt:"2027-01-08T00:00:00Z"},signal);
    const evidence = createRssExcerptEvidenceItem(article, ROLLING_SOURCES[0])!;
    expect(await watch.isCurrent(evidence, text.bodySha256, signal)).toBe(true);
    expect(await watch.isCurrent(evidence, "0".repeat(64), signal)).toBe(false);
    expect(await watch.isCurrent({...evidence,title:"수정 후 제목"}, text.bodySha256, signal)).toBe(false);
    expect(await watch.isCurrent({...evidence,publishedAt:now}, text.bodySha256, signal)).toBe(false);
    await expect(watch.original({...article, publishedAtPrecision:"date"},signal)).rejects.toThrow("INVALID_ARTICLE_METADATA");
    expect(collect).toHaveBeenCalledTimes(1);
  });

  it("정규 URL이 같으면 한 번만 남기고 개별 오류와 전체 장애를 구분한다", async () => {
    const one = fixture(first);
    one.items.push(one.items[0], {...one.items[0],title:""});
    one.skipped.push("SOURCE_UNAVAILABLE");
    const watch = createDomesticWatch(date, async () => one);
    const outcome = await watch.discover(first);
    expect(outcome.items).toHaveLength(1);
    expect(outcome.issues.map(issue => issue.retryable)).toEqual([true,false,false]);
    const result = await collectRollingEdition(date, async id => id === first ? one :
      {discovered:1,attempted:1,items:[],skipped:["COLLECTION_TIMEOUT"]});
    expect(result.sourceFailure).toBe(true);
    expect(result.materials).toEqual([]);
  });

  it("부분 시간 초과·접근 거부 때문에 원문 쌍이 없을 때 정상 무후보로 집계하지 않는다", async () => {
    const noPair = fixture(second, "이번 논의에서는 수집 조건이 아니라 이용자가 결과를 열람할 때의 권한 변경을 살펴보았다.");
    noPair.skipped.push("COLLECTION_TIMEOUT");
    expect((await collectRollingEdition(date,async id => id === first ? fixture(id) : noPair)).sourceFailure).toBe(true);
    const previous = createDomesticWatch(date, async id => fixture(id));
    const article = normalizeArticle((await previous.discover(second)).items[0], ROLLING_SOURCES[1]);
    const watch = createDomesticWatch(date, async () => ({...noPair,items:[]}));
    await expect(watch.original(article, signal)).rejects.toThrow("SOURCE_UNAVAILABLE");
    const denied = await collectRollingEdition(date,async id => id === first ? fixture(id) :
      {discovered:1,attempted:1,items:[],skipped:["ROBOTS_DISALLOWED"]});
    expect(denied.sourceFailure).toBe(true);
  });

  it("공개 경로와 비공개 경로 모두 같은 단락의 전재나 다른 조치의 단순 키워드 일치를 제외한다", async () => {
    for (const other of [anchors[second], anchors[first], "학생의 생성형 AI 사용과 관련해 개인정보를 수집하는 기업이 신원 확인 절차를 개선할 필요가 있다."]) {
      const collect: typeof collectRollingSource = async id => fixture(id, id === second ? other : anchors[first]);
      const { materials } = await collectRollingEdition(date, collect);
      const watch = createDomesticWatch(date, collect);
      const articles = await Promise.all(ROLLING_SOURCES.map(async (source,i) =>
        normalizeArticle((await watch.discover(i ? second : first)).items[0], source)));
      const evidenceItems = articles.map((article,i) => createRssExcerptEvidenceItem(article,ROLLING_SOURCES[i])!);
      const result = selectDailyTopic({runDate:date,sources:ROLLING_SOURCES,articles,evidenceItems,publicationMode:"deadline"});
      expect(materials.length).toBe(other === anchors[second] ? 2 : 0);
      expect(result.status).toBe(other === anchors[second] ? "selected" : "none");
    }
  });
});
