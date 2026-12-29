import { useContext, createContext, useState, useRef, useEffect } from "react";
import { Link } from "react-router-dom";
import {
  X,
  Search,
  ChevronDown,
  Users,
  SquareActivity,
  CheckCircle2,
  AlertTriangle,
  Play,
  Timer,
  CircleStop,
  ShieldCheck,
  CircleMinus,
  Layers3,
  Cable,
  Route,
  KeyRound,
  Brain,
  Boxes,
  Clock3,
  Ban,
} from "lucide-react";
import { names, clock, stamp } from "../utils/game";
export const Context = createContext(null);
export const useApp = () => useContext(Context);
export const icons = [Cable, Route, KeyRound, Brain, Boxes];
export const statusIcon = {
  playing: SquareActivity,
  completed: CheckCircle2,
  not_started: Clock3,
  time_expired: Timer,
  penalty_limit_reached: Ban,
  aborted: CircleStop,
};
export function Status({ value }) {
  const Icon = statusIcon[value] || CircleMinus;
  return (
    <span className={"badge " + value}>
      <Icon size={14} />
      {names[value] || value}
    </span>
  );
}
export function Selection({ label, options, ...props }) {
  return (
    <span className="select">
      <select aria-label={label} {...props}>
        {options.map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
      <ChevronDown size={16} />
    </span>
  );
}
export function State({ children }) {
  return (
    <div className="empty">
      <Layers3 size={26} />
      {children}
    </div>
  );
}
export function Team({ t, small = false }) {
  return (
    <Link className="team" to={"/participants/" + t.id}>
      <span>{t.team_name}</span>
      {!small && t.team_name !== t.team_id && (
        <small className="mono">{t.team_id}</small>
      )}
    </Link>
  );
}
export function Progress({ n }) {
  return (
    <div className="progress">
      <div>
        {[1, 2, 3, 4, 5].map((i) => (
          <span key={i} className={i <= n ? "done" : ""} />
        ))}
      </div>
      <span>{n * 20}%</span>
    </div>
  );
}
export function Toolbar({
  query,
  setQuery,
  status,
  setStatus,
  options,
  children,
}) {
  return (
    <div className="tools">
      <label className="search">
        <Search size={17} />
        <input
          type="search"
          aria-label="Search teams"
          placeholder="Search team, member or college"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      {options && (
        <Selection
          label="Filter"
          options={options}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        />
      )}
      {children}
    </div>
  );
}
export const filterTeams = (list, q) =>
  list.filter((r) =>
    [
      r.team_id,
      r.team_name,
      r.college_name,
      r.participant_one,
      r.participant_two,
    ].some((s) => s.toLowerCase().includes(q.trim().toLowerCase())),
  );
export function Panel({ title, extra, children, classes = "" }) {
  return (
    <section className={"panel " + classes}>
      {title && (
        <div className="panelHeader">
          <h2>{title}</h2>
          {extra}
        </div>
      )}
      {children}
    </section>
  );
}
export function Activity({ session, limit }) {
  const { data } = useApp();
  const items = data.activity
    .filter((a) => !session || a.session_id === session)
    .slice(0, limit);
  const tmap = new Map(data.teams.map((t) => [t.id, t])),
    smap = new Map(data.sessions.map((s) => [s.id, s.participant_id]));
  if (!items.length) return <State>No activity yet</State>;
  return (
    <div className="events">
      {items.map((item) => {
        const t = tmap.get(smap.get(item.session_id));
        const [Icon, tone] = {
          complete: [CheckCircle2, "green"],
          completed: [ShieldCheck, "green"],
          wrong: [AlertTriangle, "red"],
          aborted: [CircleStop, "red"],
          start: [Play, "blue"],
          time_expired: [Timer, "red"],
        }[item.event_type] || [Ban, "red"];
        return (
          <div className="event" key={item.id}>
            <span className={"smallIcon " + tone}>
              <Icon size={16} />
            </span>
            <div>
              {!session && t && <Team t={t} small />}
              <span>{item.description}</span>
            </div>
            <time title={stamp(item.created_at)}>
              {session ? stamp(item.created_at) : clock(item.created_at)}
            </time>
          </div>
        );
      })}
    </div>
  );
}
export function Modal({ title, children, close, lock = false }) {
  const dlg = useRef();
  useEffect(() => {
    let el = dlg.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={dlg}
      onCancel={(e) => {
        e.preventDefault();
        if (!lock) close();
      }}
      aria-label={title}
    >
      <div className="dialogHead">
        <h2>{title}</h2>
        <button
          className="iconBtn"
          aria-label="Close"
          onClick={close}
          disabled={lock}
        >
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function MainTitle({ title, children }) {
  return (
    <div className="heading">
      <h1>{title}</h1>
      {children}
    </div>
  );
}
