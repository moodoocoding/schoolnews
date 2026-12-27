import { createHash } from "node:crypto";

import { z } from "zod";

import {
  articleModelDocumentSchema,
  evidenceItemSchema,
  identifierSchema,
  publicationDateKstSchema,
  sha256Schema,
  type ArticleModelDocument,
  type EvidenceItem,
} from "../contracts";
import type { CollectedArticleFullText } from "../pipeline/collectors/full-text-collector";

export const SUPABASE_ARTICLE_FULL_TEXT_RPC_NAMES = [
  "get_approved_domestic_sources",
  "get_collected_full_text_availability",
  "persist_article_full_texts",
  "get_current_selected_article_full_texts",
  "purge_expired_article_full_texts",
] as const;
export type SupabaseArticleFullTextRpcName =
  (typeof SUPABASE_ARTICLE_FULL_TEXT_RPC_NAMES)[number];

export type SupabaseArticleFullTextRpcResult = Readonly<{
  data: unknown;
  error: Readonly<{ code?: string; message?: string }> | null;
}>;

export interface SupabaseArticleFullTextRpcDataSource {
  rpc(
    functionName: SupabaseArticleFullTextRpcName,
    parameters: Readonly<Record<string, unknown>>,
  ): Promise<SupabaseArticleFullTextRpcResult>;
}

const approvedDomesticIds = z.array(z.enum(["kmcc-releases", "opennet-columns"])).max(2);

const permissionSchema = z
  .object({
    accessReviewedAt: z.string().datetime({ offset: true }),
    policyReferenceUrls: z.array(z.string().url().startsWith("https://")).min(1).max(5),
    fullTextUseAllowed: z.literal(true),
  })
  .strict();

const collectedFullTextBaseSchema = z.object({
    articleId: identifierSchema,
    sourceId: identifierSchema,
    canonicalUrl: z.string().url().startsWith("https://"),
    finalUrl: z.string().url().startsWith("https://"),
    bodyText: z.string().min(1_000).max(100_000),
    bodySha256: z.string().regex(/^[a-f0-9]{64}$/),
    responseBytes: z.number().int().min(1).max(600_000),
    collectedAt: z.string().datetime({ offset: true }),
    retentionUntil: z.string().datetime({ offset: true }),
    permission: permissionSchema,
  }).strict().refine(({ sourceId, canonicalUrl, finalUrl, responseBytes }) => {
    if (sourceId === "opennet-columns") {
      return canonicalUrl === finalUrl && /^https:\/\/www\.opennet\.or\.kr\/[1-9][0-9]{0,9}$/u.test(canonicalUrl);
    }
    if (responseBytes > 500_000) return false;
    return sourceId !== "kmcc-releases" || (
      canonicalUrl === finalUrl &&
      /^https:\/\/m\.korea\.kr\/briefing\/pressReleaseView\.do\?newsId=[0-9]{9}$/u.test(canonicalUrl)
    );
  });

const collectedFullTextSchema = collectedFullTextBaseSchema
  .refine((value) => Date.parse(value.retentionUntil) > Date.parse(value.collectedAt))
  .refine(
    (value) =>
      createHash("sha256").update(value.bodyText).digest("hex") ===
      value.bodySha256,
  );

const storedFullTextSchema = collectedFullTextBaseSchema;

const collectAuthoritySchema = z
  .object({
    runDate: publicationDateKstSchema,
    runId: identifierSchema,
    leaseToken: identifierSchema,
    fence: z.number().int().min(1),
    expectedRevision: z.number().int().min(0),
    collectOutputReference: z.string().trim().min(1).max(500),
  })
  .strict();

const availabilityInputSchema = collectAuthoritySchema.extend({
  articleIds: z.array(identifierSchema).min(1).max(20),
});
const availabilityRowsSchema = z.array(z.discriminatedUnion("status", [
  z.object({
    articleId: identifierSchema,
    status: z.literal("stored"),
    bodySha256: sha256Schema,
    bodyCharacters: z.number().int().min(1_000).max(100_000),
  }).strict(),
  z.object({ articleId: identifierSchema, status: z.enum(["missing", "blocked"]) }).strict(),
])).min(1).max(20);

const persistInputSchema = collectAuthoritySchema
  .extend({
    fullTexts: z.array(collectedFullTextSchema).min(1).max(20),
  })
  .superRefine((input, context) => {
    const ids = input.fullTexts.map((item) => item.articleId);
    if (new Set(ids).size !== ids.length) {
      context.addIssue({ code: "custom", path: ["fullTexts"], message: "duplicate" });
    }
  });

const receiptSchema = z
  .object({
    createdCount: z.number().int().min(0).max(20),
    articleIds: z.array(identifierSchema).max(20),
  })
  .strict();

const readRowsSchema = z.array(storedFullTextSchema).max(20);
const selectedReadInputSchema = z
  .object({
    runDate: publicationDateKstSchema,
    runId: identifierSchema,
    leaseToken: identifierSchema,
    fence: z.number().int().min(1),
    expectedRevision: z.number().int().min(0),
    scoreOutputReference: z.string().trim().min(1).max(500),
    evidenceIds: z.array(identifierSchema).min(1).max(20),
    articleIds: z.array(identifierSchema).min(1).max(20),
  })
  .strict();
const purgeReceiptSchema = z
  .object({
    deletedCount: z.number().int().min(0).max(1_000),
    articleIds: z.array(identifierSchema).max(1_000),
  })
  .strict();

export type StoredArticleFullText = z.infer<typeof storedFullTextSchema>;
export type PersistArticleFullTextsInput = Omit<
  z.input<typeof persistInputSchema>,
  "fullTexts"
> & { fullTexts: readonly CollectedArticleFullText[] };

export function buildArticleModelDocuments(input: {
  evidenceItems: readonly EvidenceItem[];
  fullTexts: readonly StoredArticleFullText[];
}): ArticleModelDocument[] {
  const fullTextByArticle = new Map(
    input.fullTexts.map((fullText) => [fullText.articleId, fullText]),
  );
  if (
    fullTextByArticle.size !== input.fullTexts.length ||
    new Set(input.evidenceItems.map((item) => item.evidenceId)).size !== input.evidenceItems.length ||
    new Set(input.evidenceItems.map((item) => item.articleId)).size !== input.evidenceItems.length
  ) {
    throw new SupabaseArticleFullTextError("INVALID_INPUT");
  }
  if (input.evidenceItems.length !== fullTextByArticle.size) {
    throw new SupabaseArticleFullTextError("STATE_AMBIGUOUS");
  }

  return input.evidenceItems.map((evidence) => {
    const parsed = collectedFullTextSchema.safeParse(fullTextByArticle.get(evidence.articleId));
    const passage = evidenceItemSchema.shape.passage.safeParse(evidence.passage);
    if (
      !parsed.success ||
      parsed.data.sourceId !== evidence.sourceId ||
      parsed.data.canonicalUrl !== evidence.url ||
      !passage.success || passage.data !== evidence.passage ||
      !parsed.data.bodyText.includes(passage.data) ||
      createHash("sha256").update(passage.data).digest("hex") !== evidence.passageHash ||
      evidence.locator === "뉴스 검색 API 요약"
    ) {
      throw new SupabaseArticleFullTextError("STATE_AMBIGUOUS");
    }
    const fullText = parsed.data;
    return articleModelDocumentSchema.parse({
      documentKind: "reviewed_full_text",
      documentId: `document:${fullText.bodySha256.slice(0, 32)}`,
      articleId: evidence.articleId,
      sourceId: evidence.sourceId,
      evidenceId: evidence.evidenceId,
      sourceName: evidence.sourceName,
      title: evidence.title,
      publishedAt: evidence.publishedAt,
      contentText: fullText.bodyText,
      contentHash: fullText.bodySha256,
      fetchedAt: fullText.collectedAt,
      retentionExpiresAt: fullText.retentionUntil,
      rightsBasisUrl: [...fullText.permission.policyReferenceUrls].sort()[0],
      termsReviewedAt: fullText.permission.accessReviewedAt,
    });
  });
}

export class SupabaseArticleFullTextError extends Error {
  constructor(readonly code: "INVALID_INPUT" | "PERMISSION_DENIED" | "WRITE_REJECTED" | "STATE_AMBIGUOUS") {
    super(code);
    this.name = "SupabaseArticleFullTextError";
  }
}

function exactIds(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length &&
    [...left].sort().every((value, index) => value === [...right].sort()[index]);
}

export class SupabaseArticleFullTextRepository {
  constructor(private readonly dataSource: SupabaseArticleFullTextRpcDataSource) {}

  async getApprovedDomesticSources(): Promise<string[]> {
    const result = await this.#rpc("get_approved_domestic_sources", {});
    const ids = approvedDomesticIds.safeParse(result);
    if (!ids.success || new Set(ids.data).size !== ids.data.length) {
      throw new SupabaseArticleFullTextError("STATE_AMBIGUOUS");
    }
    return ids.data;
  }

  /** Score stage only. An unavailable or incomplete read never authorizes a new fetch. */
  async getAvailability(
    input: z.input<typeof availabilityInputSchema>,
  ): Promise<z.infer<typeof availabilityRowsSchema>> {
    const parsed = availabilityInputSchema.safeParse(input);
    if (!parsed.success || new Set(parsed.data.articleIds).size !== parsed.data.articleIds.length) {
      throw new SupabaseArticleFullTextError("INVALID_INPUT");
    }
    const result = await this.#rpc("get_collected_full_text_availability", {
      p_run_date: parsed.data.runDate,
      p_run_id: parsed.data.runId,
      p_lease_token: parsed.data.leaseToken,
      p_fence: parsed.data.fence,
      p_expected_revision: parsed.data.expectedRevision,
      p_collect_output_reference: parsed.data.collectOutputReference,
      p_article_ids: parsed.data.articleIds,
    });
    const rows = availabilityRowsSchema.safeParse(result);
    if (!rows.success || !exactIds(rows.data.map((item) => item.articleId), parsed.data.articleIds)) {
      throw new SupabaseArticleFullTextError("STATE_AMBIGUOUS");
    }
    return rows.data;
  }

  async persist(input: PersistArticleFullTextsInput): Promise<{
    createdCount: number;
    articleIds: string[];
  }> {
    const parsed = persistInputSchema.safeParse(input);
    if (!parsed.success) throw new SupabaseArticleFullTextError("INVALID_INPUT");
    const result = await this.#rpc("persist_article_full_texts", {
      p_run_date: parsed.data.runDate,
      p_run_id: parsed.data.runId,
      p_lease_token: parsed.data.leaseToken,
      p_fence: parsed.data.fence,
      p_expected_revision: parsed.data.expectedRevision,
      p_collect_output_reference: parsed.data.collectOutputReference,
      p_full_texts: parsed.data.fullTexts,
    });
    const receipt = receiptSchema.safeParse(result);
    if (
      !receipt.success ||
      receipt.data.createdCount > parsed.data.fullTexts.length ||
      !exactIds(
        receipt.data.articleIds,
        parsed.data.fullTexts.map((item) => item.articleId),
      )
    ) {
      throw new SupabaseArticleFullTextError("STATE_AMBIGUOUS");
    }
    return structuredClone(receipt.data);
  }

  async getSelected(
    input: z.input<typeof selectedReadInputSchema>,
    now: Date = new Date(),
  ): Promise<StoredArticleFullText[]> {
    const parsed = selectedReadInputSchema.safeParse(input);
    if (
      !parsed.success ||
      new Set(parsed.data.evidenceIds).size !== parsed.data.evidenceIds.length ||
      new Set(parsed.data.articleIds).size !== parsed.data.articleIds.length ||
      parsed.data.evidenceIds.length !== parsed.data.articleIds.length
    ) {
      throw new SupabaseArticleFullTextError("INVALID_INPUT");
    }
    const result = await this.#rpc("get_current_selected_article_full_texts", {
      p_run_date: parsed.data.runDate,
      p_run_id: parsed.data.runId,
      p_lease_token: parsed.data.leaseToken,
      p_fence: parsed.data.fence,
      p_expected_revision: parsed.data.expectedRevision,
      p_score_output_reference: parsed.data.scoreOutputReference,
      p_evidence_ids: parsed.data.evidenceIds,
    });
    const rows = readRowsSchema.safeParse(result);
    if (
      !rows.success ||
      rows.data.some((row) => !parsed.data.articleIds.includes(row.articleId)) ||
      rows.data.length !== parsed.data.articleIds.length ||
      rows.data.some(
        (row) =>
          Date.parse(row.retentionUntil) <= now.getTime() ||
          createHash("sha256").update(row.bodyText).digest("hex") !==
            row.bodySha256,
      ) ||
      new Set(rows.success ? rows.data.map((row) => row.articleId) : []).size !==
        (rows.success ? rows.data.length : 0)
    ) {
      throw new SupabaseArticleFullTextError("STATE_AMBIGUOUS");
    }
    return structuredClone(rows.data);
  }

  async purgeExpired(limit = 500): Promise<{ deletedCount: number; articleIds: string[] }> {
    const parsedLimit = z.number().int().min(1).max(1_000).safeParse(limit);
    if (!parsedLimit.success) throw new SupabaseArticleFullTextError("INVALID_INPUT");
    const result = await this.#rpc("purge_expired_article_full_texts", {
      p_limit: parsedLimit.data,
    });
    const receipt = purgeReceiptSchema.safeParse(result);
    if (
      !receipt.success ||
      receipt.data.deletedCount !== receipt.data.articleIds.length ||
      new Set(receipt.success ? receipt.data.articleIds : []).size !==
        (receipt.success ? receipt.data.articleIds.length : 0)
    ) {
      throw new SupabaseArticleFullTextError("STATE_AMBIGUOUS");
    }
    return structuredClone(receipt.data);
  }

  async #rpc(
    name: SupabaseArticleFullTextRpcName,
    parameters: Readonly<Record<string, unknown>>,
  ): Promise<unknown> {
    let result: SupabaseArticleFullTextRpcResult;
    try {
      result = await this.dataSource.rpc(name, parameters);
    } catch {
      throw new SupabaseArticleFullTextError("STATE_AMBIGUOUS");
    }
    if (result.error) {
      if (["401", "403", "42501", "FULL_TEXT_PERMISSION_REQUIRED"].includes(result.error.code ?? "")) {
        throw new SupabaseArticleFullTextError("PERMISSION_DENIED");
      }
      if (name === "persist_article_full_texts") {
        if (result.error.code === "INVALID_FULL_TEXT_PAYLOAD") throw new SupabaseArticleFullTextError("INVALID_INPUT");
        if (result.error.code === "P0001") throw new SupabaseArticleFullTextError("WRITE_REJECTED");
      }
      throw new SupabaseArticleFullTextError("STATE_AMBIGUOUS");
    }
    return result.data;
  }
}
