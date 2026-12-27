-- Also cover installations with a working legacy 022, not just the recovery
-- installation. The public 035 entry point rechecks current permission. Its
-- private helper intentionally uses SQL NULL as a stage sentinel; do not alter it.
-- Rollback: keep the restrictions if rolling back the app; leave retention off.
begin;
set local lock_timeout = '3s';

alter function public.persist_article_full_texts(date,text,text,bigint,integer,text,jsonb)
  returns null on null input;
alter function public.get_selected_article_full_texts(date,text,text,bigint,integer,text,jsonb)
  returns null on null input;
alter function public.get_collected_full_text_availability(date,text,text,bigint,integer,text,jsonb)
  returns null on null input;
alter function public.get_current_selected_article_full_texts(date,text,text,bigint,integer,text,jsonb)
  returns null on null input;
alter function public.purge_expired_article_full_texts(integer)
  returns null on null input;

revoke all on function public.get_selected_article_full_texts(date,text,text,bigint,integer,text,jsonb)
  from public, anon, authenticated, service_role;

do $checks$
begin
  if not exists (
    select from pg_catalog.pg_proc wrapper join pg_catalog.pg_proc helper on helper.proowner = wrapper.proowner
    where wrapper.oid = 'public.get_current_selected_article_full_texts(date,text,text,bigint,integer,text,jsonb)'::regprocedure
      and wrapper.prosecdef
      and helper.oid = 'public.get_selected_article_full_texts(date,text,text,bigint,integer,text,jsonb)'::regprocedure
      and has_function_privilege(wrapper.proowner, helper.oid, 'EXECUTE')
      and not has_function_privilege('service_role', helper.oid, 'EXECUTE')
  ) then
    raise exception 'FULL_TEXT_READER_PRIVILEGE_MISMATCH';
  end if;
end;
$checks$;

commit;
