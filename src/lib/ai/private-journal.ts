import "server-only";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { generatedPostSchema, identifierSchema, modelUsageSchema, publicationDateKstSchema, sha256Schema } from "../../contracts";
import { sha256 } from "../../pipeline/normalize/article-normalizer";
import { savedProposalSchema } from "./private-editor";
import { checkRollingCoverage, replayDates } from "./editorial-replay";

export const PRIVATE_FOLDER = ".private-editorial";
type RecordType = "reservation" | "hold" | "audit" | "draft" | "pending-1" | "pending-2" | `${string}.failure`
  | "manuscript-reservation" | "manuscript" | "manuscript-audit";
export async function writePrivateRecord(
  date: string, kind: RecordType, data: object, directory = PRIVATE_FOLDER,
) {
  if (kind.endsWith(".failure")) z.uuid().parse(kind.slice(0, -8));
  const name = publicationDateKstSchema.parse(date) + "." + kind + ".json";
  await writeFile(join(directory, name), JSON.stringify(data, null, 2), {flag:"wx", mode:0o600});
}
async function readRecord(date: string, kind: "audit" | "draft" | "reservation" | "hold"): Promise<unknown> {
  try {
    const name = PRIVATE_FOLDER + "/" + publicationDateKstSchema.parse(date) + "." + kind + ".json";
    const bytes = await readFile(name, "utf8");
    if (kind === "reservation") return true;
    try {
      const record: unknown = JSON.parse(bytes);
      if (record === null) throw new Error("UNFINISHED_RUN");
      return record;
    } catch {
      // A crash between exclusive create and write can leave a truncated file.
      throw new Error("UNFINISHED_RUN");
    }
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return null;
    throw error;
  }
}

export async function readPrivateFile(date: string, kind: "audit" | "draft"): Promise<unknown> {
  const result = await readRecord(date, kind);
  if (kind === "draft" || result !== null) return result;
  if (await readRecord(date, "reservation")) throw new Error("UNFINISHED_RUN");
  return readRecord(date, "hold");
}

// A manual proof must be explicitly linked to a failed run. It cannot release
// that run's reservation or convert its unknown usage into a successful day.
export function checkManuscriptParent(raw: unknown, date: string, parentId: string,
  sources: { sourceId: string; sha256: string }[]) {
  const parent = z.object({
    runId: z.uuid(), runDate: publicationDateKstSchema, published: z.literal(false),
    databaseWrites: z.literal(0), status: z.literal("withheld"), reason: z.literal("PROVIDER_TIMEOUT"),
    usage: z.object({modelCalls: z.int().min(1).max(3), inputTokens: z.int().nonnegative(),
      outputTokens: z.int().nonnegative(), estimatedCostUsd: z.number().nonnegative(),
      hasUnpricedCalls: z.boolean()}),
    calls: z.array(z.object({model: identifierSchema})).min(1).max(3),
    results: z.array(z.object({sourceId: identifierSchema, status: z.literal("verified"), sha256: sha256Schema})).length(2),
  }).parse(raw);
  if (parent.runId !== parentId || parent.runDate !== date || parent.usage.modelCalls !== parent.calls.length ||
      new Set(parent.results.map((item) => item.sourceId)).size !== 2 || sources.length !== 2 ||
      !parent.results.every((old) => sources.some((item) =>
        item.sourceId === old.sourceId && item.sha256 === old.sha256))) throw new Error("INVALID_PARENT");
  return parent.usage;
}

const historySchema = z.object({
  runDate: publicationDateKstSchema,
  published: z.literal(false),
  status: z.enum(["validated", "withheld", "failed"]),
  reason: z.string().nullable().optional(),
  eventId: identifierSchema.optional(),
  carried: z.array(savedProposalSchema).max(35).optional(),
});

/** A local audit is not publication evidence or a grant of model access.
 * The editor rechecks today's material, sources, origin and history fingerprint. */
export async function readPrivateHistory(
  runDate: string, lastPublished: string | null, read: (date: string) => Promise<unknown>,
) {
  const saved = new Map<string, z.infer<typeof savedProposalSchema>>();
  const reviewedEventIds = new Set<string>();
  const unfinishedDates: string[] = [];
  let latestValidatedDateKst = lastPublished;
  for (const date of replayDates(runDate).slice(-8, -1)) {
    if (lastPublished && date <= lastPublished) continue;
    let raw: unknown;
    try {
      raw = await read(date);
    } catch (error) {
      if (!(error instanceof Error && error.message === "UNFINISHED_RUN")) throw error;
      unfinishedDates.push(date);
      continue;
    }
    if (raw === null) continue;
    const record = historySchema.parse(raw);
    if (record.runDate !== date) throw new Error("JOURNAL_DATE_MISMATCH");
    if (record.status === "validated") {
      reviewedEventIds.add(identifierSchema.parse(record.eventId));
      latestValidatedDateKst = date;
      saved.clear();
    } else if (Date.parse(runDate) - Date.parse(date) < 7 * 86_400_000 &&
        record.status === "withheld" && record.reason === "NO_ELIGIBLE_TOPIC") {
      for (const item of record.carried ?? []) {
        if (!reviewedEventIds.has(item.proposal.eventId)) saved.set(item.proposal.eventId, item);
      }
    }
  }
  return { carried: [...saved.values()], reviewedEventIds, latestValidatedDateKst, unfinishedDates };
}

const coverageSchema = historySchema.omit({ carried: true }).extend({
  runId: identifierSchema, databaseWrites: z.literal(0), approvedInputsOnly: z.literal(true),
  reason: identifierSchema.nullable(), missedDeadline: z.boolean(), unpriced: z.boolean(),
  modelCalls: z.int().min(0).max(4),
});
const draftSchema = z.object({
  runId: identifierSchema, runDate: publicationDateKstSchema,
  published: z.literal(false), post: generatedPostSchema,
  sources: z.array(z.object({evidenceId: identifierSchema, url: z.url()})).min(2),
});
const requestProofSchema = z.object({
  evidenceIds: z.array(identifierSchema),
  rejectedEvidenceIds: z.array(identifierSchema).min(2).optional(),
  results: z.array(z.object({
    sourceId: identifierSchema, status: z.literal("verified"), sha256: sha256Schema, url: z.url(),
  })).min(2),
  calls: z.array(z.object({
    model: identifierSchema, status: z.int(), rejectedBeforeGeneration: z.literal(true).optional(),
  })).min(1).max(4),
});
const proofSchema = requestProofSchema.extend({
  postHash: sha256Schema,
  attempts: z.array(z.object({
    purpose: z.enum(["draft","revision","semantic_review"]), modelId: identifierSchema,
    evidenceIds: z.array(identifierSchema).min(2), promptVersion: identifierSchema, usage: modelUsageSchema,
  })).min(2).max(4),
});

function matchesRequests(proof: z.infer<typeof requestProofSchema>, modelCalls: number, writingCalls: number) {
  const { results, calls, evidenceIds, rejectedEvidenceIds } = proof;
  const approved = new Set(results.map(({sourceId}) => sourceId));
  const validIds = (ids: string[]) => ids.length >= 2 && new Set(ids).size === ids.length &&
    ids.every((id) => approved.has(id));
  const edited = evidenceIds.length > 0;
  if (approved.size !== results.length || calls.length !== modelCalls || (edited && !validIds(evidenceIds))) {
    return false;
  }
  const fallback = calls[0].rejectedBeforeGeneration;
  if (fallback) {
    if (!rejectedEvidenceIds || !validIds(rejectedEvidenceIds) || ![404, 429].includes(calls[0].status)) return false;
  } else if (rejectedEvidenceIds) return false;
  const successful = calls.slice(fallback ? 1 : 0);
  return successful.length === writingCalls + Number(edited) &&
    successful.every((call) => call.status === 200 && !call.rejectedBeforeGeneration);
}

function hasDraftEvidence(record: unknown, draft: z.infer<typeof draftSchema>, modelCalls: number) {
  const proof = proofSchema.parse(record);
  const {postHash, results, attempts, calls} = proof;
  const approved = new Map(results.map(({sourceId, url}) => [sourceId, url]));
  const sources = new Set(draft.sources.map((source) => source.evidenceId));
  const purposes = attempts.map(({purpose}) => purpose).join(",");
  if (!matchesRequests(proof, modelCalls, attempts.length) ||
      sources.size !== draft.sources.length || postHash !== sha256(JSON.stringify(draft.post)) ||
      !["draft,semantic_review", "draft,revision,semantic_review",
        "draft,semantic_review,revision,semantic_review"].includes(purposes) ||
      !draft.sources.every(({evidenceId, url}) => approved.get(evidenceId) === url) ||
      !draft.post.usedEvidenceIds.every((id) => sources.has(id))) return false;
  return attempts.every(({modelId, evidenceIds, usage}, i) =>
      calls.at(i - attempts.length)?.model === modelId && usage.totalTokens > 0 &&
      new Set(evidenceIds).size === sources.size && evidenceIds.every((id) => sources.has(id)));
}

/** Only dated local receipts count. Never print generated text or proposals. */
export async function readPrivateCoverage(through: string, read = readPrivateFile) {
  const days = await Promise.all(replayDates(through).map(async (runDate) => {
    const missing = (reason: string) => ({ runDate, status: "failed" as const, reason, modelCalls: null });
    try {
      const raw = await read(runDate, "audit");
      if (!raw) return missing("MISSING_AUDIT");
      const day = coverageSchema.parse(raw);
      if (day.runDate !== runDate) return missing("DATE_MISMATCH");
      if (day.status === "withheld" && day.reason === "NO_ELIGIBLE_TOPIC" &&
          day.modelCalls > 0 && !matchesRequests(requestProofSchema.parse(raw), day.modelCalls, 0)) {
        return missing("UNVERIFIED_AUDIT");
      }
      if (day.status === "validated") {
        const draft = draftSchema.safeParse(await read(runDate, "draft"));
        if (!draft.success || draft.data.runDate !== runDate || draft.data.runId !== day.runId ||
            !hasDraftEvidence(raw, draft.data, day.modelCalls)) {
          return missing("DRAFT_MISMATCH");
        }
      }
      return day;
    } catch {
      return missing("UNVERIFIED_AUDIT");
    }
  }));
  return {days, ...checkRollingCoverage(days)};
}
