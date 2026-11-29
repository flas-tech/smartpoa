-- smartPOA 012: owner-run account recovery helpers (SP-8) and the weekly FAA source check (SP-24).

create or replace function public.user_id_by_email(p_email text) returns uuid language sql stable security definer set search_path = '' as $$
  select id from auth.users where lower(email) = lower(trim(p_email)) limit 1
$$;
revoke all on function public.user_id_by_email(text) from public, anon, authenticated;

create or replace function public.audit_write_owner(p_actor uuid, p_action text, p_entity text, p_id text, p_detail jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.audit_write(null, p_action, p_entity, p_id, coalesce(p_detail, '{}'::jsonb) || jsonb_build_object('by_owner', p_actor));
end $$;
revoke all on function public.audit_write_owner(uuid, text, text, text, jsonb) from public, anon, authenticated;

-- Weekly source check, Mondays 11:00 UTC. The function accepts the schedule only with the vault key.
create extension if not exists pg_cron;
create extension if not exists pg_net;
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'source_watch_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'source_watch_key', 'smartPOA weekly FAA source check');
  end if;
end $$;
select cron.unschedule(jobid) from cron.job where jobname = 'smartpoa-source-watch';
select cron.schedule('smartpoa-source-watch', '0 11 * * 1', $job$
  select net.http_post(
    url := 'https://wzxsqgpdrmesqukdlvui.supabase.co/functions/v1/source-watch',
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', 'sb_publishable_1S_2jJBG0_da2b9agCUmXg_tCRFg-dY',
      'x-cron-key', (select decrypted_secret from vault.decrypted_secrets where name = 'source_watch_key')),
    body := '{}'::jsonb, timeout_milliseconds := 120000)
$job$);

-- SP-29: DMS closeout. A signed debrief stays locked; only the "reported in DMS" date can be set, through this function.
alter table public.debriefs add column if not exists dms_reported_at timestamptz;
create or replace function public.debrief_guard() returns trigger language plpgsql set search_path = '' as $$
declare sys boolean := coalesce(current_setting('smartpoa.allow_debrief_sign', true), '') = 'on';
begin
  if tg_op = 'INSERT' then
    if not sys then new.status := 'open'; new.signed_at := null; new.signed_hash := null; new.signed_by := null; new.dms_reported_at := null; end if;
    if new.examiner_id is null then new.examiner_id := auth.uid(); end if;
    return new;
  end if;
  if old.status = 'signed' then
    if coalesce(current_setting('smartpoa.allow_dms', true), '') = 'on' and (to_jsonb(new) - 'dms_reported_at') = (to_jsonb(old) - 'dms_reported_at') then return new; end if;
    raise exception 'This debrief is signed and locked.';
  end if;
  if not sys and (new.status is distinct from old.status or new.signed_at is distinct from old.signed_at or new.signed_hash is distinct from old.signed_hash
     or new.signed_by is distinct from old.signed_by or new.org_id is distinct from old.org_id or new.poa_id is distinct from old.poa_id
     or new.examiner_id is distinct from old.examiner_id or new.dms_reported_at is distinct from old.dms_reported_at) then
    raise exception 'A debrief is signed only through the Sign step.';
  end if;
  return new;
end $$;
create or replace function public.mark_dms_reported(p_id uuid, p_done boolean) returns timestamptz language plpgsql security definer set search_path = '' as $$
declare d public.debriefs; v timestamptz := case when p_done then now() else null end;
begin
  select * into d from public.debriefs where id = p_id;
  if d.id is null or not (public.has_role(d.org_id, array['org_admin']) or (public.has_role(d.org_id, array['examiner']) and d.examiner_id = auth.uid())) then raise exception 'not authorized'; end if;
  if d.status <> 'signed' then raise exception 'Sign the debrief first.'; end if;
  perform set_config('smartpoa.allow_dms', 'on', true);
  update public.debriefs set dms_reported_at = v where id = d.id;
  perform set_config('smartpoa.allow_dms', 'off', true);
  return v;
end $$;
revoke all on function public.mark_dms_reported(uuid, boolean) from public, anon;
grant execute on function public.mark_dms_reported(uuid, boolean) to authenticated;
