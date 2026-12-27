import { z } from "zod";
import { fetchableSourceUrlSchema, getPublicationDateKst, type ArticleModelDocument, type EvidenceItem } from "../../contracts";
import {
  editorialEventKeySchema,
  editorialMaterialSchema,
  editorialProposalSchema,
  type EditorialBrief,
  type EditorialProposal,
  type EditorialMaterial,
} from "../../contracts/editorial";
import {
  FULL_TEXT_SOURCE_POLICIES,
  fullTextSourcePolicySchema,
  type FullTextSourcePolicy,
} from "../collectors/full-text-policy";
import { canonicalizeArticleUrl, sha256 } from "../normalize/article-normalizer";
import { buildGeneratedPostPrompt, GENERATED_POST_SYSTEM_PROMPT, MAX_MODEL_EVENT_DOCUMENTS, MAX_MODEL_SUPPORTING_DOCUMENTS } from "../../prompts";
import { getEditorialWindowKst } from "./editorial-source-date";
import { decidePublicationCadence, DEADLINE_PUBLICATION_SCORE, IMMEDIATE_PUBLICATION_SCORE } from "./publication-cadence";

type Reference = { evidence: EvidenceItem; document: ArticleModelDocument };

// Set by a trusted source adapter. Neither headlines nor run dates determine
// whether the underlying fact has changed.
export function editorialEventId(key: z.input<typeof editorialEventKeySchema>): string {
  const parsed = editorialEventKeySchema.parse(key);
  const parts = Object.values(parsed).map((value) => value.normalize("NFC").replace(/\s+/gu, " "));
  return "event:" + sha256(JSON.stringify(parts));
}

type SkipReason =
  | "INVALID_PROPOSAL" | "EVENT_MISMATCH" | "NOT_IMMEDIATE" | "BELOW_MINIMUM" | "ALREADY_COVERED"
  | "OUTSIDE_WINDOW" | "UNVERIFIED_SOURCE" | "NO_APPROVED_TEXT"
  | "INVALID_DOCUMENT" | "INSUFFICIENT_INDEPENDENT_SOURCES" | "PROMPT_REJECTED";

export interface EditorialPreviewInput {
  runDate: string;
  latestPublicationDateKst: string | null;
  coveredEventIds: ReadonlySet<string>;
  materials: readonly EditorialMaterial[];
  rankedProposals: readonly unknown[];
  fitsDraft?: (payload: string) => boolean;
}

function inspect(
  material: EditorialMaterial,
  policies: ReadonlyMap<string, FullTextSourcePolicy>,
  window: ReturnType<typeof getEditorialWindowKst>,
  now: number,
): Reference | SkipReason {
  const { evidence, document, origin } = material;
  const date = getPublicationDateKst(evidence.publishedAt);
  const background = evidence.sourceRole === "supporting";
  const priorYear = String(Number(window.endDateExclusiveKst.slice(0, 4)) - 1);
  const start = background ? priorYear + window.endDateExclusiveKst.slice(4) : window.startDateKst;
  if (date < start || date >= window.endDateExclusiveKst) {
    return "OUTSIDE_WINDOW";
  }
  const primary = evidence.sourceRole === "primary" && evidence.sourceType === "primary"
    && origin === "primary_document";
  const independent = evidence.sourceRole === "independent" &&
    ((origin === "original_reporting" && evidence.sourceType === "news") ||
     ((origin === "original_research" || origin === "original_analysis") && evidence.sourceType === "research"));
  if (!material.domestic || (!primary && !independent && !background) ||
      evidence.locator === "뉴스 검색 API 요약" || evidence.sourceId.startsWith("naver-summary-")) {
    return "UNVERIFIED_SOURCE";
  }
  const parsed = fullTextSourcePolicySchema.safeParse(policies.get(evidence.sourceId));
  if (!parsed.success || !document || document.documentKind !== "reviewed_full_text") {
    return "NO_APPROVED_TEXT";
  }
  const policy = parsed.data;
  if (!fetchableSourceUrlSchema.safeParse(evidence.url).success) return "UNVERIFIED_SOURCE";
  const url = new URL(evidence.url);
  const fetched = Date.parse(document.fetchedAt);
  if (
    policy.sourceId !== evidence.sourceId || url.username || url.password ||
    !policy.allowedOrigins.includes(url.origin) ||
    !policy.policyReferenceUrls.includes(document.rightsBasisUrl) ||
    document.termsReviewedAt !== policy.accessReviewedAt ||
    Date.parse(policy.accessReviewedAt) > fetched || fetched > now ||
    getPublicationDateKst(document.fetchedAt) > window.endDateExclusiveKst ||
    Date.parse(evidence.publishedAt) > fetched || Date.parse(document.retentionExpiresAt) <= now ||
    Date.parse(document.retentionExpiresAt) > fetched + policy.retentionDays * 86_400_000
  ) return "NO_APPROVED_TEXT";
  if (
    Array.from(document.contentText).length < 1_000 ||
    !document.contentText.includes(evidence.passage) ||
    sha256(evidence.passage) !== evidence.passageHash ||
    Array.from(document.contentText).length > policy.maxTextCharacters
  ) return "INVALID_DOCUMENT";
  return { evidence, document };
}

function differentDocument(a: Reference, b: Reference): boolean {
  return a.evidence.articleId !== b.evidence.articleId &&
    canonicalizeArticleUrl(a.evidence.url) !== canonicalizeArticleUrl(b.evidence.url) &&
    a.document.contentHash !== b.document.contentHash &&
    a.evidence.passageHash !== b.evidence.passageHash &&
    a.document.documentId !== b.document.documentId;
}

function packet(refs: Reference[], editorialBrief?: EditorialBrief, fits?: EditorialPreviewInput["fitsDraft"]) {
  const input = {
    evidenceItems: refs.map((ref) => ref.evidence),
    articleDocuments: refs.map((ref) => ref.document),
  };
  try {
    // Run the same lineage, expiry, privacy, hash and total prompt checks as generation.
    const prompt = buildGeneratedPostPrompt({ purpose: "draft", editorialBrief, ...input });
    if (fits && !fits(GENERATED_POST_SYSTEM_PROMPT + "\n" + prompt)) return null;
    return input;
  } catch (error) {
    if (error instanceof TypeError || error instanceof z.ZodError) return null;
    throw error;
  }
}

type Policies = ReadonlyMap<string, FullTextSourcePolicy>;
type Day = Omit<EditorialPreviewInput, "rankedProposals">;

function dayContext(input: Day) {
  const cadence = decidePublicationCadence({
    runDate: input.runDate, latestPublicationDateKst: input.latestPublicationDateKst,
  });
  const window = getEditorialWindowKst({ runDate: input.runDate, windowDays: cadence.candidateWindowDays });
  const skips = new Set<SkipReason>();
  const hold = (reason: "ALREADY_PUBLISHED" | "INVALID_CATALOG" | "NO_ELIGIBLE_TOPIC") => ({
    status: "withheld" as const, reason, skips: [...skips],
    missedDeadline: reason !== "ALREADY_PUBLISHED" && cadence.forceBestCandidate,
  });
  if (cadence.daysSinceLastPublication === 0) return hold("ALREADY_PUBLISHED");
  const parsed = z.array(editorialMaterialSchema).safeParse(input.materials);
  if (!parsed.success) return hold("INVALID_CATALOG");
  const byId = new Map(parsed.data.map((item) => [item.evidence.evidenceId, item]));
  if (byId.size !== parsed.data.length) return hold("INVALID_CATALOG");
  return { status: "checked" as const, byId, window, skips, hold, cadence, now: Date.now() };
}

type CheckedDay = Extract<ReturnType<typeof dayContext>, { status: "checked" }>;

function chooseDocuments(
  day: CheckedDay, materials: EditorialMaterial[], policies: Policies, brief?: EditorialBrief,
  fits?: EditorialPreviewInput["fitsDraft"],
) {
  const { skips } = day;
  const events: Reference[] = [];
  const background: Reference[] = [];
  for (const material of materials) {
    const ref = inspect(material, policies, day.window, day.now);
    if (typeof ref === "string") skips.add(ref);
    else if (!packet([ref])) skips.add("INVALID_DOCUMENT");
    else if (ref.evidence.sourceRole === "supporting") background.push(ref);
    else events.push(ref);
  }

  // Try every independent lead before giving up. Never truncate an article.
  let pairFound = false;
  // Two opinion pieces cannot establish an event. A separately reviewed
  // analysis can address a specific proposal, not attest the issuer's numbers.
  const analyses = new Set(materials.filter((m) => m.origin === "original_analysis")
    .map((m) => m.evidence.evidenceId));
  // Never let the writer cite just two commentaries. Prefer shorter intact
  // documents if the initial packet cannot be reserved for a draft.
  const bytes = (ref: Reference) => Buffer.byteLength(ref.document.contentText, "utf8");
  if (fits) events.sort((a, b) => bytes(a) - bytes(b));
  for (const first of events) {
    if (first.evidence.sourceRole !== "independent") continue;
    const chosen = [first];
    for (const next of events) {
      if (analyses.has(next.evidence.evidenceId) &&
          chosen.some((item) => analyses.has(item.evidence.evidenceId))) continue;
      if (!chosen.every((item) => differentDocument(item, next) &&
        item.evidence.publisherGroupId !== next.evidence.publisherGroupId &&
        item.evidence.provenanceGroupKey !== next.evidence.provenanceGroupKey &&
        item.evidence.sourceId !== next.evidence.sourceId)) continue;
      pairFound = true;
      if (!packet([...chosen, next], brief, fits)) {
        skips.add("PROMPT_REJECTED");
        continue;
      }
      chosen.push(next);
      if (chosen.length === MAX_MODEL_EVENT_DOCUMENTS) break;
    }
    if (chosen.length < 2) continue;
    const eventCount = chosen.length;
    for (const next of background) {
      if (chosen.length - eventCount >= MAX_MODEL_SUPPORTING_DOCUMENTS) break;
      if (chosen.every((item) => differentDocument(item, next)) &&
          packet([...chosen, next], brief, fits)) chosen.push(next);
    }
    const ready = packet(chosen, brief, fits);
    if (!ready) {
      skips.add("PROMPT_REJECTED");
      continue;
    }
    const evidencePolicy = chosen.some((item) => item.evidence.sourceRole === "primary")
      ? "primary_plus_independent" as const : "two_independent_sources" as const;
    return { evidencePolicy, ...ready };
  }
  if (!pairFound) skips.add("INSUFFICIENT_INDEPENDENT_SOURCES");
  return null;
}

/** Server-assigned event groups, checked before any editor sees an excerpt. */
export function prepareEditorialEvents(input: Day, policies: Policies = FULL_TEXT_SOURCE_POLICIES) {
  const day = dayContext(input);
  if (day.status === "withheld") return day;
  const groups = new Map<string, EditorialMaterial[]>();
  for (const material of day.byId.values()) {
    const { eventId } = material;
    if (input.coveredEventIds.has(eventId)) {
      day.skips.add("ALREADY_COVERED");
      continue;
    }
    const group = groups.get(eventId) ?? [];
    group.push(material);
    groups.set(eventId, group);
  }
  const events = Array.from(groups, ([eventId, group]) => {
    const selected = chooseDocuments(day, group, policies, undefined, input.fitsDraft);
    return selected ? { eventId, ...selected } : null;
  }).filter((event) => event !== null);
  return events.length
    ? { status: "ready" as const, events, skips: [...day.skips] }
    : day.hold("NO_ELIGIBLE_TOPIC");
}

export function editorialTotal({ scores }: EditorialProposal): number {
  return scores.perspective + scores.education + scores.interest + scores.social + scores.novelty;
}

/** Revalidate every reference and rank the complete pool, including carried candidates. */
export function previewEditorialSelection(
  input: EditorialPreviewInput, policies: Policies = FULL_TEXT_SOURCE_POLICIES,
) {
  const day = dayContext(input);
  if (day.status === "withheld") return day;
  const { byId, skips, cadence } = day;
  const proposals: EditorialProposal[] = [];
  for (const raw of input.rankedProposals) {
    const parsed = editorialProposalSchema.safeParse(raw);
    if (parsed.success) proposals.push(parsed.data);
    else skips.add("INVALID_PROPOSAL");
  }
  proposals.sort((a, b) => editorialTotal(b) - editorialTotal(a) ||
    b.scores.social - a.scores.social || b.scores.novelty - a.scores.novelty ||
    a.eventId.localeCompare(b.eventId, "en"));
  for (const proposal of proposals) {
    const { eventId, evidenceIds, newFact, benefit, tradeoff, question } = proposal;
    if (input.coveredEventIds.has(eventId)) {
      skips.add("ALREADY_COVERED");
      continue;
    }
    const total = editorialTotal(proposal);
    if (total < DEADLINE_PUBLICATION_SCORE || (!cadence.forceBestCandidate && total < IMMEDIATE_PUBLICATION_SCORE)) {
      skips.add(total < DEADLINE_PUBLICATION_SCORE ? "BELOW_MINIMUM" : "NOT_IMMEDIATE");
      continue;
    }
    if (evidenceIds.some((id) => byId.get(id)?.eventId !== eventId)) {
      skips.add("EVENT_MISMATCH");
      continue;
    }
    const editorialBrief = { newFact, benefit, tradeoff, question };
    const selected = chooseDocuments(day, evidenceIds.map((id) => byId.get(id)!), policies, editorialBrief, input.fitsDraft);
    if (selected) return {
      status: "ready" as const, skips: [...skips], eventId, total, editorialBrief,
      scores: proposal.scores, reason: proposal.reason,
      selectionId: "preview:" + input.runDate + ":" + sha256(eventId).slice(0, 32),
      ...selected,
    };
  }
  return day.hold("NO_ELIGIBLE_TOPIC");
}
