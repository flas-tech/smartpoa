-- smartPOA 011: audit hardening (Three-app audit, November 29, 2026, smartPOA items SP-1 to SP-3, SP-7, SP-9,
-- SP-18 to SP-21, SP-24, SP-32). Rules that the screens already follow are now enforced by the database.

-- ---------- SP-1: plan status, version and fingerprint change only through finalize, revise and void ----------
alter table public.poas add column if not exists voided_at timestamptz, add column if not exists voided_by uuid references auth.users(id), add column if not exists void_reason text;

create or replace function public.poa_guard() returns trigger language plpgsql set search_path = '' as $$
declare sys boolean := coalesce(current_setting('smartpoa.allow_poa_change', true), '') = 'on';
begin
  if tg_op = 'INSERT' then
    if not sys then
      new.status := 'draft'; new.version := 1; new.content_hash := null; new.finalized_at := null; new.finalized_by := null;
      new.voided_at := null; new.voided_by := null; new.void_reason := null;
    end if;
    return new;
  end if;
  if not sys then
    if new.status is distinct from old.status or new.version is distinct from old.version or new.content_hash is distinct from old.content_hash
       or new.finalized_at is distinct from old.finalized_at or new.finalized_by is distinct from old.finalized_by
       or new.voided_at is distinct from old.voided_at or new.voided_by is distinct from old.voided_by or new.void_reason is distinct from old.void_reason
       or new.org_id is distinct from old.org_id or new.examiner_id is distinct from old.examiner_id then
      raise exception 'Plan status, version and fingerprint change only through Finalize, Revise or Void.';
    end if;
    if old.status in ('final','completed','void') and
       (new.content, new.test_profile, new.standard_id, new.standard_sha256, new.compliance, new.applicant_id, new.aircraft_id, new.purpose, new.test_date, new.location, new.title)
       is distinct from
       (old.content, old.test_profile, old.standard_id, old.standard_sha256, old.compliance, old.applicant_id, old.aircraft_id, old.purpose, old.test_date, old.location, old.title) then
      raise exception 'This plan of action is finalized. Create a revision to change it.';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists lock_poas on public.poas;
drop trigger if exists guard_poas on public.poas;
create trigger guard_poas before insert or update on public.poas for each row execute function public.poa_guard();

create or replace function public.finalize_poa(p_id uuid) returns text language plpgsql security definer set search_path = '' as $$
declare p public.poas; v_hash text; v_snap jsonb;
begin
  select * into p from public.poas where id = p_id for update;
  if p.id is null or not (public.has_role(p.org_id, array['org_admin']) or (public.has_role(p.org_id, array['examiner']) and p.examiner_id = auth.uid())) then raise exception 'not authorized'; end if;
  if p.status <> 'draft' then raise exception 'Only a draft can be finalized.'; end if;
  if exists (select 1 from public.poa_versions where poa_id = p.id and version = p.version) then
    raise exception 'Version % of this plan is already saved. Create a revision instead.', p.version;
  end if;
  v_snap := jsonb_build_object('purpose', p.purpose, 'test_profile', p.test_profile, 'standard_id', p.standard_id, 'standard_sha256', p.standard_sha256,
    'applicant_id', p.applicant_id, 'aircraft_id', p.aircraft_id, 'test_date', p.test_date, 'location', p.location, 'title', p.title,
    'content', p.content, 'compliance', p.compliance, 'version', p.version, 'examiner_id', p.examiner_id);
  v_hash := encode(extensions.digest(v_snap::text, 'sha256'), 'hex');
  insert into public.poa_versions(poa_id, version, org_id, snapshot, content_hash, created_by) values (p.id, p.version, p.org_id, v_snap, v_hash, auth.uid());
  perform set_config('smartpoa.allow_poa_change', 'on', true);
  update public.poas set status = 'final', content_hash = v_hash, finalized_at = now(), finalized_by = auth.uid() where id = p.id;
  perform set_config('smartpoa.allow_poa_change', 'off', true);
  return v_hash;
end $$;

create or replace function public.revise_poa(p_id uuid) returns integer language plpgsql security definer set search_path = '' as $$
declare p public.poas;
begin
  select * into p from public.poas where id = p_id for update;
  if p.id is null or not (public.has_role(p.org_id, array['org_admin']) or (public.has_role(p.org_id, array['examiner']) and p.examiner_id = auth.uid())) then raise exception 'not authorized'; end if;
  if p.status <> 'final' then raise exception 'Only a finalized plan can be revised.'; end if;
  perform set_config('smartpoa.allow_poa_change', 'on', true);
  update public.poas set status = 'draft', version = p.version + 1, content_hash = null, finalized_at = null, finalized_by = null where id = p.id;
  perform set_config('smartpoa.allow_poa_change', 'off', true);
  return p.version + 1;
end $$;

-- SP-7: records are voided and kept, not erased.
create or replace function public.void_poa(p_id uuid, p_reason text) returns void language plpgsql security definer set search_path = '' as $$
declare p public.poas;
begin
  select * into p from public.poas where id = p_id for update;
  if p.id is null or not public.has_role(p.org_id, array['org_admin']) then raise exception 'Only an organization administrator can void a plan.'; end if;
  if p.status = 'void' then raise exception 'This plan is already void.'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Give a reason for voiding the plan.'; end if;
  perform set_config('smartpoa.allow_poa_change', 'on', true);
  update public.poas set status = 'void', voided_at = now(), voided_by = auth.uid(), void_reason = left(trim(p_reason), 300) where id = p.id;
  perform set_config('smartpoa.allow_poa_change', 'off', true);
  perform public.audit_write(p.org_id, 'void', 'poas', p.id::text, jsonb_build_object('previous_status', p.status, 'reason', left(trim(p_reason), 300)));
end $$;
revoke all on function public.void_poa(uuid, text) from public, anon;
grant execute on function public.void_poa(uuid, text) to authenticated;

-- ---------- SP-2: debriefs are signed only through sign_debrief, by the examiner who gave the test ----------
alter table public.debriefs add column if not exists signed_by uuid references auth.users(id);

create or replace function public.debrief_guard() returns trigger language plpgsql set search_path = '' as $$
declare sys boolean := coalesce(current_setting('smartpoa.allow_debrief_sign', true), '') = 'on';
begin
  if tg_op = 'INSERT' then
    if not sys then new.status := 'open'; new.signed_at := null; new.signed_hash := null; new.signed_by := null; end if;
    if new.examiner_id is null then new.examiner_id := auth.uid(); end if;
    return new;
  end if;
  if old.status = 'signed' then raise exception 'This debrief is signed and locked.'; end if;
  if not sys and (new.status is distinct from old.status or new.signed_at is distinct from old.signed_at or new.signed_hash is distinct from old.signed_hash
     or new.signed_by is distinct from old.signed_by or new.org_id is distinct from old.org_id or new.poa_id is distinct from old.poa_id
     or new.examiner_id is distinct from old.examiner_id) then
    raise exception 'A debrief is signed only through the Sign step.';
  end if;
  return new;
end $$;
drop trigger if exists lock_debriefs on public.debriefs;
drop trigger if exists guard_debriefs on public.debriefs;
create trigger guard_debriefs before insert or update on public.debriefs for each row execute function public.debrief_guard();

drop policy if exists debriefs_ins on public.debriefs;
create policy debriefs_ins on public.debriefs for insert to authenticated with check (
  public.has_role(org_id, array['org_admin','examiner']) and status = 'open' and signed_at is null and signed_hash is null and examiner_id = (select auth.uid()));
drop policy if exists debriefs_upd on public.debriefs;
create policy debriefs_upd on public.debriefs for update to authenticated
  using (public.has_role(org_id, array['org_admin']) or (public.has_role(org_id, array['examiner']) and examiner_id = (select auth.uid())))
  with check (public.has_role(org_id, array['org_admin']) or (public.has_role(org_id, array['examiner']) and examiner_id = (select auth.uid())));

create or replace function public.sign_debrief(p_id uuid) returns text language plpgsql security definer set search_path = '' as $$
declare d public.debriefs; v_hash text;
begin
  select * into d from public.debriefs where id = p_id for update;
  if d.id is null or not public.has_role(d.org_id, array['org_admin','examiner']) then raise exception 'not authorized'; end if;
  if d.examiner_id is not null and d.examiner_id <> auth.uid() then raise exception 'Only the examiner who gave this test can sign the debrief.'; end if;
  if d.status = 'signed' then raise exception 'Already signed.'; end if;
  if d.outcome is null then raise exception 'Select an outcome before signing.'; end if;
  v_hash := encode(extensions.digest(jsonb_build_object('poa', d.poa_id, 'results', d.results, 'outcome', d.outcome, 'codes', d.unsat_codes, 'remarks', d.remarks, 'date', d.test_date, 'examiner', auth.uid())::text, 'sha256'), 'hex');
  perform set_config('smartpoa.allow_debrief_sign', 'on', true);
  update public.debriefs set status = 'signed', signed_at = now(), signed_hash = v_hash, signed_by = auth.uid(), examiner_id = coalesce(examiner_id, auth.uid()) where id = d.id;
  perform set_config('smartpoa.allow_debrief_sign', 'off', true);
  if d.outcome in ('pass','fail','discontinued') then
    perform set_config('smartpoa.allow_poa_change', 'on', true);
    update public.poas set status = 'completed' where id = d.poa_id and status = 'final';
    perform set_config('smartpoa.allow_poa_change', 'off', true);
  end if;
  return v_hash;
end $$;

-- ---------- SP-3: office staff cannot open plan, grade or disapproval attachments ----------
create or replace function public.doc_kind_restricted(p_kind text) returns boolean language sql immutable set search_path = '' as $$
  select p_kind in ('poa','debrief','nod')
$$;
drop policy if exists documents_read on public.documents;
create policy documents_read on public.documents for select to authenticated using (
  public.has_role(org_id, array['org_admin','examiner','auditor']) or (public.is_member(org_id) and not public.doc_kind_restricted(kind)));

create or replace function public.storage_doc_readable(p_name text) returns boolean language sql stable security definer set search_path = '' as $$
  select case when public.has_role(((storage.foldername(p_name))[1])::uuid, array['org_admin','examiner','auditor']) then true
    when public.is_member(((storage.foldername(p_name))[1])::uuid) then exists (
      select 1 from public.documents d where d.storage_path = p_name and not public.doc_kind_restricted(d.kind))
    else false end
$$;
drop policy if exists records_read on storage.objects;
create policy records_read on storage.objects for select to authenticated using (bucket_id = 'records' and public.storage_doc_readable(name));

-- ---------- SP-7: deleting never erases finalized plans or signed debriefs ----------
create or replace function public.delete_checkride(p_id uuid, p_with_plan boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_poa uuid; n_poa int := 0; v_st text;
begin
  select org_id, poa_id into v_org, v_poa from public.checkrides where id = p_id;
  if v_org is null then raise exception 'Checkride not found'; end if;
  if not public.has_role(v_org, array['org_admin']) then raise exception 'Only an organization administrator can delete records'; end if;
  if v_poa is not null then
    select status into v_st from public.poas where id = v_poa and org_id = v_org;
    if v_st in ('final','completed') or exists (select 1 from public.debriefs where poa_id = v_poa and status = 'signed') then
      raise exception 'This checkride has a finalized plan or a signed debrief. These records are kept. Void the plan instead.';
    end if;
  end if;
  delete from public.data_flags where org_id = v_org and entity_id::text = p_id::text;
  delete from public.checkrides where id = p_id and org_id = v_org;
  if p_with_plan and v_poa is not null then
    update public.documents set poa_id = null where poa_id = v_poa and org_id = v_org;
    delete from public.debriefs where poa_id = v_poa and org_id = v_org and status = 'open';
    delete from public.poas where id = v_poa and org_id = v_org and (status = 'draft' or (status = 'void' and finalized_at is null)); get diagnostics n_poa = row_count;
  end if;
  return jsonb_build_object('checkride', 1, 'plans', n_poa);
end $$;

create or replace function public.delete_applicant(p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_org uuid; n_cr int; n_poa int; n_doc int; v_paths jsonb;
begin
  select org_id into v_org from public.applicants where id = p_id;
  if v_org is null then raise exception 'Applicant not found'; end if;
  if not public.has_role(v_org, array['org_admin']) then raise exception 'Only an organization administrator can delete records'; end if;
  if exists (select 1 from public.poas where applicant_id = p_id and org_id = v_org and status in ('final','completed'))
     or exists (select 1 from public.debriefs where applicant_id = p_id and org_id = v_org and status = 'signed') then
    raise exception 'This applicant has finalized plans or signed debriefs. These records are kept; archive the applicant instead.';
  end if;
  select coalesce(jsonb_agg(storage_path), '[]'::jsonb) into v_paths from public.documents
    where org_id = v_org and (applicant_id = p_id or poa_id in (select id from public.poas where applicant_id = p_id and org_id = v_org)) and storage_path is not null;
  delete from public.data_flags where org_id = v_org and (entity_id::text = p_id::text or entity_id::text in (select id::text from public.checkrides where applicant_id = p_id and org_id = v_org));
  delete from public.documents where org_id = v_org and (applicant_id = p_id or poa_id in (select id from public.poas where applicant_id = p_id and org_id = v_org)); get diagnostics n_doc = row_count;
  delete from public.checkrides where applicant_id = p_id and org_id = v_org; get diagnostics n_cr = row_count;
  delete from public.debriefs where applicant_id = p_id and org_id = v_org;
  delete from public.poas where applicant_id = p_id and org_id = v_org; get diagnostics n_poa = row_count;
  delete from public.applicants where id = p_id and org_id = v_org;
  return jsonb_build_object('checkrides', n_cr, 'plans', n_poa, 'documents', n_doc, 'paths', v_paths);
end $$;

-- ---------- SP-20: linked records must belong to the same organization ----------
create or replace function public.same_org_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare r jsonb := to_jsonb(new);
begin
  if r ? 'applicant_id' and r->>'applicant_id' is not null and not exists (select 1 from public.applicants where id = (r->>'applicant_id')::uuid and org_id = new.org_id) then
    raise exception 'The linked applicant belongs to another organization.'; end if;
  if r ? 'poa_id' and r->>'poa_id' is not null and not exists (select 1 from public.poas where id = (r->>'poa_id')::uuid and org_id = new.org_id) then
    raise exception 'The linked plan belongs to another organization.'; end if;
  if r ? 'aircraft_id' and r->>'aircraft_id' is not null and not exists (select 1 from public.aircraft where id = (r->>'aircraft_id')::uuid and org_id = new.org_id) then
    raise exception 'The linked aircraft belongs to another organization.'; end if;
  return new;
end $$;
do $$ declare t text; begin
  foreach t in array array['poas','debriefs','checkrides','documents'] loop
    execute format('drop trigger if exists same_org_%1$s on public.%1$I', t);
    execute format('create trigger same_org_%1$s before insert or update on public.%1$I for each row execute function public.same_org_guard()', t);
  end loop;
end $$;

-- ---------- SP-18 and SP-19: plan, seat and trial fields; a lapsed account becomes read-only ----------
alter table public.orgs drop constraint if exists orgs_status_check;
alter table public.orgs add constraint orgs_status_check check (status in ('active','read_only','suspended'));
alter table public.orgs
  add column if not exists plan text not null default 'beta',
  add column if not exists plan_status text not null default 'comped',
  add column if not exists trial_ends_at timestamptz,
  add column if not exists seat_limit int,
  add column if not exists billing_email text,
  add column if not exists payment_customer_id text,
  add column if not exists comped boolean not null default true,
  add column if not exists ai_daily_cap int not null default 200,
  add column if not exists ai_monthly_cap int not null default 2000;
alter table public.orgs drop constraint if exists orgs_plan_status_check;
alter table public.orgs add constraint orgs_plan_status_check check (plan_status in ('comped','trial','active','past_due','read_only','canceled'));

-- Reads keep working on a read-only organization; only a suspended one is closed.
create or replace function public.has_role(p_org uuid, p_roles text[]) returns boolean language sql stable security definer set search_path = '' as $$
  select public.mfa_ok() and exists (
    select 1 from public.org_members m join public.orgs o on o.id = m.org_id
    where m.org_id = p_org and m.user_id = auth.uid() and m.status = 'active' and o.status in ('active','read_only') and m.roles && p_roles)
$$;

-- One server-side check for every feature limit.
create or replace function public.org_can(p_org uuid, p_feature text) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select case
      when o.status = 'suspended' then false
      when p_feature in ('view','print','export') then true
      when o.comped then o.status = 'active'
      when o.status = 'read_only' or o.plan_status in ('read_only','canceled') then false
      when o.plan_status = 'trial' and o.trial_ends_at is not null and o.trial_ends_at < now() then false
      when p_feature = 'new_seat' and o.seat_limit is not null then
        (select count(*) from public.org_members m where m.org_id = o.id and m.status = 'active' and m.roles && array['org_admin','examiner']) < o.seat_limit
      else true end
    from public.orgs o where o.id = p_org), false)
$$;
grant execute on function public.org_can(uuid, text) to authenticated;

create or replace function public.feature_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'poas' and not public.org_can(new.org_id, 'new_plan') then
    raise exception 'This organization is read-only. Past records can be viewed, printed and exported; new plans are paused.'; end if;
  if tg_table_name = 'invitations' and new.org_id is not null and not public.org_can(new.org_id, 'new_seat') then
    raise exception 'This organization cannot add members right now (read-only or seat limit reached).'; end if;
  return new;
end $$;
drop trigger if exists feature_poas on public.poas;
create trigger feature_poas before insert on public.poas for each row execute function public.feature_guard();
drop trigger if exists feature_invitations on public.invitations;
create trigger feature_invitations before insert on public.invitations for each row execute function public.feature_guard();

-- Only the platform owner changes status, plan and billing fields.
create or replace function public.org_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_owner() and (new.status, new.plan, new.plan_status, new.trial_ends_at, new.seat_limit, new.billing_email, new.payment_customer_id, new.comped, new.ai_daily_cap, new.ai_monthly_cap)
     is distinct from (old.status, old.plan, old.plan_status, old.trial_ends_at, old.seat_limit, old.billing_email, old.payment_customer_id, old.comped, old.ai_daily_cap, old.ai_monthly_cap) then
    raise exception 'Plan and status fields are managed by Flite Line.';
  end if;
  return new;
end $$;
drop trigger if exists guard_orgs on public.orgs;
create trigger guard_orgs before update on public.orgs for each row execute function public.org_guard();

create or replace function public.my_context() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if auth.uid() is null then raise exception 'not authorized'; end if;
  select jsonb_build_object(
    'user_id', auth.uid(),
    'aal', auth.jwt() ->> 'aal',
    'profile', (select to_jsonb(p) from public.profiles p where p.user_id = auth.uid()),
    'platform_roles', coalesce((select jsonb_agg(role) from public.platform_roles where user_id = auth.uid()), '[]'::jsonb),
    'orgs', case when public.mfa_ok() then coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'kind', o.kind, 'roles', m.roles, 'status', o.status,
                'plan', o.plan, 'plan_status', o.plan_status, 'trial_ends_at', o.trial_ends_at, 'seat_limit', o.seat_limit, 'comped', o.comped,
                'ai_daily_cap', o.ai_daily_cap, 'ai_monthly_cap', o.ai_monthly_cap,
                'can_new_plan', public.org_can(o.id, 'new_plan'), 'can_ai', public.org_can(o.id, 'ai')) order by o.name)
              from public.org_members m join public.orgs o on o.id = m.org_id where m.user_id = auth.uid() and m.status = 'active'), '[]'::jsonb) else '[]'::jsonb end
  ) into v;
  return v;
end $$;

-- ---------- SP-9: AI drafting caps per organization, checked and recorded in one step ----------
alter table public.ai_usage alter column ok drop not null;
create or replace function public.ai_reserve(p_org uuid, p_user uuid, p_kind text, p_model text, p_hourly int default 60) returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.orgs; n_h int; n_d int; n_m int; v_id bigint;
begin
  perform pg_advisory_xact_lock(hashtext('ai:' || p_org::text));
  select * into o from public.orgs where id = p_org;
  if o.id is null or not public.org_can(p_org, 'ai') then return jsonb_build_object('error', 'AI drafting is paused for this organization.'); end if;
  select count(*) into n_h from public.ai_usage where user_id = p_user and at > now() - interval '1 hour';
  if n_h >= p_hourly then return jsonb_build_object('error', 'AI drafting limit reached for this hour. Try again later.'); end if;
  select count(*) into n_d from public.ai_usage where org_id = p_org and at > date_trunc('day', now());
  if n_d >= o.ai_daily_cap then return jsonb_build_object('error', 'Your organization reached its daily AI drafting limit (' || o.ai_daily_cap || '). It resets at midnight UTC.'); end if;
  select count(*) into n_m from public.ai_usage where org_id = p_org and at > date_trunc('month', now());
  if n_m >= o.ai_monthly_cap then return jsonb_build_object('error', 'Your organization reached its monthly AI drafting limit (' || o.ai_monthly_cap || '). Ask Flite Line to raise it.'); end if;
  insert into public.ai_usage(org_id, user_id, kind, model, ok) values (p_org, p_user, left(p_kind, 40), left(p_model, 40), null) returning id into v_id;
  return jsonb_build_object('id', v_id, 'day', n_d + 1, 'month', n_m + 1);
end $$;
revoke all on function public.ai_reserve(uuid, uuid, text, text, int) from public, anon, authenticated;

-- ---------- SP-21: accounts come only from invitations ----------
create or replace function public.signup_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.invitations i where lower(i.email) = lower(new.email) and i.used_at is null and i.revoked_at is null and i.expires_at > now()) then
    return new;
  end if;
  raise exception 'Sign-up is by invitation only.';
end $$;
revoke all on function public.signup_guard() from public, anon, authenticated;
drop trigger if exists smartpoa_signup_guard on auth.users;
create trigger smartpoa_signup_guard before insert on auth.users for each row execute function public.signup_guard();

-- ---------- SP-13 and SP-8: access requests and sign-in help go to the owner's inbox ----------
create table if not exists public.help_requests (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('access','demo','password','two_factor','other')),
  name text, email text not null, role text, organization text, message text,
  ip_hash text, status text not null default 'open' check (status in ('open','done')),
  note text, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.help_requests enable row level security;
drop policy if exists help_owner on public.help_requests;
create policy help_owner on public.help_requests for all to authenticated using (public.is_platform_owner()) with check (public.is_platform_owner());
revoke all on public.help_requests from anon;

-- ---------- SP-32: audit entries record which fields changed; profile email follows the sign-in account ----------
create or replace function public.audit_trigger() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_row jsonb; v_old jsonb; v_org uuid; v_id text; v_detail jsonb; v_changed jsonb;
begin
  v_row := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_org := nullif(v_row ->> 'org_id','')::uuid;
  v_id := coalesce(v_row ->> 'id', v_row ->> 'poa_id', v_row ->> 'user_id');
  v_detail := case tg_table_name
    when 'poas' then jsonb_build_object('status', v_row->>'status', 'version', v_row->>'version', 'hash', v_row->>'content_hash')
    when 'debriefs' then jsonb_build_object('status', v_row->>'status', 'outcome', v_row->>'outcome', 'hash', v_row->>'signed_hash')
    when 'documents' then jsonb_build_object('filename', v_row->>'filename', 'sha256', v_row->>'sha256', 'kind', v_row->>'kind')
    when 'org_members' then jsonb_build_object('user_id', v_row->>'user_id', 'roles', v_row->'roles', 'status', v_row->>'status')
    else '{}'::jsonb end;
  if tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
    select coalesce(jsonb_agg(k order by k), '[]'::jsonb) into v_changed from jsonb_object_keys(v_row) k
      where k not in ('updated_at') and (v_row -> k) is distinct from (v_old -> k);
    if tg_table_name = 'poas' and (v_row -> 'content') is distinct from (v_old -> 'content') then
      v_detail := v_detail || jsonb_build_object('content_parts', (select coalesce(jsonb_agg(k order by k), '[]'::jsonb) from jsonb_object_keys(coalesce(v_row->'content','{}'::jsonb) || coalesce(v_old->'content','{}'::jsonb)) k
        where (v_row->'content'->k) is distinct from (v_old->'content'->k)));
    end if;
    if v_changed = '[]'::jsonb then return null; end if;
    v_detail := v_detail || jsonb_build_object('changed', v_changed);
  end if;
  perform public.audit_write(v_org, lower(tg_op), tg_table_name, v_id, v_detail);
  return null;
end $$;

create or replace function public.profile_email_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.email := coalesce((select lower(email) from auth.users where id = new.user_id), old.email);
  return new;
end $$;
drop trigger if exists guard_profiles on public.profiles;
create trigger guard_profiles before update on public.profiles for each row execute function public.profile_email_guard();

-- ---------- SP-24: owner can accept a new FAA file after review ----------
create or replace function public.accept_source_version(p_doc text) returns text language plpgsql security definer set search_path = '' as $$
declare v_sha text;
begin
  if not public.is_platform_owner() then raise exception 'not authorized'; end if;
  select sha256 into v_sha from public.source_checks where doc_id = p_doc and http_status = 200 and sha256 is not null order by checked_at desc limit 1;
  if v_sha is null then raise exception 'No successful check recorded for this document.'; end if;
  update public.standards_docs set sha256 = v_sha, status = 'current', retrieved_at = now(), notes = 'New FAA file accepted after review ' || to_char(now(), 'YYYY-MM-DD') where id = p_doc;
  perform public.audit_write(null, 'accept_source', 'standards_docs', p_doc, jsonb_build_object('sha256', v_sha));
  return v_sha;
end $$;
revoke all on function public.accept_source_version(text) from public, anon;
grant execute on function public.accept_source_version(text) to authenticated;
