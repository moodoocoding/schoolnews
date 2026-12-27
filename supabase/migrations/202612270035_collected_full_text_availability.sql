-- Read-only preflight for score and recheck at generate. No new source approvals.
-- Rollback: revert callers first, then drop both RPCs and their private helper
-- in a forward migration. The 022 interface stays intact for older deployments.
begin;

create function news_clipping_private.collected_full_text_availability(
  p_run_date date,
  p_run_id text,
  p_lease_token text,
  p_fence bigint,
  p_expected_revision integer,
  p_collect_output_reference text,
  p_article_ids jsonb,
  p_selected_evidence jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, news_clipping_private
as $$
declare
  v_now timestamptz;
  v_run news_clipping_private.daily_runs%rowtype;
  v_collect news_clipping_private.pipeline_artifacts%rowtype;
  v_stage text := case when p_selected_evidence is null then 'score' else 'generate' end;
  v_rows jsonb;
begin
  if jsonb_typeof(p_article_ids) is distinct from 'array'
     or jsonb_array_length(p_article_ids) not between 1 and 20
     or jsonb_array_length(p_article_ids) <> (
       select count(distinct item)
       from jsonb_array_elements(p_article_ids) requested(item)
       where jsonb_typeof(item) = 'string'
         and (item #>> '{}') ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'
     ) then
    raise exception using errcode = '22023', message = 'INVALID_ARTICLE_IDS';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('news-clipping-daily:' || p_run_date::text, 0)
  );
  select * into v_run from news_clipping_private.daily_runs
  where run_date = p_run_date for update;
  v_now := clock_timestamp();
  if not found or v_run.lease_token is null then
    raise exception using errcode = 'P0001', message = 'LEASE_NOT_FOUND';
  end if;
  if v_run.run_id is distinct from p_run_id then
    raise exception using errcode = 'P0001', message = 'RUN_ID_MISMATCH';
  end if;
  if v_run.lease_token is distinct from p_lease_token then
    raise exception using errcode = 'P0001', message = 'LEASE_TOKEN_MISMATCH';
  end if;
  if v_run.fence is distinct from p_fence then
    raise exception using errcode = 'P0001', message = 'FENCE_MISMATCH';
  end if;
  if v_run.journal_revision is distinct from p_expected_revision then
    raise exception using errcode = 'P0001', message = 'STALE_JOURNAL_REVISION';
  end if;
  if v_run.lease_expires_at is null or v_run.lease_expires_at <= v_now then
    raise exception using errcode = 'P0001', message = 'LEASE_EXPIRED';
  end if;
  if v_run.status is distinct from 'running'
     or v_run.journal #>> '{run,currentStage}' is distinct from v_stage then
    raise exception using errcode = 'P0001', message = 'ACTIVE_JOURNAL_REQUIRED';
  end if;

  select * into v_collect from news_clipping_private.pipeline_artifacts
  where run_id = p_run_id and stage = 'collect';
  if not found or v_collect.kind is distinct from 'news_ingestion'
     or v_collect.output_reference is distinct from p_collect_output_reference
     or (p_selected_evidence is not null and
         (v_collect.payload #> '{value,evidenceItems}' @> p_selected_evidence) is not true) then
    raise exception using errcode = 'P0001', message = 'COLLECT_ARTIFACT_REQUIRED';
  end if;

  -- A carried article can use an older immutable body. Bind it to today's
  -- exact article and single evidence passage, not the date the body was saved.
  with anchors as (
    select evidence.article_id, min(evidence.passage) as passage
    from jsonb_array_elements(v_collect.payload #> '{value,evidenceItems}') refs(ref)
    join news_clipping_private.evidence_items evidence
      on evidence.id = ref ->> 'evidenceId'
     and evidence.article_id = ref ->> 'articleId'
     and evidence.source_id = ref ->> 'sourceId'
     and evidence.passage = ref ->> 'passage'
     and evidence.passage_hash = ref ->> 'passageHash'
    where p_article_ids ? (ref ->> 'articleId')
    group by evidence.article_id
    having count(*) = 1
       and bool_and(evidence.locator is distinct from '뉴스 검색 API 요약')
       and bool_and(extensions.digest(evidence.passage, 'sha256') = decode(evidence.passage_hash, 'hex'))
  )
  select jsonb_agg(jsonb_build_object('articleId', article.id) ||
    case
      when policy.source_id is null or anchor.passage is null
        or not source.enabled
        or source.registry_payload ->> 'accessStatus' is distinct from 'allowed'
        or source.registry_payload ->> 'contentUse' is distinct from 'evidence'
        or source.id like 'naver-summary-%'
        or (policy.allowed_origins ? (regexp_match(article.canonical_url, '^(https://[^/?#]+)'))[1]) is not true
        then '{"status":"blocked"}'::jsonb
      when body.article_id is null then '{"status":"missing"}'::jsonb
      when body.source_id = article.source_id and body.canonical_url = article.canonical_url
        and body.collected_at between policy.access_reviewed_at and v_now
        and body.retention_until > v_now
        and body.retention_until <= body.collected_at + make_interval(days => policy.retention_days)
        and body.response_bytes <= policy.max_response_bytes
        and char_length(body.body_text) <= policy.max_text_characters
        and policy.allowed_origins ? (regexp_match(body.final_url, '^(https://[^/?#]+)'))[1]
        and body.permission_snapshot -> 'fullTextUseAllowed' = 'true'::jsonb
        and (body.permission_snapshot ->> 'accessReviewedAt')::timestamptz = policy.access_reviewed_at
        and body.permission_snapshot -> 'policyReferenceUrls' = policy.policy_reference_urls
        and extensions.digest(body.body_text, 'sha256') = decode(body.body_sha256, 'hex')
        and strpos(body.body_text, anchor.passage) > 0
        then jsonb_build_object('status', 'stored', 'bodySha256', body.body_sha256,
                                'bodyCharacters', char_length(body.body_text))
      else '{"status":"blocked"}'::jsonb
    end order by requested.ordinality) into v_rows
  from jsonb_array_elements_text(p_article_ids) with ordinality requested(id, ordinality)
  join jsonb_array_elements(v_collect.payload #> '{value,articles}') snapshots(item)
    on item ->> 'articleId' = requested.id
  join news_clipping_private.articles article
    on article.id = requested.id and article.source_id = item ->> 'sourceId'
   and article.canonical_url = item ->> 'canonicalUrl'
   and article.canonical_url_hash = item ->> 'canonicalUrlHash'
   and article.content_fingerprint = item ->> 'contentFingerprint'
  join news_clipping_private.sources source on source.id = article.source_id
  left join anchors anchor on anchor.article_id = article.id
  left join news_clipping_private.source_full_text_policies policy
    on policy.source_id = article.source_id and policy.full_text_use_allowed
   and policy.access_reviewed_at <= v_now
  left join news_clipping_private.article_full_texts body on body.article_id = article.id;

  if jsonb_array_length(v_rows) is distinct from jsonb_array_length(p_article_ids) then
    raise exception using errcode = 'P0001', message = 'COLLECTED_ARTICLE_REQUIRED';
  end if;
  return v_rows;
end;
$$;

revoke all on function news_clipping_private.collected_full_text_availability(
  date, text, text, bigint, integer, text, jsonb, jsonb
) from public, anon, authenticated, service_role;

create function public.get_collected_full_text_availability(
  p_run_date date,
  p_run_id text,
  p_lease_token text,
  p_fence bigint,
  p_expected_revision integer,
  p_collect_output_reference text,
  p_article_ids jsonb
)
returns jsonb
language sql
security definer
set search_path = pg_catalog, news_clipping_private
as $$
  select news_clipping_private.collected_full_text_availability(
    p_run_date, p_run_id, p_lease_token, p_fence, p_expected_revision,
    p_collect_output_reference, p_article_ids, null
  );
$$;

revoke all on function public.get_collected_full_text_availability(
  date, text, text, bigint, integer, text, jsonb
) from public, anon, authenticated;
grant execute on function public.get_collected_full_text_availability(
  date, text, text, bigint, integer, text, jsonb
) to service_role;

create function public.get_current_selected_article_full_texts(
  p_run_date date,
  p_run_id text,
  p_lease_token text,
  p_fence bigint,
  p_expected_revision integer,
  p_score_output_reference text,
  p_evidence_ids jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, news_clipping_private
as $$
declare
  v_texts jsonb;
  v_collect_reference text;
  v_evidence jsonb;
  v_ids jsonb;
  v_state jsonb;
begin
  -- 022 locks the journal and the exact eligible selection for this transaction.
  -- Keep the bodies inside PostgreSQL until the current policies are rechecked.
  v_texts := public.get_selected_article_full_texts(
    p_run_date, p_run_id, p_lease_token, p_fence, p_expected_revision,
    p_score_output_reference, p_evidence_ids
  );
  select parent_output_references[1], payload #> '{value,evidenceItems}'
  into v_collect_reference, v_evidence
  from news_clipping_private.pipeline_artifacts
  where run_id = p_run_id and stage = 'score' and output_reference = p_score_output_reference
    and cardinality(parent_output_references) = 1;
  if not found or jsonb_typeof(v_evidence) is distinct from 'array' then
    raise exception using errcode = 'P0001', message = 'SELECTED_TOPIC_REQUIRED';
  end if;
  select jsonb_agg(item -> 'articleId') into v_ids from jsonb_array_elements(v_texts) rows(item);
  v_state := news_clipping_private.collected_full_text_availability(
    p_run_date, p_run_id, p_lease_token, p_fence, p_expected_revision,
    v_collect_reference, v_ids, v_evidence
  );
  if exists (
    select 1 from jsonb_array_elements(v_texts) rows(item)
    where not exists (
      select 1 from jsonb_array_elements(v_state) status(row_state)
      where row_state ->> 'status' = 'stored'
        and row_state ->> 'articleId' = item ->> 'articleId'
        and row_state ->> 'bodySha256' = item ->> 'bodySha256'
    )
  ) then
    raise exception using errcode = 'P0001', message = 'FULL_TEXT_PERMISSION_REQUIRED';
  end if;
  return v_texts;
end;
$$;

revoke all on function public.get_current_selected_article_full_texts(
  date, text, text, bigint, integer, text, jsonb
) from public, anon, authenticated;
grant execute on function public.get_current_selected_article_full_texts(
  date, text, text, bigint, integer, text, jsonb
) to service_role;

commit;
