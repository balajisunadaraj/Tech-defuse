import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

const routes = new Map([
  ["/participant-login", ["login", "team_id", "pin"]],
  ["/session-start", ["start", "request_id"]],
  ["/session-state", ["state", "session_id"]],
  ["/heartbeat", ["heartbeat", "session_id"]],
  ["/module-complete", ["complete", "session_id", "event_id", "module_number"]],
  ["/wrong-attempt", ["wrong", "session_id", "event_id", "module_number"]],
  ["/session-abort", ["abort", "session_id", "event_id"]],
]);
routes.set("/coffin/login", ["login", "team_id", "pin", "device_id"]);
for (const cmd of ["join", "status", "start", "heartbeat", "state"])
  routes.set("/coffin/" + cmd, [cmd, "session_id"]);
for (const cmd of ["checkpoint", "finish", "abort", "penalty"])
  routes.set("/coffin/" + cmd, [
    cmd,
    "session_id",
    "event_id",
    ...(cmd === "checkpoint" ? ["checkpoint"] : []),
  ]);
const codes = new Map(
  Object.entries({
    team_full: 409,
    front_only: 403,
    invalid_checkpoint: 400,
    invalid_credentials: 401,
    invalid_token: 401,
    disabled: 403,
    login_limited: 429,
    game_closed: 409,
    unknown_session: 404,
    archived: 409,
    event_conflict: 409,
    invalid_action: 400,
    bad_request: 400,
    missing_request_id: 400,
    missing_event_id: 400,
    invalid_module: 400,
  }),
);
const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const maxBytes = 4096;

class ApiError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
  }
}

export function config(env) {
  const url = env.SUPABASE_URL?.trim().replace(/\/$/, "");
  const key = env.SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url || ""))
    throw Error("Set SUPABASE_URL to your Supabase HTTPS project origin.");
  if (!/^sb_publishable_[a-zA-Z0-9_-]{16,}$/.test(key || ""))
    throw Error("Set SUPABASE_PUBLISHABLE_KEY to the project publishable key.");
  const origins = new Set();
  for (const value of (env.WEBGL_ORIGINS || "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean)) {
    const u = new URL(value);
    if (
      (u.protocol !== "https:" &&
        !(
          u.protocol === "http:" &&
          ["localhost", "127.0.0.1"].includes(u.hostname)
        )) ||
      u.username ||
      u.password ||
      u.pathname !== "/" ||
      u.search ||
      u.hash
    )
      throw Error(
        "WEBGL_ORIGINS must contain only HTTPS origins or local development origins.",
      );
    origins.add(u.origin);
  }
  return { url, key, origins };
}

// The server can only call fixed game RPCs. No administrator keys or cookies.
export function makeRpc({ url, key }, send = fetch) {
  return async (fn, params) => {
    if (!["qmaze_login", "qmaze_play", "carry_api"].includes(fn))
      throw new ApiError(500, "server_error");
    try {
      const resp = await send(url + "/rest/v1/rpc/" + fn, {
        method: "POST",
        headers: {
          apikey: key,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(params),
        signal: AbortSignal.timeout(10000),
        redirect: "error",
      });
      if (!resp.ok) {
        await resp.body?.cancel();
        if (resp.status === 429) throw new ApiError(429, "upstream_busy");
        if ([401, 403, 404].includes(resp.status))
          throw new ApiError(502, "check_supabase_config");
        throw new ApiError(502, "upstream_unavailable");
      }
      const data = await resp.json();
      if (!data || Array.isArray(data) || typeof data !== "object")
        throw new ApiError(502, "invalid_upstream_response");
      return data;
    } catch (e) {
      if (e instanceof ApiError) throw e;
      if (e.name === "TimeoutError")
        throw new ApiError(504, "upstream_timeout");
      throw new ApiError(502, "upstream_unavailable");
    }
  };
}

async function readBody(req) {
  if (
    req.headers["content-type"]?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  )
    throw new ApiError(415, "json_required");
  if (Number(req.headers["content-length"]) > maxBytes)
    throw new ApiError(413, "body_too_large");
  let length = 0;
  const parts = [];
  for await (const part of req) {
    length += part.length;
    if (length > maxBytes) throw new ApiError(413, "body_too_large");
    parts.push(part);
  }
  try {
    const obj = JSON.parse(Buffer.concat(parts).toString("utf8"));
    if (obj && typeof obj === "object" && !Array.isArray(obj)) return obj;
  } catch {}
  throw new ApiError(400, "invalid_json");
}

function gameplayPayload(obj, fields) {
  const payload = {};
  for (const field of fields) {
    const v = obj[field];
    if (field === "checkpoint") {
      if (!Number.isInteger(v) || v < 1 || v > 10000)
        throw new ApiError(400, "invalid_checkpoint");
    } else if (field === "module_number") {
      if (!Number.isInteger(v) || v < 1 || v > 5)
        throw new ApiError(400, "invalid_module");
    } else if (typeof v !== "string" || !uuid.test(v)) {
      throw new ApiError(400, "invalid_" + field);
    }
    payload[field] = v;
  }
  return payload;
}

export function createApi({ rpc, origins = new Set() }) {
  // Cache the connectivity probe. A null token returns before any team lookup or write.
  let probe,
    nextCheck = 0;
  async function ready() {
    if (!probe || Date.now() >= nextCheck) {
      nextCheck = Date.now() + 15000;
      probe = rpc("qmaze_play", { p_token: null, action: "state", payload: {} })
        .then((data) => data.error === "invalid_token")
        .catch(() => false);
    }
    return probe;
  }
  return createServer(
    { requestTimeout: 15000, headersTimeout: 10000, keepAliveTimeout: 5000 },
    async (req, res) => {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Referrer-Policy", "no-referrer");
      res.setHeader("Vary", "Origin");
      function reply(status, data) {
        if (res.destroyed || res.writableEnded) return;
        if (status === 429) res.setHeader("Retry-After", "60");
        res.statusCode = status;
        res.end(
          req.method === "HEAD" || status === 204 ? "" : JSON.stringify(data),
        );
      }

      try {
        const target = req.url || "/";
        if (!target.startsWith("/") || target.startsWith("//"))
          throw new ApiError(400, "invalid_url");
        const { pathname, searchParams } = new URL(target, "http://localhost");
        const health = ["/", "/health", "/ready", "/coffin/ready"].includes(
          pathname,
        );
        const route = routes.get(pathname);
        if (!route && !health) throw new ApiError(404, "not_found");
        const methods = health
          ? ["GET", "HEAD"]
          : pathname === "/session-state"
            ? ["GET", "POST"]
            : ["POST"];
        const origin = req.headers.origin;
        if (origin) {
          if (!origins.has(origin)) throw new ApiError(403, "origin_denied");
          res.setHeader("Access-Control-Allow-Origin", origin);
        }
        if (req.method === "OPTIONS") {
          res.setHeader("Access-Control-Allow-Methods", methods.join(", "));
          res.setHeader(
            "Access-Control-Allow-Headers",
            "Content-Type, Authorization",
          );
          res.setHeader("Access-Control-Max-Age", "600");
          return reply(204);
        }
        if (!methods.includes(req.method)) {
          res.setHeader("Allow", [...methods, "OPTIONS"].join(", "));
          throw new ApiError(405, "method_not_allowed");
        }
        const stateQuery =
          pathname === "/session-state" && req.method === "GET";
        if (
          searchParams.size &&
          (!stateQuery ||
            searchParams.size !== 1 ||
            !searchParams.has("session_id"))
        )
          throw new ApiError(400, "unexpected_query");
        if (health) {
          if (pathname === "/coffin/ready") {
            const ok = await rpc("carry_api", {
              cmd: "ready",
              p: {},
              bearer: null,
            })
              .then((x) => x.ok === true)
              .catch(() => false);
            return reply(ok ? 200 : 503, {
              ok,
              round1: ok ? "ready" : "check_migration_or_database",
            });
          }
          if (pathname === "/ready") {
            const ok = await ready();
            return reply(ok ? 200 : 503, {
              ok,
              supabase: ok ? "reachable" : "unavailable",
            });
          }
          return reply(200, {
            ok: true,
            service: "QMAZE Tech Defuse API",
            readiness: "/ready",
          });
        }
        const [action, ...fields] = route;
        let token;
        if (action !== "login") {
          token = /^Bearer ([0-9a-f]{64})$/i.exec(
            req.headers.authorization || "",
          )?.[1];
          if (!token) throw new ApiError(401, "invalid_token");
        }
        const obj = stateQuery
          ? Object.fromEntries(searchParams)
          : await readBody(req);
        if (Object.keys(obj).some((k) => !fields.includes(k)))
          throw new ApiError(400, "unexpected_field");
        let result;
        const carry = pathname.startsWith("/coffin/");
        if (action === "login") {
          const team =
            typeof obj.team_id === "string"
              ? obj.team_id.trim().toUpperCase()
              : "";
          if (
            !/^[A-Z0-9_-]{2,24}$/.test(team) ||
            typeof obj.pin !== "string" ||
            !/^\d{8}$/.test(obj.pin)
          )
            throw new ApiError(400, "invalid_login_format");
          result = carry
            ? await rpc("carry_api", {
                cmd: action,
                p: {
                  team_id: team,
                  pin: obj.pin,
                  ...gameplayPayload(obj, ["device_id"]),
                },
                bearer: null,
              })
            : await rpc("qmaze_login", {
                p_team_id: team,
                p_pin: obj.pin,
              });
        } else {
          result = carry
            ? await rpc("carry_api", {
                cmd: action,
                p: gameplayPayload(obj, fields),
                bearer: token,
              })
            : await rpc("qmaze_play", {
                p_token: token,
                action,
                payload: gameplayPayload(obj, fields),
              });
        }
        if (result.error) {
          if (!codes.has(result.error))
            throw new ApiError(502, "invalid_upstream_response");
          throw new ApiError(codes.get(result.error), result.error);
        }
        if (
          action === "login"
            ? !/^[a-f0-9]{64}$/.test(result.token || "")
            : !uuid.test(result.session_id || "")
        )
          throw new ApiError(502, "invalid_upstream_response");
        return reply(200, result);
      } catch (e) {
        if (e instanceof ApiError) return reply(e.status, { error: e.message });
        return reply(500, { error: "server_error" });
      }
    },
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const opts = config(process.env);
  const port = Number(process.env.PORT || 10000);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error("Invalid PORT");
  const server = createApi({ rpc: makeRpc(opts), origins: opts.origins });
  server.listen(port, "0.0.0.0", () =>
    console.log("QMAZE API listening on port " + port),
  );
  for (const sig of ["SIGINT", "SIGTERM"])
    process.once(sig, () => server.close());
}
