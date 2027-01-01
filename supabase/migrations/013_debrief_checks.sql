-- v0.2.15: requirements the examiner checks off during the test. Additive. Locked with the signed debrief and part of its fingerprint.
alter table public.debriefs add column if not exists checks jsonb not null default '{}'::jsonb;

create or replace function public.sign_debrief(p_id uuid) returns text language plpgsql security definer set search_path = '' as $$
declare d public.debriefs; v_hash text;
begin
  select * into d from public.debriefs where id = p_id for update;
  if d.id is null or not public.has_role(d.org_id, array['org_admin','examiner']) then raise exception 'not authorized'; end if;
  if d.examiner_id is not null and d.examiner_id <> auth.uid() then raise exception 'Only the examiner who gave this test can sign the debrief.'; end if;
  if d.status = 'signed' then raise exception 'Already signed.'; end if;
  if d.outcome is null then raise exception 'Select an outcome before signing.'; end if;
  v_hash := encode(extensions.digest(jsonb_build_object('poa', d.poa_id, 'results', d.results, 'outcome', d.outcome, 'codes', d.unsat_codes, 'remarks', d.remarks, 'date', d.test_date, 'examiner', auth.uid(), 'checks', d.checks)::text, 'sha256'), 'hex');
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
