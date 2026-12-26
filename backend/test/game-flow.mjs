// Optional local integration test. Uses in-memory PostgreSQL and makes no external calls.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { once } from "node:events";
import { randomUUID as uuid } from "node:crypto";
import { createRequire } from "node:module";
import { createApi } from "../server.js";
const require = createRequire(new URL("../../package.json", import.meta.url));
const { PGlite } = require("@electric-sql/pglite");
const { pgcrypto } = require("@electric-sql/pglite/contrib/pgcrypto");
const db = new PGlite({ extensions: { pgcrypto } });
const uid = uuid();
const run = async (q, v) => (await db.query(q, v)).rows[0]?.value;
const app = createApi({
  rpc: (name, p) =>
    name === "qmaze_login"
      ? run("select public.qmaze_login($1,$2) as value", [p.p_team_id, p.p_pin])
      : run("select public.qmaze_play($1,$2,$3) as value", [
          p.p_token,
          p.action,
          p.payload,
        ]),
});
try {
  await db.exec(`create role anon; create role authenticated; create schema auth;
 create table auth.users(id uuid primary key);insert into auth.users values('${uid}');
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create publication supabase_realtime;`);
  const sql = readFileSync(
    new URL("../../supabase/QMAZE_Setup.sql", import.meta.url),
    "utf8",
  ).replace("PASTE_ADMIN_UID_HERE", uid);
  await db.exec(sql.split("-- Scheduled reconciliation")[0] + "commit;");
  await db.exec(`set role authenticated; set test.uid='${uid}';`);
  const admin = (task, p = {}) =>
    run("select public.qmaze_admin($1,$2) as value", [task, p]);
  const a = await admin("create", {
    team_id: "QC01",
    team_name: "Sample",
    participant_one: "Student A",
    participant_two: "Student B",
    college_name: "Test",
  });
  const b = await admin("create", {
    team_id: "QC02",
    team_name: "Sample2",
    participant_one: "Student C",
    participant_two: "Student D",
    college_name: "Test",
  });
  await admin("start");
  await db.exec("reset role;set role anon;");
  app.listen(0, "127.0.0.1");
  await once(app, "listening");
  const base = "http://127.0.0.1:" + app.address().port;
  const call = async (path, data, token, status = 200) => {
    const r = await fetch(base + path, {
      method: "POST",
      body: JSON.stringify(data),
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
    });
    const y = await r.json();
    assert.equal(r.status, status, y.error || "status");
    return y;
  };
  const login = async (t) =>
    (await call("/participant-login", { team_id: t.team_id, pin: t.pin }))
      .token;
  let t1 = await login(a),
    t2 = await login(b);
  const start = (tok) => call("/session-start", { request_id: uuid() }, tok);
  const first = await start(t1),
    second = await start(t2);
  const session_id = first.session_id;
  assert.equal(
    (await call("/session-state", { session_id }, t2, 404)).error,
    "unknown_session",
  );
  const complete = (i) =>
    call(
      "/module-complete",
      { session_id, module_number: i, event_id: uuid() },
      t1,
    );
  for (let i of [3, 5, 1]) await complete(i);
  const wrong = (evt) =>
    call("/wrong-attempt", { session_id, module_number: 4, event_id: evt }, t1);
  const e = uuid();
  await wrong(e);
  assert.equal((await wrong(e)).result, "duplicate");
  for (let i = 0; i < 3; i++) await wrong(uuid());
  const snapshot = await call("/heartbeat", { session_id }, t1);
  assert.equal(snapshot.total_score, 300);
  assert.equal(snapshot.penalty_count, 4);
  t1 = await login(a);
  assert.equal((await start(t1)).session_id, session_id);
  await complete(2);
  const finished = await complete(4);
  assert.equal(finished.total_score, 500);
  assert.equal(finished.status, "completed");
  assert.ok(finished.finished_at);
  const stopped = await call(
    "/session-abort",
    { session_id: second.session_id, event_id: uuid() },
    t2,
  );
  assert.equal(stopped.status, "aborted");
  console.log(
    "Passed HTTP + PostgreSQL flow with two teams, token scoping, start, resume, heartbeat, 3 modules + 4 penalties = 300, duplicate events, 500-point finish and abort.",
  );
} finally {
  app.close();
  await db.close();
}
