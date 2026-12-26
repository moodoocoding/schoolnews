import "server-only";
import {
  getPublicationDateKst,
  publicationDateKstSchema,
  type ArticleInput,
  type NormalizedArticle,
} from "../../contracts";
import { collectPolicyWeekArticle, collectPolicyWeekListings } from "../collectors/korea-policy-news";
import { FullTextCollectionError } from "../collectors/full-text-collector";
import { preparePolicyDocument } from "./policy-news-check";
import { normalizeArticleTitle } from "../normalize/article-normalizer";

export function weeklyWindow(start: string, end: string, now = new Date()) {
  publicationDateKstSchema.parse(start);
  publicationDateKstSchema.parse(end);
  const days = (Date.parse(end) - Date.parse(start)) / 86_400_000 + 1;
  if (days < 1 || days > 7 || end >= getPublicationDateKst(now.toISOString())) {
    throw new RangeError("COMPLETED_WEEK_REQUIRED");
  }
  return { start, end, days, runDate: new Date(Date.parse(end) + 86_400_000).toISOString().slice(0, 10) };
}

export type Week = ReturnType<typeof weeklyWindow>;
export type WeekSource = ReturnType<typeof preparePolicyDocument> & { issuer: string; matches: number };
const discovery =
  /AI(?![a-z])|인공지능|디지털|스마트폰|온라인|방문예약|알고리즘|딥페이크|개인정보|로봇|교육|기술|인터넷|앱|자동화|데이터|저작권|가상|사이버|플랫폼|영상|보안|네트워크|통신|과학|인재|정보화|학생|재난문자/iu;

// Discovery titles choose retrieval order only. A matching headline isn't evidence.
function words(title: string) {
  return new Set(
    normalizeArticleTitle(title)
      .split(/[^\p{L}\p{N}]/u)
      .filter((term) => term.length >= 3 && !/^\d+$|^(대한민국|디지털|인공지능|기술개발|활성화)$/u.test(term)),
  );
}
function countMatches(title: string, archive: Set<string>[]) {
  const tokens = Array.from(words(title));
  return archive.filter((other) => tokens.filter((word) => other.has(word)).length >= 2).length;
}
function reason(error: unknown) {
  return error instanceof FullTextCollectionError ? error.code : "INPUT_VALIDATION_FAILED";
}

export async function collectWeeklySupply(
  week: Week,
  history: readonly NormalizedArticle[],
  deps: {
    list?: typeof collectPolicyWeekListings;
    read?: typeof collectPolicyWeekArticle;
    signal?: AbortSignal;
  } = {},
) {
  const { start, end } = week;
  const archive = history.filter((item) => {
    const date = getPublicationDateKst(item.publishedAt);
    return date >= start && date <= end;
  });
  const titles = archive.map((item) => words(item.title));
  let rejectedListings = 0;
  const signal = deps.signal ?? AbortSignal.timeout(150_000);
  const rows = await (deps.list ?? collectPolicyWeekListings)(start, end, {
    signal,
    onListingRejected: ({ count }) => {
      rejectedListings += count;
    },
  });
  const candidates = rows
    .map((row: ArticleInput) => ({ row, matches: countMatches(row.title, titles) }))
    .filter(({ row, matches }) => discovery.test(row.title) || matches > 0)
    .sort((a, b) => b.matches - a.matches || a.row.originalUrl.localeCompare(b.row.originalUrl));
  const texts = new Set<string>();
  const documents: WeekSource[] = [];
  const rejected: Record<string, number> = {};
  const add = (code: string) => {
    rejected[code] = (rejected[code] ?? 0) + 1;
  };
  const targets = candidates.slice(0, 16);
  for (const { row, matches } of targets) {
    signal.throwIfAborted();
    try {
      const item = await (deps.read ?? collectPolicyWeekArticle)(row.originalUrl, start, end, { signal });
      const date = getPublicationDateKst(item.publishedAt);
      if (
        date < start ||
        date > end ||
        date !== getPublicationDateKst(row.publishedAt) ||
        item.title !== row.title ||
        item.publisher !== row.publisher ||
        item.fullText.canonicalUrl !== row.originalUrl
      ) {
        add("METADATA_MISMATCH");
        continue;
      }
      const prepared = preparePolicyDocument(item);
      if (texts.has(prepared.document.contentHash)) {
        add("DUPLICATE_TEXT");
        continue;
      }
      texts.add(prepared.document.contentHash);
      const evidenceId = "D" + (documents.length + 1);
      documents.push({
        issuer: item.publisher,
        matches,
        evidence: { ...prepared.evidence, evidenceId },
        document: { ...prepared.document, evidenceId },
      });
    } catch (error) {
      signal.throwIfAborted();
      add(reason(error));
    }
  }
  return {
    documents,
    stats: {
      archived: archive.length,
      archivedSources: new Set(archive.map((a) => a.sourceId)).size,
      mohwBlocked: archive.filter((a) => a.sourceId === "mohw-press-release").length,
      discoveredByWeekEnd: archive.filter((a) => getPublicationDateKst(a.discoveredAt) <= end).length,
      policyListed: rows.length + rejectedListings,
      rejectedListings,
      candidates: candidates.length,
      attempted: targets.length,
      matchedByHeadline: targets.filter((t) => t.matches > 0).length,
      rejected,
      accepted: documents.length,
      issuers: new Set(documents.map((d) => d.issuer)).size,
      characters: documents.reduce((n, d) => n + Array.from(d.document.contentText).length, 0),
    },
  };
}
