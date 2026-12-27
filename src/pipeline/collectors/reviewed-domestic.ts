import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import type { CheerioAPI } from "cheerio";
import robotsParser from "robots-parser";
import { CollectorError } from "./collector-error";
import {
  fetchFullTextResource, FullTextCollectionError, readLimitedBytes, readReviewedHtml, rejectGatedHtml,
  type CollectedArticleFullText, type FullTextCollectorDependencies,
} from "./full-text-collector";
import {
  FULL_TEXT_COLLECTOR_USER_AGENT, fullTextSourcePolicySchema, type FullTextSourcePolicy,
} from "./full-text-policy";
import { lookupPublicAddresses } from "./network-safety";

const kmcc = {
  url: "https://m.korea.kr/briefing/pressReleaseView.do?newsId=156794978",
  canonical: "https://www.korea.kr/briefing/pressReleaseView.do?newsId=156794978",
  id: "156794978",
  title: "청소년 소셜미디어 과의존 대응, 우리 사회에 맞는 해법 찾는다",
  publisher: "방송미디어통신위원회 · 대한민국 정책브리핑",
  publishedAt: "2026-12-22T15:40:00+09:00",
  publishedAtPrecision: "instant",
} as const;
const opennet = {
  url: "https://www.opennet.or.kr/28171",
  id: "28171",
  title: "[토론문][JTBC 이가혁 라이브] 국가가 나선 ‘청소년 SNS 제한’…보호인가 통제인가",
  publisher: "오픈넷 · 오경미 연구원",
  publishedAt: "2026-12-23T00:00:00+09:00",
  publishedAtPrecision: "date",
} as const;
const documents = { "kmcc-briefing": kmcc, "opennet-analysis": opennet };
type SourceId = keyof typeof documents;
const kogl = "https://www.kogl.or.kr/info/license.do";

function policyFor(sourceId: SourceId, policyReferenceUrls: string[], notes: string) {
  const item = fullTextSourcePolicySchema.parse({
    sourceId, notes, policyReferenceUrls, allowedOrigins: [new URL(documents[sourceId].url).origin],
    accessReviewedAt: "2026-12-26T06:50:00Z", fullTextUseAllowed: true,
    retentionDays: 1, timeoutMs: 15_000, maxRedirects: 0, maxTextCharacters: 18_000,
    maxResponseBytes: sourceId === "opennet-analysis" ? 600_000 : 500_000,
  });
  Object.freeze(item.policyReferenceUrls);
  Object.freeze(item.allowedOrigins);
  return Object.freeze(item);
}

// Document-level review only, never a grant for arbitrary articles at these origins.
const policies = {
  "kmcc-briefing": policyFor("kmcc-briefing", [
    "https://www.korea.kr/guide/copyRight.do", kogl, kmcc.url,
  ], "방미통위 156794978 공공누리 1유형 본문 텍스트만 사용. 출처 표시, 첨부 제외."),
  "opennet-analysis": policyFor("opennet-analysis", [opennet.url],
    "오픈넷 28171 별도 표시 없는 토론문. 오픈넷 및 오경미 연구원 표시. 영상·사진 제외."),
};
export const REVIEWED_DOMESTIC_POLICIES: ReadonlyMap<string, FullTextSourcePolicy> =
  new Map(Object.entries(policies));

export const clean = (text: string) => text.normalize("NFC").replace(/\s+/gu, " ").trim();
const hidden = '[hidden], [aria-hidden="true" i]';

function checkPage($: CheerioAPI, url: string) {
  if ($('link[rel="canonical"]').length !== 1 || $('link[rel="canonical"]').attr("href") !== url) {
    throw new FullTextCollectionError("INVALID_ARTICLE_METADATA");
  }
  if (/["']isAccessibleForFree["']\s*:\s*["']?false/i.test($.html()) ||
      $('[itemprop="isAccessibleForFree" i][content="false" i]').length) {
    throw new FullTextCollectionError("PAYWALL_DETECTED");
  }
  $("script,style,noscript,template").remove();
  const body = $("body");
  rejectGatedHtml($.html(body).replace(/<!--[\s\S]*?-->/gu, ""));
  const text = body.text().normalize("NFKC").replace(/[\s\p{Cf}]/gu, "");
  rejectGatedHtml(text);
  if ($('input[type="password"],.login-wall,.login-required,.members-only').length ||
      /로그인(?:하세요|해야|이필요|을?한후)|회원전용|회원가입후/u.test(text)) {
    throw new FullTextCollectionError("AUTHENTICATION_REQUIRED");
  }
  if (/구독(?:자전용|후|이필요)|유료(?:결제|서비스|기사)|결제후/u.test(text)) {
    throw new FullTextCollectionError("PAYWALL_DETECTED");
  }
  const restrictedUse = /(?:AI|인공지능|기계|모델|자동).{0,8}(?:학습|분석|크롤링|제공|전송|전달|수집|학습용데이터|활용|입력)(?:을|를|은|는|이|가|에)?(?:제한|금지|금합|불허|안됨|할수없|허용하지않)/iu;
  if (restrictedUse.test(text) ||
      /무단(?:복제|배포|전재|활용|사용|이용|수집|전송|게시|가공)|제[2-9]유형|CC-?BY-(?:NC|ND|SA)|사전(?:동의|허가|허락)|notforaitraining/iu.test(text) ||
      /(?:크롤링|AI|인공지능|기계학습|모델학습|텍스트|자료|저작물|이글|이기사|데이터수집|전재|재배포|복제|저장|재사용).{0,17}(?:금지|불가|제한함|허용하지|허용되지|불허)/iu.test(text) ||
      /allrightsreserved/iu.test(text.replace("©MinistryofCulture,SportsandTourism.Allrightsreserved", ""))) {
    throw new FullTextCollectionError("FULL_TEXT_NOT_ALLOWED");
  }
}

export function requireVisible($: CheerioAPI, selector: string) {
  const node = $(selector);
  const scope = node.parents().addBack().add(node.find("*"));
  if (node.length !== 1 || scope.is(hidden) || scope.toArray().some((el) =>
    /display\s*:\s*none|visibility\s*:\s*hidden/iu.test($(el).attr("style") ?? ""))) {
    throw new FullTextCollectionError("FULL_TEXT_NOT_ALLOWED");
  }
  return node;
}

export function parseBriefing($: CheerioAPI, expected: {
  title: string; canonical: string; publishedAt: string; lineCount?: number;
} = { ...kmcc, lineCount: 26 }) {
  // The published JSON-LD contains trailing JS comments, not strictly valid JSON.
  const ld = $('script[type="application/ld+json"]');
  if (ld.length !== 1 || ld.text().match(/"datePublished"\s*:/g)?.length !== 1 ||
      ld.text().match(/"datePublished"\s*:\s*"([^"]+)"/u)?.[1] !== expected.publishedAt ||
      !/"author"\s*:\s*\{[^}]*"name"\s*:\s*"방송미디어통신위원회"/u.test(ld.text())) {
    throw new FullTextCollectionError("INVALID_ARTICLE_METADATA");
  }
  checkPage($, expected.canonical);
  const body = $(".article_body .view_cont");
  if (body.length !== 1 || body.attr("data-title") !== "방송미디어통신위원회" ||
      clean($(".article_head > h1").text()) !== expected.title ||
      clean($(".article_head .info").text()) !== expected.publishedAt.slice(0, 10).replaceAll("-", ".") + " 방송미디어통신위원회") {
    throw new FullTextCollectionError("INVALID_ARTICLE_METADATA");
  }
  const mark = requireVisible($, ".article_body .view_cont .kogl .type");
  const image = mark.find("a > img");
  if ($(".kogl").length !== 1 || $('img[src*="open_type" i],img[alt*="공공누리"]').length !== 1 ||
      image.length !== 1 || image.parent().attr("href") !== kogl ||
      image.attr("src") !== "/images/common/open_type_01.png" ||
      image.attr("alt") !== "공공누리 공공저작물 자유이용허락 1유형 출처표시" ||
      clean(mark.text()) !== "이 자료는 텍스트에 한하여 공공누리 제1유형(출처표시)의 조건에 따라 이용할 수 있습니다.") {
    throw new FullTextCollectionError("FULL_TEXT_NOT_ALLOWED");
  }
  const boundary = body.children("p.remark_briefing");
  if (boundary.length !== 1 ||
      clean(boundary.text()) !== "“이 자료는 방송미디어통신위원회의 보도자료를 전재하여 제공함을 알려드립니다.”") {
    throw new FullTextCollectionError("ARTICLE_BODY_NOT_FOUND");
  }
  // Only the text and line breaks preceding the reprint notice belong to the release.
  const lines: string[] = [];
  for (const node of body.contents()) {
    if (node === boundary[0]) break;
    if (node.type === "text") {
      const line = clean(node.data);
      if (line) lines.push(line);
    } else if (!$(node).is("br")) throw new FullTextCollectionError("ARTICLE_BODY_NOT_FOUND");
  }
  if (lines[0] !== expected.title || (expected.lineCount !== undefined && lines.length !== expected.lineCount)) {
    throw new FullTextCollectionError("ARTICLE_BODY_NOT_FOUND");
  }
  return lines.join("\n");
}

export function reviewedAnalysisBody($: CheerioAPI, url: string) {
  checkPage($, url);
  const footer = requireVisible($, "footer");
  if (!clean(footer.text()).endsWith(
    "별도 표시가 없는 한 오픈넷에 게시된 내용은 출처와 저자 표시만 정확히 하시면 자유롭게 이용하실 수 있습니다.")) {
    throw new FullTextCollectionError("FULL_TEXT_NOT_ALLOWED");
  }
  // The CMS inserts empty, aria-hidden spacers. Never exempt a text-bearing block.
  $(".et_pb_post_content > div.wp-block-spacer:empty").remove();
  return requireVisible($, ".et_pb_post_content");
}

function parseAnalysis($: CheerioAPI) {
  const body = reviewedAnalysisBody($, opennet.url);
  const paragraphs = body.children("p.wp-block-paragraph");
  const lines = paragraphs.toArray().map(el => clean($(el).text()));
  if (clean($("h1.entry-title").text()) !== opennet.title ||
      clean($(".published").first().text()) !== "Dec 23, 2026" ||
      !lines[0]?.startsWith("2026년 12월 18일 오경미 오픈넷 연구원이 ")) {
    throw new FullTextCollectionError("INVALID_ARTICLE_METADATA");
  }
  if (lines.length !== 41 || lines.some(line => !line) || lines[1] !== "▶ 영상 다시보기" ||
      lines[40] !== "English version" || body.find("p").length !== 41 ||
      body.contents().toArray().some(node => node.type === "text" && clean(node.data)) ||
      body.children().not("p.wp-block-paragraph,figure.wp-block-image,div.taxonomy-post_tag,div.on-print-actions").length ||
      paragraphs.find("*").not("strong,span,a").length) {
    throw new FullTextCollectionError("ARTICLE_BODY_NOT_FOUND");
  }
  // These two checked navigation labels are not part of the interview.
  return [lines[0], ...lines.slice(2, -1)].join("\n");
}

const nextAt = new Map<SourceId, number>();
const userAgent = FULL_TEXT_COLLECTOR_USER_AGENT;

async function fetchPage(id: SourceId, deps: FullTextCollectorDependencies, signal: AbortSignal) {
  const policy = policies[id];
  const url = documents[id].url;
  const rulesUrl = new URL("/robots.txt", url).href;
  const lookup = deps.lookup ?? lookupPublicAddresses;
  let interval = 1_000;
  const spaced: typeof fetch = async (target, init) => {
    while ((nextAt.get(id) ?? 0) > Date.now()) {
      await delay((nextAt.get(id) ?? 0) - Date.now(), undefined, { signal });
    }
    signal.throwIfAborted();
    nextAt.set(id, Date.now() + interval);
    return (deps.fetch ?? fetch)(target, init);
  };
  const client = { fetch: spaced, lookup, userAgent };
  const rulesReply = await fetchFullTextResource(rulesUrl, policy, client, signal, "text/plain");
  if (rulesReply.response.status !== 200 ||
      !/^text\/plain(?:;|$)/i.test(rulesReply.response.headers.get("content-type") ?? "")) {
    throw new FullTextCollectionError("ROBOTS_DISALLOWED");
  }
  const { text } = await readLimitedBytes(rulesReply.response, 128_000);
  const rules = robotsParser(rulesUrl, text);
  interval = Math.max(interval, (rules.getCrawlDelay(userAgent) ?? 0) * 1_000);
  if (!/^user-agent[ \t]*:[ \t]*[^\s#]+/imu.test(text) || rules.isAllowed(url, userAgent) !== true ||
      !Number.isFinite(interval) || interval >= policy.timeoutMs) {
    throw new FullTextCollectionError("ROBOTS_DISALLOWED");
  }
  nextAt.set(id, Math.max(nextAt.get(id) ?? 0, Date.now() + interval));
  const { response } = await fetchFullTextResource(url, policy, client, signal, "text/html");
  return readReviewedHtml(response, policy.maxResponseBytes, signal);
}

export async function collectReviewedDomestic(
  sourceId: SourceId, dependencies: FullTextCollectorDependencies = {},
): Promise<{
  title: string; publisher: string; publishedAt: string;
  publishedAtPrecision: "instant" | "date"; fullText: CollectedArticleFullText;
}> {
  if (sourceId !== "kmcc-briefing" && sourceId !== "opennet-analysis") {
    throw new FullTextCollectionError("FULL_TEXT_NOT_ALLOWED");
  }
  const policy = policies[sourceId];
  const { title, publisher, publishedAt, publishedAtPrecision, url, id } = documents[sourceId];
  const deadline = AbortSignal.timeout(policy.timeoutMs);
  const signal = dependencies.signal ? AbortSignal.any([dependencies.signal, deadline]) : deadline;
  try {
    signal.throwIfAborted();
    const { $, byteLength } = await fetchPage(sourceId, dependencies, signal);
    signal.throwIfAborted();
    const bodyText = (sourceId === "kmcc-briefing" ? parseBriefing : parseAnalysis)($);
    const count = Array.from(bodyText).length;
    if (count < 1_000) throw new FullTextCollectionError("ARTICLE_BODY_NOT_FOUND");
    if (count > policy.maxTextCharacters) throw new FullTextCollectionError("RESPONSE_TOO_LARGE");
    const collected = dependencies.now?.() ?? new Date();
    if (collected.getTime() < Date.parse(policy.accessReviewedAt)) {
      throw new FullTextCollectionError("FULL_TEXT_NOT_ALLOWED");
    }
    return {
      title, publisher, publishedAt, publishedAtPrecision,
      fullText: {
        sourceId, articleId: sourceId + ":" + id, canonicalUrl: url, finalUrl: url,
        bodyText, bodySha256: createHash("sha256").update(bodyText).digest("hex"),
        responseBytes: byteLength, collectedAt: collected.toISOString(),
        retentionUntil: new Date(collected.getTime() + policy.retentionDays * 86_400_000).toISOString(),
        permission: {
          accessReviewedAt: policy.accessReviewedAt, policyReferenceUrls: policy.policyReferenceUrls,
          fullTextUseAllowed: true,
        },
      },
    };
  } catch (error) {
    if (signal.aborted) throw new FullTextCollectionError("COLLECTION_TIMEOUT");
    if (error instanceof FullTextCollectionError) throw error;
    if (error instanceof CollectorError && error.code === "UNSAFE_SOURCE_URL") {
      throw new FullTextCollectionError("UNSAFE_SOURCE_URL");
    }
    throw new FullTextCollectionError("SOURCE_UNAVAILABLE");
  }
}
