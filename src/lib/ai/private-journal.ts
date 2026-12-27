import "server-only";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { generatedPostSchema, generationUsageSchema, identifierSchema, modelUsageSchema, publicationDateKstSchema, sha256Schema } from "../../contracts";
import { sha256 } from "../../pipeline/normalize/article-normalizer";
import { savedProposalSchema } from "./private-editor";
import { checkRollingCoverage, replayDates } from "./editorial-replay";
import { conservativePaidTierEstimator } from "./gemini-factory";
import { PRODUCTION_GENERATION_BUDGET as limits } from "../ops/configured-supabase-automation";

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
  if (kind === "draft") return result;
  if (result !== null) {
    if (historySchema.parse(result).status === "validated") {
      const receipt = coverageSchema.safeParse(result);
      if (!receipt.success || receipt.data.runDate !== date ||
          !await checkedDraft(result, receipt.data, readRecord)) throw new Error("UNFINISHED_RUN");
    }
    return result;
  }
  if (await readRecord(date, "reservation")) throw new Error("UNFINISHED_RUN");
  return readRecord(date, "hold");
}

// A manual proof is separate from the editor's decision. It can never change
// the existing reservation, the rejected score or the publication decision.
export function checkManuscriptParent(raw: unknown, date: string, parentId: string,
  sources: { sourceId: string; sha256: string }[], watchEventId?: string) {
  const parent = z.object({
    runId: z.uuid(), runDate: publicationDateKstSchema, published: z.literal(false),
    databaseWrites: z.literal(0), status: z.literal("withheld"),
    reason: z.literal(watchEventId ? "NO_ELIGIBLE_TOPIC" : "PROVIDER_TIMEOUT"),
    usage: z.object({modelCalls: z.int().min(1).max(3), inputTokens: z.int().nonnegative(),
      outputTokens: z.int().nonnegative(), estimatedCostUsd: z.number().nonnegative(),
      hasUnpricedCalls: z.boolean()}),
    calls: z.array(z.object({model: identifierSchema})).min(1).max(3),
    results: z.array(z.object({sourceId: identifierSchema, status: z.literal("verified"), sha256: sha256Schema})).length(2),
  }).parse(raw);
  if (watchEventId) {
    // Explicit operator request only: one preflighted pair, one completed
    // editorial rejection. Never retry a provider, rights or review failure.
    const proof = z.object({
      candidateCount: z.literal(1), approvedInputsOnly: z.literal(true), unpriced: z.literal(false),
      modelCalls: z.literal(1), carried: z.array(z.unknown()).length(0),
      calls: z.array(z.object({status:z.literal(200), completed:z.literal(true),
        inputTokens:z.int().positive(), outputTokens:z.int().positive()})).length(1),
      compared: z.array(z.object({eventId: z.literal(watchEventId), total:z.null()})).length(1),
    }).parse(raw);
    if (parent.usage.hasUnpricedCalls || parent.usage.inputTokens !== proof.calls[0].inputTokens ||
        parent.usage.outputTokens !== proof.calls[0].outputTokens) throw new Error("INVALID_PARENT");
  }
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
  modelCalls: z.int().min(0).max(limits.maxModelCalls),
});
const draftSchema = z.object({
  runId: identifierSchema, runDate: publicationDateKstSchema,
  published: z.literal(false), post: generatedPostSchema,
  sources: z.array(z.object({evidenceId: identifierSchema, url: z.url()})).min(2),
});
const requestProofSchema = z.object({
  usage: generationUsageSchema,
  evidenceIds: z.array(identifierSchema),
  rejectedEvidenceIds: z.array(identifierSchema).min(2).optional(),
  results: z.array(z.object({
    sourceId: identifierSchema, evidenceId: identifierSchema.optional(),
    status: z.literal("verified"), sha256: sha256Schema, url: z.url(),
  })).min(2),
  calls: z.array(z.object({
    model: identifierSchema, status: z.int(), rejectedBeforeGeneration: z.literal(true).optional(),
    completed: z.boolean().optional(), inputTokens: z.int().nonnegative().optional(),
    outputTokens: z.int().nonnegative().optional(),
  })).min(1).max(limits.maxModelCalls),
});
// A preflight hold has no usage fields. A reused proposal may instead have
// the full audit shape, but every counter and the physical list must be empty.
const noRequestSchema = z.object({
  calls: z.array(z.unknown()).length(0).optional(),
  attempts: z.array(z.unknown()).length(0).optional(),
  rejectedEvidenceIds: z.never().optional(),
  usage: generationUsageSchema.refine(value => value.modelCalls === 0 && value.inputTokens === 0 &&
    value.outputTokens === 0 && value.estimatedCostUsd === 0 && !value.hasUnpricedCalls).optional(),
});
const proofSchema = requestProofSchema.extend({
  postHash: sha256Schema,
  attempts: z.array(z.object({
    purpose: z.enum(["draft","revision","semantic_review"]), modelId: identifierSchema,
    evidenceIds: z.array(identifierSchema).min(2), promptVersion: identifierSchema, usage: modelUsageSchema,
  })).min(2).max(4),
});

function matchesRequests(proof: z.infer<typeof requestProofSchema>, modelCalls: number, writingCalls: number) {
  const { results, calls, evidenceIds, rejectedEvidenceIds, usage } = proof;
  const approved = new Set(results.map(({sourceId, evidenceId}) => evidenceId ?? sourceId));
  const validIds = (ids: string[]) => ids.length >= 2 && new Set(ids).size === ids.length &&
    ids.every((id) => approved.has(id));
  const edited = evidenceIds.length > 0;
  if (approved.size !== results.length || calls.length !== modelCalls || (edited && !validIds(evidenceIds))) {
    return false;
  }
  const fallback = calls[0].rejectedBeforeGeneration;
  if (fallback) {
    if (!rejectedEvidenceIds || !validIds(rejectedEvidenceIds) || ![404, 429].includes(calls[0].status) ||
        calls[0].completed || calls[0].inputTokens || calls[0].outputTokens) return false;
  } else if (rejectedEvidenceIds) return false;
  const successful = calls.slice(fallback ? 1 : 0);
  const inputTokens = successful.reduce((sum, call) => sum + (call.inputTokens ?? 0), 0);
  const outputTokens = successful.reduce((sum, call) => sum + (call.outputTokens ?? 0), 0);
  const estimate = conservativePaidTierEstimator({inputTokens, outputTokens, totalTokens: inputTokens + outputTokens});
  return successful.length === writingCalls + Number(edited) && usage.modelCalls === modelCalls &&
    inputTokens <= limits.maxInputTokens && outputTokens <= limits.maxOutputTokens &&
    usage.estimatedCostUsd <= limits.maxEstimatedCostUsd &&
    !usage.hasUnpricedCalls && inputTokens === usage.inputTokens && outputTokens === usage.outputTokens &&
    Math.abs(estimate - usage.estimatedCostUsd) < 1e-9 &&
    successful.every(call => call.status === 200 && !call.rejectedBeforeGeneration &&
      call.completed === true && !!call.inputTokens && !!call.outputTokens);
}

function hasDraftEvidence(record: unknown, draft: z.infer<typeof draftSchema>, modelCalls: number) {
  const proof = proofSchema.parse(record);
  const {postHash, results, attempts, calls} = proof;
  const approved = new Map(results.map(({sourceId, evidenceId, url}) => [evidenceId ?? sourceId, url]));
  const sources = new Set(draft.sources.map((source) => source.evidenceId));
  const purposes = attempts.map(({purpose}) => purpose).join(",");
  if (!matchesRequests(proof, modelCalls, attempts.length) ||
      sources.size !== draft.sources.length || postHash !== sha256(JSON.stringify(draft.post)) ||
      !["draft,semantic_review", "draft,revision,semantic_review",
        "draft,semantic_review,revision,semantic_review"].includes(purposes) ||
      !draft.sources.every(({evidenceId, url}) => approved.get(evidenceId) === url) ||
      !draft.post.usedEvidenceIds.every((id) => sources.has(id))) return false;
  return attempts.every(({modelId, evidenceIds, usage}, i) => {
    const call = calls.at(i - attempts.length);
    return call?.model === modelId && usage.inputTokens === call.inputTokens &&
      usage.outputTokens === call.outputTokens && new Set(evidenceIds).size === sources.size &&
      evidenceIds.length === sources.size && evidenceIds.every((id) => sources.has(id));
  });
}

async function checkedDraft(raw: unknown, day: z.infer<typeof coverageSchema>, read: typeof readPrivateFile) {
  try {
    const draft = draftSchema.parse(await read(day.runDate, "draft"));
    if (draft.runDate !== day.runDate || draft.runId !== day.runId || !day.eventId || day.reason !== null ||
        day.unpriced || !hasDraftEvidence(raw, draft, day.modelCalls)) return null;
    const ids = new Set(draft.sources.map(source => source.evidenceId));
    const digests = proofSchema.parse(raw).results.filter(item => ids.has(item.evidenceId ?? item.sourceId))
      .map(item => item.sha256).sort();
    if (new Set(digests).size !== ids.size) return null;
    const body = draft.post.body.flatMap(p => p.sentences.map(s => s.text)).join("").normalize("NFKC").replace(/\s/gu, "");
    return { body: sha256(body), sources: sha256(digests.join(":")) };
  } catch {
    return null;
  }
}

async function failureDates() {
  const files = await readdir(PRIVATE_FOLDER).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  return new Set(files.filter(name => name.endsWith(".failure.json")).map(name => name.slice(0, 10)));
}

/** Only dated local receipts count. Never print generated text or proposals. */
export async function readPrivateCoverage(through: string, read = readPrivateFile,
  failedDates?: ReadonlySet<string>) {
  const failures = failedDates ?? (read === readPrivateFile ? await failureDates() : new Set<string>());
  const seen = new Set<string>();
  // First verified day wins; a renamed event or different call ID cannot
  // manufacture another successful week from identical text or originals.
  async function inspectDay(runDate: string) {
    const missing = (reason: string) => ({ runDate, status: "failed" as const, reason, modelCalls: null });
    try {
      if (failures.has(runDate)) return missing("RECORDED_FAILURE");
      const raw = await read(runDate, "audit");
      if (!raw) return missing("MISSING_AUDIT");
      const day = coverageSchema.parse(raw);
      if (day.runDate !== runDate) return missing("DATE_MISMATCH");
      if (day.status === "withheld" && day.reason === "NO_ELIGIBLE_TOPIC") {
        const verified = day.modelCalls === 0
          ? noRequestSchema.safeParse(raw).success
          : matchesRequests(requestProofSchema.parse(raw), day.modelCalls, 0);
        if (!verified) return missing("UNVERIFIED_AUDIT");
      }
      if (day.status === "validated") {
        const proof = await checkedDraft(raw, day, read);
        if (!proof) return missing("DRAFT_MISMATCH");
        const keys = [proof.body, proof.sources, "event:" + day.eventId];
        if (keys.some(key => seen.has(key))) return missing("DUPLICATE_DRAFT");
        for (const key of keys) seen.add(key);
      }
      return day;
    } catch {
      return missing("UNVERIFIED_AUDIT");
    }
  }
  const days = [];
  for (const day of replayDates(through)) days.push(await inspectDay(day));
  return {days, ...checkRollingCoverage(days)};
}
