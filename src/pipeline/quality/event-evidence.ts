import type { EvidenceItem, TopicCandidate } from "../../contracts";

type PairPolicy = Exclude<TopicCandidate["evidencePolicy"], "authoritative_single_source">;

/** The same pair must be independent by ownership and origin. Background never counts. */
export function hasIndependentEventPair(
  items: readonly EvidenceItem[],
  policy?: PairPolicy,
): boolean {
  const independent = items.filter((item) => item.sourceRole === "independent");
  const partners = items.filter((item) => {
    if (item.sourceRole === "independent") return policy !== "primary_plus_independent";
    return policy !== "two_independent_sources" &&
      item.sourceRole === "primary" && item.sourceType === "primary";
  });
  return independent.some((left) =>
    partners.some((right) =>
      left.articleId !== right.articleId &&
      left.url !== right.url &&
      left.sourceId !== right.sourceId &&
      left.publisherGroupId !== right.publisherGroupId &&
      left.provenanceGroupKey !== right.provenanceGroupKey,
    ),
  );
}
