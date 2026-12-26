import { createHash } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  collectKoreaPolicyNews, collectKoreaPolicyNewsList, collectPolicyWeekArticle, collectPolicyWeekListings,
  KOREA_POLICY_NEWS_POLICY, policyNewsId,
} from "../../src/pipeline/collectors/korea-policy-news";
import { FULL_TEXT_COLLECTOR_USER_AGENT, FULL_TEXT_SOURCE_POLICIES } from "../../src/pipeline/collectors/full-text-policy";

const url = "https://www.korea.kr/news/policyNewsView.do?newsId=148977806";
const robots = "User-agent : Googlebot\nDisallow: /else\n\nUser-Agent: *\nAllow: /";
const now = () => new Date("2026-12-12T08:00:00Z");
const lookup = async () => [{ address: "1.1.1.1", family: 4 as const }];
const body = "실제 기사가 아닌 테스트 문장입니다. ".repeat(50).trim();
const commentWidget = '<div class="ac_livere"><!-- <form action="/login"></form> --></div>';
const siteCredit = "© Ministry of Culture, Sports and Tourism . All rights reserved";
const siteFooter = '<footer id="footer" class="footer"><div class="container"><div class="foot_btm">' +
  '<p class="copy">' + siteCredit + '</p></div></div></footer>';
const license = `<div class="type">
  <a href="https://www.kogl.or.kr/info/license.do"><img src="/images/v5/common/open_type_01.png" alt="공공누리 공공저작물 자유이용허락 1유형 출처표시"></a>
  <span>이 자료는 <strong>텍스트에 한하여 공공누리 제1유형(출처표시)의 조건</strong>에 따라 이용할 수 있습니다.</span>
</div>`;
const html = `<html><head>
  <meta property="og:url" content="${url}">
  <meta property="og:title" content="가상 행사">
  <meta property="article:section" content="정책뉴스">
  <meta property="article:published_time" content="2026-12-11T16:23:00Z">
  <script type="application/ld+json">{"@type":"NewsArticle","datePublished":"2026-12-11T16:23:00+09:00","author":{"name":"가상부"}}</script>
  <script type="application/ld+json">{"@type":"Organization"}</script>
</head><body>
  <div class="article_head"><div class="variety"><div class="info"><span>2026.12.11</span></div></div></div>
  <div class="article_body"><div class="view_cont">
    <p>${body}</p><div class="imageWrap"><figure><img src="/photo.jpg"><figcaption>사진설명</figcaption></figure></div>
    <script>위장 본문</script><p>끝 문단</p><p>문의: 가상부(000-000-0000)</p>
  </div></div>
  <div class="article_footer"><div class="kogl">${license}</div></div>
</body></html>`;

function fixture(page: string | Response = html, rules = robots) {
  const request = vi.fn<typeof fetch>(async (input) => {
    if (String(input).endsWith("/robots.txt")) return new Response(rules);
    return typeof page === "string"
      ? new Response(page, { headers: { "Content-Type": "text/html; charset=UTF-8" } })
      : page;
  });
  return { fetch: request, lookup, now };
}

// Each fake request starts outside the preceding request's rate limit.
let clock = now().getTime();
beforeEach(() => {
  vi.spyOn(Date, "now").mockImplementation(() => (clock += 2_000));
});
afterEach(() => { vi.restoreAllMocks(); });

describe("정책브리핑 정책뉴스 단건 수집", () => {
  it("본문만 보존하며 출처·시간·해시를 대조하고 운영 정책은 변경하지 않는다", async () => {
    expect(policyNewsId(url)).toBe("148977806");
    const deps = fixture();
    const result = await collectKoreaPolicyNews(url, deps);
    expect(deps.fetch.mock.calls.map(([input]) => String(input))).toEqual([
      "https://www.korea.kr/robots.txt", url,
    ]);
    for (const [, init] of deps.fetch.mock.calls) {
      expect(init).toMatchObject({
        cache: "no-store", redirect: "manual", headers: { "User-Agent": FULL_TEXT_COLLECTOR_USER_AGENT },
      });
    }
    const text = body + "\n끝 문단";
    expect(result).toMatchObject({
      title: "가상 행사", publisher: "가상부", publishedAt: "2026-12-11T16:23:00+09:00",
      fullText: {
        canonicalUrl: url, finalUrl: url, sourceId: "korea-policy-news", articleId: "korea-policy-news:148977806",
        collectedAt: now().toISOString(), retentionUntil: "2026-12-13T08:00:00.000Z",
        bodyText: text, bodySha256: createHash("sha256").update(text).digest("hex"),
        responseBytes: Buffer.byteLength(html),
        permission: { fullTextUseAllowed: true, policyReferenceUrls: KOREA_POLICY_NEWS_POLICY.policyReferenceUrls },
      },
    });
    expect(FULL_TEXT_SOURCE_POLICIES.has(result.fullText.sourceId)).toBe(false);
  });

  it.each([url + "#", url + "&newsId=123456789", url.slice(0, -1),
    url.replace("www.", "user@www."), url.replace("news/", "other/../news/"), url.replace("https", "http"),
  ])("허용 경로 밖 주소는 요청하지 않는다: %s", async (target) => {
    expect(policyNewsId(target)).toBeUndefined();
    const deps = fixture();
    await expect(collectKoreaPolicyNews(target, deps)).rejects.toMatchObject({ code: "FULL_TEXT_NOT_ALLOWED" });
    expect(deps.fetch).not.toHaveBeenCalled();
  });

  it.each([
    "예시 사진 ⓒ가상매체, 무단 전재-재배포 금지",
    "행사 현장. 2026.12.11 (<b>ⓒ뉴스1, 무단 전재-재배포 금지</b>)",
    "이 사진의 AI 활용 금지",
    "사진 무단 전재 및 재배포 금지",
  ])("사진에만 해당하는 제한은 사진·설명을 버린 본문과 구분한다: %s", async (caption) => {
    const page = html.replace("사진설명", caption);
    const result = await collectKoreaPolicyNews(url, fixture(page));
    expect(result.fullText.bodyText).toBe(body + "\n끝 문단");
  });

  it.each([
    "이 기사와 사진의 AI 활용 금지",
    "사진 및 본문 무단 복제 금지",
    "이 게시물의 사용을 금합니다.",
    "이 기사와 사진 ⓒ뉴스1, 무단 전재-재배포 금지",
    "본문 전송 금지. (ⓒ뉴스1, 무단 전재-재배포 금지)",
    "사진 무단 전재 금지. 기사 AI 학습 금지",
    "사진: 가상매체. AI 활용 금지",
    "사용을 금합니다.",
    "AI 활용 금지",
    "무단 전재 금지",
  ])("캡션에 기사 제한이 섞이거나 적용 범위가 불명확하면 보류한다: %s", async (caption) => {
    const page = html.replace("사진설명", caption);
    await expect(collectKoreaPolicyNews(url, fixture(page))).rejects.toMatchObject({ code: "FULL_TEXT_NOT_ALLOWED" });
  });

  it.each([
    "개인정보 수집을 제한한다.",
    "학교는 학생의 개인 정보 수집을 제한합니다.",
  ])("정책의 적용 대상이 개인정보 수집으로 한정되면 본문을 보존한다: %s", async (sentence) => {
    const page = html.replace("끝 문단", sentence);
    const result = await collectKoreaPolicyNews(url, fixture(page));
    expect(result.fullText.bodyText).toBe(body + "\n" + sentence);
  });

  it.each([
    "개인정보 수집을 제한한다. 기사 전송도 금지한다.",
    "이 기사의 개인정보 수집을 제한한다.",
    "수집을 제한한다.",
    "개인정보 수집을 제한한다.</p><p>인공지능 학습 금지",
  ])("본문 수집과 섞였거나 적용 범위가 모호하면 보류한다: %s", async (sentence) => {
    const page = html.replace("끝 문단", sentence);
    await expect(collectKoreaPolicyNews(url, fixture(page))).rejects.toMatchObject({ code: "FULL_TEXT_NOT_ALLOWED" });
  });

  it("표의 제목·머리글·숫자 셀·행이 서로 붙어 사실이 바뀌지 않는다", async () => {
    const table = "<table><caption>학교 수</caption><tr><th>지역</th><th>2025</th><th>2026</th></tr>" +
      "<tr><th>서울</th><td>12</td><td>34</td></tr><tr><th>부산</th><td>5</td><td>6</td></tr></table>";
    const page = html.replace("끝 문단", '</p>' + table + '<p>끝 <span>문단</span>');
    const result = await collectKoreaPolicyNews(url, fixture(page));
    expect(result.fullText.bodyText).toBe(body + "\n학교 수\n지역 2025 2026\n서울 12 34\n부산 5 6\n끝 문단");
  });

  it("단순 로그인 메뉴와 일반 기사 문단은 접근 제한이 아니다", async () => {
    const page = html.replace("<body>", '<body><nav><a href="/login">로그인</a> 구독</nav>')
      .replace("끝 문단", "교육부가 인공지능 학습 지원에 관한 설명회를 열었다.");
    const result = await collectKoreaPolicyNews(url, fixture(page));
    expect(result.fullText.bodyText).toBe(body + "\n교육부가 인공지능 학습 지원에 관한 설명회를 열었다.");
  });

  it("댓글 도구의 주석 처리된 로그인 폼과 사이트 공통 하단 표기를 본문 제한으로 오인하지 않는다", async () => {
    const page = html.replace("</body>", commentWidget + siteFooter + "</body>");
    const result = await collectKoreaPolicyNews(url, fixture(page));
    expect(result.fullText.bodyText).toBe(body + "\n끝 문단");
  });

  it.each([
    [commentWidget.replace("<!--", "").replace("-->", ""), "AUTHENTICATION_REQUIRED"],
    [commentWidget + "<p>로그인 후 기사 전체 보기</p>", "AUTHENTICATION_REQUIRED"],
    [commentWidget.replace("</div>", '<div class="paywall"></div></div>'), "PAYWALL_DETECTED"],
    [siteFooter.replace("</p>", " 본문 AI 전송 금지</p>"), "FULL_TEXT_NOT_ALLOWED"],
    [siteFooter + "<p>" + siteCredit + "</p>", "FULL_TEXT_NOT_ALLOWED"],
    [siteFooter + "<p>인공지능 학습을 금합니다.</p>", "FULL_TEXT_NOT_ALLOWED"],
  ])("실제 접근 제한이나 추가 권리 안내가 있으면 보류한다: %#", async (notice, code) => {
    const page = html.replace("</body>", notice + "</body>");
    await expect(collectKoreaPolicyNews(url, fixture(page))).rejects.toMatchObject({ code });
  });

  it.each([
    ["표시 없음", html.replace(license, "")],
    ["본문 전재 금지", html.replace("끝 문단", "무단 전재-재배포 금지")],
    ["독립 캡션", html.replace("끝 문단", '<span class="caption">AI 활용 금지</span>')],
    ["독립 figure", html.replace("끝 문단", '<figure><img src="/sample.jpg"><figcaption>AI 활용 금지</figcaption></figure>')],
    ["사진이 없는 저작권 설명", html.replace('<img src="/photo.jpg">', "").replace("사진설명", "AI 활용 금지")],
    ["하단 전재 금지", html.replace(license, license + "<p>무단 전재-재배포 금지</p>")],
    ["사진 안 다른 유형 로고", html.replace("사진설명", '<img src="/other/open_type_04.png">')],
    ["로고 불일치", html.replace("open_type_01", "open_type_04")],
    ["다른 문구", html.replace("제1유형", "제4유형")],
    ["중복", html.replace(license, license + license)],
    ["다른 유형과 혼합", html.replace(license, license + '<p>공공누리 제4유형</p>')],
    ["제한 조건과 혼합", html.replace(license, license + '<p>변경 금지</p>')],
    ["유형 혼재", html.replace(license, license + '<p>제1유형 및 제3유형</p>')],
    ["AI 전송", html.replace("끝 문단", "AI 전송금지")],
    ["인공지능 학습", html.replace(license, license + "<p>인공지능 학습을 금합니다.</p>")],
    ["분리된 AI 활용 제한", html.replace("끝 문단", "Ａ<em>Ｉ</em> 활용을 허용하지 않습니다.")],
    ["별도 허가 필요", html.replace("끝 문단", "자료 사용에는 별도 허가가 필요합니다.")],
    ["하단 밖 안내", html.replace("</body>", "<aside>AI 모델에 대한 자료 전송 불가</aside></body>")],
    ["다른 이미지와 혼합", html.replace(license, license + '<img src="/other/open_type_04.png">')],
    ["숨긴 표시", html.replace('class="kogl"', 'class="kogl" hidden')],
    ["인라인으로 숨긴 표시", html.replace('class="kogl"', 'class="kogl" style="display: none"')],
    ["다른 저작권 링크", html.replace("www.kogl.or.kr", "other.example")],
  ])("제1유형 미확인: %s", async (_, page) => {
    await expect(collectKoreaPolicyNews(url, fixture(page))).rejects.toMatchObject({ code: "FULL_TEXT_NOT_ALLOWED" });
  });

  it.each([
    ["본문 컨테이너", html.replace('class="article_body"', 'class="article_body paywall"')],
    ["본문 요소", html.replace('class="view_cont"', 'class="view_cont subscribe-wall"')],
    ["본문 밖 안내", html.replace("</body>", "<p>유료 <strong>구독</strong> 후 열람</p></body>")],
    ["본문 밖 유료벽", html.replace("</body>", '<aside class="paywall"></aside></body>')],
    ["구독 필요", html.replace("</body>", "<p>전문 열람에는 구독이 필요합니다.</p></body>")],
    ["microdata", html.replace("<body>", '<body><meta itemprop="isAccessibleForFree" content="false">')],
    ["부모 컨테이너", html.replace("<body>", '<body class="premium-content">')],
    ["유료 표시", html.replace('"NewsArticle"', '"NewsArticle","isAccessibleForFree":false')],
    ["유료 문자열", html.replace('"NewsArticle"', '"NewsArticle","isAccessibleForFree":"False"')],
    ["부분 유료", html.replace('"NewsArticle"', '"NewsArticle","hasPart":{"isAccessibleForFree":false}')],
  ])("유료 접근 신호를 차단한다: %s", async (_, page) => {
    await expect(collectKoreaPolicyNews(url, fixture(page))).rejects.toMatchObject({ code: "PAYWALL_DETECTED" });
  });

  it.each([
    "<p>로그인 <span>후 전문 보기</span></p>",
    "<p>기사를 보려면 로그인이 필요합니다.</p>",
    "<p>회<span>원 전용</span> 기사입니다.</p>",
    '<form action="/login"><input type="password"></form>',
  ])("본문 밖의 로그인 안내도 거부한다: %s", async (prompt) => {
    const page = html.replace("</body>", prompt + "</body>");
    await expect(collectKoreaPolicyNews(url, fixture(page))).rejects.toMatchObject({ code: "AUTHENTICATION_REQUIRED" });
  });

  it.each([
    ["URL 불일치", html.replace("148977806", "148977809")],
    ["다른 종류", html.replace("정책뉴스", "기고문")],
    ["시각 불일치", html.replace("2026.12.11", "2026.12.12")],
    ["발행일 누락", html.replace("datePublished", "dateModified")],
    ["화면 날짜 누락", html.replace("2026.12.11", "")],
    ["KST 누락", html.replace("+09:00", "Z")],
    ["작성기관 누락", html.replace("가상부", "")],
    ["잘못된 JSON-LD", html.replace("NewsArticle", 'bad"quote')],
  ])("메타데이터 오류: %s", async (_, page) => {
    await expect(collectKoreaPolicyNews(url, fixture(page))).rejects.toMatchObject({ code: "INVALID_ARTICLE_METADATA" });
  });

  it.each([
    ["", "ROBOTS_DISALLOWED"],
    ["User-agent: \nAllow: /", "ROBOTS_DISALLOWED"],
    ["User-agent: *\nDisallow: /news", "ROBOTS_DISALLOWED"],
    ["User-agent: *\nAllow: /\nCrawl-delay: 60", "ROBOTS_DISALLOWED"],
  ])("robots 거부 시 기사 요청 전 중단: %s", async (rules, code) => {
    const deps = fixture(html, rules);
    await expect(collectKoreaPolicyNews(url, deps)).rejects.toMatchObject({ code });
    expect(deps.fetch).toHaveBeenCalledTimes(1);
  });

  it("robots 응답의 리다이렉트를 따라가지 않는다", async () => {
    const deps = fixture();
    deps.fetch.mockResolvedValueOnce(new Response(null, {
      status: 301, headers: { location: "https://other.example/robots.txt" },
    }));
    await expect(collectKoreaPolicyNews(url, deps)).rejects.toMatchObject({ code: "REDIRECT_LIMIT_EXCEEDED" });
    expect(deps.fetch).toHaveBeenCalledOnce();
  });

  it("제1유형 표시가 있어도 HTTP noai 지시가 있으면 본문을 읽지 않는다", async () => {
    const headers = new Headers({ "Content-Type": "text/html", "X-Robots-Tag": "index, follow" });
    headers.append("x-robots-tag", "NoAi, noarchive");
    const response = new Response(html, { headers });
    await expect(collectKoreaPolicyNews(url, fixture(response))).rejects.toMatchObject({ code: "FULL_TEXT_NOT_ALLOWED" });
    expect(response.bodyUsed).toBe(false);
  });

  it("여러 robots 메타 태그 중 하나라도 noai가 있으면 본문을 제외한다", async () => {
    const page = html.replace("<head>", '<head><meta name="robots" content="index"><meta name="Robots" content="follow, NOAI">');
    await expect(collectKoreaPolicyNews(url, fixture(page))).rejects.toMatchObject({ code: "FULL_TEXT_NOT_ALLOWED" });
  });

  it("일반 robots 지시와 기사 내용의 noai 언급은 이용 금지로 오인하지 않는다", async () => {
    const page = html.replace("<head>", '<head><meta name="robots" content="index, follow">')
      .replace("끝 문단", "noai 지시문을 설명했다.");
    const result = await collectKoreaPolicyNews(url, fixture(new Response(page, {
      headers: { "Content-Type": "text/html", "X-Robots-Tag": "index, follow" },
    })));
    expect(result.fullText.bodyText).toContain("noai 지시문을 설명했다.");
  });

  it("사설 DNS와 취소된 요청은 전송하지 않는다", async () => {
    const deps = fixture();
    await expect(collectKoreaPolicyNews(url, {
      ...deps, lookup: async () => [{ address: "10.0.0.1", family: 4 }],
    })).rejects.toMatchObject({ code: "UNSAFE_SOURCE_URL" });
    await expect(collectKoreaPolicyNews(url, {
      ...deps, signal: AbortSignal.abort(),
    })).rejects.toMatchObject({ code: "COLLECTION_TIMEOUT" });
    expect(deps.fetch).not.toHaveBeenCalled();
  });

  it("응답 중 시간 초과 시 외부 오류 내용을 노출하지 않는다", async () => {
    const deps = fixture();
    const controller = new AbortController();
    vi.spyOn(AbortSignal, "timeout").mockReturnValueOnce(controller.signal);
    deps.fetch.mockImplementationOnce(async () => {
      controller.abort("비공개");
      throw new Error("비공개");
    });
    await expect(collectKoreaPolicyNews(url, deps)).rejects.toMatchObject({ message: "COLLECTION_TIMEOUT" });
    expect(deps.fetch).toHaveBeenCalledOnce();
  });

  it.each([
    [html.replace(body, "짧은 글"), "ARTICLE_BODY_NOT_FOUND"],
    [html.replace(body, "글".repeat(18_001)), "RESPONSE_TOO_LARGE"],
    ["A".repeat(500_001), "RESPONSE_TOO_LARGE"],
    [new Response(html), "UNSUPPORTED_CONTENT_TYPE"],
    [new Response(Uint8Array.of(0xff), { headers: { "content-type": "text/html" } }), "UNSUPPORTED_CONTENT_TYPE"],
    [new Response(null, { status: 302, headers: { location: "https://other.example/" } }), "REDIRECT_LIMIT_EXCEEDED"],
    [new Response(null, { status: 403 }), "AUTHENTICATION_REQUIRED"],
  ] as const)("본문/응답 오류를 차단한다: %#", async (input, code) => {
    await expect(collectKoreaPolicyNews(url, fixture(input))).rejects.toMatchObject({ code });
  });
});

describe("정책브리핑 정책뉴스 목록 발견", () => {
  const item = `<li><a href="/news/policyNewsView.do?newsId=148977806">
    <span class="text">
      <strong>가상 행사</strong>
      <span class="lead">기사 요약은 수집하지 않습니다.</span>
      <span class="source"><span>2026.12.11</span><span>가상부</span></span>
    </span></a></li>`;
  const list = (items: string) => `<div class="article_body">
    <ul>${item.replace("148977806", "123456789")}</ul>
    <div class="list_type"><ul>${items}</ul></div>
  </div>`;

  it.each([1, 2, 10])("목록 %i페이지에서 올바른 항목의 메타데이터만 중복 없이 반환한다", async (page) => {
    const other = item.replace("148977806", "148977807");
    const deps = fixture(list([
      item, item, other.replace("/news/", "https://offsite.example/news/"),
      other.replace("12.11", "02.30"), other.replace("12.11", "12.13"),
      other.replace("가상 행사", "<script>오류</script>"),
    ].join("")));
    await expect(collectKoreaPolicyNewsList(page, deps)).resolves.toEqual([{
      sourceId: "korea-policy-news", externalId: "148977806", originalUrl: url, title: "가상 행사",
      excerpt: null, author: null, publisher: "가상부", publishedAt: "2026-12-11T00:00:00+09:00",
      publishedAtPrecision: "date", discoveredAt: now().toISOString(),
    }]);
    expect(deps.fetch.mock.calls.map(([input]) => String(input))).toEqual([
      "https://www.korea.kr/robots.txt",
      "https://www.korea.kr/news/policyNewsList.do" + (page === 1 ? "" : "?pageIndex=" + page),
    ]);
  });

  it.each([0, 1.5, 11, NaN])("범위 밖 페이지 %s는 요청하지 않는다", async (page) => {
    const deps = fixture(list(item));
    await expect(collectKoreaPolicyNewsList(page, deps)).rejects.toMatchObject({ code: "FULL_TEXT_NOT_ALLOWED" });
    expect(deps.fetch).not.toHaveBeenCalled();
  });

  it("목록이 robots에서 차단되면 원문도 요청하지 않는다", async () => {
    const deps = fixture(list(item), "User-agent: *\nDisallow: /news/policyNewsList.do");
    await expect(collectKoreaPolicyNewsList(1, deps)).rejects.toMatchObject({ code: "ROBOTS_DISALLOWED" });
    expect(deps.fetch).toHaveBeenCalledOnce();
  });

  it.each([
    ['<meta name="robots" content="noai">', "FULL_TEXT_NOT_ALLOWED"],
    ['<meta http-equiv="X-Robots-Tag" content="index, NoAI">', "FULL_TEXT_NOT_ALLOWED"],
    ["로그인 <strong>후</strong> 목록 보기", "AUTHENTICATION_REQUIRED"],
    ['<aside class="paywall"></aside>', "PAYWALL_DETECTED"],
    ["구독자 전용 목록입니다.", "PAYWALL_DETECTED"],
    ['<script type="application/ld+json">{"@type":"ItemList","isAccessibleForFree":false}</script>', "PAYWALL_DETECTED"],
  ])("제한된 목록은 발견 기록으로 남기지 않는다: %s", async (gate, code) => {
    const deps = fixture(list(item) + gate);
    await expect(collectKoreaPolicyNewsList(1, deps)).rejects.toMatchObject({ code });
    expect(deps.fetch).toHaveBeenCalledTimes(2);
  });

  it("전체 항목 누락 시 정상 수집으로 처리하지 않는다", async () => {
    const deps = fixture(list(item.replace("가상부", "")));
    await expect(collectKoreaPolicyNewsList(1, deps)).rejects.toMatchObject({ code: "INVALID_ARTICLE_METADATA" });
  });
});

describe("정책뉴스 과거 기간 검색", () => {
  const start = "2026-12-05";
  const end = "2026-12-11";
  const entry = (i: number, date = end) => `<li><a href="/news/policyNewsView.do?newsId=${100000000 + i}">
    <span class="text"><strong>가상 기사 ${i}</strong>
    <span class="source"><span>${date}</span><span>가상부</span></span></span></a></li>`;
  const firstTen = Array.from({ length: 10 }, (_, i) => entry(i)).join("");
  const page = (index: number, total: number, rows: string) => `
    <form id="mainForm"><input name="period" value="direct"><input name="startDate" value="${start}">
      <input name="endDate" value="${end}"><input name="pageIndex" value="${index}"></form>
    <div class="article_body">
      <div class="sch_brief"><strong>${total}</strong></div>
      <div class="list_type"><ul>${rows}</ul></div>
      <div class="paging">${Array.from({ length: Math.ceil(total / 10) }, (_, i) =>
        `<span class="num${i + 1 === index ? " on" : ""}"><a>${i + 1}</a></span>`).join("")}</div>
    </div>`;
  const first = page(1, 11, firstTen);
  const final = page(2, 11, entry(10, start));
  const single = page(1, 1, entry(1));
  const response = (value: string) => new Response(value, { headers: { "content-type": "text/html" } });
  function pages(second: string, rules = robots) {
    const deps = fixture(first, rules);
    deps.fetch.mockImplementation(async (input) => {
      const path = new URL(String(input));
      if (path.pathname === "/robots.txt") return new Response(rules);
      return response(path.searchParams.get("pageIndex") === "1" ? first : second);
    });
    return deps;
  }

  it("시작·종료일을 포함해 모든 페이지를 순서대로 읽고 허용 여부는 매 주소마다 확인한다", async () => {
    const deps = pages(final);
    const results = await collectPolicyWeekListings(start, end, deps);
    expect(results).toHaveLength(11);
    expect(results[0].publishedAt).toBe(end + "T00:00:00+09:00");
    expect(results[10].publishedAt).toBe(start + "T00:00:00+09:00");
    expect(results[10].discoveredAt).toBe(now().toISOString());
    expect(deps.fetch.mock.calls.map(([input]) => String(input))).toEqual([
      "https://www.korea.kr/robots.txt",
      ...[1, 2].map(i => `https://www.korea.kr/news/policyNewsList.do?period=direct&startDate=${start}&endDate=${end}&pageIndex=${i}`),
    ]);
    const blocked = pages(final, "User-agent: *\nDisallow: /news/policyNewsList.do*pageIndex=2");
    await expect(collectPolicyWeekListings(start, end, blocked)).rejects.toMatchObject({ code: "ROBOTS_DISALLOWED" });
    expect(blocked.fetch).toHaveBeenCalledTimes(2);
  });

  it("검증된 0건과 잘못된 응답을 구분한다", async () => {
    await expect(collectPolicyWeekListings(start, end, fixture(page(1, 0, "")))).resolves.toEqual([]);
    await expect(collectPolicyWeekListings(start, end, fixture(page(1, 0, entry(1)))))
      .rejects.toMatchObject({ code: "INVALID_ARTICLE_METADATA" });
  });

  it("개별 불허 행은 내용 없이 집계하고 나머지 적격 행을 보존한다", async () => {
    const onListingRejected = vi.fn();
    const list = page(1, 3, entry(1) + entry(2).replace("가상부", "") + entry(3).replace("가상 기사", "&lt;보기&gt;"));
    const rows = await collectPolicyWeekListings(start, end, { ...fixture(list), onListingRejected });
    expect(rows.map(r => r.externalId)).toEqual(["100000001"]);
    expect(onListingRejected.mock.calls).toEqual([[{ page: 1, count: 2 }]]);
  });

  it.each([
    ["기간 응답 무시", single.replace(start, "2026-11-20")],
    ["기간 밖 기사", page(1, 1, entry(1, "2026-12-04"))],
    ["잘못된 발행일", page(1, 1, entry(1, "2026-11-31"))],
    ["목록 중복", page(1, 2, entry(1) + entry(1))],
    ["외부 링크", single.replace("/news/", "https://other.example/news/")],
    ["페이지 수 초과", page(1, 161, firstTen)],
    ["일부 누락", page(1, 2, entry(1))],
    ["상충하는 건수", single.replace("<strong>1</strong>", "<strong>1</strong><strong>2</strong>")],
    ["날짜 입력 누락", single.replace("startDate", "dummy")],
    ["페이지 안내 누락", first.replace("paging", "dummy")],
  ])("%s는 부분 결과를 반환하지 않는다", async (_, data) => {
    const deps = fixture(data);
    await expect(collectPolicyWeekListings(start, end, deps)).rejects.toMatchObject({ code: "INVALID_ARTICLE_METADATA" });
    expect(deps.fetch).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["무한 페이지", first], ["기사 중복", page(2, 11, entry(1))], ["총수 변경", page(2, 12, entry(10) + entry(11))],
  ])("두 번째 페이지의 %s을 감지한다", async (_, second) => {
    const deps = pages(second);
    await expect(collectPolicyWeekListings(start, end, deps)).rejects.toMatchObject({ code: "INVALID_ARTICLE_METADATA" });
    expect(deps.fetch).toHaveBeenCalledTimes(3);
  });

  it("일부 페이지 조회 후 네트워크 오류가 나면 해당 주 수집에 실패한다", async () => {
    const deps = pages(final);
    deps.fetch.mockResolvedValueOnce(new Response(robots)).mockResolvedValueOnce(response(first))
      .mockRejectedValueOnce(new Error("외부 오류"));
    await expect(collectPolicyWeekListings(start, end, deps)).rejects.toMatchObject({ message: "SOURCE_UNAVAILABLE" });
    expect(deps.fetch).toHaveBeenCalledTimes(3);
  });

  it.each([[end, start], ["2026-12-04", end], ["2026-11-31", "2026-12-01"], [end, "2026-12-12"]])(
    "미완료·잘못된 주간 %s~%s는 목록과 원문 모두 요청하지 않는다", async (from, until) => {
      const deps = fixture(single);
      await expect(collectPolicyWeekListings(from, until, deps)).rejects.toMatchObject({ code: "FULL_TEXT_NOT_ALLOWED" });
      await expect(collectPolicyWeekArticle(url, from, until, deps)).rejects.toMatchObject({ code: "FULL_TEXT_NOT_ALLOWED" });
      expect(deps.fetch).not.toHaveBeenCalled();
    });

  it("하루만 선택해도 KST 자정 전과 자정 후를 구분한다", async () => {
    const data = single.replace(start, end);
    const deps = fixture(data);
    await expect(collectPolicyWeekListings(end, end, { ...deps, now: () => new Date("2026-12-11T14:59:59Z") }))
      .rejects.toMatchObject({ code: "FULL_TEXT_NOT_ALLOWED" });
    await expect(collectPolicyWeekListings(end, end, { ...deps, now: () => new Date("2026-12-11T15:00:00Z") }))
      .resolves.toHaveLength(1);
  });

  it("기간 검색도 noai와 중단 신호를 존중한다", async () => {
    await expect(collectPolicyWeekListings(start, end, fixture('<meta name="robots" content="noai">' + single)))
      .rejects.toMatchObject({ code: "FULL_TEXT_NOT_ALLOWED" });
    const deps = fixture(single);
    await expect(collectPolicyWeekListings(start, end, { ...deps, signal: AbortSignal.abort() }))
      .rejects.toMatchObject({ code: "COLLECTION_TIMEOUT" });
    expect(deps.fetch).not.toHaveBeenCalled();
  });

  const edited = (value: string) => html.replace('"datePublished"', `"dateModified":"${value}","datePublished"`);
  it.each([
    ["기간 이후 수정", edited("2026-12-11T15:00:00Z")],
    ["수정 시각 불명", edited("n/a")],
    ["발행 전 수정", edited("2026-12-10")],
    ["수정 메타", html.replace("<head>", '<head><meta property="article:modified_time" content="2026-12-12T04:00:00+09:00">')],
    ["서로 다른 수정 신호", edited("2026-12-11").replace("<head>", '<head><meta name="dateModified" content="2026-12-12">')],
    ["잘못된 수정일", edited("2026.12-11")],
    ["화면 표시", html.replace("2026.12.11</span>", "2026.12.11</span><span>최종수정일: 2026.12.12</span>")],
  ])("주간 원문에서 %s을 거절한다", async (_, data) => {
    await expect(collectPolicyWeekArticle(url, start, end, fixture(data))).rejects.toMatchObject({ code: "INVALID_ARTICLE_METADATA" });
  });

  it("주간 원문은 기존 이용 조건과 원발행일을 검증하고 기간 내 명시적 수정만 허용한다", async () => {
    await expect(collectPolicyWeekArticle(url, start, "2026-12-10", fixture())).rejects.toMatchObject({ code: "INVALID_ARTICLE_METADATA" });
    await expect(collectPolicyWeekArticle(url, start, end, fixture(html.replace(license, ""))))
      .rejects.toMatchObject({ code: "FULL_TEXT_NOT_ALLOWED" });
    await expect(collectPolicyWeekArticle(url, start, end, fixture(edited("2026-12-11T14:59:59Z"))))
      .resolves.toMatchObject({ publishedAt: "2026-12-11T16:23:00+09:00" });
    await expect(collectPolicyWeekArticle(url, end, end, fixture())).resolves.toMatchObject({
      fullText: { collectedAt: now().toISOString() },
    });
  });
});
