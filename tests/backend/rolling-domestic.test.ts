import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { collectRollingSource, rollingPolicy } from "../../src/pipeline/collectors/rolling-domestic";
import { ROLLING_FEEDS, type RollingId } from "../../src/pipeline/collectors/rolling-policy";
import { FULL_TEXT_COLLECTOR_USER_AGENT } from "../../src/pipeline/collectors/full-text-policy";

const running = "2026-12-27";
const press = "kmcc-releases";
const columns = "opennet-columns";
const opened = "https://www.opennet.or.kr/";
const mobile = "https://m.korea.kr/briefing/pressReleaseView.do?newsId=";
const now = () => new Date("2026-12-27T00:00:00Z");
const heading = "가상 청소년 미디어 조사 결과 발표";
const body = "실제 기사가 아닌 가상 검증용 본문입니다. ".repeat(54).trim();
const date = "2026.12.20";
const agency = "방송미디어통신위원회";
const row = (id = 156700005, day = date, title = heading) =>
  '<li><a href="/briefing/pressReleaseView.do?newsId=' + id + '&gubun=pressRelease&pageIndex=1&repCode=C00005">' +
  '<span class="text_wrap"><span class="text"><strong>' + title + '</strong>' +
  '<span class="source"><span>' + day + '</span><span>' + agency + '</span></span></span></span></a></li>';
const release = (id = 156700005) =>
  '<link rel="canonical" href="' + mobile.replace("m.", "www.") + id + '">' +
  '<script type="application/ld+json">{"datePublished":"2026-12-20T11:00:00+09:00", // 게시일\n' +
  '"author":{"name":"' + agency + '"}}</script>' +
  '<div class="article_head"><h1>' + heading + '</h1><div class="info">' + date + " " + agency + '</div></div>' +
  '<div class="article_body"><div class="view_cont" data-title="' + agency + '">' + heading + '<br><br>' + body +
  '<p class="remark_briefing">“이 자료는 방송미디어통신위원회의 보도자료를 전재하여 제공함을 알려드립니다.”</p>' +
  '<div class="kogl"><div class="type"><a href="https://www.kogl.or.kr/info/license.do">' +
  '<img src="/images/common/open_type_01.png" alt="공공누리 공공저작물 자유이용허락 1유형 출처표시"></a>' +
  '이 자료는 텍스트에 한하여 공공누리 제1유형(출처표시)의 조건에 따라 이용할 수 있습니다.</div></div>첨부파일</div></div>';
const rssItem = (id = 26784) =>
  '<item><title>디지털 &#8216;연결&#8217;의 의미</title><link>' + opened + id + '</link>' +
  '<category><![CDATA[오픈블로그]]></category><pubDate>Fri, 25 Dec 2026 23:00:00 +0000</pubDate></item>';
const rss = (item = rssItem()) => '<rss version="2.0"><channel>' + item + '</channel></rss>';
const author = "2026년 12월 20일 홍가명 오픈넷 연구원이 토론한 내용입니다.";
const column = '<link rel="canonical" href="' + opened + '26784">' +
  '<h1 class="entry-title">디지털 ‘연결’의 의미</h1><span class="published">Dec 26, 2026</span>' +
  '<div class="et_pb_post_content"><div class="wp-block-spacer" aria-hidden="true"></div>' +
  '<p class="wp-block-paragraph">' + author + '</p><p class="wp-block-paragraph">▶ 영상 다시보기</p>' +
  '<p class="wp-block-paragraph">' + body + '</p><p class="wp-block-paragraph">English version</p></div>' +
  '<footer>별도 표시가 없는 한 오픈넷에 게시된 내용은 출처와 저자 표시만 정확히 하시면 자유롭게 이용하실 수 있습니다.</footer>';

function fixture(source: RollingId, listing: string, page: string | Response, rules = "User-agent: *\nAllow: /") {
  return {
    now,
    lookup: async () => [{ address: "1.1.1.1", family: 4 as const }],
    fetch: vi.fn<typeof fetch>(async target => {
      const url = String(target);
      if (url.endsWith("/robots.txt")) return new Response(rules);
      if (url === ROLLING_FEEDS[source]) return new Response(listing, {
        headers: { "Content-Type": source === press ? "text/html" : "application/rss+xml; charset=UTF-8" },
      });
      return typeof page === "string" ? new Response(page, { headers: { "Content-Type": "text/html" } }) : page;
    }),
  };
}

let clock = now().getTime();
beforeEach(() => { vi.spyOn(Date, "now").mockImplementation(() => (clock += 2_000)); });
afterEach(() => { vi.restoreAllMocks(); });

describe("국내 원문 최근 7일 자동 탐색", () => {
  it("고정 URL·줄 수와 무관하게 목록과 대조한 공공누리 1유형 본문만 보존한다", async () => {
    const deps = fixture(press, row() + row() + row(156700006, "2026.12.19") + row(156700007, "2026.12.27"), release());
    const result = await collectRollingSource(press, running, deps);
    expect(deps.fetch.mock.calls.map(([url]) => String(url))).toEqual([
      "https://m.korea.kr/robots.txt", ROLLING_FEEDS[press], mobile + "156700005",
    ]);
    const expected = heading + "\n" + body;
    expect(result).toMatchObject({ discovered: 1, attempted: 1, skipped: [], items: [{
      title: heading, author: null, publishedAtPrecision: "instant", publishedAt: "2026-12-20T11:00:00+09:00",
      fullText: {
        articleId: press + ":156700005", sourceId: press, bodyText: expected,
        bodySha256: createHash("sha256").update(expected).digest("hex"), collectedAt: now().toISOString(),
        retentionUntil: "2026-12-27T15:00:00.000Z",
        permission: { fullTextUseAllowed: true, policyReferenceUrls: rollingPolicy(press).policyReferenceUrls },
      },
    }] });
  });

  it("정규 평가가 조금 늦게 시작해도 다음날 09시 만료 정리 대상이 된다", async () => {
    const deps = fixture(press, row(), release());
    const result = await collectRollingSource(press, running, {
      ...deps, now: () => new Date("2026-12-27T00:00:30Z"),
    });
    const expiry = Date.parse(result.items[0].fullText.retentionUntil);
    expect(expiry).toBeGreaterThan(Date.parse("2026-12-27T00:00:30Z"));
    expect(expiry).toBeLessThan(Date.parse("2026-12-28T00:00:00Z"));
  });

  it("오픈블로그 글의 귀속과 KST 날짜를 대조하며 내비게이션과 이미지는 버린다", async () => {
    const extra = rssItem(123).replace(opened, "https://external.example/") +
      rssItem(26888).replace("오픈블로그", "언론보도") + rssItem(26889).replace("26889", "26889?ref=other");
    const deps = fixture(columns, rss(rssItem() + extra), column + '<aside><span class="published">26.12.01</span></aside>');
    const result = await collectRollingSource(columns, running, deps);
    expect(deps.fetch.mock.calls.map(([url]) => String(url))).toEqual([
      opened + "robots.txt", ROLLING_FEEDS[columns], opened + "26784",
    ]);
    for (const [, init] of deps.fetch.mock.calls) {
      expect(init).toMatchObject({ cache: "no-store", redirect: "manual", headers: { "User-Agent": FULL_TEXT_COLLECTOR_USER_AGENT } });
    }
    expect(result).toMatchObject({ discovered: 1, attempted: 1, skipped: [], items: [{
      title: "디지털 ‘연결’의 의미", author: "홍가명 연구원", publisher: "오픈넷 · 홍가명 연구원",
      publishedAt: "2026-12-26T00:00:00+09:00", publishedAtPrecision: "date",
      fullText: { bodyText: author + "\n" + body, canonicalUrl: opened + "26784", sourceId: columns },
    }] });
  });

  it("중요 제목부터 최대 다섯 번만 검사하고 문서 오류는 격리한다", async () => {
    const listing = Array.from({ length: 7 }, (_, i) => row(156700000 + i, date, i === 5 ? heading : "일반 소식")).join("");
    const deps = fixture(press, listing, release());
    const result = await collectRollingSource(press, running, deps);
    expect(String(deps.fetch.mock.calls[2][0])).toBe(mobile + "156700005");
    expect(result).toMatchObject({ discovered: 7, attempted: 5 });
    expect(result.items).toHaveLength(1);
    expect(result.skipped).toHaveLength(4);
  });

  it.each([
    [press, row(), release().replace("open_type_01", "open_type_02")],
    [press, row(), release().replace("2026-12-20", "2026-12-19")],
    [press, row(), release().replace("156700005", "156700006")],
    [press, row(), release().replace("<br>", "<iframe src='https://other.example/'></iframe>")],
    [press, row(), release().replace('class="kogl"', 'class="kogl" hidden')],
    [press, row(), release().replace('class="view_cont"', 'class="view_cont" hidden')],
    [columns, rss(), column.replace("Dec 26", "Dec 25")],
    [columns, rss(), column + '<span class="published">Dec 26, 2026</span>'],
    [columns, rss(), column.replace('class="published"', 'class="published" hidden')],
    [columns, rss(), column.replace("홍가명 오픈넷 연구원이", "외부인 강사가")],
    [columns, rss(), column.replace("자유롭게", "제한적으로")],
    [columns, rss(), column.replace("의 의미", "의 의미는")],
    [columns, rss(), column.replace(body, body + " 외부기고")],
    [columns, rss(), column.replace(body, body + " 외부 기고")],
    [columns, rss(), column + "<p>기사 AI 학습 금지</p>"],
    [columns, rss(), column + "<p>로그인 후 보기</p>"],
    [columns, rss(), column + "<p>구독자 전용</p>"],
    [columns, rss(), '<meta name="robots" content="noai">' + column],
    [columns, rss(), new Response(null, { status: 302, headers: { location: "https://other.example/" } })],
  ] as const)("형식·권리·원출처 확인 오류는 본문을 반환하지 않는다: %#", async (source, listing, page) => {
    const result = await collectRollingSource(source, running, fixture(source, listing, page));
    expect(result.items).toEqual([]);
    expect(result.skipped).toHaveLength(1);
  });

  it("로봇 배제 정책이 글 주소를 차단하면 목록까지만 읽는다", async () => {
    const deps = fixture(columns, rss(), column, "User-agent: *\nDisallow: /26784");
    const result = await collectRollingSource(columns, running, deps);
    expect(result.skipped).toEqual(["ROBOTS_DISALLOWED"]);
    expect(deps.fetch).toHaveBeenCalledTimes(2);
  });

  it.each(["Crawl-delay: not-a-number", "Crawl-delay: 25", "Disallow: /feed"])(
    "로봇 배제 정책의 차단 또는 허용되지 않는 지연은 목록도 읽지 않는다: %s", async (rule) => {
      const deps = fixture(columns, rss(), column, "User-agent: *\n" + rule);
      await expect(collectRollingSource(columns, running, deps)).rejects.toThrow("ROBOTS_DISALLOWED");
      expect(deps.fetch).toHaveBeenCalledTimes(1);
    });

  it("검토 전·미래 실행·취소는 네트워크 요청 없이 보류한다", async () => {
    const deps = fixture(press, row(), release());
    await expect(collectRollingSource(press, running, { ...deps, now: () => new Date("2026-12-26T15:00:00Z") })).rejects.toThrow("FULL_TEXT_NOT_ALLOWED");
    await expect(collectRollingSource(press, "2026-12-28", deps)).rejects.toThrow("FULL_TEXT_NOT_ALLOWED");
    await expect(collectRollingSource(press, running, { ...deps, signal: AbortSignal.abort() })).rejects.toThrow("COLLECTION_TIMEOUT");
    expect(deps.fetch).not.toHaveBeenCalled();
  });

  it("외부 링크·다른 기관·변형 URL을 따라가지 않고 과대 XML을 거부한다", async () => {
    const invalid = row().replace("/briefing", "https://external.example/briefing") +
      row().replace(agency, "다른 기관") + row().replace("C00005", "C00001");
    const deps = fixture(press, invalid, release());
    await expect(collectRollingSource(press, running, deps)).rejects.toThrow("INVALID_ARTICLE_METADATA");
    expect(deps.fetch).toHaveBeenCalledTimes(2);
    await expect(collectRollingSource(columns, running, fixture(columns, rss() + " ".repeat(500_000), column)))
      .rejects.toThrow("RESPONSE_TOO_LARGE");
  });
});
