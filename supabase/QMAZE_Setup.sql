-- QMAZE / TECH DEFUSE   •   ANJAC
-- One-time installation for a fresh Supabase schema.
-- Create or select a confirmed email user under Authentication > Users.
-- Replace the value inside quotes below with that user's UID. Run this entire file once.
-- Use the UID only. Keep passwords, team PINs and secret keys out of this file.
begin;
set local qmaze.first_admin = 'PASTE_ADMIN_UID_HERE';
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema qmaze_private;
revoke all on schema qmaze_private from public, anon, authenticated;

create table public.admins (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check(length(trim(full_name)) between 1 and 100),
  created_at timestamptz not null default now()
);
-- The optional SQL Editor installer supplies an Auth UID for the first administrator.
do $$
declare organizer uuid:=nullif(current_setting('qmaze.first_admin',true),'')::uuid;
begin
  if organizer is not null then
    if not exists (select 1 from auth.users where id=organizer) then
      raise exception 'Copy the organizer UID from Authentication > Users in this project';
    end if;
    insert into public.admins(id,full_name) values(organizer,'QMAZE Admin');
  end if;
end $$;
create table public.participants (
  id uuid primary key default gen_random_uuid(),
  team_id text not null unique check(team_id ~ '^[A-Z0-9_-]{2,24}$'),
  team_name text not null check(length(trim(team_name)) between 1 and 80),
  participant_one text not null check(length(trim(participant_one)) between 1 and 100),
  participant_two text not null check(length(trim(participant_two)) between 1 and 100),
  college_name text not null check(length(trim(college_name)) between 1 and 150),
  is_active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table qmaze_private.participant_credentials (
  participant_id uuid primary key references public.participants(id),
  pin_hash text not null, pin_tag bytea not null unique,
  token_hash bytea unique, expires_at timestamptz, updated_at timestamptz default now()
);
-- Separate server-side key for uniqueness checks. The actual PIN verifier uses bcrypt.
create table qmaze_private.pin_key as select extensions.gen_random_bytes(32) as secret;
create table qmaze_private.login_limits (
  bucket text primary key, since timestamptz not null, hits int not null
);
create table public.event_settings (
  id uuid primary key default gen_random_uuid(), singleton boolean not null default true unique check(singleton),
  event_name text not null default 'QMAZE' check(length(trim(event_name)) between 1 and 48),
  event_date date, module_five text not null default 'Module 5' check(length(trim(module_five)) between 1 and 32),
  game_duration_seconds int not null default 900 check(game_duration_seconds between 60 and 10800),
  maximum_penalties int not null default 10 check(maximum_penalties between 1 and 100),
  registration_enabled boolean not null default true, game_access_enabled boolean not null default false,
  phase text not null default 'ready' check(phase in ('ready','live','ended')),
  heartbeat_seconds int not null default 10 check(heartbeat_seconds between 5 and 60),
  stale_seconds int not null default 30 check(stale_seconds between 10 and 300 and stale_seconds >= 2*heartbeat_seconds),
  updated_at timestamptz not null default now()
);
insert into public.event_settings default values;
create table public.game_sessions (
  id uuid primary key default gen_random_uuid(), participant_id uuid not null references public.participants(id),
  attempt_number integer not null check(attempt_number>0), is_official boolean not null default true,
  started_at timestamptz not null default clock_timestamp(), finished_at timestamptz, last_seen_at timestamptz not null default clock_timestamp(),
  duration_seconds int not null check(duration_seconds > 0), penalty_limit int not null check(penalty_limit > 0),
  penalty_count int not null default 0 check(penalty_count between 0 and penalty_limit),
  completed_modules int not null default 0 check(completed_modules between 0 and 5),
  total_score int not null default 0 check(total_score = 100*completed_modules),
  status text not null default 'playing' check(status in ('playing','completed','time_expired','penalty_limit_reached','aborted')),
  updated_at timestamptz not null default now(),
  check((status='playing')=(finished_at is null)), check(finished_at>=started_at),
  unique(participant_id,attempt_number)
);
create unique index official_attempt on public.game_sessions(participant_id) where is_official;
create unique index active_attempt on public.game_sessions(participant_id) where status='playing';
create index session_state on public.game_sessions(status);
create table public.module_progress (
  id uuid primary key default gen_random_uuid(), session_id uuid not null references public.game_sessions(id),
  module_number int not null check(module_number between 1 and 5), module_name text not null,
  is_completed boolean not null default false, completed_at timestamptz, wrong_attempts int not null default 0 check(wrong_attempts>=0),
  marks int not null default 0 check(marks=case when is_completed then 100 else 0 end),
  check(is_completed=(completed_at is not null)), unique(session_id,module_number)
);
create table public.game_activity (
  id uuid primary key default gen_random_uuid(), session_id uuid not null references public.game_sessions(id),
  event_id uuid not null default gen_random_uuid(), event_type text not null, module_number int check(module_number between 1 and 5),
  description text not null, created_at timestamptz not null default clock_timestamp(), unique(session_id,event_id)
);
create index recent_events on public.game_activity(created_at desc);
create table qmaze_private.admin_audit (
  id uuid primary key default gen_random_uuid(), admin_id uuid not null, action text not null,
  target uuid, logged_at timestamptz not null default clock_timestamp(), changes jsonb
);
create table qmaze_private.starts (
  participant_id uuid references public.participants(id), request_id uuid not null, session_id uuid references public.game_sessions(id),
  primary key(participant_id,request_id)
);

-- Only authenticated administrators can read competition records, including Realtime.
create function public.qmaze_is_admin() returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.admins where id=auth.uid())
$$;
revoke all on function public.qmaze_is_admin() from public,anon;
grant execute on function public.qmaze_is_admin() to authenticated;
do $$
declare rel text;
begin
  foreach rel in array array['admins','participants','event_settings','game_sessions','module_progress','game_activity'] loop
    execute format('alter table public.%I enable row level security',rel);
    execute format('revoke all on public.%I from public, anon, authenticated',rel);
    execute format('grant select on public.%I to authenticated',rel);
    execute format('create policy admin_read on public.%I for select to authenticated using ((select public.qmaze_is_admin()))',rel);
    if rel <> 'admins' then
      execute format('alter publication supabase_realtime add table public.%I',rel);
    end if;
  end loop;
end $$;

create function qmaze_private.expire_due() returns void language sql set search_path='' as $$
  with expired as (
    update public.game_sessions set status='time_expired',finished_at=started_at+duration_seconds*interval '1 second',updated_at=clock_timestamp()
    where status='playing' and started_at+duration_seconds*interval '1 second'<=clock_timestamp()
    returning id
  ) insert into public.game_activity(session_id,event_type,description) select id,'time_expired','Time expired' from expired
$$;

create function public.qmaze_admin(task text,payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  cfg public.event_settings; team public.participants; attempt public.game_sessions;
  tid uuid; code text; tag bytea; current_timepoint timestamptz; newphase text;
begin
  if not public.qmaze_is_admin() then raise exception 'Administrator access required' using errcode='42501'; end if;
  if task='clock' then return jsonb_build_object('now',clock_timestamp(),'name',(select full_name from public.admins where id=auth.uid())); end if;
  select * into strict cfg from public.event_settings for update;
  perform qmaze_private.expire_due();
  current_timepoint:=clock_timestamp();
  if task='settings' then
    update public.event_settings set
      event_name=trim(payload->>'event_name'),event_date=nullif(payload->>'event_date','')::date,
      module_five=trim(payload->>'module_five'),game_duration_seconds=(payload->>'game_duration_seconds')::int,
      maximum_penalties=(payload->>'maximum_penalties')::int, registration_enabled=(payload->>'registration_enabled')::boolean,
      game_access_enabled=(payload->>'game_access_enabled')::boolean,heartbeat_seconds=(payload->>'heartbeat_seconds')::int,
      stale_seconds=(payload->>'stale_seconds')::int,updated_at=current_timepoint;
  elsif task in ('start','end') then
    newphase:=case when task='start' then 'live' else 'ended' end;
    update public.event_settings set phase=newphase,game_access_enabled=(task='start'),updated_at=current_timepoint;
    if task='end' then
      with stopped as (update public.game_sessions set status='aborted',finished_at=current_timepoint,updated_at=current_timepoint
      where status='playing' returning id)
      insert into public.game_activity(session_id,event_type,description) select id,'aborted','Round ended by administrator' from stopped;
    end if;
  else
    if task='create' then
      if not cfg.registration_enabled then raise exception 'Registration is closed'; end if;
      insert into public.participants(team_id,team_name,participant_one,participant_two,college_name)
      values(upper(trim(payload->>'team_id')),trim(payload->>'team_name'),trim(payload->>'participant_one'),trim(payload->>'participant_two'),trim(payload->>'college_name'))
      returning * into team;
    else
      select * into strict team from public.participants where id=(payload->>'id')::uuid for update;
    end if;
    tid:=team.id;
    if task in ('create','pin') then
      loop
        code:=lpad((('x'||encode(extensions.gen_random_bytes(4),'hex'))::bit(32)::bigint%100000000)::text,8,'0');
        tag:=extensions.hmac(convert_to(code,'UTF8'),(select secret from qmaze_private.pin_key),'sha256');
        exit when not exists(select from qmaze_private.participant_credentials where pin_tag=tag);
      end loop;
      insert into qmaze_private.participant_credentials(participant_id,pin_hash,pin_tag)
        values(tid,extensions.crypt(code,extensions.gen_salt('bf',10)),tag)
        on conflict(participant_id) do update set pin_hash=excluded.pin_hash,pin_tag=excluded.pin_tag,token_hash=null,expires_at=null,updated_at=current_timepoint;
    elsif task='edit' then
      update public.participants set team_id=upper(trim(payload->>'team_id')),team_name=trim(payload->>'team_name'),
        participant_one=trim(payload->>'participant_one'),participant_two=trim(payload->>'participant_two'),
        college_name=trim(payload->>'college_name'),updated_at=current_timepoint where id=tid;
    elsif task in ('disable','enable','reset') then
      if task<>'reset' then update public.participants set is_active=(task='enable'),updated_at=current_timepoint where id=tid; end if;
      if task in ('reset','disable') then
        update qmaze_private.participant_credentials set token_hash=null,expires_at=null where participant_id=tid;
        select * into attempt from public.game_sessions where participant_id=tid and is_official for update;
        if attempt.status='playing' then
          update public.game_sessions set status='aborted',finished_at=current_timepoint,updated_at=current_timepoint where id=attempt.id;
          insert into public.game_activity(session_id,event_type,description) values(attempt.id,'aborted','Attempt ended by administrator');
        end if;
        if task='reset' then update public.game_sessions set is_official=false where id=attempt.id; end if;
      end if;
    else raise exception 'Unknown admin action'; end if;
  end if;
  insert into qmaze_private.admin_audit(admin_id,action,target,changes)
  values(auth.uid(),task,coalesce(tid,cfg.id),case when tid is null then to_jsonb(cfg) else jsonb_build_object('attempt',attempt.id) end);
  return jsonb_build_object('id',tid,'team_id',team.team_id,'pin',code);
end $$;
revoke all on function public.qmaze_admin(text,jsonb) from public,anon;
grant execute on function public.qmaze_admin(text,jsonb) to authenticated;

create function qmaze_private.rate_hit(k text,cap int) returns boolean language plpgsql set search_path='' as $$
declare n int;
begin
  insert into qmaze_private.login_limits as l values(k,clock_timestamp(),1)
  on conflict(bucket) do update set
    hits=case when l.since<clock_timestamp()-interval '1 minute' then 1 else least(l.hits+1,cap+1) end,
    since=case when l.since<clock_timestamp()-interval '1 minute' then clock_timestamp() else l.since end
  returning hits into n;
  return n<=cap;
end $$;
create function public.qmaze_login(p_team_id text,p_pin text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  t public.participants; c qmaze_private.participant_credentials; token text; exp timestamptz;
  label text:=upper(trim(p_team_id)); remote_addr text;
begin
  remote_addr:=coalesce(nullif(current_setting('request.headers',true),'')::jsonb->>'cf-connecting-ip','shared');
  if not qmaze_private.rate_hit('ip:'||left(remote_addr,80),300) or label is null or label !~ '^[A-Z0-9_-]{2,24}$' then
    return jsonb_build_object('error','login_limited'); end if;
  if not qmaze_private.rate_hit('team:'||label,8) then return jsonb_build_object('error','login_limited'); end if;
  select * into t from public.participants where team_id=label for update;
  select * into c from qmaze_private.participant_credentials where participant_id=t.id for update;
  if p_pin is null or p_pin !~ '^[0-9]{8}$' or c.pin_hash is null or extensions.crypt(p_pin,c.pin_hash) is distinct from c.pin_hash
  then return jsonb_build_object('error','invalid_credentials'); end if;
  if not t.is_active then return jsonb_build_object('error','disabled'); end if;
  token:=encode(extensions.gen_random_bytes(32),'hex'); exp:=clock_timestamp()+interval '30 minutes';
  update qmaze_private.participant_credentials set token_hash=extensions.digest(token,'sha256'),expires_at=exp where participant_id=t.id;
  return jsonb_build_object('token',token,'expires_at',exp,'team_id',t.team_id,'team_name',t.team_name);
end $$;

create function public.qmaze_play(p_token text,action text,payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  t public.participants; cfg public.event_settings; s public.game_sessions; m public.module_progress;
  stamp timestamptz; deadline timestamptz; elapsed int; eid uuid; num int; count_done int;
  msg text; result text:='ok'; old_event public.game_activity; token_end timestamptz; prev_start uuid; fingerprint bytea;
begin
  if action is null or action not in ('start','state','heartbeat','complete','wrong','abort') then return jsonb_build_object('error','invalid_action'); end if;
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return jsonb_build_object('error','invalid_token'); end if;
  fingerprint:=extensions.digest(p_token,'sha256');
  select * into strict cfg from public.event_settings for share;
  select p.* into t from public.participants p join qmaze_private.participant_credentials c on c.participant_id=p.id
    where c.token_hash=fingerprint for update of p;
  select expires_at into token_end from qmaze_private.participant_credentials where participant_id=t.id and token_hash=fingerprint for update;
  if token_end is null or token_end<=clock_timestamp() then return jsonb_build_object('error','invalid_token'); end if;
  if not t.is_active then return jsonb_build_object('error','disabled'); end if;
  select * into s from public.game_sessions where participant_id=t.id and is_official for update;
  stamp:=clock_timestamp();
  if action='start' then
    eid:=(payload->>'request_id')::uuid;
    if eid is null then return jsonb_build_object('error','missing_request_id'); end if;
    select session_id into prev_start from qmaze_private.starts where participant_id=t.id and request_id=eid;
    if prev_start is not null and prev_start is distinct from s.id then return jsonb_build_object('error','archived'); end if;
    if s.id is null then
      if cfg.phase<>'live' or not cfg.game_access_enabled then return jsonb_build_object('error','game_closed'); end if;
      insert into public.game_sessions(participant_id,attempt_number,started_at,last_seen_at,duration_seconds,penalty_limit)
      values(t.id,1+(select count(*) from public.game_sessions where participant_id=t.id),stamp,stamp,cfg.game_duration_seconds,cfg.maximum_penalties)
      returning * into s;
      insert into public.module_progress(session_id,module_number,module_name)
      select s.id,i,(array['Wire','Maze','Password','Memory',cfg.module_five])[i] from generate_series(1,5) i;
      insert into public.game_activity(session_id,event_type,description) values(s.id,'start','Started Tech Defuse');
    end if;
    if prev_start is null and s.status='playing' then
      insert into qmaze_private.starts values(t.id,eid,s.id) on conflict do nothing;
    end if;
  elsif s.id is null or (payload->>'session_id')::uuid is distinct from s.id then return jsonb_build_object('error','unknown_session');
  end if;
  deadline:=s.started_at+s.duration_seconds*interval '1 second';
  if s.status='playing' and stamp>=deadline then
    update public.game_sessions set status='time_expired',finished_at=deadline,updated_at=stamp where id=s.id returning * into s;
    insert into public.game_activity(session_id,event_type,description) values(s.id,'time_expired','Time expired');
  end if;
  if action in ('complete','wrong','abort') then
    eid:=(payload->>'event_id')::uuid;
    if eid is null then return jsonb_build_object('error','missing_event_id'); end if;
    if action<>'abort' then
      num:=(payload->>'module_number')::int;
      if num is null or num not between 1 and 5 then return jsonb_build_object('error','invalid_module'); end if;
    end if;
    select * into old_event from public.game_activity where session_id=s.id and event_id=eid;
    if found then
      if old_event.event_type<>action or old_event.module_number is distinct from num then return jsonb_build_object('error','event_conflict'); end if;
      result:='duplicate';
    elsif s.status<>'playing' then result:='session_ended';
    else
      if action='abort' then
        s.status:='aborted'; msg:='Aborted the attempt';
      else
        select * into strict m from public.module_progress where session_id=s.id and module_number=num for update;
        if m.is_completed then
          result:='already_completed';
        elsif action='complete' then
          update public.module_progress set is_completed=true,marks=100,completed_at=stamp where id=m.id;
          select count(*) into count_done from public.module_progress where session_id=s.id and is_completed;
          s.completed_modules:=count_done; s.total_score:=100*count_done;
          if count_done=5 then s.status:='completed'; end if;
          msg:='Completed '||m.module_name;
        else
          update public.module_progress set wrong_attempts=wrong_attempts+1 where id=m.id;
          s.penalty_count:=s.penalty_count+1;
          if s.penalty_count>=s.penalty_limit then s.status:='penalty_limit_reached'; end if;
          msg:='Penalty on '||m.module_name;
        end if;
      end if;
      if result='ok' then
        update public.game_sessions set completed_modules=s.completed_modules,total_score=s.total_score,penalty_count=s.penalty_count,
          status=s.status,finished_at=case when s.status<>'playing' then stamp end,last_seen_at=stamp,updated_at=stamp
          where id=s.id returning * into s;
        insert into public.game_activity(session_id,event_id,event_type,module_number,description) values(s.id,eid,action,num,msg);
        if s.status in ('completed','penalty_limit_reached') then
          insert into public.game_activity(session_id,event_type,description) values(s.id,s.status,case when s.status='completed' then 'Defused all modules' else 'Penalty limit reached' end);
        end if;
      end if;
    end if;
  elsif s.status='playing' and action in ('start','heartbeat') then
    update public.game_sessions set last_seen_at=stamp,updated_at=stamp where id=s.id;
    token_end:=stamp+interval '30 minutes';
    update qmaze_private.participant_credentials set expires_at=token_end where participant_id=t.id;
  end if;
  elapsed:=greatest(0,floor(extract(epoch from coalesce(s.finished_at,stamp)-s.started_at))::int);
  return jsonb_build_object('result',result,'session_id',s.id,'status',s.status,'started_at',s.started_at,'finished_at',s.finished_at,
    'server_time',stamp,'deadline',deadline,'elapsed_seconds',elapsed,'remaining_seconds',greatest(0,s.duration_seconds-elapsed),
    'penalty_count',s.penalty_count,'penalty_limit',s.penalty_limit,'completed_modules',s.completed_modules,
    'total_score',s.total_score,'progress_percentage',s.completed_modules*20,'token_expires_at',token_end,'heartbeat_seconds',cfg.heartbeat_seconds,
    'modules',(select jsonb_agg(to_jsonb(mp) order by module_number) from public.module_progress mp where session_id=s.id));
exception when invalid_text_representation or numeric_value_out_of_range then return jsonb_build_object('error','bad_request');
end $$;
revoke all on function public.qmaze_login(text,text),public.qmaze_play(text,text,jsonb) from public,authenticated;
grant execute on function public.qmaze_login(text,text),public.qmaze_play(text,text,jsonb) to anon;
revoke all on all tables in schema qmaze_private from public,anon,authenticated;
revoke all on all functions in schema qmaze_private from public,anon,authenticated;

-- Scheduled reconciliation also runs when the Unity client goes offline.
create extension if not exists pg_cron;
select cron.schedule('qmaze-expire','10 seconds','select qmaze_private.expire_due()');
select cron.schedule('qmaze-clean','17 * * * *',$job$delete from qmaze_private.login_limits where since < now()-interval '1 day'$job$);
commit;

select full_name as administrator, (select phase from public.event_settings) as round_state
from public.admins;
