import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { createApi, config, makeRpc } from "../server.js";

const token = "a".repeat(64);
const sid = randomUUID(),
  evt = randomUUID(),
  req = randomUUID();
const project = { url: "https://example.supabase.co", key: "test-only" };
const gameOrigin = "https://game.example.org";

async function setup(t, fn = async () => ({ error: "invalid_token" })) {
  const seen = [];
  const app = createApi({
    origins: new Set([gameOrigin]),
    rpc: async (name, payload) => {
      seen.push([name, payload]);
      return fn(name, payload);
    },
  });
  app.listen(0, "127.0.0.1");
  await once(app, "listening");
  t.after(() => app.close());
  const get = (path, init = {}) =>
    fetch("http://127.0.0.1:" + app.address().port + path, init);
  const post = (path, payload, auth = token) =>
    get(path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(auth ? { Authorization: "Bearer " + auth } : {}),
      },
      body: JSON.stringify(payload),
    });
  return { seen, post, get };
}
test("configuration rejects wrong project origins and non-publishable keys", () => {
  const env = {
    SUPABASE_URL: project.url,
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_" + "x".repeat(32),
    WEBGL_ORIGINS: gameOrigin + "/",
  };
  assert.ok(config(env).origins.has(gameOrigin));
  assert.throws(() =>
    config({ ...env, SUPABASE_URL: "https://example.invalid" }),
  );
  assert.throws(() =>
    config({ ...env, SUPABASE_PUBLISHABLE_KEY: "wrong-key" }),
  );
  assert.throws(() => config({ ...env, WEBGL_ORIGINS: "*" }));
});
test("health check does not touch the database and readiness does not start a session", async (t) => {
  const { get, seen } = await setup(t);
  assert.equal((await get("/health")).status, 200);
  assert.equal(seen.length, 0);
  for (let i = 0; i < 2; i++)
    assert.deepEqual(await (await get("/ready")).json(), {
      ok: true,
      supabase: "reachable",
    });
  assert.deepEqual(seen, [
    ["qmaze_play", { p_token: null, action: "state", payload: {} }],
  ]);
});
test("login preserves zeroes and handles incorrect credentials", async (t) => {
  const { post, seen } = await setup(t, async (_, p) =>
    p.p_pin === "00000001" ? { token } : { error: "invalid_credentials" },
  );
  const r = await post(
    "/participant-login",
    { team_id: " qm-01 ", pin: "00000001" },
    null,
  );
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.deepEqual(seen[0], [
    "qmaze_login",
    { p_team_id: "QM-01", p_pin: "00000001" },
  ]);
  assert.equal((await r.json()).token, token);
  assert.equal(
    (
      await post(
        "/participant-login",
        { team_id: "QM-01", pin: "00000002" },
        null,
      )
    ).status,
    401,
  );
  assert.equal(
    (await post("/participant-login", { team_id: "QM-01", pin: 1 }, null))
      .status,
    400,
  );
});
test("start, complete, wrong, heartbeat, state and abort use the right Supabase actions", async (t) => {
  const { post, seen, get } = await setup(t, async () => ({
    session_id: sid,
    result: "ok",
  }));
  const session = { session_id: sid },
    event = { ...session, event_id: evt },
    mod = { ...event, module_number: 4 };
  for (const [path, action, payload] of [
    ["/session-start", "start", { request_id: req }],
    ["/module-complete", "complete", mod],
    ["/wrong-attempt", "wrong", mod],
    ["/heartbeat", "heartbeat", session],
    ["/session-state", "state", session],
    ["/session-abort", "abort", event],
  ]) {
    const r = await post(path, payload);
    assert.equal(r.status, 200);
    assert.deepEqual(seen.at(-1), [
      "qmaze_play",
      { p_token: token, action, payload },
    ]);
  }
  const r = await get("/session-state?session_id=" + sid, {
    headers: { Authorization: "Bearer " + token },
  });
  assert.equal(r.status, 200);
  assert.equal(seen.at(-1)[1].action, "state");
});
test("invalid IDs, scores, oversized data and unauthenticated events never reach Supabase", async (t) => {
  const { post, get, seen } = await setup(t);
  const event = { session_id: sid, event_id: evt, module_number: 1 };
  assert.equal((await post("/module-complete", event, null)).status, 401);
  for (const bad of [
    { module_number: 6 },
    { module_number: "3" },
    { total_score: 500 },
    { event_id: null },
    { session_id: "abc" },
  ]) {
    assert.equal(
      (await post("/module-complete", { ...event, ...bad })).status,
      400,
    );
  }
  assert.equal(
    (await post("/session-abort", { junk: "x".repeat(5000) })).status,
    413,
  );
  assert.equal((await get("/session-state?token=bad")).status, 400);
  assert.equal((await get("/participant-login")).status, 405);
  assert.equal((await post("/qmaze_admin", {})).status, 404);
  assert.equal(seen.length, 0);
});
test("origin policy handles WebGL and native clients", async (t) => {
  const { get } = await setup(t);
  const route = "/session-start";
  const preflight = (origin) =>
    get(route, { method: "OPTIONS", headers: { Origin: origin } });
  assert.equal((await preflight("https://other.invalid")).status, 403);
  const r = await preflight(gameOrigin);
  assert.equal(r.status, 204);
  assert.equal(r.headers.get("access-control-allow-origin"), gameOrigin);
  assert.match(r.headers.get("access-control-allow-headers"), /Authorization/);
});
test("login throttling and closed rounds use explicit status codes", async (t) => {
  const { post } = await setup(t, async (fn) => ({
    error: fn === "qmaze_login" ? "login_limited" : "game_closed",
  }));
  const login = await post("/participant-login", {
    team_id: "T1",
    pin: "00000001",
  });
  assert.equal(login.status, 429);
  assert.equal(login.headers.get("retry-after"), "60");
  assert.equal((await post("/session-start", { request_id: req })).status, 409);
});
test("only fixed RPCs are reachable, upstream error bodies are private", async () => {
  const rpc = makeRpc(project, async (url, opts) => {
    assert.equal(opts.headers.apikey, project.key);
    assert.equal(url, project.url + "/rest/v1/rpc/qmaze_play");
    assert.equal(opts.redirect, "error");
    return new Response("internal diagnostics", { status: 500 });
  });
  await assert.rejects(rpc("qmaze_admin", {}), /server_error/);
  await assert.rejects(rpc("qmaze_play", {}), /upstream_unavailable/);
});
