export const names = {
  not_started: "Not started",
  playing: "Playing",
  completed: "Completed",
  aborted: "Aborted",
  time_expired: "Time expired",
  penalty_limit_reached: "Penalty limit",
};
export const endStates = [
  "completed",
  "time_expired",
  "penalty_limit_reached",
  "aborted",
];
export const modules = (cfg) => [
  "Wire",
  "Maze",
  "Password",
  "Memory",
  cfg.module_five,
];
export const elapsed = (s, now = Date.now()) =>
  s?.started_at
    ? Math.min(
        s.duration_seconds,
        Math.max(
          0,
          Math.floor(
            ((s.finished_at ? Date.parse(s.finished_at) : now) -
              Date.parse(s.started_at)) /
              1000,
          ),
        ),
      )
    : 0;
export const formatTime = (n) =>
  [
    ...(n >= 3600 ? [Math.floor(n / 3600)] : []),
    Math.floor(n / 60) % 60,
    Math.floor(n % 60),
  ]
    .map((i) => String(i).padStart(2, "0"))
    .join(":");
const zone = { timeZone: "Asia/Kolkata" };
const formatter = (opts) =>
  new Intl.DateTimeFormat("en-GB", { ...zone, ...opts });
const time = formatter({ timeStyle: "medium" }),
  full = formatter({ dateStyle: "medium", timeStyle: "medium" });
export const clock = (d) => (d ? time.format(new Date(d)) : "—");
export const stamp = (d) => (d ? full.format(new Date(d)) + " IST" : "—");
export const online = (team, now, cfg) =>
  team.status === "playing" &&
  now - Date.parse(team.last_seen_at) < cfg.stale_seconds * 1000;
export function rows(data) {
  const cur = new Map(
    data.sessions
      .filter((s) => s.is_official)
      .map((s) => [s.participant_id, s]),
  );
  return data.teams.map((t) => {
    let s = cur.get(t.id);
    return {
      ...t,
      session: s,
      status: s?.status || "not_started",
      started_at: s?.started_at,
      finished_at: s?.finished_at,
      last_seen_at: s?.last_seen_at,
      score: s?.total_score ?? 0,
      penalty: s?.penalty_count ?? 0,
      count: s?.completed_modules ?? 0,
    };
  });
}
export function rank(entries, now) {
  const compare = (a, b) =>
    b.score - a.score ||
    elapsed(a.session, now) - elapsed(b.session, now) ||
    a.penalty - b.penalty;
  const sorted = [...entries].sort(
    (a, b) => compare(a, b) || a.team_id.localeCompare(b.team_id),
  );
  let position = 0;
  return sorted.map((entry, i) => {
    if (!i || compare(entry, sorted[i - 1])) position = i + 1;
    return { ...entry, rank: position };
  });
}
export function csvCell(v) {
  let value = String(v ?? "");
  if (/^[\s\u0000-\u001f]*[=@+\-\t\r\n]/.test(value)) value = "'" + value;
  return '"' + value.replaceAll('"', '""') + '"';
}
export function exportCSV(list, title, generated) {
  const doc = [
    [
      "Event",
      "Exported (IST)",
      "Rank",
      "Team ID",
      "Team",
      "Member 1",
      "Member 2",
      "College",
      "Modules",
      "Score",
      "Penalties",
      "Time",
      "Started (IST)",
      "Finished (IST)",
      "Status",
    ],
    ...list.map((t) => [
      title,
      stamp(generated),
      t.rank,
      t.team_id,
      t.team_name,
      t.participant_one,
      t.participant_two,
      t.college_name,
      t.count,
      t.score,
      t.penalty,
      formatTime(elapsed(t.session)),
      stamp(t.started_at),
      stamp(t.finished_at),
      names[t.status],
    ]),
  ];
  const blob = new Blob(
    ["\ufeff" + doc.map((row) => row.map(csvCell).join(",")).join("\r\n")],
    { type: "text/csv;charset=utf-8" },
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "Tech-Defuse-Results.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}
