import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Printer,
  Download,
  Pencil,
  RotateCcw,
  KeyRound,
  UserRoundCheck,
  UserRoundX,
  Eye,
  History,
  CheckCircle2,
  Clock,
  Wifi,
  WifiOff,
} from "lucide-react";
import {
  useApp,
  Panel,
  State,
  Toolbar,
  Selection,
  Team,
  Progress,
  Status,
  filterTeams,
  Activity,
  icons,
} from "../components/UI";
import {
  formatTime,
  elapsed,
  stamp,
  clock,
  names,
  online,
  rank,
  endStates,
  exportCSV,
} from "../utils/game";
const filters = [["all", "All statuses"], ...Object.entries(names)];
function Connection({ t }) {
  const { now, cfg } = useApp();
  if (t.status !== "playing") return "—";
  return online(t, now, cfg) ? (
    <span className="inline green">
      <Wifi size={16} />
      Online
    </span>
  ) : (
    <span className="inline red">
      <WifiOff size={16} />
      Disconnected
    </span>
  );
}
function View({ t }) {
  return (
    <Link
      className="secondary"
      to={"/participants/" + t.id}
      aria-label={"View " + t.team_name}
    >
      Details
    </Link>
  );
}
export function Teams({ live = false }) {
  const { teams, now, cfg, action } = useApp();
  const [query, setQuery] = useState(""),
    [status, setStatus] = useState("all"),
    [sort, setSort] = useState("team_id");
  let items = filterTeams(teams, query).filter(
    (t) =>
      status === "all" ||
      (live ? t.status === status : t.is_active === (status === "enabled")),
  );
  items.sort((a, b) =>
    sort === "time"
      ? elapsed(a.session, now) - elapsed(b.session, now)
      : typeof a[sort] === "number"
        ? b[sort] - a[sort]
        : a[sort].localeCompare(b[sort], undefined, { numeric: true }),
  );
  const keys = live
    ? [
        "Team",
        "Status",
        "Progress",
        "Modules",
        "Score",
        "Penalties",
        "Elapsed",
        "Remaining",
        "Start · IST",
        "Finish · IST",
        "Connection",
        "",
      ]
    : ["Team", "College", "Participants", "Access", "Status", "Actions"];
  return (
    <>
      {!live && !cfg.registration_enabled && (
        <div className="notice">
          Registration is closed. <Link to="/settings">Open settings</Link>
        </div>
      )}
      <Panel
        classes="tableCard"
        title={
          (live ? "Round progress" : "Registered teams") + " · " + items.length
        }
        extra={live ? <span className="quiet">Times in IST</span> : null}
      >
        <Toolbar
          {...{ query, setQuery, status, setStatus }}
          options={
            live
              ? filters
              : [
                  ["all", "All teams"],
                  ["enabled", "Enabled"],
                  ["disabled", "Disabled"],
                ]
          }
        >
          <Selection
            label="Sort by"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            options={[
              ["team_id", "Team ID"],
              ["team_name", "Team name"],
              ["score", "Highest score"],
              ["penalty", "Most penalties"],
              ["time", "Shortest time"],
            ]}
          />
        </Toolbar>
        <div className={live ? "scroll liveTable" : "scroll"}>
          <table>
            <thead>
              <tr>
                {keys.map((k) => (
                  <th key={k}>{k}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((t) => {
                const s = t.session;
                return (
                  <tr key={t.id}>
                    <td>
                      <Team t={t} />
                    </td>
                    {live ? (
                      <>
                        <td data-label="Status">
                          <Status value={t.status} />
                        </td>
                        <td data-label="Progress">
                          <Progress n={t.count} />
                        </td>
                        <td data-label="Modules">{t.count}/5</td>
                        <td data-label="Score" className="points">
                          {t.score}
                        </td>
                        <td data-label="Penalties">{t.penalty}</td>
                        <td data-label="Elapsed" className="mono">
                          {s ? formatTime(elapsed(s, now)) : "—"}
                        </td>
                        <td data-label="Remaining" className="mono">
                          {s
                            ? formatTime(s.duration_seconds - elapsed(s, now))
                            : "—"}
                        </td>
                        <td
                          data-label="Start · IST"
                          title={stamp(t.started_at)}
                        >
                          {clock(t.started_at)}
                        </td>
                        <td
                          data-label="Finish · IST"
                          title={stamp(t.finished_at)}
                        >
                          {clock(t.finished_at)}
                        </td>
                        <td data-label="Connection">
                          <Connection t={t} />
                        </td>
                        <td data-label="">
                          <View t={t} />
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="wrap">{t.college_name}</td>
                        <td className="wrap">
                          {t.participant_one}
                          <br />
                          {t.participant_two}
                        </td>
                        <td className={t.is_active ? "green" : "muted"}>
                          {t.is_active ? "Enabled" : "Disabled"}
                        </td>
                        <td>
                          <Status value={t.status} />
                        </td>
                        <td>
                          <div className="actions">
                            <button
                              onClick={() => action("edit", t)}
                              className="iconBtn"
                              aria-label={"Edit " + t.team_name}
                            >
                              <Pencil size={16} />
                            </button>
                            <View t={t} />
                          </div>
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!items.length && (
          <State>
            {teams.length
              ? "No teams match your filters."
              : "No teams registered."}
          </State>
        )}
      </Panel>
    </>
  );
}
export function Details() {
  const { id } = useParams(),
    { teams, now, data, action } = useApp();
  const t = teams.find((t) => t.id === id);
  const [previous, select] = useState("");
  if (!t)
    return (
      <State>
        Team unavailable<Link to="/participants">All participants</Link>
      </State>
    );
  const old = data.sessions
    .filter((s) => s.participant_id === id && !s.is_official)
    .sort((a, b) => b.attempt_number - a.attempt_number);
  const s = old.find((a) => a.id === previous) || t.session;
  const list = data.progress
    .filter((m) => m.session_id === s?.id)
    .sort((a, b) => a.module_number - b.module_number);
  return (
    <div className="stack">
      <Panel classes="teamInfo">
        <div>
          <div className="inline">
            {t.team_name !== t.team_id && (
              <span className="mono amber">{t.team_id}</span>
            )}
            <span className="quiet">
              {t.is_active ? "Enabled" : "Disabled"}
            </span>
          </div>
          <h2>{t.team_name}</h2>
          <p>{t.college_name}</p>
          <p>
            {t.participant_one} · {t.participant_two}
          </p>
        </div>
        <div className="actions">
          <button onClick={() => action("edit", t)}>
            <Pencil />
            Edit
          </button>
          <button onClick={() => action("pin", t)}>
            <KeyRound />
            Reset PIN
          </button>
          <button onClick={() => action(t.is_active ? "disable" : "enable", t)}>
            {t.is_active ? <UserRoundX /> : <UserRoundCheck />}
            {t.is_active ? "Disable" : "Enable"}
          </button>
          <button disabled={!t.session} onClick={() => action("reset", t)}>
            <RotateCcw />
            Reset attempt
          </button>
        </div>
      </Panel>
      {old.length > 0 && (
        <div className="inline">
          <History size={18} />
          Attempt history{" "}
          <Selection
            label="Select attempt"
            value={previous}
            onChange={(e) => select(e.target.value)}
            options={[
              ["", "Official attempt"],
              ...old.map((x) => [
                x.id,
                "Archived #" + x.attempt_number + " · " + names[x.status],
              ]),
            ]}
          />
        </div>
      )}
      {!s ? (
        <Panel>
          <State>No official attempt yet</State>
        </Panel>
      ) : (
        <>
          <Panel
            title={
              (s.is_official ? "Official" : "Archived") +
              " attempt #" +
              s.attempt_number
            }
            extra={<Status value={s.status} />}
          >
            <div className="readings">
              {[
                ["Progress", <Progress n={s.completed_modules} />],
                ["Score", s.total_score + " / 500"],
                ["Penalties", s.penalty_count + " / " + s.penalty_limit],
                ["Connection", s.is_official ? <Connection t={t} /> : "—"],
                ["Started", stamp(s.started_at)],
                ["Finished", stamp(s.finished_at)],
                ["Elapsed", formatTime(elapsed(s, now))],
                ["Remaining", formatTime(s.duration_seconds - elapsed(s, now))],
              ].map(([label, v]) => (
                <div key={label}>
                  <small>{label}</small>
                  <div>{v}</div>
                </div>
              ))}
            </div>
          </Panel>
          <Panel title="Module progress">
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      "Module",
                      "Status",
                      "Marks",
                      "Wrong attempts",
                      "Completed at",
                    ].map((k) => (
                      <th key={k}>{k}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {list.map((m) => {
                    const Icon = icons[m.module_number - 1];
                    return (
                      <tr key={m.module_number}>
                        <td>
                          <span className="inline">
                            <Icon size={17} />
                            {m.module_name}
                          </span>
                        </td>
                        <td>
                          {m.is_completed ? (
                            <Status value="completed" />
                          ) : (
                            "Pending"
                          )}
                        </td>
                        <td>{m.marks}</td>
                        <td>{m.wrong_attempts}</td>
                        <td>{stamp(m.completed_at)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>
          <Panel title="Activity timeline">
            <Activity session={s.id} />
          </Panel>
        </>
      )}
    </div>
  );
}
export function Records({ results = false }) {
  const { teams, cfg, now, demo } = useApp();
  const [query, setQuery] = useState(""),
    [status, setStatus] = useState("all"),
    [active, setActive] = useState(false);
  const list = rank(
    teams.filter((t) =>
      active ? t.status === "playing" : endStates.includes(t.status),
    ),
    now,
  );
  const items = filterTeams(list, query).filter(
    (t) => status === "all" || t.status === status,
  );
  const title = (demo ? "DEMO · " : "") + cfg.event_name + " · Tech Defuse";
  const keys = [
    "Rank",
    "Team",
    ...(results ? ["Members", "College"] : []),
    "Score",
    "Modules",
    "Penalties",
    "Elapsed",
    ...(results ? ["Start · IST", "Finish · IST"] : []),
    "Status",
  ];
  return (
    <div className="reports">
      <div className="printOnly">
        <h1>{title}</h1>
        <p>Official results · Generated {stamp(now)}</p>
      </div>
      {!results && (
        <div className="switch">
          <button
            className={!active ? "chosen" : ""}
            onClick={() => {
              setActive(false);
              setStatus("all");
            }}
          >
            Final standings
          </button>
          <button
            className={active ? "chosen" : ""}
            onClick={() => {
              setActive(true);
              setStatus("all");
            }}
          >
            Provisional
          </button>
        </div>
      )}
      <Panel
        classes="tableCard"
        title={active ? "Active attempts" : "Official results"}
        extra={
          results ? (
            <div className="actions">
              <button disabled={!items.length} onClick={() => window.print()}>
                <Printer />
                Print
              </button>
              <button
                className="primary"
                disabled={!items.length}
                onClick={() => exportCSV(items, title, now)}
              >
                <Download />
                Export CSV
              </button>
            </div>
          ) : null
        }
      >
        <Toolbar
          {...{ query, setQuery, status, setStatus }}
          options={
            active
              ? null
              : [["all", "All results"], ...endStates.map((k) => [k, names[k]])]
          }
        />
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {keys.map((k) => (
                  <th key={k}>{k}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((t) => (
                <tr key={t.id}>
                  <td>
                    <b className={"pos p" + t.rank}>{t.rank}</b>
                  </td>
                  <td>
                    <Team t={t} />
                  </td>
                  {results && (
                    <>
                      <td className="wrap">
                        {t.participant_one}
                        <br />
                        {t.participant_two}
                      </td>
                      <td className="wrap">{t.college_name}</td>
                    </>
                  )}
                  <td className="points">{t.score}</td>
                  <td>{t.count}/5</td>
                  <td>{t.penalty}</td>
                  <td className="mono">
                    {formatTime(elapsed(t.session, now))}
                  </td>
                  {results && (
                    <>
                      <td>{clock(t.started_at)}</td>
                      <td>{clock(t.finished_at)}</td>
                    </>
                  )}
                  <td>
                    <Status value={t.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!items.length && (
          <State>
            {list.length
              ? "No matching results."
              : active
                ? "No teams playing."
                : "No finished attempts yet."}
          </State>
        )}
      </Panel>
      <p className="quiet">
        Teams are ranked by score, then elapsed time, then fewer penalties.
        Equal results share a rank.
        {!active &&
          " All finished attempts are listed. Prize eligibility is decided by organizers."}
      </p>
    </div>
  );
}
