import { modules } from "../utils/game";
const uuid = () => crypto.randomUUID();
const key = "qmaze.sample.v1";
const iso = (n) => new Date(n).toISOString();
export function seed() {
  const now = Date.now();
  const cfg = {
    event_name: "QMAZE",
    event_date: "",
    module_five: "Module 5",
    game_duration_seconds: 900,
    maximum_penalties: 10,
    phase: "live",
    game_access_enabled: true,
    registration_enabled: true,
    heartbeat_seconds: 10,
    stale_seconds: 30,
  };
  const teams = [],
    sessions = [],
    progress = [],
    activity = [];
  const list = [
    "Byte Benders",
    "Null Pointers",
    "Cipher Squad",
    "Binary Blitz",
    "Logic Lords",
    "Stack Smashers",
    "Cache Crew",
    "Code Red",
    "Pixel Pirates",
    "Bug Hunters",
    "Quantum Loop",
    "Debug Duo",
    "Team Nexus",
    "Syntax Surge",
    "Kernel Kings",
    "Ctrl Alt Elite",
    "Neon Knights",
    "Code Breakers",
    "Grid Runners",
    "The Compilers",
    "Hex Hawks",
    "Circuit Crew",
    "Bit Storm",
    "The Coders",
  ];
  const people =
    "Asha Arjun Divya Deva Jeeva Bala Uma Ravi Kavin Oviya Tamil Vani Nila Pranav Ram Kavi Meena Kumar Arun Indra Sanjay Priya Latha Swathi".split(
      " ",
    );
  const seq = [2, 4, 1, 3, 5];
  const marks = [
    4, 3, 2, 3, 1, 2, 4, 1, 2, 0, 2, 3, 5, 5, 5, 5, 5, 5, 5, 3, 2, 1, 0, 0,
  ];
  list.forEach((name, i) => {
    const id = uuid();
    teams.push({
      id,
      team_name: name,
      team_id: "QM-" + String(i + 1).padStart(3, "0"),
      participant_one: people[i],
      participant_two: people[(i + 7) % 24],
      college_name: [
        "South Valley College",
        "Crescent Arts College",
        "Greenfield College",
        "Hillview College",
      ][i % 4],
      is_active: true,
      created_at: iso(now - (2200 - i * 21) * 1000),
    });
    if (i >= 22) return;
    const status =
      i < 12
        ? "playing"
        : i < 19
          ? "completed"
          : ["time_expired", "penalty_limit_reached", "aborted"][i - 19];
    const finished = status !== "playing";
    const finish =
      now -
      ([115, 44, 262, 701, 502, 635, 370, 158, 288, 198][i - 12] || 0) * 1000;
    const duration = finished
      ? [375, 412, 386, 523, 483, 598, 637, 900, 530, 339][i - 12]
      : [421, 365, 252, 354, 174, 287, 539, 176, 288, 65, 223, 346][i];
    const start = finish - duration * 1000;
    const sid = uuid(),
      penalty = i === 20 ? 10 : [2, 0, 3, 1, 2][i % 5],
      count = marks[i];
    sessions.push({
      id: sid,
      participant_id: id,
      status,
      penalty_count: penalty,
      completed_modules: count,
      total_score: count * 100,
      started_at: iso(start),
      finished_at: finished ? iso(finish) : null,
      is_official: true,
      attempt_number: 1,
      duration_seconds: 900,
      penalty_limit: 10,
      last_seen_at: iso(finish - (i === 5 ? 48000 : 0)),
    });
    const add = (type, description, at, num) =>
      activity.push({
        id: uuid(),
        session_id: sid,
        event_type: type,
        description,
        created_at: iso(at),
        module_number: num,
      });
    add("start", "Started Tech Defuse", start);
    const order = i % 4 === 2 ? [3, 1, 4, 5, 2] : i % 3 ? [1, 3, 2, 4, 5] : seq;
    modules(cfg).forEach((m, j) => {
      let pos = order.indexOf(j + 1),
        done = pos < count;
      let at =
        pos === count - 1
          ? finish -
            (status === "completed"
              ? 0
              : ([9, 31, 72, 125, 160, 82, 55, 74, 119, 0, 78, 140][i] || 90) *
                1000)
          : start + (duration * 1000 * (pos + 1)) / (count + 1);
      progress.push({
        session_id: sid,
        module_number: j + 1,
        module_name: m,
        is_completed: done,
        completed_at: done ? iso(at) : null,
        marks: done ? 100 : 0,
        wrong_attempts: pos === Math.min(count, 4) ? penalty : 0,
      });
      if (done) add("complete", "Completed " + m, at, j + 1);
    });
    for (let k = 0; k < penalty; k++) {
      const num = order[Math.min(count, 4)];
      add(
        "wrong",
        "Penalty on " + modules(cfg)[num - 1],
        i === 2 && k === 0
          ? now - 21000
          : start + (duration * 1000 * (k + 1)) / (penalty + 2),
        num,
      );
    }
    if (finished)
      add(
        status,
        {
          completed: "Defused all modules",
          aborted: "Aborted the attempt",
          penalty_limit_reached: "Penalty limit reached",
          time_expired: "Time expired",
        }[status],
        finish,
      );
  });
  return { teams, sessions, progress, activity, cfg, seeded: now };
}
function save(data) {
  sessionStorage.setItem(key, JSON.stringify(data));
  return data;
}
export function sample(reset = false) {
  let d = reset
    ? seed()
    : JSON.parse(sessionStorage.getItem(key) || "null") || seed();
  const now = Date.now();
  for (const s of d.sessions)
    if (s.status === "playing") {
      const end = Date.parse(s.started_at) + s.duration_seconds * 1000;
      if (end <= now) stop(d, s, "time_expired", "Time expired", end);
      else if (s.participant_id !== d.teams[5]?.id) s.last_seen_at = iso(now);
    }
  d.activity.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return save(d);
}
function stop(d, s, status, description, at = Date.now()) {
  s.status = status;
  s.finished_at = iso(at);
  d.activity.push({
    id: uuid(),
    session_id: s.id,
    event_type: status,
    description,
    created_at: iso(at),
  });
}
export function changeDemo(task, { chosen_pin, ...p }) {
  const d = sample(),
    t = d.teams.find((a) => a.id === p.id);
  if (
    ["edit", "create"].includes(task) &&
    d.teams.some((a) => a.id !== p.id && a.team_id === p.team_id)
  )
    throw Error("Team ID already in use.");
  let result = {};
  if (task === "create") {
    const id = uuid();
    d.teams.push({ ...p, id, created_at: iso(Date.now()), is_active: true });
    result.id = id;
  }
  if (task === "pin" || task === "create")
    result = {
      ...result,
      team_id: t?.team_id || p.team_id,
      pin:
        chosen_pin ??
        String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e8).padStart(
          8,
          "0",
        ),
    };
  if (task === "edit") Object.assign(t, p);
  if (task === "enable" || task === "disable") t.is_active = task === "enable";
  if (task === "settings") Object.assign(d.cfg, p);
  if (["start", "end"].includes(task)) {
    d.cfg.phase = task === "start" ? "live" : "ended";
    d.cfg.game_access_enabled = task === "start";
  }
  for (const s of d.sessions) {
    if (
      task === "end" ||
      (s.participant_id === p.id && ["disable", "reset"].includes(task))
    ) {
      if (s.status === "playing")
        stop(d, s, "aborted", "Attempt ended by administrator");
      if (task === "reset") s.is_official = false;
    }
  }
  save(d);
  return result;
}
