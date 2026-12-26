-- Editorial eligibility has a date window; the article uniqueness constraints do not.
-- This read is advisory. The atomic persist_collected_content checks remain authoritative.
-- Rollback: revert the caller first, then drop this function in a forward migration.
begin;

create function public.get_existing_article_ids(p_identities jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, news_clipping_private
as $$
declare
  v_valid_ids integer;
  v_matches jsonb;
begin
  if jsonb_typeof(p_identities) is distinct from 'array'
     or jsonb_array_length(p_identities) not between 1 and 2000 then
    raise exception using errcode = '22023', message = 'INVALID_ARTICLE_IDENTITIES';
  end if;

  -- Every input must be a valid five-key object with a unique request ID.
  select count(distinct item ->> 'articleId') into v_valid_ids
  from jsonb_array_elements(p_identities) as input(item)
  where jsonb_typeof(item) = 'object'
    and item - array['articleId', 'canonicalUrlHash', 'contentFingerprint', 'sourceId', 'externalId'] = '{}'::jsonb
    and jsonb_typeof(item -> 'articleId') = 'string'
    and (item ->> 'articleId') ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'
    and jsonb_typeof(item -> 'sourceId') = 'string'
    and (item ->> 'sourceId') ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'
    and jsonb_typeof(item -> 'canonicalUrlHash') = 'string'
    and (item ->> 'canonicalUrlHash') ~ '^[a-f0-9]{64}$'
    and jsonb_typeof(item -> 'contentFingerprint') = 'string'
    and (item ->> 'contentFingerprint') ~ '^[a-f0-9]{64}$'
    and (item -> 'externalId' = 'null'::jsonb or (
      jsonb_typeof(item -> 'externalId') = 'string'
      and char_length(item ->> 'externalId') between 1 and 512
      and btrim(item ->> 'externalId') <> ''
    ));
  if v_valid_ids <> jsonb_array_length(p_identities) then
    raise exception using errcode = '22023', message = 'INVALID_ARTICLE_IDENTITIES';
  end if;

  -- Return the requested ID once even if different stored rows match different keys.
  select coalesce(jsonb_agg(item ->> 'articleId' order by ordinality), '[]'::jsonb)
  into v_matches
  from jsonb_array_elements(p_identities) with ordinality as input(item, ordinality)
  where exists (
    select 1 from news_clipping_private.articles as stored
    where stored.id = item ->> 'articleId'
       or stored.canonical_url_hash = item ->> 'canonicalUrlHash'
       or stored.content_fingerprint = item ->> 'contentFingerprint'
       or (item ->> 'externalId' is not null
           and stored.source_id = item ->> 'sourceId'
           and stored.external_id = item ->> 'externalId')
  );
  return v_matches;
end;
$$;

revoke all on function public.get_existing_article_ids(jsonb)
  from public, anon, authenticated;
grant execute on function public.get_existing_article_ids(jsonb)
  to service_role;

commit;
