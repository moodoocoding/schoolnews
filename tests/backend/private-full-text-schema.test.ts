import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const sql = readFileSync(
  "supabase/migrations/202612270033_restore_missing_full_text.sql",
  "utf8",
).toLowerCase();

const restrictions = readFileSync(
  "supabase/migrations/202612270037_restrict_full_text_rpcs.sql",
  "utf8",
).replace(/--[^\n]*/g, "").replace(/\s+/g, " ").toLowerCase();

const availability = readFileSync(
  "supabase/migrations/202612270035_collected_full_text_availability.sql",
  "utf8",
).replace(/--[^\n]*/g, "").replace(/\s+/g, " ").trim().toLowerCase();

describe("수집한 기사에 대한 원문 상태 조회 RPC", () => {
  it("서버에만 상태를 제공하고 원문 및 출처 권한은 변경하지 않는다", () => {
    expect(availability).toContain("security definer set search_path = pg_catalog, news_clipping_private");
    const rpc = "public.get_collected_full_text_availability( date, text, text, bigint, integer, text, jsonb )";
    expect(availability).toContain("revoke all on function " + rpc + " from public, anon, authenticated;");
    expect(availability).toContain("grant execute on function " + rpc + " to service_role;");
    expect(availability).toContain("jsonb_build_object('articleid', article.id) || case");
    expect(availability).toContain("jsonb_build_object('status', 'stored', 'bodysha256', body.body_sha256, 'bodycharacters', char_length(body.body_text))");
    expect(availability).not.toMatch(/'bodytext'|\b(insert|delete|alter|drop|truncate)\b/);
    expect(availability.replace("for update;", "")).not.toMatch(/\bupdate\b/);
  });

  it("잠금 후 DB 시각과 score·generate 실행권을 대조하고 NULL로 우회할 수 없다", () => {
    expect(availability).toContain("where run_date = p_run_date for update; v_now := clock_timestamp()");
    expect(availability).toContain("case when p_selected_evidence is null then 'score' else 'generate' end");
    for (const check of [
      "run_id is distinct from p_run_id", "lease_token is distinct from p_lease_token",
      "fence is distinct from p_fence", "journal_revision is distinct from p_expected_revision",
      "lease_expires_at <= v_now", "status is distinct from 'running'",
      "journal #>> '{run,currentstage}' is distinct from v_stage",
    ]) expect(availability).toContain("v_run." + check);
  });

  it("요청당 1~20개 고유 ID와 동일 실행의 수집 결과·기사 식별자를 대조한다", () => {
    expect(availability).toContain("jsonb_array_length(p_article_ids) not between 1 and 20");
    expect(availability).toContain("count(distinct item)");
    expect(availability).toContain("where run_id = p_run_id and stage = 'collect'");
    expect(availability).toContain("v_collect.output_reference is distinct from p_collect_output_reference");
    expect(availability).toContain("v_collect.payload #> '{value,articles}'");
    expect(availability).toContain("article.id = requested.id and article.source_id = item ->> 'sourceid'");
    expect(availability).toContain("article.canonical_url = item ->> 'canonicalurl'");
    expect(availability).toContain("article.content_fingerprint = item ->> 'contentfingerprint'");
    expect(availability).toContain("jsonb_array_length(v_rows) is distinct from jsonb_array_length(p_article_ids)");
  });

  it("등록·근거 확인 후에만 missing을 허용하고 만료·변경 원문은 재사용하지 않는다", () => {
    expect(availability).toContain("policy.source_id is null or anchor.passage is null");
    expect(availability).toContain(`then '{"status":"blocked"}'::jsonb when body.article_id is null then '{"status":"missing"}'`);
    expect(availability).toContain("policy.full_text_use_allowed and policy.access_reviewed_at <= v_now");
    expect(availability).toContain("v_collect.payload #> '{value,evidenceitems}'");
    expect(availability).toContain("evidence.locator is distinct from '뉴스 검색 api 요약'");
    expect(availability).toContain("body.retention_until > v_now");
    expect(availability).toContain("body.permission_snapshot -> 'policyreferenceurls' = policy.policy_reference_urls");
    expect(availability).toContain("extensions.digest(body.body_text, 'sha256') = decode(body.body_sha256, 'hex')");
    expect(availability).toContain("strpos(body.body_text, anchor.passage) > 0 then jsonb_build_object('status', 'stored'");
  });

  it("작성 직전에 동일 근거의 가용성과 저장 해시를 다시 대조하고 하나라도 다르면 원문을 반환하지 않는다", () => {
    const rpc = "public.get_current_selected_article_full_texts( date, text, text, bigint, integer, text, jsonb )";
    expect(availability).toContain("revoke all on function " + rpc + " from public, anon, authenticated;");
    expect(availability).toContain("grant execute on function " + rpc + " to service_role;");
    expect(availability).toContain("revoke all on function news_clipping_private.collected_full_text_availability( date, text, text, bigint, integer, text, jsonb, jsonb ) from public, anon, authenticated, service_role;");
    expect(availability).toContain("v_texts := public.get_selected_article_full_texts(");
    expect(availability).toContain("where run_id = p_run_id and stage = 'score' and output_reference = p_score_output_reference");
    expect(availability).toContain("v_collect.payload #> '{value,evidenceitems}' @> p_selected_evidence");
    expect(availability).toContain("v_state := news_clipping_private.collected_full_text_availability(");
    expect(availability).toContain("row_state ->> 'status' = 'stored'");
    expect(availability).toContain("row_state ->> 'bodysha256' = item ->> 'bodysha256'");
    expect(availability).toContain("message = 'full_text_permission_required'; end if; return v_texts;");
  });
});

describe("private 기사 원문 schema", () => {
  it("누락 복구는 일부 객체라도 남아 있으면 덮어쓰지 않고 중단한다", () => {
    const preflight = sql.split("create table news_clipping_private.")[0]!;
    for (const name of [
      "source_full_text_policies", "article_full_texts", "persist_article_full_texts",
      "get_selected_article_full_texts", "purge_expired_article_full_texts",
    ]) expect(preflight).toContain(name);
    expect(preflight).toContain("raise exception 'full_text_recovery_requires_absent_objects'");
    expect(sql).not.toMatch(/\b(?:drop|truncate)\b|schema_migrations|create or replace/i);
  });

  it("복구본의 실행권과 정리 한도를 NULL로 우회할 수 없다", () => {
    for (const check of [
      "run_id is distinct from p_run_id", "lease_token is distinct from p_lease_token",
      "fence is distinct from p_fence", "journal_revision is distinct from p_expected_revision",
    ]) expect(sql.split("v_run." + check)).toHaveLength(3);
    expect(sql).toContain("p_limit is null or p_limit not between 1 and 1000");
    for (const name of [
      "get_collected_full_text_availability", "get_current_selected_article_full_texts",
      "persist_article_full_texts", "get_selected_article_full_texts", "purge_expired_article_full_texts",
    ]) {
      const args = name.startsWith("purge_") ? "integer" : "date,text,text,bigint,integer,text,jsonb";
      expect(restrictions).toContain(`alter function public.${name}(${args}) returns null on null input;`);
    }
  });

  it("권한을 재확인하지 않는 구형 조회는 035의 소유자 내부 호출로만 제한한다", () => {
    expect(sql).not.toContain("grant execute on function public.get_selected_article_full_texts");
    expect(restrictions).toContain("revoke all on function public.get_selected_article_full_texts(date,text,text,bigint,integer,text,jsonb) from public, anon, authenticated, service_role;");
    expect(restrictions).toContain("has_function_privilege(wrapper.proowner, helper.oid, 'execute')");
    expect(restrictions).not.toContain("alter function news_clipping_private.");
  });

  it("출처와 약관 URL 모두 PostgreSQL JSONPath like_regex 식 안에서 대소문자 플래그를 사용한다", () => {
    expect(sql).toContain('!(@ like_regex "^https://[^/?#]+$" flag "i")');
    expect(sql).toContain('!(@ like_regex "^https://" flag "i")');
  });

  it("명시적 매체 정책과 보존 기한이 있는 private-only 테이블을 만든다", () => {
    expect(sql).toContain("news_clipping_private.source_full_text_policies");
    expect(sql).toContain("full_text_use_allowed boolean not null");
    expect(sql).toContain("news_clipping_private.article_full_texts");
    expect(sql).toContain("retention_until");
    expect(sql).toContain("article_full_text_retention_limit");
    expect(sql).toContain("extensions.digest(v_item ->> 'bodytext', 'sha256')");
    expect(sql).toContain("v_now + make_interval(days => v_policy.retention_days)");
    expect(sql).toContain("jsonb_path_exists");
    expect(sql).not.toContain("create table public.article_full_texts");
  });

  it("직접 권한을 모두 제거하고 server-only RPC만 허용한다", () => {
    expect(sql).toContain("force row level security");
    expect(sql).toContain("revoke all on news_clipping_private.article_full_texts");
    expect(sql).not.toMatch(/grant\s+(?:select|insert|update|delete)\s+on\s+news_clipping_private\.article_full_texts/);
    expect(sql).toContain("grant execute on function public.persist_article_full_texts");
    expect(sql).toContain("to service_role");
  });

  it("쓰기 RPC가 lease·fence·exact collect artifact와 등록 정책을 확인한다", () => {
    expect(sql).toContain("fence_mismatch");
    expect(sql).toContain("stale_journal_revision");
    expect(sql).toContain("lease_expired");
    expect(sql).toContain("collect_artifact_required");
    expect(sql).toContain("and source.enabled");
    expect(sql).toContain("and source.registry_payload ->> 'accessstatus' = 'allowed'");
    expect(sql).toContain("and source.registry_payload ->> 'contentuse' = 'evidence'");
    expect(sql).toContain("for share of source, policy;");
    expect(sql).toContain("full_text_permission_required");
    expect(sql).toContain("jsonb_array_length(p_full_texts) < 1");
    expect(sql).toContain("source_full_text_policies");
    expect(sql).toContain("article_full_texts_are_immutable");
    expect(sql).toMatch(/before update on news_clipping_private\.article_full_texts/);
  });

  it("읽기 RPC는 보존 기한이 남은 본문만 서버에 반환한다", () => {
    expect(sql).toContain("create function public.get_selected_article_full_texts");
    expect(sql).toContain("body.retention_until > v_now");
    expect(sql).toContain("selected_topic_required");
    expect(sql).toContain("full_text_coverage_required");
    expect(sql).toContain("journal #>> '{run,currentstage}' is distinct from 'generate'");
    expect(sql).toContain("revoke all on function public.get_selected_article_full_texts");
    expect(sql).toContain("'permission', body.permission_snapshot");
    expect(sql).toContain("'finalurl', body.final_url");
  });

  it("보존 기한이 지난 행만 제한된 service-role RPC로 삭제한다", () => {
    expect(sql).toContain("create function public.purge_expired_article_full_texts");
    expect(sql).toContain("retention_until <= statement_timestamp()");
    expect(sql).toContain("for update skip locked");
    expect(sql).toContain("grant execute on function public.purge_expired_article_full_texts");
    expect(sql).not.toMatch(/grant\s+delete\s+on\s+news_clipping_private\.article_full_texts/);
  });
});
