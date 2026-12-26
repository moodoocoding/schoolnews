import "server-only";
import { editorialMaterialSchema, type EditorialMaterial } from "../../contracts/editorial";
import { collectReviewedDomestic, REVIEWED_DOMESTIC_POLICIES } from "../collectors/reviewed-domestic";
import { FullTextCollectionError } from "../collectors/full-text-collector";
import { sha256 } from "../normalize/article-normalizer";

// An editor-reviewed match, not an automatic match on 'SNS'. Both originals
// directly examine checking every user's age to restrict minors' accounts.
// They describe DIFFERENT discussions. Only KMCC reports the survey.
const edition = {
  eventId: "kr-sns-age-check-dec2026-v1",
  articles: [
    {
      id: "kmcc-briefing", digest: "da1c0123a86410a99da70c8a2f389c0dde74d3dc4921d65da1a99ec8c3374e3d",
      start: 4, end: 19, anchor: "모든 SNS 이용자",
      publisherGroupId: "kmcc", provenanceGroupKey: "kmcc-kisdi-survey",
      origin: "primary_document", sourceType: "primary", sourceRole: "primary",
      scope: "정책토론 및 설문 발표. 제도 확정 아님. 조사 수치는 이 자료에만 귀속.",
    },
    {
      id: "opennet-analysis", digest: "8ce5fe9b2bd0ff771f84974d34f17eb6d3e1f89f112e89f862b5a6d8ad771d7d",
      start: 1, end: 9, anchor: "모든 이용자가",
      publisherGroupId: "opennet", provenanceGroupKey: "oh-kyungmi-sns-debate",
      origin: "original_analysis", sourceType: "research", sourceRole: "independent",
      scope: "연령 확인의 부담을 따진 별도 토론의 분석·의견. 방미통위 행사·조사 수치의 확인 자료가 아님.",
    },
  ],
} as const;

export async function collectReviewedEdition(collect = collectReviewedDomestic) {
  const readings = await Promise.all(edition.articles.map(async (ref) => {
    const policy = REVIEWED_DOMESTIC_POLICIES.get(ref.id)!;
    try {
      const item = await collect(ref.id);
      const { title, publisher: sourceName, publishedAt, publishedAtPrecision, fullText } = item;
      const { sourceId, articleId, bodyText, canonicalUrl } = fullText;
      const passage = bodyText.split("\n").slice(ref.start - 1, ref.end).join("\n");
      if (sourceId !== ref.id || fullText.finalUrl !== canonicalUrl ||
          !policy.policyReferenceUrls.includes(canonicalUrl) ||
          !fullText.permission.fullTextUseAllowed ||
          fullText.permission.accessReviewedAt !== policy.accessReviewedAt ||
          !policy.policyReferenceUrls.every((url) => fullText.permission.policyReferenceUrls.includes(url)) ||
          fullText.bodySha256 !== ref.digest || sha256(bodyText) !== ref.digest ||
          !passage.includes(ref.anchor)) {
        return { sourceId: ref.id, reason: "REVIEW_REQUIRED" } as const;
      }
      const common = { sourceId, articleId, title, sourceName, publishedAt, evidenceId: ref.id };
      const material: EditorialMaterial = editorialMaterialSchema.parse({
        eventId: edition.eventId, domestic: true, origin: ref.origin,
        evidence: {
          ...common, url: canonicalUrl, publishedAtPrecision, passage,
          passageId: "anchor:" + articleId, passageHash: sha256(passage),
          locator: "본문 " + ref.start + "~" + ref.end + "문단 · " + ref.scope,
          sourceRole: ref.sourceRole, sourceType: ref.sourceType,
          publisherGroupId: ref.publisherGroupId, provenanceGroupKey: ref.provenanceGroupKey,
        },
        document: {
          ...common, documentId: "document:" + articleId, documentKind: "reviewed_full_text",
          contentText: bodyText, contentHash: ref.digest, termsReviewedAt: policy.accessReviewedAt,
          rightsBasisUrl: policy.policyReferenceUrls[0], fetchedAt: fullText.collectedAt,
          retentionExpiresAt: fullText.retentionUntil,
        },
      });
      return { sourceId, material } as const;
    } catch (error) {
      return { sourceId: ref.id, reason: error instanceof FullTextCollectionError
        ? error.code : "INVALID_REVIEWED_MATERIAL" } as const;
    }
  }));
  return {
    materials: readings.flatMap((r) => r.material ? [r.material] : []),
    results: readings.map((r) => r.material ? {
      sourceId: r.sourceId, status: "verified", title: r.material.evidence.title,
      publisher: r.material.evidence.sourceName, url: r.material.evidence.url,
      publishedAt: r.material.evidence.publishedAt, precision: r.material.evidence.publishedAtPrecision,
      characters: Array.from(r.material.document!.contentText).length,
      sha256: r.material.document!.contentHash, fetchedAt: r.material.document!.fetchedAt,
    } : { sourceId: r.sourceId, status: r.reason }),
  };
}
