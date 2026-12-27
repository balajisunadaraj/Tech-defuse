-- QMAZE Round 1. Run in the existing project, after QMAZE_Setup. Safe to rerun.
begin;
set local lock_timeout='5s';
create table if not exists qmaze_private.carry_config(
 singleton boolean primary key default true check(singleton),
 title text not null default 'Don''t Drop the Body' check(length(trim(title)) between 1 and 60),
 phase text not null default 'ready' check(phase in ('ready','live','ended')),
 round_no int not null default 1 check(round_no between 1 and 99),
 duration int not null default 1200 check(duration between 60 and 10800),
 max_falls int not null default 10 check(max_falls between 1 and 100),
 checkpoints int not null default 0 check(checkpoints between 0 and 10000),
 started timestamptz, deadline timestamptz
);
insert into qmaze_private.carry_config default values on conflict do nothing;
create table if not exists qmaze_private.carry_runs(
 session_id uuid primary key default gen_random_uuid(),
 team uuid not null references public.participants(id),
 current_run boolean not null default true,
 created timestamptz not null default clock_timestamp(),
 status text not null default 'waiting',
 started timestamptz, deadline timestamptz, finished timestamptz,
 front_seen timestamptz, back_seen timestamptz,
 front_done boolean not null default false, back_done boolean not null default false,
 checkpoint int not null default 0, falls int not null default 0,
 total int not null default 0, cap int not null default 10
);
create unique index if not exists carry_active on qmaze_private.carry_runs(team) where current_run;
create table if not exists qmaze_private.carry_seats(
 run uuid references qmaze_private.carry_runs(session_id), seat text check(seat in ('front','back')),
 device bytea not null, ticket bytea unique not null, expires timestamptz not null,
 primary key(run,seat),unique(run,device)
);
create table if not exists qmaze_private.carry_log(
 run uuid references qmaze_private.carry_runs(session_id), event_id uuid default gen_random_uuid(),
 at_time timestamptz not null default clock_timestamp(), description text not null,
 primary key(run,event_id)
);
revoke all on qmaze_private.carry_config,qmaze_private.carry_runs,qmaze_private.carry_seats,qmaze_private.carry_log from public,anon,authenticated;

create or replace function qmaze_private.carry_revoke() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.pin_hash is distinct from old.pin_hash then
   delete from qmaze_private.carry_seats where run in (select session_id from qmaze_private.carry_runs where team=new.participant_id and current_run);
   update qmaze_private.carry_runs set front_seen=null,back_seen=null where current_run and team=new.participant_id;
 end if;
 return new;
end $$;
drop trigger if exists carry_pin_change on qmaze_private.participant_credentials;
create trigger carry_pin_change after update of pin_hash on qmaze_private.participant_credentials for each row execute function qmaze_private.carry_revoke();
create or replace function qmaze_private.carry_disable() returns trigger
language plpgsql set search_path='' as $$
begin
 if old.is_active and not new.is_active then
  delete from qmaze_private.carry_seats where run in (select session_id from qmaze_private.carry_runs where team=new.id and current_run);
  update qmaze_private.carry_runs set front_seen=null,back_seen=null, status='aborted',finished=clock_timestamp()
   where current_run and team=new.id and status in ('waiting','playing');
 end if;
 return new;
end $$;
drop trigger if exists carry_disable_team on public.participants;
create trigger carry_disable_team after update of is_active on public.participants for each row execute function qmaze_private.carry_disable();
revoke all on function qmaze_private.carry_disable(),qmaze_private.carry_revoke() from public,anon,authenticated;

create or replace function public.carry_admin(cmd text, p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare c qmaze_private.carry_config; ts timestamptz; target uuid;
begin
 if not public.qmaze_is_admin() then raise exception 'Administrator required' using errcode='42501'; end if;
 if cmd='read' then select * into strict c from qmaze_private.carry_config;
 else select * into strict c from qmaze_private.carry_config for update; end if;
 if cmd='read' and c.phase='live' and c.deadline<=clock_timestamp() then
   select * into strict c from qmaze_private.carry_config for update;
 end if;
 ts:=clock_timestamp();
 update qmaze_private.carry_runs set status='time_expired',finished=deadline where current_run and status='playing' and deadline<=ts;
 if c.phase='live' and c.deadline<=ts then
   update qmaze_private.carry_config set phase='ended' where singleton and deadline=c.deadline returning * into c;
 end if;
 if cmd='settings' then
   if c.phase='live' then raise exception 'End the round before editing settings'; end if;
   update qmaze_private.carry_config set title=trim(p->>'title'),round_no=(p->>'round_no')::int,duration=(p->>'duration')::int,
    max_falls=(p->>'max_falls')::int,checkpoints=(p->>'checkpoints')::int where singleton returning * into c;
 elsif cmd='start' then
   if c.phase='live' then raise exception 'Already live'; end if;
   update qmaze_private.carry_config set phase='live',started=ts,deadline=ts+duration*interval '1 second' where singleton returning * into c;
   update qmaze_private.carry_runs set status='playing',started=ts,deadline=c.deadline,total=c.checkpoints,cap=c.max_falls
    where current_run and status='waiting' and least(front_seen,back_seen)>ts-interval '30 seconds' and front_seen is not null and back_seen is not null;
 elsif cmd='end' then
   if c.phase<>'live' then raise exception 'Round is not live'; end if;
   update qmaze_private.carry_config set phase='ended',deadline=ts where singleton returning * into c;
   update qmaze_private.carry_runs set status='aborted',finished=ts where current_run and status='playing';
 elsif cmd='reset' then
   target:=(p->>'id')::uuid;
   update qmaze_private.carry_runs set current_run=false,
    finished=coalesce(finished,ts),status=case when status in ('waiting','playing') then 'aborted' else status end
    where current_run and team=target and session_id=(p->>'session_id')::uuid;
   if not found then raise exception 'Refresh the attempt before resetting'; end if;
   delete from qmaze_private.carry_seats where run=(p->>'session_id')::uuid;
 elsif cmd is distinct from 'read' then raise exception 'Unknown action'; end if;
 if cmd<>'read' then
   insert into qmaze_private.admin_audit(admin_id,action,target) values(auth.uid(),'carry_'||cmd,target);
 end if;
 return jsonb_build_object('now',ts,'config',c,'runs',coalesce((select jsonb_agg(r order by r.created desc) from qmaze_private.carry_runs r),'[]'::jsonb),
 'events',coalesce((select jsonb_agg(e order by e.at_time desc) from
 (select run,at_time,description from qmaze_private.carry_log order by at_time desc limit 500) e),'[]'::jsonb));
end $$;
revoke all on function public.carry_admin(text,jsonb) from public,anon;
grant execute on function public.carry_admin(text,jsonb) to authenticated;

create or replace function public.carry_api(cmd text, p jsonb, bearer text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c qmaze_private.carry_config; r qmaze_private.carry_runs; t public.participants;
 who text; label text; secret text; dev bytea; hashed bytea; ts timestamptz; eid uuid; msg text; prev text; n int;
begin
 if cmd='ready' then return jsonb_build_object('ok',true); end if;
 select * into strict c from qmaze_private.carry_config for share;
 if cmd='login' then
   label:=upper(trim(p->>'team_id'));
   if label is null or label !~ '^[A-Z0-9_-]{2,24}$' or coalesce(p->>'pin','') !~ '^[0-9]{8}$'
   or coalesce(p->>'device_id','') !~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then return jsonb_build_object('error','bad_request'); end if;
   if not qmaze_private.rate_hit('carry:'||label,12) then return jsonb_build_object('error','login_limited'); end if;
   select * into t from public.participants where team_id=label for update;
   if t.id is null or not exists(select 1 from qmaze_private.participant_credentials where participant_id=t.id and extensions.crypt(p->>'pin',pin_hash)=pin_hash)
    then return jsonb_build_object('error','invalid_credentials');end if;
   if not t.is_active then return jsonb_build_object('error','disabled');end if;
   insert into qmaze_private.carry_runs(team) values(t.id) on conflict do nothing;
   select * into strict r from qmaze_private.carry_runs where current_run and team=t.id for update;
   dev:=extensions.digest(lower(p->>'device_id'),'sha256');
   select seat into who from qmaze_private.carry_seats where run=r.session_id and device=dev;
   if who is null then
    if not exists(select 1 from qmaze_private.carry_seats where run=r.session_id and seat='front') then who:='front';
    elsif not exists(select 1 from qmaze_private.carry_seats where run=r.session_id and seat='back') then who:='back';
    else return jsonb_build_object('error','team_full'); end if;
   end if;
   secret:=encode(extensions.gen_random_bytes(32),'hex');
   insert into qmaze_private.carry_seats(run,seat,device,ticket,expires) values(r.session_id,who,dev,extensions.digest(secret,'sha256'),clock_timestamp()+interval '30 minutes')
   on conflict(run,seat) do update set ticket=excluded.ticket,expires=excluded.expires;
   insert into qmaze_private.carry_log(run,description) values(r.session_id,who||' connected');
 else
   if coalesce(bearer,'') !~ '^[a-f0-9]{64}$' then return jsonb_build_object('error','invalid_token');end if;
   hashed:=extensions.digest(bearer,'sha256');
   select a.* into r from qmaze_private.carry_runs a join qmaze_private.carry_seats b on a.session_id=b.run
    where a.current_run and b.ticket=hashed for update of a;
   select seat into who from qmaze_private.carry_seats where ticket=hashed and expires>clock_timestamp() and run=r.session_id;
   if who is null then return jsonb_build_object('error','invalid_token');end if;
   if (p->>'session_id')::uuid is distinct from r.session_id then return jsonb_build_object('error','unknown_session'); end if;
   if cmd is null or cmd not in ('join','heartbeat','status','state','start','checkpoint','penalty','finish','abort') then return jsonb_build_object('error','invalid_action');end if;
   select * into t from public.participants where id=r.team;
   if not t.is_active then return jsonb_build_object('error','disabled');end if;
   update qmaze_private.carry_seats set expires=clock_timestamp()+interval '30 minutes' where ticket=hashed;
 end if;
 ts:=clock_timestamp();
 if r.status='waiting' then r.total:=c.checkpoints;r.cap:=c.max_falls;end if;
 if who='front' then r.front_seen:=ts; else r.back_seen:=ts; end if;
 if r.status='waiting' and c.phase='live' and c.deadline>ts and r.front_seen>ts-interval '30 seconds' and r.back_seen>ts-interval '30 seconds' then
    r.status:='playing'; r.started:=c.started;r.deadline:=c.deadline;r.total:=c.checkpoints;r.cap:=c.max_falls;
 end if;
 if r.status='playing' and ts>=r.deadline then r.status:='time_expired';r.finished:=r.deadline;end if;
 if cmd in ('penalty','checkpoint','finish','abort') then
   eid:=(p->>'event_id')::uuid;
   if eid is null then return jsonb_build_object('error','missing_event_id');end if;
   if cmd in ('penalty','checkpoint') and who<>'front' then return jsonb_build_object('error','front_only');end if;
   msg:=case cmd when 'finish' then who||' crossed finish' when 'penalty' then 'Body fell' when 'abort' then who||' aborted' else 'Checkpoint '||(p->>'checkpoint') end;
   select description into prev from qmaze_private.carry_log where run=r.session_id and event_id=eid;
   if found then
     if prev is distinct from msg then return jsonb_build_object('error','event_conflict');end if;
   elsif r.status='waiting' then return jsonb_build_object('error','game_closed');
   elsif r.status='playing' then
    if cmd='penalty' then
      r.falls:=r.falls+1;
      if r.falls>=r.cap then r.status:='penalty_limit_reached';end if;
    elsif cmd='checkpoint' then
      n:=(p->>'checkpoint')::int;
      if n is null or n<>r.checkpoint+1 or n>r.total then return jsonb_build_object('error','invalid_checkpoint');end if;
      r.checkpoint:=n;
    elsif cmd='finish' then
      if who='front' then r.front_done:=true;else r.back_done:=true;end if;
      if r.front_done and r.back_done then r.status:='completed';end if;
    else r.status:='aborted';end if;
    if r.status<>'playing' then r.finished:=ts;end if;
    insert into qmaze_private.carry_log(run,event_id,description) values(r.session_id,eid,msg);
   end if;
 end if;
 update qmaze_private.carry_runs set front_seen=r.front_seen,back_seen=r.back_seen,status=r.status,started=r.started,deadline=r.deadline,finished=r.finished,
 front_done=r.front_done,back_done=r.back_done,checkpoint=r.checkpoint,falls=r.falls,total=r.total,cap=r.cap where session_id=r.session_id;
 return to_jsonb(r)||jsonb_build_object('role',who,'token',secret,'server_time',ts,'phase',case when c.deadline<=ts then 'ended' else c.phase end,
 'team_id',t.team_id,'team_name',t.team_name,'front_online',coalesce(r.front_seen>ts-interval '30 seconds',false),'back_online',coalesce(r.back_seen>ts-interval '30 seconds',false),
 'remaining_seconds',greatest(0,ceil(extract(epoch from r.deadline-coalesce(r.finished,ts)))::int),
 'progress',case when r.status='completed' then 100 when r.total>0 then least(99,100*r.checkpoint/r.total) else 0 end);
exception when invalid_text_representation or numeric_value_out_of_range then return jsonb_build_object('error','bad_request');
end $$;
revoke all on function public.carry_api(text,jsonb,text) from public,authenticated;
grant execute on function public.carry_api(text,jsonb,text) to anon;
notify pgrst,'reload schema';
commit;
select 'Round 1 installed' as result;
