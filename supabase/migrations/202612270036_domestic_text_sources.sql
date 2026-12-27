-- Scope: only these two daily readers. This does not approve paths discovered
-- by generic feed readers. Per-page rights and byline review remain mandatory.
-- Rollback: disable the two readers, revoke these two source policies and, once
-- their one-day bodies have expired and been purged, restore 022 in a new migration.
begin;
set local lock_timeout = '3s';

do $prerequisite$
begin
  if to_regprocedure('public.get_current_selected_article_full_texts(date,text,text,bigint,integer,text,jsonb)') is null
    or to_regprocedure('public.get_collected_full_text_availability(date,text,text,bigint,integer,text,jsonb)') is null then
    raise exception using errcode = 'P0001', message = 'CURRENT_FULL_TEXT_CHECKS_REQUIRED';
  end if;
end;
$prerequisite$;

-- Existing rows already satisfy the 500 kB constraint. NOT VALID avoids an
-- exclusive-lock scan; all new/updated rows are checked immediately.
alter table news_clipping_private.source_full_text_policies
  drop constraint source_full_text_policies_max_response_bytes_check,
  add constraint source_full_text_policies_max_response_bytes_check check (
    max_response_bytes between 16384 and 500000 or (
      source_id = 'opennet-columns' and allowed_origins = '["https://www.opennet.or.kr"]'::jsonb
      and max_response_bytes between 500001 and 600000
    )
  ) not valid;

alter table news_clipping_private.article_full_texts
  drop constraint article_full_texts_response_bytes_check,
  add constraint article_full_texts_response_bytes_check check (
    response_bytes between 1 and case when source_id = 'opennet-columns' then 600000 else 500000 end
    and case source_id
      when 'kmcc-releases' then final_url = canonical_url
        and canonical_url ~ '^https://m[.]korea[.]kr/briefing/pressReleaseView[.]do[?]newsId=[0-9]{9}$'
      when 'opennet-columns' then final_url = canonical_url
        and canonical_url ~ '^https://www[.]opennet[.]or[.]kr/[1-9][0-9]{0,9}$'
      else true
    end
    and (source_id not in ('kmcc-releases', 'opennet-columns') or (
      retention_until <= collected_at + interval '24 hours' and char_length(body_text) <= 18000
    ))
  ) not valid;

-- The publisher/author must also be visible in the source link (the projection
-- uses the evidence title and source name, not the private article.author).
alter table news_clipping_private.articles
  add constraint rolling_domestic_article_attribution check (
    case source_id
      when 'kmcc-releases' then original_url = canonical_url
        and canonical_url ~ '^https://m[.]korea[.]kr/briefing/pressReleaseView[.]do[?]newsId=[0-9]{9}$'
        and publisher = '방송미디어통신위원회 · 대한민국 정책브리핑'
      when 'opennet-columns' then original_url = canonical_url
        and canonical_url ~ '^https://www[.]opennet[.]or[.]kr/[1-9][0-9]{0,9}$'
        and author is not null and author collate "C" ~ '^[가-힣]{2,5} (연구원|이사|변호사|사무국장)$'
        and publisher = '오픈넷 · ' || author
        and right(title, char_length(publisher) + 3) = ' (' || publisher || ')'
      else true
    end
  ) not valid;

-- Only adjust the 022 payload size guard. Keep lease/fence/CAS checks,
-- collect lineage, policy caps and immutable receipt intact.
do $migration$
declare
  v_rpc constant regprocedure :=
    'public.persist_article_full_texts(date,text,text,bigint,integer,text,jsonb)'::regprocedure;
  v_definition text := pg_get_functiondef(v_rpc);
  v_before constant text := $old$coalesce((v_item ->> 'responseBytes')::integer, 0) not between 1 and 500000$old$;
  v_after constant text := $new$coalesce((v_item ->> 'responseBytes')::integer, 0) not between 1 and
         (case when v_item ->> 'sourceId' = 'opennet-columns' and
                   v_item ->> 'canonicalUrl' ~ '^https://www[.]opennet[.]or[.]kr/[1-9][0-9]{0,9}$' and
                   v_item ->> 'finalUrl' = v_item ->> 'canonicalUrl'
              then 600000 else 500000 end)$new$;
begin
  if cardinality(string_to_array(v_definition, v_before)) is distinct from 2 then
    raise exception using errcode = 'P0001', message = 'PERSIST_FULL_TEXT_DEFINITION_MISMATCH';
  end if;
  execute replace(v_definition, v_before, v_after);
end;
$migration$;

-- Same JSONB as ROLLING_SOURCES; registration and every preflight use this
-- immutable reviewed snapshot, not a caller-provided list of origins.
create function news_clipping_private.reviewed_domestic_sources()
returns jsonb
language sql immutable security invoker
set search_path = pg_catalog
as $$
  select $sources$
[
  {
    "sourceId": "kmcc-releases",
    "name": "방송미디어통신위원회 · 대한민국 정책브리핑",
    "publisherGroupId": "kmcc",
    "provenanceGroupPrefix": "kmcc-release",
    "collectionType": "html",
    "feedUrl": "https://m.korea.kr/briefing/pressReleaseList.do?repCode=C00005",
    "siteUrl": "https://m.korea.kr/",
    "publisherType": "official",
    "originType": "primary_document",
    "sourceRole": "primary",
    "sourceType": "primary",
    "authority": "none",
    "contentUse": "evidence",
    "locale": "ko-KR",
    "enabled": true,
    "accessStatus": "allowed",
    "accessReviewedAt": "2026-12-26T18:15:00Z",
    "policyReferenceUrls": [
      "https://www.korea.kr/guide/copyRight.do",
      "https://www.kogl.or.kr/info/license.do"
    ],
    "requestPolicy": {
      "timeoutMs": 25000,
      "minIntervalMs": 86400000,
      "maxResponseBytes": 500000,
      "maxItemsPerRun": 5,
      "maxRedirects": 0
    },
    "notes": "방송미디어통신위원회 목록과 본문에서 기관과 공공누리 제1유형을 확인한 텍스트만, 출처 표시."
  },
  {
    "sourceId": "opennet-columns",
    "name": "오픈넷",
    "publisherGroupId": "opennet",
    "provenanceGroupPrefix": "opennet-column",
    "collectionType": "rss",
    "feedUrl": "https://www.opennet.or.kr/feed",
    "siteUrl": "https://www.opennet.or.kr/",
    "publisherType": "research",
    "originType": "primary_document",
    "sourceRole": "independent",
    "sourceType": "research",
    "authority": "none",
    "contentUse": "evidence",
    "locale": "ko-KR",
    "enabled": true,
    "accessStatus": "allowed",
    "accessReviewedAt": "2026-12-26T18:15:00Z",
    "policyReferenceUrls": [
      "https://www.opennet.or.kr/"
    ],
    "requestPolicy": {
      "timeoutMs": 25000,
      "minIntervalMs": 86400000,
      "maxResponseBytes": 600000,
      "maxItemsPerRun": 5,
      "maxRedirects": 0
    },
    "notes": "오픈넷 자체 오픈블로그 중 자유이용 고지와 저자를 대조한 글만. 출처와 저자 표시, 외부 보도·영상·사진 제외."
  }
]
$sources$::jsonb;
$$;
revoke all on function news_clipping_private.reviewed_domestic_sources()
  from public, anon, authenticated, service_role;

-- A conflict is not consent to overwrite a disabled or differently reviewed
-- source. Fail the entire transaction instead.
do $register$
declare
  v_sources constant jsonb := news_clipping_private.reviewed_domestic_sources();
  v_source jsonb;
  v_id text;
  v_origin jsonb;
begin
  for v_source in select value from jsonb_array_elements(v_sources) loop
    v_id := v_source ->> 'sourceId';
    -- Never authorize historical content under a newly reviewed origin.
    if exists (select 1 from news_clipping_private.articles where source_id = v_id)
       or exists (select 1 from news_clipping_private.article_full_texts where source_id = v_id) then
      raise exception using errcode = 'P0001', message = 'EXISTING_DOMESTIC_CONTENT_REVIEW_REQUIRED';
    end if;
    v_origin := jsonb_build_array(rtrim(v_source ->> 'siteUrl', '/'));
    insert into news_clipping_private.sources (
      id, name, publisher_group_id, provenance_group_key, publisher_type, collection_type,
      canonical_base_url, terms_reviewed_at, enabled, registry_payload
    ) values (
      v_id, v_source ->> 'name', v_source ->> 'publisherGroupId', v_source ->> 'provenanceGroupPrefix',
      v_source ->> 'publisherType', v_source ->> 'collectionType', v_source ->> 'siteUrl',
      (v_source ->> 'accessReviewedAt')::timestamptz, true, v_source
    ) on conflict (id) do nothing;
    if not exists (
      select 1 from news_clipping_private.sources
      where id = v_id and enabled and registry_payload = v_source
        and name = v_source ->> 'name' and publisher_group_id = v_source ->> 'publisherGroupId'
        and provenance_group_key = v_source ->> 'provenanceGroupPrefix'
        and publisher_type = v_source ->> 'publisherType' and collection_type = v_source ->> 'collectionType'
        and canonical_base_url = v_source ->> 'siteUrl'
        and terms_reviewed_at = (v_source ->> 'accessReviewedAt')::timestamptz
      for update
    ) then
      raise exception using errcode = 'P0001', message = 'SOURCE_IDENTITY_CONFLICT';
    end if;

    insert into news_clipping_private.source_full_text_policies (
      source_id, full_text_use_allowed, allowed_origins, access_reviewed_at, policy_reference_urls,
      retention_days, max_response_bytes, max_text_characters, reviewed_notes
    ) values (
      v_id, true, v_origin, (v_source ->> 'accessReviewedAt')::timestamptz,
      v_source -> 'policyReferenceUrls', 1, (v_source #>> '{requestPolicy,maxResponseBytes}')::integer,
      18000, v_source ->> 'notes'
    ) on conflict (source_id) do nothing;
    if not exists (
      select 1 from news_clipping_private.source_full_text_policies
      where source_id = v_id and full_text_use_allowed and allowed_origins = v_origin
        and access_reviewed_at = (v_source ->> 'accessReviewedAt')::timestamptz
        and policy_reference_urls = v_source -> 'policyReferenceUrls'
        and retention_days = 1 and max_text_characters = 18000
        and max_response_bytes = (v_source #>> '{requestPolicy,maxResponseBytes}')::integer
        and reviewed_notes = v_source ->> 'notes'
    ) then
      raise exception using errcode = 'P0001', message = 'FULL_TEXT_POLICY_CONFLICT';
    end if;
  end loop;
end;
$register$;

-- Before the first outbound request, return only IDs with active grants that
-- still exactly match the reviewed registry and policy. No public table grants.
create function public.get_approved_domestic_sources()
returns jsonb
language sql stable security definer
set search_path = pg_catalog, news_clipping_private
as $$
  select coalesce(jsonb_agg(s.id order by s.id), '[]'::jsonb)
  from jsonb_array_elements(news_clipping_private.reviewed_domestic_sources()) approved(item)
  join news_clipping_private.sources s on s.id = item ->> 'sourceId'
  join news_clipping_private.source_full_text_policies p on p.source_id = s.id
  where s.enabled and s.registry_payload = item and p.full_text_use_allowed
    and s.name = item ->> 'name' and s.publisher_group_id = item ->> 'publisherGroupId'
    and s.provenance_group_key = item ->> 'provenanceGroupPrefix'
    and s.publisher_type = item ->> 'publisherType' and s.collection_type = item ->> 'collectionType'
    and s.canonical_base_url = item ->> 'siteUrl'
    and s.terms_reviewed_at = (item ->> 'accessReviewedAt')::timestamptz
    and p.access_reviewed_at = s.terms_reviewed_at
    and p.access_reviewed_at <= statement_timestamp()
    and p.allowed_origins = jsonb_build_array(rtrim(item ->> 'siteUrl', '/'))
    and p.policy_reference_urls = item -> 'policyReferenceUrls'
    and p.retention_days = 1 and p.max_text_characters = 18000
    and p.max_response_bytes = (item #>> '{requestPolicy,maxResponseBytes}')::integer
    and p.reviewed_notes = item ->> 'notes';
$$;
revoke all on function public.get_approved_domestic_sources() from public, anon, authenticated;
grant execute on function public.get_approved_domestic_sources() to service_role;

commit;
