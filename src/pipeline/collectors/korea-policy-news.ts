import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

import type { CheerioAPI } from "cheerio";
import robotsParser from "robots-parser";
import { z } from "zod";

import {
  articleInputSchema, getPublicationDateKst, isoTimestampSchema, publicationDateKstSchema, type ArticleInput,
} from "../../contracts";
import { CollectorError } from "./collector-error";
import {
  fetchFullTextResource,
  FullTextCollectionError,
  readLimitedBytes,
  readReviewedHtml,
  rejectGatedHtml,
  type CollectedArticleFullText,
  type FullTextCollectorDependencies,
} from "./full-text-collector";
import { FULL_TEXT_COLLECTOR_USER_AGENT, fullTextSourcePolicySchema } from "./full-text-policy";
import { lookupPublicAddresses } from "./network-safety";

const articleUrl = /^https:\/\/www\.korea\.kr\/news\/policyNewsView\.do\?newsId=(\d{9})$/;
const listUrl = "https://www.korea.kr/news/policyNewsList.do";
const robotsUrl = "https://www.korea.kr/robots.txt";
const licenseUrl = "https://www.kogl.or.kr/info/license.do";
const attribution = "이 자료는 텍스트에 한하여 공공누리 제1유형(출처표시)의 조건에 따라 이용할 수 있습니다.";

export function policyNewsId(url: string): string | undefined {
  return typeof url === "string" ? articleUrl.exec(url)?.[1] : undefined;
}

// Local inspection only. Never add this origin to a blanket full-text registry.
export const KOREA_POLICY_NEWS_POLICY = Object.freeze(fullTextSourcePolicySchema.parse({
  sourceId: "korea-policy-news",
  fullTextUseAllowed: true,
  allowedOrigins: ["https://www.korea.kr"],
  accessReviewedAt: "2026-12-12T07:25:00Z",
  policyReferenceUrls: ["https://www.korea.kr/guide/copyRight.do", licenseUrl],
  retentionDays: 1,
  timeoutMs: 15_000,
  maxResponseBytes: 500_000,
  maxTextCharacters: 18_000,
  maxRedirects: 0,
  notes: "정책브리핑 정책뉴스 중 제1유형 표시를 건별 확인한 텍스트만 출처를 표시해 이용. 사진·캡션·첨부 제외.",
}));

const policy = KOREA_POLICY_NEWS_POLICY;
const userAgent = FULL_TEXT_COLLECTOR_USER_AGENT;
Object.freeze(policy.allowedOrigins);
Object.freeze(policy.policyReferenceUrls);

// A single local process may inspect several URLs. Space robots and HTML requests alike.
let nextRequestAt = 0;
let intervalMs = 1_000;
async function rateLimitedFetch(
  request: typeof fetch, input: RequestInfo | URL, init?: RequestInit,
) {
  while (Date.now() < nextRequestAt) {
    await delay(nextRequestAt - Date.now(), undefined, { signal: init?.signal ?? undefined });
  }
  init?.signal?.throwIfAborted();
  nextRequestAt = Date.now() + intervalMs;
  return request(input, init);
}

function compactNotice(text: string): string {
  return text.normalize("NFKC").replace(/[\s\p{Cf}]/gu, "");
}

const conflictingRights = [
  /(?:공공누리|KOGL)(?:제?[02-9]|유형[02-9])|제?[02-9]유형|CC-?BY-?(?:NC|ND|SA)/iu,
  /무단(?:전재|전송|복제|재배포|배포|이용|사용|게시|수집|가공)/u,
  /(?:사전|별도)(?:동의|허락|허가|승인)(?:없이|[이가]?필요|[을를]?받|후)/u,
  /allrightsreserved|notforaitraining/iu,
];

const publicationTerms = /기사|본문|텍스트|게시물|저작물|콘텐츠|문서|자료|보도|원문|글|article|content/iu;
const restricted = /금지|금합|금한|금하|금함|불가|불허|제한|허용하지|허용되지|할수없|안됩|안됨/u;

function hasConflictingRights(text: string): boolean {
  const notice = compactNotice(text);
  if (conflictingRights.some((restriction) => restriction.test(notice))) return true;
  const reuse = /전재|전송|복제|배포|수집|저장|보관|가공|변경|상업적?이용|영리목적|크롤링|기계학습|모델학습/u;
  const aiUse = /(?:AI|인공지능).{0,24}(?:학습|분석|활용|이용|제공|입력|사용)/iu;
  return notice.split(/[.!?]/u).some((sentence) =>
    restricted.test(sentence) && (reuse.test(sentence) || aiUse.test(sentence) ||
      (publicationTerms.test(sentence) && /이용|사용|활용|복사|인용/u.test(sentence))));
}

function checkPhotoCaption(text: string) {
  // Match the complete photo-only notice, or the wire-service credit at
  // the end of an actual photo caption. Never discard an article restriction.
  const caption = text.normalize("NFC").replace(/[\s\p{Cf}]/gu, "");
  const photoOnly = /^(?:이|본|해당)?(?:사진|이미지)의?(?:(?:AI|인공지능)(?:학습|활용|전송)|(?:무단)?전재(?:(?:및|[-·])재배포)?)금지\.?$/iu;
  if (photoOnly.test(caption)) return;
  const agencyCredit = /\(?[ⓒ©][가-힣A-Za-z0-9]{1,24}[,，]무단전재(?:및|[-·])재배포금지\)?\.?$/u;
  const remaining = compactNotice(publicationTerms.test(compactNotice(caption))
    ? caption : caption.replace(agencyCredit, ""));
  if (hasConflictingRights(remaining) || restricted.test(remaining)) {
    throw new FullTextCollectionError("FULL_TEXT_NOT_ALLOWED");
  }
}

function checkTextLicenseAndRemovePhotos($: CheerioAPI) {
  const mark = $(".article_footer .kogl .type");
  const image = mark.find("a > img");
  const scope = $("body");
  const hidden = '[hidden], [aria-hidden="true" i]';
  if (
    $(".kogl").length !== 1 ||
    scope.find('img[src*="open_type" i], img[alt*="공공누리"]').length !== 1 ||
    mark.length !== 1 || mark.find("img").length !== 1 ||
    image.parent().attr("href") !== licenseUrl ||
    image.attr("src") !== "/images/v5/common/open_type_01.png" ||
    image.attr("alt") !== "공공누리 공공저작물 자유이용허락 1유형 출처표시" ||
    mark.children("span").length !== 1 || mark.find("a").length !== 1 ||
    mark.find(hidden + ",script,style").length > 0 || mark.closest(hidden).length > 0 ||
    mark.parents().addBack().add(mark.find("[style]")).toArray().some((element) =>
      /display\s*:\s*none|visibility\s*:\s*hidden/iu.test($(element).attr("style") ?? "")) ||
    mark.text().replace(/\s+/gu, " ").trim() !== attribution
  ) throw new FullTextCollectionError("FULL_TEXT_NOT_ALLOWED");

  // Check every KOGL mark first. Photo-specific credits don't license the article
  // and may only be ignored when both the photo and its caption are discarded.
  scope.find("script,style,template").remove();
  const captions = $('.article_body .view_cont .imageWrap > figure:has(img[src]:not([src=""])) > figcaption');
  for (const caption of captions) checkPhotoCaption($(caption).text());
  captions.remove();
  // The site's fixed copyright line is separate from the article's KOGL
  // notice. A changed or additional restriction still requires review.
  const siteCredit = $("body > footer.footer#footer > div.container > div.foot_btm > p.copy");
  if (siteCredit.length === 1 &&
      siteCredit.text().replace(/\s+/gu, " ").trim() === "© Ministry of Culture, Sports and Tourism . All rights reserved") {
    siteCredit.remove();
  }
  // Only a complete, unambiguous policy paragraph about collecting personal
  // information is unrelated to reuse rights. Keep it in the extracted text.
  const rightsScope = scope.clone();
  const privacyPolicy = /^(?:(?:학교|정부|교육부|개인정보보호위원회|사업자)[이가은는])?(?:(?:학생|아동|이용자)의)?개인정보수집을제한(?:한다|했다|합니다|했습니다)\.?$/u;
  rightsScope.find(".article_body .view_cont p")
    .filter((_, paragraph) => privacyPolicy.test(compactNotice($(paragraph).text())))
    .remove();
  if (hasConflictingRights(rightsScope.text())) {
    throw new FullTextCollectionError("FULL_TEXT_NOT_ALLOWED");
  }
}

function checkAccess($: CheerioAPI) {
  // A gate can be an ancestor, a sibling overlay or text split across tags.
  const visible = $("body").clone();
  visible.find("script,style,template").remove();
  // The comment widget contains an inert login form in an HTML comment.
  // Ignore only that comment, never an actual form or a visible prompt.
  visible.find("div.ac_livere")
    .filter((_, widget) => !$(widget).closest(".article_body").length)
    .contents()
    .filter((_, node) => node.type === "comment" && /<form\b[^>]*login/iu.test(node.data))
    .remove();
  rejectGatedHtml(Object.values($("html").attr() ?? {}).join(" "));
  rejectGatedHtml($.html(visible));
  const message = compactNotice(visible.text());
  rejectGatedHtml(message);
  if (
    visible.find('input[type="password"], .login-required, .login-wall, .members-only').length ||
    /로그인[이을]?(?:필요|한후|하셔야|해야|해주|하세요|하시면|하여)|회원(?:가입(?:이?필요|후)|전용|만(?:열람|접근|읽))|(?:sign|log)intoread/iu.test(message)
  ) {
    throw new FullTextCollectionError("AUTHENTICATION_REQUIRED");
  }
  if (/유료(?:기사|콘텐츠|서비스|결제)|구독(?:자전용|이?필요|후|하셔야|해야|하시면)|결제후|subscribetoread/iu.test(message)) {
    throw new FullTextCollectionError("PAYWALL_DETECTED");
  }
  for (const element of $('[itemprop="isAccessibleForFree" i], meta[name="isAccessibleForFree" i]')) {
    const value = $(element).attr("content") ?? $(element).text();
    if (value.trim().toLowerCase() !== "true") throw new FullTextCollectionError("PAYWALL_DETECTED");
  }
  if ($(".article_body").length !== 1) throw new FullTextCollectionError("ARTICLE_BODY_NOT_FOUND");
}

const schema = z.object({
  "@type": z.literal("NewsArticle"),
  author: z.object({ name: z.string().trim().min(1).max(200) }),
  datePublished: isoTimestampSchema.refine((date) => date.endsWith("+09:00")),
});

function readStructuredArticles($: CheerioAPI) {
  return $('script[type="application/ld+json" i]').toArray().flatMap((element) => {
    try {
      const data: unknown = JSON.parse($(element).text(), (key: string, value: unknown) => {
        if (key === "isAccessibleForFree" && value !== true &&
            !(typeof value === "string" && value.trim().toLowerCase() === "true")) {
          throw new FullTextCollectionError("PAYWALL_DETECTED");
        }
        return value;
      });
      return typeof data === "object" && data && "@type" in data && data["@type"] === "NewsArticle"
        ? [data] : [];
    } catch (error) {
      if (error instanceof FullTextCollectionError) throw error;
      throw new FullTextCollectionError("INVALID_ARTICLE_METADATA");
    }
  });
}

function parseMetadata($: CheerioAPI, articles: readonly unknown[], url: string, now: Date) {
  function meta(property: string) {
    const tags = $('meta[property="' + property + '"]');
    return tags.length === 1 ? tags.attr("content")?.trim() : undefined;
  }
  const title = meta("og:title");
  const dates = $(".article_head .variety .info > span").first().text().trim();
  const parsed = schema.safeParse(articles[0]);
  if (
    meta("og:url") !== url || meta("article:section") !== "정책뉴스" ||
    !title || title.length > 500 || /[<>\r\n]/.test(title) ||
    articles.length !== 1 || !parsed.success || /[<>\r\n]/.test(parsed.data.author.name) ||
    parsed.data.datePublished.slice(0, 10) !== dates.replaceAll(".", "-") ||
    Date.parse(parsed.data.datePublished) > now.getTime()
  ) throw new FullTextCollectionError("INVALID_ARTICLE_METADATA");
  return { title, publisher: parsed.data.author.name, publishedAt: parsed.data.datePublished };
}

function articleText($: CheerioAPI): string {
  const body = $(".article_body .view_cont");
  if (body.length !== 1) throw new FullTextCollectionError("ARTICLE_BODY_NOT_FOUND");
  body.find("script,style,noscript,template,form,iframe,nav,aside,figure,figcaption,.imageWrap,.caption,img,video,audio,svg,[hidden]").remove();
  body.find("br").replaceWith("\n");
  body.find("th,td").append(" ");
  body.find("p,div,h1,h2,h3,h4,h5,h6,li,blockquote,caption,tr").append("\n");
  const text = body.text().normalize("NFC").split(/\r?\n/u)
    .map((line) => line.replace(/\s+/gu, " ").trim())
    .filter((line) => line && !/^문의\s*[:：]/u.test(line))
    .join("\n");
  const length = Array.from(text).length;
  if (length < 1_000) throw new FullTextCollectionError("ARTICLE_BODY_NOT_FOUND");
  if (length > policy.maxTextCharacters) throw new FullTextCollectionError("RESPONSE_TOO_LARGE");
  return text;
}

type WeekRobots = { rules?: ReturnType<typeof robotsParser> };

async function readPage(url: string, dependencies: FullTextCollectorDependencies, week?: WeekRobots) {
  const deadline = AbortSignal.timeout(policy.timeoutMs);
  const signal = dependencies.signal ? AbortSignal.any([dependencies.signal, deadline]) : deadline;
  const request = {
    fetch: rateLimitedFetch.bind(null, dependencies.fetch ?? fetch),
    lookup: dependencies.lookup ?? lookupPublicAddresses,
    userAgent,
  };
  try {
    signal.throwIfAborted();
    let rules = week?.rules;
    if (!rules) {
      const robots = await fetchFullTextResource(robotsUrl, policy, request, signal, "text/plain");
      if (robots.response.status !== 200 || !/^text\/plain(?:;|$)/i.test(robots.response.headers.get("content-type") ?? "")) {
        throw new FullTextCollectionError("ROBOTS_DISALLOWED");
      }
      const { text } = await readLimitedBytes(robots.response, 128_000);
      if (!/^user-agent[ \t]*:[ \t]*[^\s#]+/imu.test(text)) throw new FullTextCollectionError("ROBOTS_DISALLOWED");
      rules = robotsParser(robotsUrl, text);
      if (week) week.rules = rules;
    }
    if (rules.isAllowed(url, userAgent) !== true) {
      throw new FullTextCollectionError("ROBOTS_DISALLOWED");
    }
    const pauseMs = (rules.getCrawlDelay(userAgent) ?? 0) * 1_000;
    if (!Number.isFinite(pauseMs) || pauseMs >= policy.timeoutMs) throw new FullTextCollectionError("ROBOTS_DISALLOWED");
    intervalMs = Math.max(1_000, pauseMs);
    nextRequestAt = Math.max(nextRequestAt, Date.now() + pauseMs);
    const { response } = await fetchFullTextResource(url, policy, request, signal, "text/html");
    const { $, byteLength } = await readReviewedHtml(response, policy.maxResponseBytes, signal);
    checkAccess($);
    const articles = readStructuredArticles($);
    return { $, articles, collected: dependencies.now?.() ?? new Date(), responseBytes: byteLength };
  } catch (error) {
    if (signal.aborted) throw new FullTextCollectionError("COLLECTION_TIMEOUT");
    if (error instanceof FullTextCollectionError) throw error;
    if (error instanceof CollectorError && error.code === "UNSAFE_SOURCE_URL") {
      throw new FullTextCollectionError("UNSAFE_SOURCE_URL");
    }
    throw new FullTextCollectionError("SOURCE_UNAVAILABLE");
  }
}

async function readPolicyArticle(
  url: string, dependencies: FullTextCollectorDependencies, week?: { start: string; end: string },
): Promise<{ title: string; publisher: string; publishedAt: string; fullText: CollectedArticleFullText }> {
  const id = policyNewsId(url);
  if (!id) throw new FullTextCollectionError("FULL_TEXT_NOT_ALLOWED");
  const { $, articles, collected, responseBytes } = await readPage(url, dependencies);
  checkTextLicenseAndRemovePhotos($);
  const metadata = parseMetadata($, articles, url, collected);
  if (week) checkArticleDates($, articles[0], metadata.publishedAt, week, collected);
  const bodyText = articleText($);
  return {
    ...metadata,
    fullText: {
      sourceId: policy.sourceId,
      articleId: policy.sourceId + ":" + id,
      canonicalUrl: url,
      finalUrl: url,
      bodyText,
      bodySha256: createHash("sha256").update(bodyText).digest("hex"),
      responseBytes,
      collectedAt: collected.toISOString(),
      retentionUntil: new Date(collected.getTime() + policy.retentionDays * 86_400_000).toISOString(),
      permission: {
        accessReviewedAt: policy.accessReviewedAt,
        policyReferenceUrls: policy.policyReferenceUrls,
        fullTextUseAllowed: true,
      },
    },
  };
}

export function collectKoreaPolicyNews(url: string, dependencies: FullTextCollectorDependencies = {}) {
  return readPolicyArticle(url, dependencies);
}

/** Check disclosed update dates, never substitute retrieval time for publication. */
function checkArticleDates(
  $: CheerioAPI, article: unknown, publishedAt: string, week: { start: string; end: string }, collected: Date,
) {
  const published = getPublicationDateKst(publishedAt);
  const parsed = z.object({ dateModified: z.string().optional() }).safeParse(article);
  if (!parsed.success || published < week.start || published > week.end) {
    throw new FullTextCollectionError("INVALID_ARTICLE_METADATA");
  }
  const changes: string[] = [];
  if (parsed.data.dateModified !== undefined) changes.push(parsed.data.dateModified);
  const modifiedTags = [
    '[itemprop="dateModified" i]', 'meta[http-equiv="last-modified" i]',
    ...["article:modified_time", "dateModified", "og:updated_time", "last-modified"].flatMap(
      (field) => [`meta[property="${field}" i]`, `meta[name="${field}" i]`],
    ),
  ];
  for (const tag of $(modifiedTags.join(","))) {
    changes.push($(tag).attr("content") ?? $(tag).attr("datetime") ?? $(tag).text().trim());
  }
  const info = $(".article_head .info").text();
  for (const update of info.matchAll(/수정(?:일시|일|시각)?\s*[:：]?\s*(\d{4}[.-]\d{2}[.-]\d{2}(?!\d))?/gu)) {
    changes.push(update[1] ?? "");
  }
  for (const change of changes) {
    const instant = isoTimestampSchema.safeParse(change);
    const date = instant.success ? getPublicationDateKst(instant.data) :
      /^\d{4}\.\d{2}\.\d{2}$/u.test(change) ? change.replaceAll(".", "-") : change;
    if (!publicationDateKstSchema.safeParse(date).success || date < published || date > week.end ||
        (instant.success && (Date.parse(change) < Date.parse(publishedAt) || Date.parse(change) > collected.getTime()))) {
      throw new FullTextCollectionError("INVALID_ARTICLE_METADATA");
    }
  }
}

export async function collectPolicyWeekArticle(
  url: string, start: string, end: string, dependencies: FullTextCollectorDependencies = {},
) {
  checkWeek(start, end, dependencies.now?.() ?? new Date());
  return readPolicyArticle(url, dependencies, { start, end });
}

/** Discovery only: no leads, no automatic link following and no implicit rights. */
export async function collectKoreaPolicyNewsList(
  page = 1, dependencies: FullTextCollectorDependencies = {},
): Promise<ArticleInput[]> {
  if (!Number.isInteger(page) || page < 1 || page > 10) {
    throw new FullTextCollectionError("FULL_TEXT_NOT_ALLOWED");
  }
  const url = page === 1 ? listUrl : listUrl + "?pageIndex=" + page;
  const { $, collected } = await readPage(url, dependencies);
  return readListings($, collected);
}

type WeekWindow = { start: string; end: string; seen: Set<string> };

function readListings($: CheerioAPI, collected: Date, week?: WeekWindow): ArticleInput[] {
  const records = new Map<string, ArticleInput>();
  const entries = $(".article_body .list_type > ul > li > a[href]");
  for (const element of entries) {
    const link = $(element);
    const originalUrl = "https://www.korea.kr" + link.attr("href");
    const externalId = policyNewsId(originalUrl);
    const text = link.children("span.text");
    const headline = text.children("strong");
    const source = text.children("span.source").children("span");
    const date = source.eq(0).text().trim();
    const day = date.replaceAll(".", "-");
    // Dates in a period search use hyphens; the ordinary news list uses dots.
    const validDate = (week ? /^\d{4}([.-])\d{2}\1\d{2}$/ : /^\d{4}\.\d{2}\.\d{2}$/).test(date)
      && publicationDateKstSchema.safeParse(day).success;
    if (week) {
      if (!externalId || week.seen.has(externalId) || !validDate || day < week.start || day > week.end) {
        throw new FullTextCollectionError("INVALID_ARTICLE_METADATA");
      }
      week.seen.add(externalId);
    }
    if (!externalId || records.has(externalId) || !validDate) continue;
    if (text.length !== 1 || headline.length !== 1 || source.length !== 2) continue;
    if (headline.find("script,style,template").length || source.children().length) continue;
    const title = headline.text().replace(/\s+/gu, " ").trim();
    const publisher = source.eq(1).text().trim();
    if (/[<>\r\n]/u.test(title + publisher)) continue;
    const publishedAt = day + "T00:00:00+09:00";
    if (Date.parse(publishedAt) > collected.getTime()) continue;
    const parsed = articleInputSchema.safeParse({
      sourceId: policy.sourceId,
      externalId,
      originalUrl,
      title,
      excerpt: null,
      author: null,
      publisher,
      publishedAt,
      publishedAtPrecision: "date",
      discoveredAt: collected.toISOString(),
    });
    if (parsed.success) records.set(externalId, parsed.data);
  }
  if (!week && !records.size) throw new FullTextCollectionError("INVALID_ARTICLE_METADATA");
  return Array.from(records.values());
}

function checkWeek(start: string, end: string, today: Date) {
  if (!publicationDateKstSchema.safeParse(start).success ||
      !publicationDateKstSchema.safeParse(end).success ||
      start > end || Date.parse(end) - Date.parse(start) >= 7 * 86_400_000 ||
      end >= getPublicationDateKst(today.toISOString())) {
    throw new FullTextCollectionError("FULL_TEXT_NOT_ALLOWED");
  }
}

const maxWeekPages = 16;
const pageSize = 10;

type WeekDependencies = FullTextCollectorDependencies & {
  onListingRejected?: (info: { page: number; count: number }) => void;
};

function checkWeekPage($: CheerioAPI, start: string, end: string, page: number) {
  const form = $("#mainForm");
  const value = (key: string) => {
    const input = form.find("input[name=" + key + "]");
    return input.length === 1 ? input.val() : undefined;
  };
  const counts = $(".article_body .sch_brief strong").filter((_, item) => /^[\d,]+$/u.test($(item).text().trim()));
  const count = counts.first().text().trim();
  if (form.length !== 1 || value("startDate") !== start || value("endDate") !== end ||
      value("period") !== "direct" || value("pageIndex") !== String(page) ||
      counts.length !== 1 || !/^\d{1,3}$/u.test(count)) {
    throw new FullTextCollectionError("INVALID_ARTICLE_METADATA");
  }
  const total = Number(count);
  const pages = Math.ceil(total / pageSize);
  const paging = $(".article_body .paging");
  const current = paging.find(".num.on").text().trim();
  const last = paging.find("a.last").attr("onclick")?.match(/^pageLink\((\d+)\); return false;$/u);
  const pageCount = Number(last?.[1] ?? paging.find(".num").last().text().trim());
  const rows = $(".article_body .list_type > ul > li");
  const expected = Math.min(pageSize, total - (page - 1) * pageSize);
  if (total === 0) {
    if (page !== 1 || pageCount !== 0 || $(".article_body .list_type a, .article_body .list_type .source").length) {
      throw new FullTextCollectionError("INVALID_ARTICLE_METADATA");
    }
    return 0;
  }
  if (pages > maxWeekPages || page > pages ||
      ((pages > 1 || paging.find(".num").length) && (pageCount !== pages || current !== String(page))) ||
      rows.length !== expected || rows.toArray().some((row) => $(row).children("a[href]").length !== 1)) {
    throw new FullTextCollectionError("INVALID_ARTICLE_METADATA");
  }
  return total;
}

/** The public period form accepts inclusive KST dates. Never follow a link supplied by the page. */
export async function collectPolicyWeekListings(
  start: string, end: string, dependencies: WeekDependencies = {},
): Promise<ArticleInput[]> {
  checkWeek(start, end, dependencies.now?.() ?? new Date());
  const deadline = AbortSignal.timeout(45_000);
  const signal = dependencies.signal ? AbortSignal.any([dependencies.signal, deadline]) : deadline;
  const records: ArticleInput[] = [];
  const robots: WeekRobots = {};
  const week = { start, end, seen: new Set<string>() };
  let expectedTotal: number | undefined;
  for (let page = 1; page <= maxWeekPages; page++) {
    const query = new URLSearchParams({ period: "direct", startDate: start, endDate: end, pageIndex: String(page) });
    const { $, collected } = await readPage(listUrl + "?" + query, { ...dependencies, signal }, robots);
    const total = checkWeekPage($, start, end, page);
    expectedTotal ??= total;
    if (total !== expectedTotal) throw new FullTextCollectionError("INVALID_ARTICLE_METADATA");
    const before = week.seen.size;
    const items = readListings($, collected, week);
    const count = week.seen.size - before - items.length;
    if (count > 0) {
      if (dependencies.onListingRejected) dependencies.onListingRejected({ page, count });
      else console.warn(JSON.stringify({ source: policy.sourceId, stage: "listing", page, rejected: count }));
    }
    records.push(...items);
    if (week.seen.size === total) {
      if (total && !records.length) throw new FullTextCollectionError("INVALID_ARTICLE_METADATA");
      return records;
    }
  }
  throw new FullTextCollectionError("INVALID_ARTICLE_METADATA");
}
