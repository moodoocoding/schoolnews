import "server-only";

import { createClient } from "@supabase/supabase-js";

import {
  SUPABASE_EDITORIAL_MATERIALS_RPC_NAME,
  SUPABASE_EXISTING_ARTICLE_IDS_RPC_NAME,
  type SupabaseEditorialMaterialsRpcDataSource,
} from "../../repositories/supabase-editorial-materials.repository";
import { readRpc } from "./read-rpc";

export function createSupabaseEditorialMaterialsRpcDataSource(input: {
  projectUrl: string;
  secretKey: string;
}): SupabaseEditorialMaterialsRpcDataSource {
  const url = URL.parse(input.projectUrl);
  if (
    !url ||
    url.protocol !== "https:" ||
    url.username !== "" ||
    url.password !== "" ||
    url.pathname !== "/" ||
    url.search !== "" ||
    url.hash !== "" ||
    !/^sb_secret_[A-Za-z0-9_-]{10,}$/.test(input.secretKey)
  ) {
    throw new TypeError("CONFIG_INVALID");
  }
  const client = createClient(url.toString(), input.secretKey, {
    auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false },
  });
  return {
    rpc: async (name, parameters) => {
      if (name !== SUPABASE_EDITORIAL_MATERIALS_RPC_NAME && name !== SUPABASE_EXISTING_ARTICLE_IDS_RPC_NAME) {
        return { data: null, error: { code: "INVALID_INPUT" } };
      }
      return readRpc(
        (signal) => client.rpc(name, parameters).abortSignal(signal),
        10_000,
        "LOOKUP_UNAVAILABLE",
      );
    },
  };
}
