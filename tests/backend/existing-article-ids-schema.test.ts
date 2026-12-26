import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const sql = readFileSync(
  resolve(process.cwd(), "supabase/migrations/202612130034_existing_article_ids.sql"),
  "utf8",
).replace(/--[^\n]*/g, "").replace(/\s+/g, " ").trim().toLowerCase();

describe("get_existing_article_ids migration", () => {
  it("기존 수집 트랜잭션의 네 고유 키를 전체 이력과 대조한다", () => {
    expect(sql).toContain("where exists ( select 1 from news_clipping_private.articles as stored");
    expect(sql).toContain("where stored.id = item ->> 'articleid'");
    expect(sql).toContain("or stored.canonical_url_hash = item ->> 'canonicalurlhash'");
    expect(sql).toContain("or stored.content_fingerprint = item ->> 'contentfingerprint'");
    expect(sql).toContain(
      "or (item ->> 'externalid' is not null and stored.source_id = item ->> 'sourceid' and stored.external_id = item ->> 'externalid')",
    );
    expect(sql).not.toMatch(/published_at|run_date|window_days|source\.enabled|registry_payload/);
  });

  it("요청 개수와 다섯 필드의 타입·중복을 검증하고 요청 ID만 순서대로 반환한다", () => {
    expect(sql).toContain("jsonb_array_length(p_identities) not between 1 and 2000");
    expect(sql).toContain("count(distinct item ->> 'articleid')");
    expect(sql).toContain("if v_valid_ids <> jsonb_array_length(p_identities)");
    for (const key of ["articleid", "canonicalurlhash", "contentfingerprint", "sourceid", "externalid"]) {
      expect(sql).toContain("jsonb_typeof(item -> '" + key + "') = 'string'");
    }
    expect(sql).toContain("item -> 'externalid' = 'null'::jsonb");
    expect(sql).toContain("coalesce(jsonb_agg(item ->> 'articleid' order by ordinality), '[]'::jsonb)");
    expect(sql).not.toMatch(/stored\.title|stored\.excerpt|stored\.original_url|article_full_texts/);
  });

  it("서비스 역할에만 읽기 권한을 부여하고 기존 테이블과 RPC를 변경하지 않는다", () => {
    expect(sql).toMatch(/^begin; create function public\.get_existing_article_ids\(p_identities jsonb\)/);
    expect(sql).toContain("stable security definer set search_path = pg_catalog, news_clipping_private");
    expect(sql).toContain("revoke all on function public.get_existing_article_ids(jsonb) from public, anon, authenticated");
    expect(sql).toContain("grant execute on function public.get_existing_article_ids(jsonb) to service_role");
    expect(sql).not.toMatch(/\b(insert|update|delete|alter|drop|truncate|execute format)\b/);
    expect(sql.endsWith("commit;")).toBe(true);
  });
});
