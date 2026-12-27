import { z } from "zod";

import {
  evidenceItemSchema,
  normalizedArticleSchema,
  publicationDateKstSchema,
  type EvidenceItem,
  type NormalizedArticle,
} from "../contracts";

export const SUPABASE_EDITORIAL_MATERIALS_RPC_NAME =
  "get_rolling_editorial_materials" as const;
export const SUPABASE_EXISTING_ARTICLE_IDS_RPC_NAME = "get_existing_article_ids" as const;

type EditorialRpcName =
  | typeof SUPABASE_EDITORIAL_MATERIALS_RPC_NAME
  | typeof SUPABASE_EXISTING_ARTICLE_IDS_RPC_NAME;

export interface SupabaseEditorialMaterialsRpcDataSource {
  rpc(
    functionName: EditorialRpcName,
    parameters: Readonly<Record<string, unknown>>,
  ): Promise<Readonly<{ data: unknown; error: Readonly<{ code?: string }> | null }>>;
}

const responseSchema = z
  .object({
    articles: z.array(normalizedArticleSchema).max(2_000),
    evidenceItems: z.array(evidenceItemSchema).max(2_000),
  })
  .strict();

const MAX_LOOKUP_ARTICLES = 2_000;
// Only send the keys checked by persist_collected_content, never the article payload.
const identitiesSchema = z.array(normalizedArticleSchema.pick({
  articleId: true,
  canonicalUrlHash: true,
  contentFingerprint: true,
  sourceId: true,
  externalId: true,
}).strip());
const matchingIdsSchema = z.array(z.string()).max(MAX_LOOKUP_ARTICLES);

export type SupabaseEditorialMaterials = Readonly<{
  articles: NormalizedArticle[];
  evidenceItems: EvidenceItem[];
}>;

export class SupabaseEditorialMaterialsError extends Error {
  constructor(readonly code: "INVALID_INPUT" | "LOOKUP_UNAVAILABLE" | "INVALID_RESPONSE") {
    super(code);
    this.name = "SupabaseEditorialMaterialsError";
  }
}

export class SupabaseEditorialMaterialsRepository {
  constructor(private readonly dataSource: SupabaseEditorialMaterialsRpcDataSource) {}

  async #lookup(name: EditorialRpcName, parameters: Readonly<Record<string, unknown>>) {
    let result;
    try {
      result = await this.dataSource.rpc(name, parameters);
    } catch {
      throw new SupabaseEditorialMaterialsError("LOOKUP_UNAVAILABLE");
    }
    if (result?.error !== null) {
      throw new SupabaseEditorialMaterialsError("LOOKUP_UNAVAILABLE");
    }
    return result.data;
  }

  /** A collision can be with another ID or a retired source outside the editorial window. */
  async getExistingArticleIds(articles: readonly NormalizedArticle[]): Promise<string[]> {
    if (!Array.isArray(articles) || articles.length > MAX_LOOKUP_ARTICLES) {
      throw new SupabaseEditorialMaterialsError("INVALID_INPUT");
    }
    if (articles.length === 0) return [];
    const identities = identitiesSchema.safeParse(articles);
    if (!identities.success) throw new SupabaseEditorialMaterialsError("INVALID_INPUT");
    const requested = new Map(identities.data.map((item, index) => [item.articleId, index]));
    if (requested.size !== articles.length) {
      throw new SupabaseEditorialMaterialsError("INVALID_INPUT");
    }
    const data = await this.#lookup(SUPABASE_EXISTING_ARTICLE_IDS_RPC_NAME, {
      p_identities: identities.data,
    });
    const matches = matchingIdsSchema.safeParse(data);
    if (!matches.success) throw new SupabaseEditorialMaterialsError("INVALID_RESPONSE");
    // The RPC returns an ordered subset of the request, not IDs of the rows it found.
    let previous = -1;
    for (const id of matches.data) {
      const index = requested.get(id);
      if (index === undefined || index <= previous) {
        throw new SupabaseEditorialMaterialsError("INVALID_RESPONSE");
      }
      previous = index;
    }
    return matches.data;
  }

  async getRolling(input: { runDate: string; windowDays: number }): Promise<SupabaseEditorialMaterials> {
    if (
      !publicationDateKstSchema.safeParse(input.runDate).success ||
      !Number.isInteger(input.windowDays) ||
      input.windowDays < 1 ||
      input.windowDays > 7
    ) {
      throw new SupabaseEditorialMaterialsError("INVALID_INPUT");
    }
    const data = await this.#lookup(SUPABASE_EDITORIAL_MATERIALS_RPC_NAME, {
      p_run_date: input.runDate,
      p_window_days: input.windowDays,
    });
    const parsed = responseSchema.safeParse(data);
    if (!parsed.success) throw new SupabaseEditorialMaterialsError("INVALID_RESPONSE");
    const articleIds = new Set(parsed.data.articles.map((article) => article.articleId));
    if (parsed.data.evidenceItems.some((item) => !articleIds.has(item.articleId))) {
      throw new SupabaseEditorialMaterialsError("INVALID_RESPONSE");
    }
    return structuredClone(parsed.data);
  }
}
