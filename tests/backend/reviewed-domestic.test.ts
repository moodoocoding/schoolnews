import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { collectReviewedDomestic, REVIEWED_DOMESTIC_POLICIES } from "../../src/pipeline/collectors/reviewed-domestic";
import { fullTextSourcePolicySchema, FULL_TEXT_SOURCE_POLICIES } from "../../src/pipeline/collectors/full-text-policy";

const kmcc = "kmcc-briefing";
const opennet = "opennet-analysis";
const title = "청소년 소셜미디어 과의존 대응, 우리 사회에 맞는 해법 찾는다";
const body = "테스트 문단입니다. 본문 추출과 본문 외 영역 구분을 확인할 가상 문장입니다.".repeat(2);
const press = `<link rel="canonical" href="https://www.korea.kr/briefing/pressReleaseView.do?newsId=156794978">
<script type="application/ld+json">{"datePublished": "2026-12-22T15:40:00+09:00", // 게시일
"author":{"name":"방송미디어통신위원회"}}</script>
<div class="article_head"><h1>${title}</h1><div class="info">2026.12.22 방송미디어통신위원회</div></div>
<div class="article_body"><div class="view_cont" data-title="방송미디어통신위원회">
${title}${("<br><br>" + body).repeat(25)}
<p class="remark_briefing">“이 자료는 방송미디어통신위원회의 보도자료를 전재하여 제공함을 알려드립니다.”</p>
<div class="kogl"><div class="type"><a href="https://www.kogl.or.kr/info/license.do"><img src="/images/common/open_type_01.png" alt="공공누리 공공저작물 자유이용허락 1유형 출처표시"></a>
<span>이 자료는 텍스트에 한하여 공공누리 제1유형(출처표시)의 조건에 따라 이용할 수 있습니다.</span>
</div></div>담당자</div></div>`;
const first = "2026년 12월 18일 오경미 오픈넷 연구원이 작성한 가상 문단";
const analysis = `<link rel="canonical" href="https://www.opennet.or.kr/28171">
<h1 class="entry-title">[토론문][JTBC 이가혁 라이브] 국가가 나선 ‘청소년 SNS 제한’…보호인가 통제인가</h1>
<span class="published">Dec 23, 2026</span>
<div class="et_pb_post_content">
<div class="wp-block-spacer" aria-hidden="true"></div>
<p class="wp-block-paragraph">${first}</p><p class="wp-block-paragraph">▶ 영상 다시보기</p>
${('<p class="wp-block-paragraph">' + body + "</p>").repeat(38)}
<p class="wp-block-paragraph">English version</p><div class="on-print-actions">인쇄</div></div>
<footer>별도 표시가 없는 한 오픈넷에 게시된 내용은 출처와 저자 표시만 정확히 하시면 자유롭게 이용하실 수 있습니다.</footer>`;

function fixture(page: string | Response, rules = "User-agent: *\nAllow: /") {
  const request = vi.fn<typeof fetch>(async (url) => {
    if (String(url).endsWith("/robots.txt")) return new Response(rules);
    return typeof page === "string" ? new Response(page, { headers: { "Content-Type": "text/html" } }) : page;
  });
  return {
    fetch: request,
    lookup: async () => [{ address: "1.1.1.1", family: 4 as const }],
    now: () => new Date("2026-12-26T07:00:00Z"),
  };
}
let time = Date.parse("2026-12-26T07:00:00Z");
beforeEach(() => { vi.spyOn(Date, "now").mockImplementation(() => (time += 2_000)); });
afterEach(() => vi.restoreAllMocks());

describe("개별 승인된 국내 자료", () => {
  it.each([
    [kmcc, press, title, 25, "instant", "https://m.korea.kr/briefing/pressReleaseView.do?newsId=156794978"],
    [opennet, analysis, first, 38, "date", "https://www.opennet.or.kr/28171"],
  ] as const)("본문·시각·해시와 원문 URL을 보존한다: %s", async (id, page, start, paragraphs, precision, url) => {
    const deps = fixture(page);
    const result = await collectReviewedDomestic(id, deps);
    expect(deps.fetch.mock.calls.map(([target]) => String(target))).toEqual([new URL("/robots.txt", url).href, url]);
    expect(result.publishedAtPrecision).toBe(precision);
    const text = start + ("\n" + body).repeat(paragraphs);
    expect(result.fullText).toMatchObject({
      bodyText: text, bodySha256: createHash("sha256").update(text).digest("hex"),
      finalUrl: url, canonicalUrl: url, retentionUntil: "2026-12-27T07:00:00.000Z",
    });
    expect(FULL_TEXT_SOURCE_POLICIES.has(id)).toBe(false);
  });

  it("오픈넷 단일 출처에 한해서만 600KB를 허용한다", () => {
    const policy = REVIEWED_DOMESTIC_POLICIES.get(opennet)!;
    expect(policy.maxResponseBytes).toBe(600_000);
    for (const changes of [
      { sourceId: kmcc }, { allowedOrigins: ["https://example.com"] },
      { allowedOrigins: [...policy.allowedOrigins, "https://example.com"] }, { maxResponseBytes: 600_001 },
    ]) expect(fullTextSourcePolicySchema.safeParse({ ...policy, ...changes }).success).toBe(false);
  });

  it.each([
    [kmcc, press.replace("open_type_01", "open_type_02"), "FULL_TEXT_NOT_ALLOWED"],
    [kmcc, press.replace('class="type"', 'class="type" hidden'), "FULL_TEXT_NOT_ALLOWED"],
    [kmcc, press.replace("15:40", "12:44"), "INVALID_ARTICLE_METADATA"],
    [kmcc, press.replace("<br>", "<iframe></iframe>"), "ARTICLE_BODY_NOT_FOUND"],
    [opennet, analysis.replace("오경미", "대체자"), "INVALID_ARTICLE_METADATA"],
    [opennet, analysis.replace("별도 표시", "별도 허가"), "FULL_TEXT_NOT_ALLOWED"],
    [opennet, analysis.replace("28171", "28184"), "INVALID_ARTICLE_METADATA"],
    [opennet, analysis.replace('aria-hidden="true">', 'aria-hidden="true">변경 문구'), "FULL_TEXT_NOT_ALLOWED"],
    [opennet, analysis + "<p>AI 학습 금지</p>", "FULL_TEXT_NOT_ALLOWED"],
    [opennet, analysis + "<p>인공지능 모델 학습을 제한합니다.</p>", "FULL_TEXT_NOT_ALLOWED"],
    [kmcc, press + "<p>무단 전송을 금합니다.</p>", "FULL_TEXT_NOT_ALLOWED"],
    [kmcc, new Response(press, { headers: { "X-Robots-Tag": "noai" } }), "FULL_TEXT_NOT_ALLOWED"],
    [opennet, '<meta name="ROBOTS" content="index, NoAi, follow">' + analysis, "FULL_TEXT_NOT_ALLOWED"],
    [opennet, analysis + "<p>로그인 후 열람</p>", "AUTHENTICATION_REQUIRED"],
    [kmcc, press + "<p>구독자 전용</p>", "PAYWALL_DETECTED"],
    [opennet, analysis + "x".repeat(600_000), "RESPONSE_TOO_LARGE"],
    [opennet, new Response(null, { status: 302, headers: { location: "https://example.com/" } }), "REDIRECT_LIMIT_EXCEEDED"],
  ] as const)("불명확한 출처나 제한된 자료는 제외한다: %s", async (id, page, code) => {
    await expect(collectReviewedDomestic(id, fixture(page))).rejects.toMatchObject({ code });
  });

  it("robots 차단 시 본문을 요청하지 않는다", async () => {
    const deps = fixture(press, "User-agent: *\nDisallow: /briefing/");
    await expect(collectReviewedDomestic(kmcc, deps)).rejects.toMatchObject({ code: "ROBOTS_DISALLOWED" });
    expect(deps.fetch).toHaveBeenCalledTimes(1);
  });
});
