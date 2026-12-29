import { useState, useEffect, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import { useApp, Team, State, Status } from "../components/UI";
import { client } from "../services/live";
import { formatTime, stamp, clock } from "../utils/game";
import { Play, Square, Download, Printer, Flag } from "lucide-react";
import "../styles/carry.css";

const ms = Date.parse;
const time = (n) => formatTime(Math.max(0, Math.ceil(n / 1000)));
const elapsed = (r, now) =>
  r?.started
    ? (r.finished ? ms(r.finished) : Math.min(ms(r.deadline), now)) -
      ms(r.started)
    : null;
const duration = (n) =>
  n == null
    ? "—"
    : formatTime(Math.max(0, n) / 1000) +
      "." +
      String(Math.max(0, n) % 1000).padStart(3, "0");
const progress = (r) =>
  r.status === "completed"
    ? 100
    : r.total
      ? Math.min(99, Math.floor((100 * r.checkpoint) / r.total))
      : 0;
function demoData(teams, now) {
  const iso = (s) => new Date(now - s * 1000).toISOString();
  const config = {
    title: "Don't Drop the Body",
    phase: "live",
    round_no: 1,
    duration: 1200,
    max_falls: 10,
    checkpoints: 6,
    started: iso(470),
    deadline: iso(-730),
  };
  return {
    config,
    now: iso(0),
    events: [],
    runs: teams
      .slice(0, 6)
      .map((t, i) => ({
        team: t.id,
        session_id: t.id,
        current_run: true,
        created: iso(500),
        status: i < 2 ? "completed" : i === 5 ? "waiting" : "playing",
        started: i === 5 ? null : config.started,
        deadline: config.deadline,
        finished: i < 2 ? iso(90 - i * 60) : null,
        front_seen: iso(0),
        back_seen: i === 5 ? null : iso(i === 4 ? 75 : 2),
        front_done: i < 2,
        back_done: i < 2,
        checkpoint: i === 5 ? 0 : Math.min(6, 7 - i),
        total: 6,
        falls: i % 3,
        cap: 10,
      })),
  };
}
function csv(list) {
  const cell = (v) =>
    '"' +
    String(v ?? "")
      .replace(/^[\s]*[=+@-]/, (m) => "'" + m)
      .replaceAll('"', '""') +
    '"';
  const body = [
    [
      "Rank",
      "Team ID",
      "Team",
      "Status",
      "Started IST",
      "Finished IST",
      "Time",
      "Falls",
      "Checkpoint",
      "Total",
      "Front crossed",
      "Back crossed",
    ],
    ...list.map(({ rank, t, r, spent }) => [
      rank,
      t.team_id,
      t.team_name,
      r.status,
      stamp(r.started),
      stamp(r.finished),
      duration(spent),
      r.falls,
      r.checkpoint,
      r.total,
      !!r.front_done,
      !!r.back_done,
    ]),
  ]
    .map((row) => row.map(cell).join(","))
    .join("\r\n");
  const a = document.createElement("a");
  a.download = "round-1.csv";
  a.href = URL.createObjectURL(
    new Blob(["\uFEFF" + body], { type: "text/csv;charset=utf-8" }),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function Carry() {
  const { teams, demo, now, action, notify, sync } = useApp();
  const { pathname: path } = useLocation();
  const [data, set] = useState(() => (demo ? demoData(teams, now) : null)),
    [error, fail] = useState(""),
    [busy, lock] = useState(false),
    [query, search] = useState("");
  const pending = useRef(false);
  async function load(cmd = "read", p = {}) {
    if (pending.current || demo) return;
    pending.current = true;
    if (cmd !== "read") lock(true);
    try {
      const res = await client.rpc("carry_admin", { cmd, p });
      if (res.error) throw res.error;
      set(res.data);
      fail("");
      if (cmd !== "read") notify("Round 1 updated");
    } catch (e) {
      fail(
        e.code === "PGRST202"
          ? "Run Round1.sql in Supabase SQL Editor to activate this game."
          : e.message || "Unable to refresh Round 1",
      );
    } finally {
      pending.current = false;
      lock(false);
    }
  }
  useEffect(() => {
    if (demo) return;
    load();
    const timer = setInterval(() => load(), 4000);
    return () => clearInterval(timer);
  }, [sync, demo]);
  useEffect(() => search(""), [path]);
  const warning = error && (
    <div className="notice error" role="alert">
      {error}
      <button onClick={() => load()}>Retry</button>
    </div>
  );
  if (!data) return warning || <State>Loading Round 1…</State>;
  const c = data.config,
    live = c.phase === "live",
    detail = path.split("/")[2],
    board = path === "/leaderboard",
    results = path === "/results",
    settings = path === "/settings",
    overview = path === "/";
  const online = (r, k) => now - ms(r[k + "_seen"]) < 30000;
  const current = new Map(
    data.runs.filter((r) => r.current_run).map((r) => [r.team, r]),
  );
  const all = teams.map((t) => {
    const r = current.get(t.id) || {
      status: "not_started",
      falls: 0,
      checkpoint: 0,
    };
    return {
      t,
      r,
      spent: elapsed(r, now),
      ready: r.status === "waiting" && online(r, "front") && online(r, "back"),
    };
  });
  const ranked = all
    .filter((x) => x.r.status === "completed")
    .sort((a, b) => a.spent - b.spent || a.r.falls - b.r.falls);
  ranked.forEach((x, i) => {
    const last = ranked[i - 1];
    x.rank =
      last && x.spent === last.spent && x.r.falls === last.r.falls
        ? last.rank
        : i + 1;
  });
  const who = all.find((x) => x.t.id === detail);
  const list = (
    board ? ranked : results ? [...ranked, ...all.filter((x) => !x.rank)] : all
  ).filter(({ t, r }) =>
    detail
      ? t.id === detail
      : (t.team_name + " " + t.team_id + " " + r.status.replaceAll("_", " "))
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
  );
  const count = (fn) => all.filter(fn).length;
  const disabled = busy || demo;
  function send(cmd, p, question) {
    if (!pending.current && window.confirm(question)) load(cmd, p);
    else if (pending.current) notify("Refreshing. Try again in a moment.");
  }
  function seat(r, k) {
    return r[k + "_done"] ? (
      <strong className="crossed">✓ Crossed</strong>
    ) : (
      <span
        title={stamp(r[k + "_seen"])}
        className={online(r, k) ? "crossed" : "away"}
      >
        {online(r, k) ? "● Online" : r[k + "_seen"] ? "Offline" : "Awaiting"}
      </span>
    );
  }
  return (
    <div className="carry stack">
      {warning}
      <section className="raceHero">
        <div>
          <div className="eyebrow">
            ROUND {String(c.round_no).padStart(2, "0")} ·{" "}
            {c.phase.toUpperCase()}
          </div>
          <h1>{c.title}</h1>
          <p>
            Two players per team · {c.max_falls} fall limit ·{" "}
            {c.checkpoints ? c.checkpoints + " checkpoints" : "Checkpoints off"}
          </p>
        </div>
        <div className="raceClock">
          <small>{live ? "Time left" : "Round duration"}</small>
          <b>{live ? time(ms(c.deadline) - now) : formatTime(c.duration)}</b>
        </div>
        {(overview || path === "/live") && (
          <button
            className={live ? "" : "primary"}
            disabled={disabled || !!error}
            onClick={() =>
              send(
                live ? "end" : "start",
                {},
                live
                  ? "End Round 1 and stop all playing teams?"
                  : "Start the common clock for Round 1? Late teams will get only the remaining time. Finished teams need a reset to replay.",
              )
            }
          >
            {live ? <Square /> : <Play />}
            {live ? "End round" : "Start round"}
          </button>
        )}
      </section>
      {demo && <p>Sample round · Controls are disabled in demo mode.</p>}
      {settings ? (
        <form
          className="panel raceBox"
          key={JSON.stringify(c)}
          onSubmit={(e) => {
            e.preventDefault();
            const p = Object.fromEntries(new FormData(e.currentTarget));
            p.duration *= 60;
            send("settings", p, "Save these Round 1 settings?");
          }}
        >
          <h2>Round settings</h2>
          <p>
            Settings apply to the next start. Zero checkpoints disables
            checkpoint tracking.
          </p>
          <fieldset disabled={disabled || live} className="raceFields">
            {["title", "round_no", "duration", "max_falls", "checkpoints"].map(
              (key, i) => (
                <label key={key}>
                  {
                    [
                      "Game title",
                      "Round number",
                      "Duration (minutes)",
                      "Maximum falls",
                      "Total checkpoints",
                    ][i]
                  }
                  <input
                    name={key}
                    type={i ? "number" : "text"}
                    min={i === 4 ? 0 : 1}
                    max={[60, 99, 180, 100, 10000][i]}
                    maxLength={60}
                    required
                    defaultValue={i === 2 ? c.duration / 60 : c[key]}
                  />
                </label>
              ),
            )}
            <button className="primary">Save settings</button>
          </fieldset>
          {live && <p>End this round before changing its settings.</p>}
        </form>
      ) : (
        <>
          {(overview || path === "/live") && (
            <div className="raceStats">
              {[
                ["Registered", teams.length],
                ["Both ready", count((x) => x.ready)],
                ["Playing", count((x) => x.r.status === "playing")],
                ["Finished", ranked.length],
              ].map(([title, n]) => (
                <div className="panel" key={title}>
                  {title}
                  <b>{n}</b>
                </div>
              ))}
            </div>
          )}
          {who && (
            <section className="panel raceBox">
              <h2>
                {who.t.team_name !== who.t.team_id && who.t.team_name + " · "}
                {who.t.team_id}
              </h2>
              <p>
                {who.t.participant_one} &amp; {who.t.participant_two} ·{" "}
                {who.t.college_name}
              </p>
              <div className="raceTools">
                <button onClick={() => action("edit", who.t)}>Edit team</button>
                <button onClick={() => action("pin", who.t)}>Change PIN</button>
                <button
                  onClick={() =>
                    action(who.t.is_active ? "disable" : "enable", who.t)
                  }
                >
                  {who.t.is_active ? "Disable" : "Enable"} team
                </button>
                <button
                  disabled={disabled || !who.r.session_id}
                  onClick={() =>
                    send(
                      "reset",
                      { id: who.t.id, session_id: who.r.session_id },
                      "Archive this Round 1 attempt and disconnect both phones? The round clock will keep running.",
                    )
                  }
                >
                  Reset Round 1 attempt
                </button>
              </div>
              <p>Team details, access and PIN are shared across both games.</p>
            </section>
          )}
          <section className="panel">
            <div className="raceTools racePad">
              <h2>
                {board
                  ? "Fastest finishes"
                  : results
                    ? "Round results"
                    : detail
                      ? "Current attempt"
                      : path === "/participants"
                        ? "Registered teams"
                        : "Team monitor"}
              </h2>
              {!detail && (
                <input
                  aria-label="Find a team"
                  placeholder="Team, ID or status"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
              )}
              {(results || board) && (
                <>
                  <button onClick={() => csv(list)}>
                    <Download />
                    CSV
                  </button>
                  <button onClick={() => window.print()}>
                    <Printer />
                    Print
                  </button>
                </>
              )}
            </div>
            {list.length ? (
              <div style={{ overflowX: "auto" }}>
                <table>
                  <thead>
                    <tr>
                      {[
                        "Rank",
                        "Team",
                        "Status",
                        "Front",
                        "Back",
                        "Progress",
                        "Falls",
                        "Time",
                      ].map((x) => (
                        <th key={x}>{x}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {list.map(({ t, r, rank, spent, ready }) => (
                      <tr key={t.id}>
                        <td>{rank ? "#" + rank : "—"}</td>
                        <td>
                          <Team t={t} />
                          {!t.is_active && <p>Disabled</p>}
                        </td>
                        <td>
                          <Status
                            value={
                              ready
                                ? "Ready"
                                : r.status === "waiting"
                                  ? "Waiting"
                                  : r.status
                            }
                          />
                        </td>
                        <td>{seat(r, "front")}</td>
                        <td>{seat(r, "back")}</td>
                        <td>
                          {r.total || r.status === "completed" ? (
                            <>
                              {progress(r)}%{" "}
                              {r.total > 0 && (
                                <small>
                                  {" "}
                                  · {r.checkpoint}/{r.total}
                                </small>
                              )}
                              <progress value={progress(r)} max="100" />
                            </>
                          ) : (
                            <>
                              {Number(!!r.front_done) + Number(!!r.back_done)}/2
                              crossed
                            </>
                          )}
                        </td>
                        <td>
                          {r.falls} / {r.started ? r.cap : c.max_falls}
                        </td>
                        <td className="mono">{duration(spent)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <State>
                {board ? "No team has finished yet." : "No matching teams."}
              </State>
            )}
            <p className="racePad">
              {board || results
                ? "Fastest time wins. Fewer falls break time ties. Identical results share rank."
                : "Select a team for activity and previous attempts."}{" "}
              · Updated {clock(data.now)} IST
            </p>
          </section>
          {who && (
            <section className="panel raceBox">
              <h2>Attempt history</h2>
              {data.runs
                .filter((r) => r.team === detail)
                .map((r) => (
                  <div className="attempt" key={r.session_id}>
                    <b>
                      {r.current_run ? "Current" : "Archived"} ·{" "}
                      {r.status.replaceAll("_", " ")} ·{" "}
                      {duration(elapsed(r, now))} · {r.falls} falls
                    </b>
                    <p>
                      Joined {stamp(r.created)} · Start {stamp(r.started)} · End{" "}
                      {stamp(r.finished)}
                    </p>
                  </div>
                ))}
            </section>
          )}
          {(who || overview || path === "/live") && (
            <section className="panel raceBox">
              <h2>
                <Flag size={16} /> Recent activity
              </h2>
              {data.events.length === 0 && (
                <p>
                  Player connections, falls, checkpoints and finishes appear
                  here.
                </p>
              )}
              {data.events
                .filter(
                  (e) =>
                    !detail ||
                    data.runs.some(
                      (r) => r.team === detail && r.session_id === e.run,
                    ),
                )
                .slice(0, detail ? 50 : 12)
                .map((e, i) => {
                  const id = data.runs.find(
                    (r) => r.session_id === e.run,
                  )?.team;
                  return (
                    <p key={i}>
                      {stamp(e.at_time)} ·{" "}
                      <Link to={"/participants/" + id}>
                        {teams.find((t) => t.id === id)?.team_name}
                      </Link>{" "}
                      · {e.description}
                    </p>
                  );
                })}
            </section>
          )}
        </>
      )}
    </div>
  );
}
