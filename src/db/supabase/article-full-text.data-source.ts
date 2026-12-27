import "server-only";

import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

import type {
  SupabaseArticleFullTextRpcDataSource,
  SupabaseArticleFullTextRpcName,
  SupabaseArticleFullTextRpcResult,
} from "../../repositories/supabase-article-full-text.repository";
import { readRpc, rpcFailure } from "./read-rpc";

const configSchema = z
  .object({
    projectUrl: z.string().url().transform((value) => new URL(value)).refine((url) => {
      const loopback = ["127.0.0.1", "localhost", "::1"].includes(url.hostname);
      return (url.protocol === "https:" || (url.protocol === "http:" && loopback)) &&
        url.username === "" && url.password === "" && url.pathname === "/" &&
        url.search === "" && url.hash === "";
    }),
    secretKey: z.string().min(20).max(512).regex(/^sb_secret_[A-Za-z0-9_-]+$/),
  })
  .strict();

export class SupabaseArticleFullTextConfigurationError extends Error {
  readonly code = "CONFIG_INVALID";
}
export function createSupabaseArticleFullTextRpcDataSource(input: {
  projectUrl: string;
  secretKey: string;
}): SupabaseArticleFullTextRpcDataSource {
  const parsed = configSchema.safeParse(input);
  if (!parsed.success) throw new SupabaseArticleFullTextConfigurationError();
  const client = createClient(parsed.data.projectUrl.toString(), parsed.data.secretKey, {
    auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false },
  });
  return {
    async rpc(
      functionName: SupabaseArticleFullTextRpcName,
      parameters: Readonly<Record<string, unknown>>,
    ): Promise<SupabaseArticleFullTextRpcResult> {
      if (
        functionName === "get_approved_domestic_sources" ||
        functionName === "get_current_selected_article_full_texts" ||
        functionName === "get_collected_full_text_availability"
      ) {
        return readRpc(
          (signal) => client.rpc(functionName, parameters).abortSignal(signal),
          15_000,
          "STATE_AMBIGUOUS",
        );
      }
      const signal = AbortSignal.timeout(15_000);
      try {
        const result = await client.rpc(functionName, parameters).abortSignal(signal);
        // A raised exception rolls back the insert. Do not treat it as a lost
        // receipt or forward arbitrary database messages to the pipeline.
        if (functionName === "persist_article_full_texts" && result.error?.code === "P0001") {
          const message = result.error.message;
          const code = message === "FULL_TEXT_PERMISSION_REQUIRED" || message === "INVALID_FULL_TEXT_PAYLOAD"
            ? message : "P0001";
          return { data: null, error: { code } };
        }
        return result.error
          ? rpcFailure(result, "STATE_AMBIGUOUS")
          : { data: result.data, error: null };
      } catch {
        return { data: null, error: { code: "STATE_AMBIGUOUS" } };
      }
    },
  };
}
