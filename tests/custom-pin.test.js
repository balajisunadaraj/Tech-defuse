import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { randomUUID as uuid } from "node:crypto";

test("Custom PIN creation and reset preserve progress and enforce admin access", async (t) => {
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
  const upgrade = readFileSync(
    "supabase/migrations/202612270001_custom_pin.sql",
    "utf8",
  );
  await db.exec(upgrade);
  await db.exec(upgrade);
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
  const custom = (task, payload, pin) =>
    get("select public.qmaze_custom_pin($1,$2,$3) r", [task, payload, pin]);
  const team = {
    team_id: "QC00",
    team_name: "Custom",
    participant_one: "A",
    participant_two: "B",
    college_name: "Test",
  };
  await assert.rejects(custom("create", team, "00123456"), /Administrator/);
  await player();
  await assert.rejects(custom("create", team, "00123456"), /permission denied/);
  await organizer();
  for (const bad of [null, "1234567", "123456789", "1234567x"])
    await assert.rejects(custom("create", team, bad), /eight digits/);
  await assert.rejects(custom("start", team, "00123456"), /Invalid PIN action/);
  const chosen = await custom("create", team, "00123456");
  assert.equal(chosen.pin, undefined);
  await assert.rejects(
    custom("create", { ...team, team_id: "QC99" }, "00123456"),
    /already in use/,
  );
  assert.equal(
    await get(
      "select count(*)::int r from public.participants where team_id='QC99'",
    ),
    0,
  );
  await player();
  const ticket = await login(team.team_id, "00123456");
  assert.ok(ticket.token);
  await organizer();
  await admin("start");
  await player();
  const initial = await play(ticket.token, "start", { request_id: uuid() });
  await play(ticket.token, "complete", {
    session_id: initial.session_id,
    event_id: uuid(),
    module_number: 1,
  });
  await organizer();
  await custom("pin", { id: chosen.id }, "00005432");
  await player();
  assert.equal(
    (await login(team.team_id, "00123456")).error,
    "invalid_credentials",
  );
  assert.equal(
    (await play(ticket.token, "state", { session_id: initial.session_id }))
      .error,
    "invalid_token",
  );
  const updated = await login(team.team_id, "00005432");
  const state = await play(updated.token, "state", {
    session_id: initial.session_id,
  });
  assert.equal(state.total_score, 100);
  assert.equal(state.deadline, initial.deadline);
  await organizer();
  await admin("end");
});
