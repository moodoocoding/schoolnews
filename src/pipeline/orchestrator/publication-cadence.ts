import { publicationDateKstSchema } from "../../contracts";

export const MAX_PUBLICATION_GAP_DAYS = 7;
export const PUBLICATION_CADENCE_VERSION = "publication-cadence-v3";
export const IMMEDIATE_PUBLICATION_SCORE = 85;
export const DEADLINE_PUBLICATION_SCORE = 70;

function epochDay(value: string): number {
  const parsed = publicationDateKstSchema.parse(value);
  const [year, month, day] = parsed.split("-").map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

export type PublicationCadenceDecision = Readonly<{
  daysSinceLastPublication: number | null;
  forceBestCandidate: boolean;
  candidateWindowDays: number;
  reason: "bootstrap" | "deadline" | "quality_first" | "already_published";
}>;

export function decidePublicationCadence(input: {
  runDate: string;
  latestPublicationDateKst: string | null;
}): PublicationCadenceDecision {
  const runDay = epochDay(input.runDate);
  const daysSinceLastPublication =
    input.latestPublicationDateKst === null
      ? null
      : runDay - epochDay(input.latestPublicationDateKst);
  if (daysSinceLastPublication !== null && daysSinceLastPublication < 0) {
    throw new RangeError("Latest publication date cannot be after the run date.");
  }

  const forceBestCandidate =
    daysSinceLastPublication === null ||
    daysSinceLastPublication >= MAX_PUBLICATION_GAP_DAYS;
  return {
    daysSinceLastPublication,
    forceBestCandidate,
    candidateWindowDays: forceBestCandidate ? MAX_PUBLICATION_GAP_DAYS : 1,
    reason: daysSinceLastPublication === null ? "bootstrap"
      : daysSinceLastPublication === 0 ? "already_published"
      : forceBestCandidate ? "deadline" : "quality_first",
  };
}
