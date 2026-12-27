import { setTimeout as delay } from "node:timers/promises";
import { load, type CheerioAPI } from "cheerio";
import { XMLValidator } from "fast-xml-parser";
import robotsParser from "robots-parser";

import { getPublicationDateKst, isoTimestampSchema, publicationDateKstSchema } from "../../contracts";
import { sha256 } from "../normalize";
import { CollectorError } from "./collector-error";
import {
  fetchFullTextResource, FullTextCollectionError, readLimitedBytes, readReviewedHtml, rejectGatedHtml,
  type CollectedArticleFullText, type FullTextCollectorDependencies,
} from "./full-text-collector";
import { FULL_TEXT_COLLECTOR_USER_AGENT, fullTextSourcePolicySchema, type FullTextSourcePolicy } from "./full-text-policy";
import { lookupPublicAddresses } from "./network-safety";
import { clean, parseBriefing, requireVisible, reviewedAnalysisBody } from "./reviewed-domestic";
import { ROLLING_FEEDS, isRollingId, rollingPolicy, type RollingId as SourceId } from "./rolling-policy";

export { rollingPolicy };

type Lead = { id: string; url: string; title: string; day: string };
type Item = {
  title: string; publisher: string; author: string | null; publishedAt: string;
  publishedAtPrecision: "instant" | "date"; fullText: CollectedArticleFullText;
};
const kmccOrigin = "https://m.korea.kr";
const releasePath = "/briefing/pressReleaseView.do?newsId=";
const openOrigin = "https://www.opennet.or.kr";
const agency = "방송미디어통신위원회";
const priority = /디지털|인공지능|\bAI\b|교육|교사|학생|청소년|소셜|미디어|개인정보|인터넷|누리소통망|SNS|플랫폼|딥페이크|알고리즘|데이터|온라인|저작권|스마트폰/iu;
const dateFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Seoul", month: "short", day: "numeric", year: "numeric",
});

function invalid(): never {
  throw new FullTextCollectionError("INVALID_ARTICLE_METADATA");
}

function readReleases($: CheerioAPI): Lead[] {
  $("script,style,noscript,template").remove();
  rejectGatedHtml($.html());
  const rows = $('li > a[href*="pressReleaseView.do"]');
  if (!rows.length) invalid();
  const leads: Lead[] = [];
  for (const row of rows) {
    const link = $(row);
    const id = /^\/briefing\/pressReleaseView\.do\?newsId=(\d{9})&gubun=pressRelease&pageIndex=1&repCode=C00005$/u
      .exec(link.attr("href") ?? "")?.[1];
    const text = link.find(".text");
    const titles = text.children("strong");
    const source = text.find(".source > span");
    if (!id || text.length !== 1 || titles.length !== 1 || source.length !== 2 ||
        clean(source.eq(1).text()) !== agency) continue;
    const day = clean(source.eq(0).text()).replaceAll(".", "-");
    leads.push({ id, url: kmccOrigin + releasePath + id, title: clean(titles.text()), day });
  }
  if (!leads.length) invalid();
  return leads;
}

async function readColumns(response: Response): Promise<Lead[]> {
  if (response.status !== 200 || !/^(application\/(?:rss\+)?xml|text\/xml)(?:;|$)/i.test(response.headers.get("content-type") ?? "") ||
      /\bnoai\b/i.test(response.headers.get("x-robots-tag") ?? "")) {
    throw new FullTextCollectionError("FULL_TEXT_NOT_ALLOWED");
  }
  const { text } = await readLimitedBytes(response, 500_000);
  if (/<!DOCTYPE|<!ENTITY/iu.test(text) || XMLValidator.validate(text) !== true) invalid();
  const $ = load(text, { xml: true });
  const rows = $("rss > channel > item");
  if ($("rss > channel").length !== 1 || !rows.length) invalid();
  const leads: Lead[] = [];
  for (const row of rows) {
    const item = $(row);
    const column = item.children("category").toArray().some(el => clean($(el).text()) === "오픈블로그");
    if (!column || ["link", "title", "pubDate"].some(key => item.children(key).length !== 1)) continue;
    const id = /^https:\/\/www\.opennet\.or\.kr\/([1-9]\d{0,9})$/u.exec(item.children("link").text().trim())?.[1];
    const date = item.children("pubDate").text().trim();
    const published = new Date(date);
    if (!id || !Number.isFinite(published.getTime()) || published.toUTCString().replace("GMT", "+0000") !== date) continue;
    leads.push({ id, url: openOrigin + "/" + id, title: clean(item.children("title").text()), day: getPublicationDateKst(published.toISOString()) });
  }
  return leads;
}

function parseRelease($: CheerioAPI, lead: Lead) {
  const script = $('script[type="application/ld+json"]');
  const publishedAt = script.text().match(/"datePublished"\s*:\s*"([^"]+)"/u)?.[1];
  if (!publishedAt || !isoTimestampSchema.safeParse(publishedAt).success || !publishedAt.endsWith("+09:00") ||
      getPublicationDateKst(publishedAt) !== lead.day || script.text().match(/"author"\s*:/gu)?.length !== 1 ||
      $(".article_head > h1").length !== 1 || $(".article_head .info").length !== 1) invalid();
  const body = $(".article_body .view_cont");
  if (body.parents().addBack().add(".article_head > h1,.article_head .info").toArray().some(tag =>
    $(tag).is('[hidden],[inert],[aria-hidden="true" i]') ||
    /display\s*:\s*none|visibility\s*:\s*hidden/iu.test($(tag).attr("style") ?? ""))) {
    throw new FullTextCollectionError("FULL_TEXT_NOT_ALLOWED");
  }
  const bodyText = parseBriefing($, {
    canonical: "https://www.korea.kr" + releasePath + lead.id, title: lead.title, publishedAt,
  });
  return { publisher: agency + " · 대한민국 정책브리핑", author: null, publishedAt, publishedAtPrecision: "instant" as const, bodyText };
}

function parseColumn($: CheerioAPI, lead: Lead) {
  const body = reviewedAnalysisBody($, lead.url);
  const publishedAt = lead.day + "T00:00:00+09:00";
  const date = dateFormatter.format(new Date(publishedAt));
  // Related posts in the sidebar use the same class but a short YY.MM.DD date.
  const dates = $(".published").toArray().map(tag => clean($(tag).text()));
  if (clean(requireVisible($, "h1.entry-title").text()) !== lead.title || dates[0] !== date ||
      $(".published").first().closest('[hidden],[inert],[aria-hidden="true" i]').length ||
      dates.slice(1).some(related => !/^\d{2}\.\d{2}\.\d{2}$/u.test(related))) invalid();
  const paragraphs = body.children("p.wp-block-paragraph");
  if (body.find("p").length !== paragraphs.length ||
      body.contents().toArray().some(node => node.type === "text" && clean(node.data)) ||
      body.children().not("p.wp-block-paragraph,figure.wp-block-image,div.taxonomy-post_tag,div.on-print-actions").length ||
      body.find("figure").find("figcaption").length || paragraphs.find("*").not("strong,span,a").length) {
    throw new FullTextCollectionError("ARTICLE_BODY_NOT_FOUND");
  }
  const lines = paragraphs.toArray().map(tag => clean($(tag).text()));
  const byline = lines[0]?.match(/^\d{4}년 \d{1,2}월 \d{1,2}일,? (?:([가-힣]{2,5}) 오픈넷|오픈넷 ([가-힣]{2,5})) (연구원|이사|변호사|사무국장)(?:이|가|은|는) /u);
  if (!byline || lines.some(line => !line)) invalid();
  const author = (byline[1] ?? byline[2]) + " " + byline[3];
  if (lines[1] === "▶ 영상 다시보기") lines.splice(1, 1);
  if (lines.at(-1) === "English version") lines.pop();
  const rights = [lead.title, ...lines].join(" ").normalize("NFKC").replace(/[\s\p{Cf}]/gu, "");
  if (/전재|재게재|재게시|외부기고|기고문|번역문|저작권자|공동저자|자료제공|퍼온글|©/u.test(rights) ||
      lines.some(line => line.includes("ⓒ"))) {
    throw new FullTextCollectionError("FULL_TEXT_NOT_ALLOWED");
  }
  return {
    publisher: "오픈넷 · " + author, author, publishedAt, publishedAtPrecision: "date" as const,
    bodyText: lines.join("\n"),
  };
}

const nextAt = new Map<SourceId, number>();
async function openSource(id: SourceId, policy: FullTextSourcePolicy, deps: FullTextCollectorDependencies, signal: AbortSignal) {
  const userAgent = FULL_TEXT_COLLECTOR_USER_AGENT;
  const robotsUrl = new URL("/robots.txt", ROLLING_FEEDS[id]).href;
  let interval = 1_000;
  const spaced: typeof fetch = async (input, init) => {
    while ((nextAt.get(id) ?? 0) > Date.now()) {
      await delay((nextAt.get(id) ?? 0) - Date.now(), undefined, { signal });
    }
    signal.throwIfAborted();
    nextAt.set(id, Date.now() + interval);
    return (deps.fetch ?? fetch)(input, init);
  };
  const request = { fetch: spaced, lookup: deps.lookup ?? lookupPublicAddresses, userAgent };
  const reply = await fetchFullTextResource(robotsUrl, policy, request, signal, "text/plain");
  if (reply.response.status !== 200 || !/^text\/plain(?:;|$)/i.test(reply.response.headers.get("content-type") ?? "")) {
    throw new FullTextCollectionError("ROBOTS_DISALLOWED");
  }
  const { text } = await readLimitedBytes(reply.response, 128_000);
  const rules = robotsParser(robotsUrl, text);
  interval = Math.max(interval, (rules.getCrawlDelay(userAgent) ?? 0) * 1_000);
  if (!/^user-agent[ \t]*:[ \t]*[^\s#]+/imu.test(text) ||
      /^\s*crawl-delay\s*:(?![ \t]*\d+(?:\.\d+)?[ \t]*(?:#.*)?$)/imu.test(text) ||
      !Number.isFinite(interval) || interval >= policy.timeoutMs) {
    throw new FullTextCollectionError("ROBOTS_DISALLOWED");
  }
  nextAt.set(id, Math.max(nextAt.get(id) ?? 0, Date.now() + interval));
  return async (url: string, accept = "text/html") => {
    signal.throwIfAborted();
    if (rules.isAllowed(url, userAgent) !== true) throw new FullTextCollectionError("ROBOTS_DISALLOWED");
    const { response } = await fetchFullTextResource(url, policy, request, signal, accept);
    return response;
  };
}

function safeFailure(error: unknown, signal: AbortSignal) {
  if (signal.aborted) return new FullTextCollectionError("COLLECTION_TIMEOUT");
  if (error instanceof FullTextCollectionError) return error;
  if (error instanceof CollectorError && error.code === "UNSAFE_SOURCE_URL") {
    return new FullTextCollectionError("UNSAFE_SOURCE_URL");
  }
  return new FullTextCollectionError("SOURCE_UNAVAILABLE");
}

export async function collectRollingSource(
  sourceId: SourceId, runDate: string, deps: FullTextCollectorDependencies = {},
): Promise<{discovered: number; attempted: number; items: Item[]; skipped: string[]}> {
  if (typeof sourceId !== "string" || !isRollingId(sourceId)) throw new FullTextCollectionError("FULL_TEXT_NOT_ALLOWED");
  const policy = fullTextSourcePolicySchema.parse(rollingPolicy(sourceId));
  const now = deps.now ?? (() => new Date());
  const current = now();
  if (!publicationDateKstSchema.safeParse(runDate).success || !Number.isFinite(current.getTime()) ||
      runDate > getPublicationDateKst(current.toISOString()) || current.getTime() < Date.parse(policy.accessReviewedAt)) {
    throw new FullTextCollectionError("FULL_TEXT_NOT_ALLOWED");
  }
  const first = new Date(Date.parse(runDate) - 7 * 86_400_000).toISOString().slice(0, 10);
  const deadline = AbortSignal.timeout(policy.timeoutMs);
  const signal = deps.signal ? AbortSignal.any([deps.signal, deadline]) : deadline;
  const press = sourceId === "kmcc-releases";
  try {
    signal.throwIfAborted();
    const get = await openSource(sourceId, policy, deps, signal);
    const listing = await get(ROLLING_FEEDS[sourceId], press ? "text/html" : "application/rss+xml, application/xml, text/xml");
    const leads = press ? readReleases((await readReviewedHtml(listing, policy.maxResponseBytes, signal)).$)
      : await readColumns(listing);
    const unique = new Map<string, Lead>();
    for (const lead of leads) {
      if (!publicationDateKstSchema.safeParse(lead.day).success || lead.day < first || lead.day >= runDate ||
          !lead.title || lead.title.length > 500 || /[<>]/u.test(lead.title)) continue;
      const existing = unique.get(lead.id);
      if (existing && (lead.title !== existing.title || lead.day !== existing.day)) invalid();
      unique.set(lead.id, lead);
    }
    const selected = [...unique.values()].sort((a, b) =>
      Number(priority.test(b.title)) - Number(priority.test(a.title)) || b.day.localeCompare(a.day)).slice(0, 5);
    const items: Item[] = [];
    const skipped: string[] = [];
    for (const lead of selected) {
      try {
        const { $, byteLength } = await readReviewedHtml(await get(lead.url), policy.maxResponseBytes, signal);
        const { bodyText, ...metadata } = press ? parseRelease($, lead) : parseColumn($, lead);
        const count = Array.from(bodyText).length;
        if (count < 1_000 || /[<>\p{Cs}]/u.test(bodyText)) throw new FullTextCollectionError("ARTICLE_BODY_NOT_FOUND");
        if (count > policy.maxTextCharacters) throw new FullTextCollectionError("RESPONSE_TOO_LARGE");
        const collected = now();
        if (collected.getTime() < Date.parse(policy.accessReviewedAt) || Date.parse(metadata.publishedAt) > collected.getTime()) invalid();
        // The next daily purge runs *before* discovery. A sliding 24h expiry
        // would usually miss that sweep by the duration of today's collection.
        const midnight = Date.parse(getPublicationDateKst(collected.toISOString()) + "T00:00:00+09:00");
        items.push({
          title: lead.title, ...metadata,
          fullText: {
            sourceId, articleId: sourceId + ":" + lead.id, canonicalUrl: lead.url, finalUrl: lead.url,
            bodyText, bodySha256: sha256(bodyText), responseBytes: byteLength, collectedAt: collected.toISOString(),
            retentionUntil: new Date(midnight + policy.retentionDays * 86_400_000).toISOString(),
            permission: {
              accessReviewedAt: policy.accessReviewedAt, policyReferenceUrls: policy.policyReferenceUrls, fullTextUseAllowed: true,
            },
          },
        });
      } catch (error) {
        signal.throwIfAborted();
        skipped.push(safeFailure(error, signal).code);
      }
    }
    signal.throwIfAborted();
    return { discovered: unique.size, attempted: selected.length, items, skipped };
  } catch (error) {
    throw safeFailure(error, signal);
  }
}
