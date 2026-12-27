import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ROLLING_IDS, rollingPolicy } from "../../src/pipeline/collectors/rolling-policy";
import { ROLLING_SOURCES } from "../../src/pipeline/orchestrator/rolling-supply";

const sql = readFileSync("supabase/migrations/202612270036_domestic_text_sources.sql", "utf8");
const original = readFileSync("supabase/migrations/202608130022_private_full_text_ingestion.sql", "utf8");

describe("국내 자동 원문 수집 DB 정책", () => {
  it("003에서 대조하는 수집원 전체 JSON과 원문 정책 2개는 코드와 일치한다", () => {
    const sources = JSON.parse(sql.split("$sources$")[1]);
    expect(sources).toEqual(ROLLING_SOURCES);
    expect(ROLLING_IDS).toEqual(["kmcc-releases", "opennet-columns"]);
    ROLLING_IDS.forEach((sourceId, index) => {
      const policy = rollingPolicy(sourceId);
      const source = ROLLING_SOURCES[index];
      expect(source).toMatchObject({
        sourceId, enabled: true, accessStatus: "allowed", contentUse: "evidence",
        accessReviewedAt: policy.accessReviewedAt, policyReferenceUrls: policy.policyReferenceUrls,
        siteUrl: policy.allowedOrigins[0] + "/", notes: policy.notes,
        requestPolicy: { maxResponseBytes: policy.maxResponseBytes, maxRedirects: 0 },
      });
      expect(policy).toMatchObject({ retentionDays: 1, maxTextCharacters: 18_000, fullTextUseAllowed: true });
    });
    expect(sql).toContain("retention_days = 1 and max_text_characters = 18000");
    expect(sql).toContain("registry_payload = v_source");
    expect(sql).toContain("SOURCE_IDENTITY_CONFLICT");
    expect(sql).toContain("FULL_TEXT_POLICY_CONFLICT");
    expect(sql).toContain("CURRENT_FULL_TEXT_CHECKS_REQUIRED");
    expect(sql).toContain("EXISTING_DOMESTIC_CONTENT_REVIEW_REQUIRED");
    expect(sql).not.toMatch(/do update|drop table|alter table public\./i);
  });

  it("수집 전 활성 출처와 현재 승인 조건 전체를 재검사하고 서버에만 ID를 반환한다", () => {
    expect(sql).toContain("v_sources constant jsonb := news_clipping_private.reviewed_domestic_sources()");
    expect(sql).toContain("from jsonb_array_elements(news_clipping_private.reviewed_domestic_sources())");
    expect(sql).toContain("coalesce(jsonb_agg(s.id order by s.id), '[]'::jsonb)");
    expect(sql).toContain("where s.enabled and s.registry_payload = item and p.full_text_use_allowed");
    expect(sql).toContain("p.access_reviewed_at = s.terms_reviewed_at");
    expect(sql).toContain("p.access_reviewed_at <= statement_timestamp()");
    expect(sql).toContain("p.allowed_origins = jsonb_build_array(rtrim(item ->> 'siteUrl', '/'))");
    expect(sql).toContain("p.policy_reference_urls = item -> 'policyReferenceUrls'");
    expect(sql).toContain("p.retention_days = 1 and p.max_text_characters = 18000");
    expect(sql).toContain("p.max_response_bytes = (item #>> '{requestPolicy,maxResponseBytes}')::integer");
    expect(sql).toContain("revoke all on function public.get_approved_domestic_sources() from public, anon, authenticated;");
    expect(sql.match(/^grant .*$/gmi)).toEqual(["grant execute on function public.get_approved_domestic_sources() to service_role;"]);
    expect(sql).toContain("revoke all on function news_clipping_private.reviewed_domestic_sources()");
  });

  it("원문 경로와 URL 일치를 제한하고 오픈넷의 저자·출처 표시를 강제한다", () => {
    expect(sql.match(/final_url = canonical_url/g)).toHaveLength(2);
    expect(sql.match(/original_url = canonical_url/g)).toHaveLength(2);
    expect(sql).toContain("^https://m[.]korea[.]kr/briefing/pressReleaseView[.]do[?]newsId=[0-9]{9}$");
    expect(sql).toContain("^https://www[.]opennet[.]or[.]kr/[1-9][0-9]{0,9}$");
    expect(sql).toContain("author is not null");
    expect(sql).toContain("publisher = '오픈넷 · ' || author");
    expect(sql).toContain("right(title, char_length(publisher) + 3) = ' (' || publisher || ')'");
    expect(sql).toContain("retention_until <= collected_at + interval '24 hours'");
  });

  it("기존 쓰기 RPC의 크기 검사만 교체하며 오픈넷 칼럼 외 매체의 50만 제한을 유지한다", () => {
    const before = sql.split("$old$")[1];
    const after = sql.split("$new$")[1];
    expect(original.split(before)).toHaveLength(2);
    expect(sql).toContain("cardinality(string_to_array(v_definition, v_before)) is distinct from 2");
    expect(sql).toContain("execute replace(v_definition, v_before, v_after)");
    expect(after).toContain("v_item ->> 'sourceId' = 'opennet-columns'");
    expect(after).toContain("v_item ->> 'finalUrl' = v_item ->> 'canonicalUrl'");
    expect(after).toContain("then 600000 else 500000 end");
    expect(sql).toContain("case when source_id = 'opennet-columns' then 600000 else 500000 end");
    expect(sql).toContain("max_response_bytes between 500001 and 600000");
    expect(sql).toContain(`allowed_origins = '["https://www.opennet.or.kr"]'::jsonb`);
  });
});
