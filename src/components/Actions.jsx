import { useState } from "react";
import { Printer, Copy } from "lucide-react";
import { useApp, Modal, Activity } from "./UI";
import { sample } from "../services/demo";
const text = {
  create: [
    "Register team",
    "The team’s access PIN will appear once. Copy or print it before closing.",
  ],
  edit: ["Edit team", "Update the team registration."],
  pin: [
    "Reset PIN",
    "The existing PIN and game token will stop working. An active timer will keep running.",
  ],
  disable: [
    "Disable team",
    "This blocks sign-in and aborts any active attempt. Earned marks are preserved.",
  ],
  enable: [
    "Enable team",
    "This allows team sign-in again. A finished attempt needs a separate reset to replay.",
  ],
  reset: [
    "Reset attempt",
    "This will end any active game and archive the official attempt. The next attempt will count for the leaderboard. The team must sign in again.",
  ],
  start: [
    "Start round",
    "Teams can start playing. This enables game access. Existing official attempts are kept.",
  ],
  end: [
    "End round",
    "New attempts will be blocked. All active attempts will be marked aborted with their earned marks preserved.",
  ],
  settings: [
    "Save settings",
    "These changes apply to new attempts. Existing timers and penalty limits stay the same.",
  ],
  restore: [
    "Reset demo",
    "Sample records will be restored and local demo changes cleared.",
  ],
  activity: ["Recent activity", ""],
};
const teamFields = [
  ["team_id", "Team ID", 24, "QM-025"],
  ["team_name", "Team name", 80, "Team name"],
  ["participant_one", "Participant 1", 100, "Full name"],
  ["participant_two", "Participant 2", 100, "Full name"],
  ["college_name", "College", 150, "College name"],
];
export function Actions({ dialog, close }) {
  const { type, team, options } = dialog;
  const { mutate, notify, demo, refresh, teams, cfg } = useApp();
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [creds, setCreds] = useState(null),
    [copied, setCopied] = useState(false);
  const [custom, setCustom] = useState(false);
  const [visible, setVisible] = useState(false);
  const canSetPin = type === "create" || type === "pin";
  const form = type === "create" || type === "edit";
  const hasName = type === "edit" && team.team_name !== team.team_id;
  const fields = hasName
    ? teamFields
    : teamFields.filter(([key]) => key !== "team_name");
  const [title, desc] = text[type];
  const suggested = () => {
    let n = teams.length + 1,
      id;
    do {
      id = "QM-" + String(n++).padStart(3, "0");
    } while (teams.some((t) => t.team_id === id));
    return id;
  };
  async function save(e) {
    e.preventDefault();
    if (busy) return;
    const payload = { ...options?.payload };
    if (team) payload.id = team.id;
    if (form) {
      const values = new FormData(e.currentTarget);
      for (const [key] of fields) {
        const value = values.get(key) ?? "";
        payload[key] = value.trim();
        if (!payload[key]) {
          setError("Fill in all the fields.");
          return;
        }
      }
      payload.team_id = payload.team_id.toUpperCase();
      // Both game logins require a nonempty display name.
      if (!hasName) payload.team_name = payload.team_id;
    }
    if (canSetPin && custom) {
      const data = new FormData(e.currentTarget);
      const pin = data.get("chosen_pin");
      if (!/^[0-9]{8}$/.test(pin))
        return setError("Enter exactly eight digits.");
      if (pin !== data.get("confirm_pin"))
        return setError("The PINs do not match.");
      payload.chosen_pin = pin;
    }
    setBusy(true);
    setError("");
    try {
      if (type === "restore") {
        sample(true);
        await refresh();
      } else {
        const res = await mutate(type, payload);
        if (res?.pin) {
          setCreds(res);
          return;
        }
      }
      close();
      notify(
        {
          restore: "Demo restored",
          edit: "Team updated",
          start: "Round started",
          end: "Round ended",
          settings: "Settings saved",
          reset: "Attempt archived",
          enable: "Team enabled",
          disable: "Team disabled",
        }[type] || "Saved",
      );
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        [
          cfg.event_name + " · Tech Defuse" + (demo ? " · DEMO" : ""),
          "Team ID " + creds.team_id,
          "PIN " + creds.pin,
        ].join("\n"),
      );
      setCopied(true);
    } catch {
      setError("Select the credentials and copy them manually.");
    }
  };
  return (
    <Modal title={creds ? "Team credentials" : title} close={close} lock={busy}>
      {type === "activity" ? (
        <Activity />
      ) : creds ? (
        <div className="credentials">
          <h3>
            {cfg.event_name} · Tech Defuse {demo && "· DEMO"}
          </h3>
          <p>Team ID</p>
          <strong>{creds.team_id}</strong>
          <p>Access PIN</p>
          <strong>{creds.pin}</strong>
          <p>
            {demo
              ? "Demo PINs only illustrate the process."
              : "Save or print the PIN now. It cannot be viewed again."}
          </p>
          {error && <p className="error">{error}</p>}
          <div className="actions">
            <button onClick={copy}>
              <Copy />
              {copied ? "Copied" : "Copy"}
            </button>
            <button onClick={() => window.print()}>
              <Printer />
              Print
            </button>
            <button className="primary" onClick={close}>
              Done
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={save}>
          {team && !form && (
            <h3>
              {team.team_name !== team.team_id && team.team_name + " · "}
              {team.team_id}
            </h3>
          )}
          <p>{desc}</p>
          {form && (
            <div className={hasName ? "formGrid" : "formGrid idOnly"}>
              {fields.map(([key, name, max, ph]) => (
                <label key={key}>
                  {name}
                  <input
                    required
                    name={key}
                    placeholder={ph}
                    maxLength={max}
                    defaultValue={
                      team?.[key] ?? (key === "team_id" ? suggested() : "")
                    }
                    pattern={
                      key === "team_id" ? "[a-zA-Z0-9_\\-]{2,24}" : undefined
                    }
                    title={
                      key === "team_id"
                        ? "2–24 letters, digits, underscores or hyphens"
                        : undefined
                    }
                  />
                </label>
              ))}
            </div>
          )}
          {canSetPin && (
            <fieldset className="pinChoice" disabled={busy}>
              <legend>Team access PIN</legend>
              <div className="pinOptions">
                {[false, true].map((manual) => (
                  <button
                    type="button"
                    key={String(manual)}
                    aria-pressed={custom === manual}
                    onClick={() => {
                      setCustom(manual);
                      setVisible(false);
                      setError("");
                    }}
                  >
                    {manual ? "Set custom PIN" : "Auto-generate"}
                  </button>
                ))}
              </div>
              {custom && (
                <>
                  <div className="pinFields">
                    {["chosen_pin", "confirm_pin"].map((key, i) => (
                      <label key={key}>
                        {i ? "Confirm PIN" : "New PIN"}
                        <input
                          name={key}
                          type={visible ? "text" : "password"}
                          inputMode="numeric"
                          autoComplete="new-password"
                          required
                          pattern="[0-9]{8}"
                          title="Enter exactly eight digits"
                          placeholder="8 digits"
                        />
                      </label>
                    ))}
                  </div>
                  <button type="button" onClick={() => setVisible(!visible)}>
                    {visible ? "Hide PINs" : "Show PINs"}
                  </button>
                </>
              )}
            </fieldset>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="dialogFoot">
            <button type="button" disabled={busy} onClick={close}>
              Cancel
            </button>
            <button
              disabled={busy}
              className={
                ["disable", "reset", "end"].includes(type)
                  ? "danger"
                  : "primary"
              }
            >
              {busy ? "Saving…" : type === "edit" ? "Save changes" : title}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
