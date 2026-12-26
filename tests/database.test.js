import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { randomUUID as uuid } from "node:crypto";

test("Run SQL in PostgreSQL with simulated Supabase roles and manual cron ticks", async (t) => {
  const db = new PGlite({ extensions: { pgcrypto } });
  t.after(() => db.close());
  const adminId = uuid();
  await db.exec(`create role anon; create role authenticated; create schema auth;
 create table auth.users(id uuid primary key); insert into auth.users values('${adminId}');
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create publication supabase_realtime;`);
  const sql = readFileSync("supabase/QMAZE_Setup.sql", "utf8").replace(
    "PASTE_ADMIN_UID_HERE",
    adminId,
  );
  const migration = readFileSync(
    "supabase/migrations/202612240001_qmaze.sql",
    "utf8",
  );
  assert.ok(sql.includes(migration.slice(migration.indexOf("create schema"))));
  await db.exec(sql.split("-- Scheduled reconciliation")[0] + "commit;");
  const get = async (q, params = []) => (await db.query(q, params)).rows[0]?.r;
  const admin = (a, p = {}) =>
    get("select public.qmaze_admin($1,$2) r", [a, p]);
  const login = (id, pin) =>
    get("select public.qmaze_login($1,$2) r", [id, pin]);
  const play = (tok, action, p) =>
    get("select public.qmaze_play($1,$2,$3) r", [tok, action, p]);
  await db.exec(`set role authenticated;`);
  await assert.rejects(admin("clock"), /Administrator/);
  assert.equal(await get("select count(*)::int r from public.admins"), 0);
  const organizer = () =>
    db.exec(`reset role; set role authenticated;set test.uid='${adminId}';`);
  const player = () => db.exec("reset role; set role anon;");
  await organizer();
  assert.equal((await admin("clock")).name, "QMAZE Admin");
  const add = (id) =>
    admin("create", {
      team_id: id,
      team_name: "Test",
      participant_one: "Alice",
      participant_two: "Bob",
      college_name: "College",
    });
  let a = await add("TM01"),
    b = await add("TM02");
  assert.notEqual(a.pin, b.pin);
  await assert.rejects(
    db.exec("update public.game_sessions set total_score=500"),
    /permission denied/,
  );
  await player();
  await assert.rejects(
    db.query("select * from public.participants"),
    /permission denied/,
  );
  await assert.rejects(
    db.query("select * from qmaze_private.participant_credentials"),
    /permission denied/,
  );
  assert.equal((await login("TM01", "bad")).error, "invalid_credentials");
  let x = (await login(a.team_id, a.pin)).token,
    y = (await login(b.team_id, b.pin)).token;
  const start = (tok, id = uuid()) => play(tok, "start", { request_id: id });
  assert.equal((await start(x)).error, "game_closed");
  await organizer();
  await admin("start");
  await player();
  const id = uuid();
  let s = await start(x, id),
    s2 = await start(y);
  assert.equal(s.modules.length, 5);
  assert.equal((await start(x, id)).session_id, s.session_id);
  assert.equal((await start(x)).started_at, s.started_at);
  const ev = (a, n, event_id = uuid()) =>
    play(x, a, { session_id: s.session_id, event_id, module_number: n });
  assert.equal(
    (await play(y, "state", { session_id: s.session_id })).error,
    "unknown_session",
  );
  assert.equal((await ev("complete", 6)).error, "invalid_module");
  for (const n of [3, 1, 5]) await ev("complete", n);
  assert.equal((await ev("complete", 3)).result, "already_completed");
  const duplicate = uuid();
  await Promise.all([ev("wrong", 2, duplicate), ev("wrong", 2, duplicate)]);
  for (let i = 0; i < 3; i++) await ev("wrong", 2);
  let snap = await ev("heartbeat");
  assert.deepEqual([snap.total_score, snap.penalty_count], [300, 4]);
  for (let i = 0; i < 6; i++) snap = await ev("wrong", 2);
  assert.deepEqual(
    [snap.status, snap.total_score, snap.penalty_count],
    ["penalty_limit_reached", 300, 10],
  );
  assert.equal((await ev("complete", 4)).result, "session_ended");
  await organizer();
  await admin("reset", { id: a.id });
  await player();
  assert.equal((await ev("state")).error, "invalid_token");
  x = (await login(a.team_id, a.pin)).token;
  assert.equal((await start(x, id)).error, "archived");
  s = await start(x);
  for (const n of [4, 3, 2, 1, 5]) snap = await ev("complete", n);
  assert.equal(snap.status, "completed");
  assert.ok(snap.finished_at);
  assert.equal(snap.total_score, 500);
  assert.equal(
    (await play(y, "abort", { session_id: s2.session_id, event_id: uuid() }))
      .status,
    "aborted",
  );
  await organizer();
  await admin("reset", { id: b.id });
  await player();
  x = (await login(b.team_id, b.pin)).token;
  s = await start(x);
  await ev("complete", 1);
  await db.exec(
    "reset role; update public.game_sessions set started_at=now()-interval '1 hour' where status='playing';select qmaze_private.expire_due();",
  );
  await player();
  snap = await ev("state");
  assert.equal(snap.status, "time_expired");
  assert.equal(snap.total_score, 100);
  for (let i = 0; i < 9; i++) snap = await login("ABC", "00000000");
  assert.equal(snap.error, "login_limited");
  await organizer();
  assert.equal(
    await get(
      "select count(*)::int r from public.game_sessions where is_official",
    ),
    2,
  );
  const c = await add("TM03");
  await admin("edit", {
    id: c.id,
    team_id: "TM03",
    team_name: "Team C",
    college_name: "College 3",
    participant_one: "One",
    participant_two: "Two",
  });
  const nextPin = await admin("pin", { id: c.id });
  assert.notEqual(c.pin, nextPin.pin);
  await player();
  assert.equal((await login("TM03", c.pin)).error, "invalid_credentials");
  const z = (await login("TM03", nextPin.pin)).token;
  const trial = await start(z);
  await organizer();
  const config = await get("select to_jsonb(e) r from public.event_settings e");
  await admin("settings", {
    ...config,
    maximum_penalties: 3,
    game_duration_seconds: 120,
    registration_enabled: false,
  });
  await assert.rejects(add("TM04"), /Registration is closed/);
  await player();
  const same = await start(z);
  assert.equal(same.penalty_limit, 10);
  assert.equal(same.session_id, trial.session_id);
  await organizer();
  await admin("disable", { id: c.id });
  await player();
  assert.equal((await start(z)).error, "invalid_token");
  assert.equal((await login("TM03", nextPin.pin)).error, "disabled");
  await organizer();
  await admin("enable", { id: c.id });
  await admin("reset", { id: c.id });
  await player();
  const again = await start((await login("TM03", nextPin.pin)).token);
  assert.equal(again.penalty_limit, 3);
  assert.equal(again.remaining_seconds, 120);
  await organizer();
  await admin("end");
  assert.equal(
    await get(
      "select count(*)::int r from public.game_sessions where status='playing'",
    ),
    0,
  );
});
