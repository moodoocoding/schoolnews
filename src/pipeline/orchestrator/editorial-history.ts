import "server-only";
import type { EditorialMaterial } from "../../contracts/editorial";
import type { PublishedPostRepository } from "../../repositories/published-post.repository";
import { canonicalizeArticleUrl, normalizeArticleTitle } from "../normalize/article-normalizer";

function sourceKey(url: string) {
  const parsed = new URL(canonicalizeArticleUrl(url));
  if (parsed.hostname === "m.korea.kr" && parsed.pathname === "/briefing/pressReleaseView.do") {
    parsed.hostname = "www.korea.kr";
  }
  return parsed.href;
}

/** Only public fields; never send the entire back catalogue to the editor. */
export async function readEditorialHistory(
  repository: PublishedPostRepository, materials: readonly EditorialMaterial[],
  through?: string,
) {
  const recentPosts: {title: string; questions: string[]}[] = [];
  const coveredEventIds = new Set<string>();
  const seen = new Set<string>();
  const keys = materials.filter((m) => m.evidence.sourceRole !== "supporting").map(({ eventId, evidence }) => ({
    eventId, url: sourceKey(evidence.url), title: normalizeArticleTitle(evidence.title),
  }));
  let latestPublicationDateKst: string | null = null;
  let after: string | undefined;
  do {
    const { items, nextCursor } = await repository.list({limit: 12, after});
    if (!items.length && (after || nextCursor)) throw new Error("HISTORY_CHANGED");
    for (const item of items) {
      // Bound the operator command. Never silently truncate the duplicate check.
      if (seen.has(item.id) || seen.size >= 365) throw new Error("HISTORY_INCOMPLETE");
      seen.add(item.id);
      const post = await repository.getBySlug(item.slug);
      if (!post || post.id !== item.id || post.publicationDateKst !== item.publicationDateKst ||
          post.publishedAt !== item.publishedAt || post.title !== item.title) throw new Error("HISTORY_CHANGED");
      if (through && post.publicationDateKst > through) continue;
      latestPublicationDateKst ??= post.publicationDateKst;
      if (recentPosts.length < 4) recentPosts.push({ title: post.title, questions: post.questions });
      for (const source of post.sources) {
        const url = sourceKey(source.originalUrl);
        const title = normalizeArticleTitle(source.title);
        for (const key of keys) {
          if (key.url === url || (title && key.title === title)) coveredEventIds.add(key.eventId);
        }
      }
    }
    after = nextCursor ?? undefined;
  } while (after);
  return { recentPosts, coveredEventIds, latestPublicationDateKst, comparedPosts: seen.size };
}
