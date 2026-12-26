import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Users,
  Radio,
  CheckCircle2,
  CircleX,
  Clock3,
  Boxes,
  TriangleAlert,
  ShieldAlert,
  Trophy,
  Timer,
  Layers,
  Activity as Pulse,
  ChartNoAxesColumn,
} from "lucide-react";
import {
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  icons,
  Panel,
  Activity,
  Team,
  State,
  Selection,
  useApp,
} from "../components/UI";
import { ConsoleArt } from "../components/Console";
import { modules, elapsed, formatTime, rank, endStates } from "../utils/game";
function Banner() {
  const { cfg } = useApp();
  const active = cfg.phase === "live";
  return (
    <div className="banner">
      <div className="gridPaper" />
      <div className="wires" />
      <div className="bannerCopy">
        <div className="round">
          <span className="stripes" /> ROUND 03 <i />{" "}
          <span className={active ? "on" : ""}>
            <span className="dot" />
            {active
              ? "Round live"
              : cfg.phase === "ended"
                ? "Round ended"
                : "Ready"}
          </span>
        </div>
        <div className="title">
          TECH <em>DEFUSE</em>
        </div>
        <div className="specs">
          <span>
            <Clock3 />
            {cfg.game_duration_seconds / 60} min
          </span>
          <i />
          <span>
            <Layers />5 modules
          </span>
          <i />
          <span>
            <ShieldAlert />
            {cfg.maximum_penalties} penalties
          </span>
        </div>
      </div>
      <ConsoleArt minutes={Math.floor(cfg.game_duration_seconds / 60)} />
      <div className="edge" />
    </div>
  );
}
function Spark({ series, tone }) {
  const max = Math.max(...series, 1);
  const points = series.map((n, i) => [
    (i * 105) / (series.length - 1),
    37 - (n / max) * 31,
  ]);
  const line = "M" + points.map((p) => p.join(" ")).join(" L");
  return (
    <svg className="spark" viewBox="0 0 106 44" aria-hidden="true">
      <defs>
        <linearGradient id={tone} x1="0" x2="0" y1="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".32" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={line + " V44H0Z"} fill={"url(#" + tone + ")"} />
      <path
        d={line}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
function Totals() {
  const { teams, now } = useApp();
  const a = teams
    .filter((t) => t.started_at)
    .map((t) => Date.parse(t.started_at));
  const from = Math.min(now - 600000, ...a) - 30000;
  const until = Math.min(from, ...teams.map((t) => Date.parse(t.created_at)));
  const vals = [
    [
      "Registered teams",
      Users,
      "amber",
      (t) => Date.parse(t.created_at),
      until,
    ],
    ["Playing now", Radio, "blue", (t) => Date.parse(t.started_at), from],
    [
      "Completed",
      CheckCircle2,
      "green",
      (t) => (t.status === "completed" ? Date.parse(t.finished_at) : NaN),
      from,
    ],
    [
      "Failed",
      CircleX,
      "red",
      (t) =>
        endStates.slice(1).includes(t.status) ? Date.parse(t.finished_at) : NaN,
      from,
    ],
  ];
  return (
    <div className="stats">
      {vals.map(([label, Icon, tone, date, start], index) => {
        const series = Array.from({ length: 16 }, (_, i) => {
          const at = start + ((now - start) * i) / 15;
          if (i === 15)
            return teams.filter(
              (t) =>
                Number.isFinite(date(t)) && (index !== 1 || !t.finished_at),
            ).length;
          return teams.filter(
            (t) =>
              date(t) <= at &&
              (index !== 1 || !t.finished_at || Date.parse(t.finished_at) > at),
          ).length;
        });
        return (
          <div className={"panel stat " + tone} key={label}>
            <div className="statLabel">
              <span className="smallIcon">
                <Icon size={18} />
              </span>
              {label}
            </div>
            <div className="statBottom">
              <strong>{series.at(-1)}</strong>
              <Spark series={series} tone={tone} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
const tip = {
  background: "#212326",
  border: "1px solid #46484d",
  borderRadius: 8,
  color: "#fff",
  fontSize: 14,
};
function Charts() {
  const { teams, data, cfg } = useApp();
  const [mode, set] = useState("modules");
  const sessions = new Set(teams.map((t) => t.session?.id).filter(Boolean));
  const total = teams.length;
  const scores = Array.from({ length: 6 }, (_, i) => ({
    score: i * 100,
    Teams: teams.filter((t) => t.score === i * 100).length,
  }));
  const values = [
    ["Playing", "#61a5ff", (t) => t.status === "playing"],
    ["Completed", "#43d6a0", (t) => t.status === "completed"],
    ["Failed", "#ff6875", (t) => endStates.slice(1).includes(t.status)],
    ["Not started", "#747984", (t) => !t.session],
  ].map(([name, color, test]) => ({
    name,
    color,
    value: teams.filter(test).length,
  }));
  return (
    <div className="pair">
      <Panel
        classes="moduleCard"
        title={mode === "modules" ? "Module completion" : "Score distribution"}
        extra={
          <Selection
            label="Choose chart"
            value={mode}
            onChange={(e) => set(e.target.value)}
            options={[
              ["modules", "By module"],
              ["scores", "By score"],
            ]}
          />
        }
      >
        {!total ? (
          <State>Register a team to see progress</State>
        ) : mode === "modules" ? (
          <div className="moduleBars">
            {modules(cfg).map((name, i) => {
              const Icon = icons[i];
              const done = data.progress.filter(
                (m) =>
                  m.module_number === i + 1 &&
                  m.is_completed &&
                  sessions.has(m.session_id),
              ).length;
              const pct = Math.round((done / total) * 100);
              return (
                <div key={i} className="moduleRow">
                  <span title={name}>
                    <Icon size={17} />
                    <b>{name}</b>
                  </span>
                  <div className="track">
                    <i style={{ width: pct + "%" }} />
                  </div>
                  <span className="fraction">
                    {done}
                    <small>/{total}</small>
                  </span>
                  <strong>{pct}%</strong>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bars">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={scores}>
                <CartesianGrid vertical={false} stroke="#343536" />
                <XAxis dataKey="score" stroke="#a9abb1" fontSize={13} />
                <YAxis
                  allowDecimals={false}
                  width={32}
                  stroke="#a9abb1"
                  fontSize={13}
                />
                <Tooltip
                  contentStyle={tip}
                  itemStyle={{ color: "#ffbb41" }}
                  cursor={{ fill: "#ffffff08" }}
                />
                <Bar
                  fill="#ffb330"
                  dataKey="Teams"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={42}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Panel>
      <Panel
        classes="statusCard"
        title="Team status"
        extra={<Users size={18} className="muted" />}
      >
        <div className="statusChart">
          <div className="donut">
            {total > 0 && (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={values.filter((v) => v.value)}
                    dataKey="value"
                    startAngle={90}
                    endAngle={-270}
                    innerRadius="74%"
                    outerRadius="98%"
                    paddingAngle={2}
                    cornerRadius={3}
                    stroke="none"
                    isAnimationActive={false}
                  >
                    {values
                      .filter((v) => v.value)
                      .map((v) => (
                        <Cell key={v.name} fill={v.color} />
                      ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
            )}
            <div>
              <b>{total}</b>
              <span>Total teams</span>
            </div>
          </div>
          <div className="legend">
            {values.map((v) => (
              <div key={v.name}>
                <i style={{ background: v.color }} />
                {v.name}
                <strong>{v.value}</strong>
              </div>
            ))}
          </div>
        </div>
      </Panel>
    </div>
  );
}
export function Overview() {
  const { teams, now, action } = useApp();
  const official = rank(
    teams.filter((t) => endStates.includes(t.status)),
    now,
  );
  const winners = official.filter((t) => t.status === "completed");
  const avg = winners.length
    ? formatTime(
        Math.round(
          winners.reduce((s, t) => s + elapsed(t.session), 0) / winners.length,
        ),
      )
    : "—";
  return (
    <div className="overview">
      <Banner />
      <Totals />
      <Charts />
      <div className="pair bottom">
        <Panel
          title="Recent activity"
          extra={
            <button className="link" onClick={() => action("activity")}>
              View all
            </button>
          }
        >
          <Activity limit={5} />
        </Panel>
        <Panel
          title="Leaderboard"
          extra={
            <Link className="link" to="/leaderboard">
              View all
            </Link>
          }
        >
          {!official.length ? (
            <State>Waiting for the first result</State>
          ) : (
            <div className="leaders">
              {official.slice(0, 5).map((t) => (
                <div key={t.id}>
                  <b className={"pos p" + t.rank}>{t.rank}</b>
                  <Team t={t} small />
                  <span>{formatTime(elapsed(t.session))}</span>
                  <strong>
                    {t.score} <small>pts</small>
                  </strong>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
      <div className="panel footStats">
        {[
          [
            TriangleAlert,
            "Total penalties",
            teams.reduce((n, t) => n + t.penalty, 0),
          ],
          [Timer, "Average completion", avg],
          [Trophy, "Highest score", Math.max(0, ...teams.map((t) => t.score))],
        ].map(([Icon, n, v]) => (
          <div key={n}>
            <Icon size={18} />
            {n}
            <b>{v}</b>
          </div>
        ))}
      </div>
    </div>
  );
}
