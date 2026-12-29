-- QMAZE. Run after Round1.sql in the existing project, preferably between rounds.
-- NULL limits mean unlimited. Retain past results and the legacy settings fields.
begin;
set local lock_timeout='5s';
alter table public.game_sessions alter column penalty_limit drop not null;
alter table qmaze_private.carry_runs alter column cap drop not null, alter column cap drop default;
-- The old between check allows a NULL upper bound. Keep nonnegative counts explicit.
do $patch$
declare
 tech text := pg_get_functiondef('public.qmaze_play(text,text,jsonb)'::regprocedure);
 play text := pg_get_functiondef('public.carry_api(text,jsonb,text)'::regprocedure);
 admin_src text := pg_get_functiondef('public.carry_admin(text,jsonb)'::regprocedure);
begin
 if not exists(select 1 from pg_constraint where conrelid='public.game_sessions'::regclass and conname='qmaze_penalties_nonnegative') then
   alter table public.game_sessions add constraint qmaze_penalties_nonnegative check(penalty_count>=0);
 end if;
 tech:=replace(tech,'cfg.game_duration_seconds,cfg.maximum_penalties','cfg.game_duration_seconds,null');
 tech:=replace(tech,$old$if s.penalty_count>=s.penalty_limit then s.status:='penalty_limit_reached'; end if;$old$,'');
 tech:=replace(tech,$old$if s.status in ('completed','penalty_limit_reached') then$old$,$new$if s.status='completed' then$new$);
 tech:=replace(tech,$old$case when s.status='completed' then 'Defused all modules' else 'Penalty limit reached' end$old$,$new$'Defused all modules'$new$);
 play:=replace(play,'r.cap:=c.max_falls','r.cap:=null');
 play:=replace(play,$old$if r.falls>=r.cap then r.status:='penalty_limit_reached';end if;$old$,'');
 admin_src:=replace(admin_src,'total=c.checkpoints,cap=c.max_falls','total=c.checkpoints,cap=null');
 if position('cfg.game_duration_seconds,null' in tech)=0 or position('r.cap:=null' in play)=0
 or position('total=c.checkpoints,cap=null' in admin_src)=0
 or tech ilike '%penalty_limit_reached%' or play ilike '%penalty_limit_reached%'
 or tech ilike '%cfg.maximum_penalties%' or play ilike '%c.max_falls%' then
   raise exception 'Unexpected game code. Update rolled back.';
 end if;
 execute tech;
 execute play;
 execute admin_src;
end $patch$;
update public.game_sessions set penalty_limit=null where status='playing' and penalty_limit is not null;
update qmaze_private.carry_runs set cap=null where current_run and status in ('playing','waiting') and cap is not null;
notify pgrst,'reload schema';
commit;
select 'Unlimited penalties enabled for both games' as result;
