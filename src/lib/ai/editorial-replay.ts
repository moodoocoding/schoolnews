import "server-only";
import { publicationDateKstSchema } from "../../contracts";
import type { EditorialMaterial } from "../../contracts/editorial";
import { runPrivateEditorialDay, type PrivateDay, type PrivateEditorOptions } from "./private-editor";

type DayResult = Awaited<ReturnType<typeof runPrivateEditorialDay>>;
export type EditorialSnapshot = {
  discovered: number;
  materials: readonly EditorialMaterial[];
};
type ReplayDay = {
  runDate: string; status: DayResult["status"] | "failed"; reason: string | null;
  modelCalls: number | null; discovered?: number; eligibleEvents?: number;
  costUsd?: number; unpriced?: boolean; missedDeadline?: boolean; skips?: string[];
  eventId?: string; approvedInputsOnly?: boolean; published?: boolean;
};

export function replayDates(last: string) {
  const end = Date.parse(publicationDateKstSchema.parse(last) + "T00:00:00Z");
  return Array.from({ length: 14 }, (_, i) => new Date(end - (13 - i) * 86_400_000).toISOString().slice(0, 10));
}

/** May also be used on reports gathered across separate actual run days. */
export function checkRollingCoverage(days: readonly ReplayDay[]) {
  const dates = days.length === 14 && publicationDateKstSchema.safeParse(days[13].runDate).success
    ? replayDates(days[13].runDate) : [];
  const validated = days.filter((day) => day.status === "validated");
  const windows = Array.from({ length: 8 }, (_, start) =>
    days.slice(start, start + 7).filter((day) => day.status === "validated").length);
  return {
    validatedPerSevenDays: windows,
    coverageMet: dates.length === 14 && windows.every((count) => count > 0) &&
      new Set(validated.map((day) => day.eventId)).size === validated.length &&
      days.every((day, index) => dates[index] === day.runDate &&
        day.approvedInputsOnly === true && day.published === false &&
        day.modelCalls !== null && Number.isInteger(day.modelCalls) && day.modelCalls >= 0 && day.modelCalls <= 4 &&
        day.missedDeadline === false && day.unpriced === false &&
        ((day.status === "validated" && day.eventId?.trim() && day.reason === null && day.modelCalls >= 2) ||
          (day.status === "withheld" && day.reason === "NO_ELIGIBLE_TOPIC"))),
  };
}

/** Never save articles, drafts, or audit payloads in the replay report. */
export async function replayEditorialFortnight(input: {
  through: string;
  history: Pick<PrivateDay, "latestPublicationDateKst" | "coveredEventIds" | "recentPosts">;
  read: (runDate: string) => Promise<EditorialSnapshot>;
  options: PrivateEditorOptions;
}) {
  const covered = new Set(input.history.coveredEventIds);
  const recent = [...input.history.recentPosts.slice(0, 4)];
  // Replaying historical dates in one session does not create fresh physical quotas.
  const remaining = { ...input.options.budget };
  let latest = input.history.latestPublicationDateKst;
  const carried = new Map<string, { day: string; entry: DayResult["carried"][number] }>();
  const days: ReplayDay[] = [];
  for (const runDate of replayDates(input.through)) {
    for (const [id, saved] of carried) {
      if (Date.parse(runDate) - Date.parse(saved.day) >= 7 * 86_400_000) carried.delete(id);
    }
    let snapshot: EditorialSnapshot;
    try {
      snapshot = await input.read(runDate);
    } catch {
      days.push({ runDate, status: "failed", reason: "SOURCE_UNAVAILABLE", modelCalls: 0 });
      continue;
    }
    let result: DayResult;
    if (remaining.maxModelCalls < 1 || remaining.maxInputTokens < 1 ||
        remaining.maxOutputTokens < 1 || remaining.maxEstimatedCostUsd < 0) {
      days.push({ runDate, status: "failed", reason: "BUDGET_EXCEEDED", modelCalls: 0 });
      break;
    }
    try {
      result = await runPrivateEditorialDay({
        runDate, materials: snapshot.materials, coveredEventIds: covered,
        latestPublicationDateKst: latest, recentPosts: recent,
        carried: [...carried.values()].map((saved) => saved.entry),
      }, { ...input.options, budget: remaining });
    } catch {
      days.push({ runDate, status: "failed", reason: "UNKNOWN_ERROR", modelCalls: null });
      // A call may have happened. Never continue on an unaccounted error.
      break;
    }
    for (const entry of result.carried) carried.set(entry.proposal.eventId, { day: runDate, entry });
    if (result.status === "validated") {
      latest = runDate;
      covered.add(result.eventId);
      carried.clear();
      recent.unshift({ title: result.post.title, questions: result.post.questions });
      recent.splice(4);
    }
    days.push({
      runDate, discovered: snapshot.discovered, eligibleEvents: result.eligibleEvents,
      status: result.status, reason: result.status === "withheld" ? result.reason : null,
      modelCalls: result.usage.modelCalls, costUsd: result.usage.estimatedCostUsd,
      unpriced: result.usage.hasUnpricedCalls, missedDeadline: result.missedDeadline,
      published: result.published, eventId: result.status === "validated" ? result.eventId : undefined,
      approvedInputsOnly: result.usage.modelCalls === 0 || result.eligibleEvents > 0,
      skips: result.skips,
    });
    if (result.usage.hasUnpricedCalls) break;
    remaining.maxModelCalls -= result.usage.modelCalls;
    remaining.maxInputTokens -= result.usage.inputTokens;
    remaining.maxOutputTokens -= result.usage.outputTokens;
    remaining.maxEstimatedCostUsd -= result.usage.estimatedCostUsd;
  }
  return {
    days, ...checkRollingCoverage(days),
    published: false, databaseWrites: 0,
  };
}
