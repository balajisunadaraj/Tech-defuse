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
    name === "carry_api"
      ? run("select public.carry_api($1,$2,$3) as value", [
          p.cmd,
          p.p,
          p.bearer,
        ]).catch((e) => {
          console.error(e.message, e.where);
          throw e;
        })
      : name === "qmaze_login"
        ? run("select public.qmaze_login($1,$2) as value", [
            p.p_team_id,
            p.p_pin,
          ])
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
  const migration = readFileSync(
    new URL("../../supabase/migrations/Round1.sql", import.meta.url),
    "utf8",
  );
  await db.exec(migration);
  await db.exec(migration);
  const unlimited = readFileSync(
    new URL(
      "../../supabase/migrations/UnlimitedPenalties.sql",
      import.meta.url,
    ),
    "utf8",
  );
  await db.exec(unlimited);
  await db.exec(unlimited);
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
  const tech = await login(a);
  const manage = async (cmd, p = {}) => {
    await db.exec("reset role; set role authenticated");
    try {
      return await run("select public.carry_admin($1,$2) as value", [cmd, p]);
    } finally {
      await db.exec("reset role; set role anon");
    }
  };
  const join = (device_id = uuid(), status = 200, t = a) =>
    call(
      "/coffin/login",
      { team_id: t.team_id, pin: t.pin, device_id },
      null,
      status,
    );
  const act = (seat, cmd, data = {}, status = 200) =>
    call(
      "/coffin/" + cmd,
      { session_id: seat.session_id, ...data },
      seat.token,
      status,
    );
  const device = uuid(),
    old = await join(device),
    back = await join(),
    front = await join(device);
  assert.equal(front.role, "front");
  assert.equal(back.role, "back");
  assert.equal(back.session_id, front.session_id);
  assert.equal((await join(uuid(), 409)).error, "team_full");
  await act(old, "state", {}, 401);
  const game = await call("/session-start", { request_id: uuid() }, tech);
  const report = (path, module_number) =>
    call(
      path,
      { session_id: game.session_id, event_id: uuid(), module_number },
      tech,
    );
  for (let i = 1; i <= 15; i++) {
    const state = await report("/wrong-attempt", 1);
    assert.equal(state.penalty_count, i);
    assert.equal(state.status, "playing");
    assert.equal(state.penalty_limit, null);
  }
  for (let n = 1; n <= 5; n++) {
    const result = await report("/module-complete", n);
    if (n === 5) assert.equal(result.status, "completed");
  }
  assert.equal((await act(front, "start")).status, "waiting");
  await manage("settings", {
    duration: 1200,
    max_falls: 2,
    checkpoints: 3,
    title: "Test",
    round_no: 1,
  });
  await manage("start");
  assert.equal((await act(back, "heartbeat")).status, "playing");
  const ev = { event_id: uuid() };
  await act(back, "penalty", ev, 403);
  await act(front, "penalty", ev);
  assert.equal((await act(front, "penalty", ev)).falls, 1);
  await act(front, "checkpoint", { event_id: uuid(), checkpoint: 2 }, 400);
  await act(front, "checkpoint", { event_id: uuid(), checkpoint: 1 });
  assert.equal(
    (await act(front, "finish", { event_id: uuid() })).status,
    "playing",
  );
  assert.equal(
    (await act(back, "finish", { event_id: uuid() })).status,
    "completed",
  );
  const other = await join(uuid(), 200, b);
  assert.equal(other.status, "waiting");
  assert.equal(
    (await join(uuid(), 200, b)).deadline,
    (await act(front, "state")).deadline,
  );
  for (let i = 1; i <= 15; i++) {
    const state = await act(other, "penalty", { event_id: uuid() });
    assert.equal(state.status, "playing");
    assert.equal(state.falls, i);
    assert.equal(state.cap, null);
  }
  await manage("reset", { id: front.team, session_id: front.session_id });
  await act(front, "heartbeat", {}, 401);
  assert.equal((await manage("read")).runs.length, 2);
  await manage("end");
  console.log("Unlimited penalties passed in both games");
} finally {
  app.close();
  await db.close();
}
