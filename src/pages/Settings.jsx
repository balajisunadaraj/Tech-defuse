import { useState } from "react";
import { Play, Square, Save } from "lucide-react";
import { Panel, useApp } from "../components/UI";
const opts = [
  [
    "registration_enabled",
    "Team registration",
    "Allow organizers to register new teams.",
  ],
  [
    "game_access_enabled",
    "Game access",
    "Allow new attempts while the round is live. Active timers continue when closed.",
  ],
];
export function EventSettings() {
  const { cfg, action, demo } = useApp();
  return <SettingsForm key={JSON.stringify(cfg)} {...{ cfg, action, demo }} />;
}
function SettingsForm({ cfg, action, demo }) {
  const [error, set] = useState("");
  function submit(e) {
    e.preventDefault();
    let p = Object.fromEntries(new FormData(e.currentTarget));
    opts.forEach(([key]) => (p[key] = !!p[key]));
    for (let k of [
      "maximum_penalties",
      "heartbeat_seconds",
      "stale_seconds",
      "game_duration_seconds",
    ])
      p[k] = Number(p[k]);
    p.game_duration_seconds *= 60;
    if (p.stale_seconds < 2 * p.heartbeat_seconds) {
      set("Use a disconnect threshold of at least two heartbeat intervals.");
      return;
    }
    p.event_name = p.event_name.trim();
    p.module_five = p.module_five.trim();
    if (!p.event_name || !p.module_five) {
      set("Provide an event name and module name.");
      return;
    }
    set("");
    action("settings", null, { payload: p });
  }
  return (
    <div className="stack settings">
      <Panel
        title="Round control"
        extra={
          <span
            className={
              "badge " + (cfg.phase === "live" ? "completed" : "not_started")
            }
          >
            {cfg.phase === "live"
              ? "Round live"
              : cfg.phase === "ended"
                ? "Round ended"
                : "Ready"}
          </span>
        }
      >
        <div className="roundControl">
          <p>
            Start the round to allow new games. Ending it stops every active
            attempt.
          </p>
          {cfg.phase !== "live" ? (
            <button className="primary" onClick={() => action("start")}>
              <Play />
              Start round
            </button>
          ) : (
            <button className="danger" onClick={() => action("end")}>
              <Square />
              End round
            </button>
          )}
        </div>
      </Panel>
      <Panel
        title="Competition settings"
        extra={demo && <small>Demo only</small>}
      >
        <form onSubmit={submit}>
          <div className="formGrid">
            <label>
              Event name
              <input
                required
                name="event_name"
                maxLength={48}
                defaultValue={cfg.event_name}
              />
            </label>
            <label>
              Event date
              <input
                type="date"
                name="event_date"
                defaultValue={cfg.event_date || ""}
              />
            </label>
            <label>
              Duration in minutes
              <input
                required
                type="number"
                min={1}
                max={180}
                name="game_duration_seconds"
                defaultValue={cfg.game_duration_seconds / 60}
              />
            </label>
            <label>
              Penalty limit
              <input
                required
                type="number"
                min={1}
                max={100}
                name="maximum_penalties"
                defaultValue={cfg.maximum_penalties}
              />
            </label>
            <label>
              Heartbeat interval in seconds
              <input
                required
                type="number"
                min={5}
                max={60}
                name="heartbeat_seconds"
                defaultValue={cfg.heartbeat_seconds}
              />
            </label>
            <label>
              Disconnect threshold in seconds
              <input
                required
                type="number"
                min={10}
                max={300}
                name="stale_seconds"
                defaultValue={cfg.stale_seconds}
              />
            </label>
            <label>
              Fifth module name
              <input
                required
                maxLength={32}
                name="module_five"
                defaultValue={cfg.module_five}
              />
            </label>
          </div>
          {opts.map(([k, name, help]) => (
            <label className="toggle" key={k}>
              <div>
                {name}
                <p>{help}</p>
              </div>
              <input name={k} type="checkbox" defaultChecked={cfg[k]} />
            </label>
          ))}
          <p>
            Five modules × 100 marks. Penalties never reduce marks. Changes to
            duration and penalty limit apply to new attempts.
          </p>
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
          <div className="dialogFoot">
            <button className="primary">
              <Save />
              Save settings
            </button>
          </div>
        </form>
      </Panel>
    </div>
  );
}
