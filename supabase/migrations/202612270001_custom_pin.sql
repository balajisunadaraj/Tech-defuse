-- Apply once to the existing Tech Defuse project. No admin UID or PIN needed.
begin;
create or replace function public.qmaze_custom_pin(task text, payload jsonb, chosen_pin text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  result jsonb;
  new_tag bytea;
begin
  if not public.qmaze_is_admin() then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  if task is null or task not in ('create','pin') then
    raise exception 'Invalid PIN action';
  end if;
  if chosen_pin is null or chosen_pin !~ '^[0-9]{8}$' then
    raise exception 'Enter exactly eight digits.';
  end if;

  -- Match the existing admin lock order. Reject reuse, including the current PIN.
  perform 1 from public.event_settings for update;
  new_tag := extensions.hmac(convert_to(chosen_pin,'UTF8'),
      (select secret from qmaze_private.pin_key),'sha256');
  if exists(select 1 from qmaze_private.participant_credentials where pin_tag=new_tag) then
    raise exception 'Choose a different PIN. This one is already in use.';
  end if;

  -- Keep registration checks, audit and session revocation in the existing function.
  -- Its generated credential is replaced in this transaction before it becomes visible.
  result := public.qmaze_admin(task,payload);
  update qmaze_private.participant_credentials
    set pin_hash=extensions.crypt(chosen_pin,extensions.gen_salt('bf',10)),
        pin_tag=new_tag,token_hash=null,expires_at=null,updated_at=clock_timestamp()
    where participant_id=(result->>'id')::uuid;
  if not found then raise exception 'Could not set team PIN'; end if;
  return result - 'pin';
end $$;
revoke all on function public.qmaze_custom_pin(text,jsonb,text) from public,anon,authenticated;
grant execute on function public.qmaze_custom_pin(text,jsonb,text) to authenticated;
notify pgrst, 'reload schema';
commit;
select 'Custom team PIN installed' as result;
