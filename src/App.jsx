import { Carry } from "./pages/Carry";
import { useState, useEffect, useRef } from "react";
import {
  Routes,
  Route,
  NavLink,
  Navigate,
  useLocation,
  useNavigate,
  Link,
} from "react-router-dom";
import {
  LayoutDashboard,
  Users,
  Radio,
  Trophy,
  Settings,
  FileBarChart2,
  Menu,
  X,
  LogOut,
  LogIn,
  RefreshCw,
  Eye,
  EyeOff,
  LockKeyhole,
  CalendarDays,
  Clock3,
  CheckCircle2,
  Database,
  ShieldCheck,
  RotateCcw,
  Activity,
  ChevronDown,
  PanelLeft,
  TriangleAlert,
  UserRoundPlus,
} from "lucide-react";
import { Context, State, Modal } from "./components/UI";
import { ConsoleArt } from "./components/Console";
import { useCompetition } from "./hooks/useCompetition";
import { rows, clock } from "./utils/game";
import { client, command } from "./services/live";
import { sample } from "./services/demo";
import { Overview } from "./pages/Overview";
import { Teams, Details, Records } from "./pages/Records";
import { EventSettings } from "./pages/Settings";
import { Actions } from "./components/Actions";

const links = [
  ["/", "Overview", LayoutDashboard],
  ["/participants", "Participants", Users],
  ["/live", "Live monitor", Radio],
  ["/leaderboard", "Leaderboard", Trophy],
  ["/results", "Results", FileBarChart2],
  ["/settings", "Settings", Settings],
];
function Logo({ name = "QMAZE" }) {
  return (
    <div className="brand">
      <img src="/anjac.webp" width="46" height="46" alt="ANJAC" />
      <div>
        <b>{name}</b>
        <span>ADMIN CONSOLE</span>
      </div>
    </div>
  );
}
function Login({ enter, showDemo, reason }) {
  const [see, setSee] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(reason || "");
  async function signIn(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { email, password } = Object.fromEntries(new FormData(e.target));
      const { error } = await client.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) throw error;
      await command("clock");
      enter();
    } catch (e) {
      await client?.auth.signOut({ scope: "local" });
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login">
      <div className="gate">
        <div className="gateArt">
          <Logo />
          <ConsoleArt />
          <div>
            <div className="eyebrow">INTERCOLLEGIATE EVENT</div>
            <h1>QMAZE</h1>
            <p>
              Ayya Nadar Janaki Ammal College, Sivakasi
              <br />
              Department of Computer Applications
            </p>
          </div>
        </div>
        <form className="sign" onSubmit={signIn}>
          <div className="smallIcon amber">
            <LockKeyhole size={23} />
          </div>
          <h1>Admin sign in</h1>
          <p>Manage teams and monitor both games.</p>
          <label>
            Email address
            <input
              name="email"
              type="email"
              autoComplete="username"
              required
              placeholder="Organizer email"
            />
          </label>
          <label>
            Password
            <div className="password">
              <input
                name="password"
                type={see ? "text" : "password"}
                autoComplete="current-password"
                required
                placeholder="Enter password"
              />
              <button
                type="button"
                aria-label={see ? "Hide password" : "Show password"}
                className="iconBtn"
                onClick={() => setSee(!see)}
              >
                {see ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {!client && (
            <p className="error">
              Set your Supabase URL and publishable key to enable sign in.
            </p>
          )}
          <button className="primary" disabled={busy || !client}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
          <button type="button" disabled={busy} onClick={showDemo}>
            Explore demo
          </button>
        </form>
      </div>
    </main>
  );
}
export default function App() {
  const nav = useNavigate(),
    loc = useLocation();
  const [mode, setMode] = useState("loading"),
    [reason, setReason] = useState("");
  useEffect(() => {
    let alive = true;
    async function restore() {
      const session = client && (await client.auth.getSession()).data.session;
      let next = "login";
      if (session) {
        try {
          await command("clock");
          next = "live";
        } catch (e) {
          setReason(e.message);
        }
      } else if (
        loc.pathname !== "/login" &&
        (sessionStorage.qmazeMode === "demo" ||
          (!sessionStorage.qmazeMode &&
            (__PRIVATE_PREVIEW__ ||
              import.meta.env.VITE_PREVIEW_DEMO === "true" ||
              !client)))
      )
        next = "demo";
      if (alive) setMode(next);
    }
    restore().catch((e) => {
      setReason(e.message);
      setMode("login");
    });
    const listener = client?.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") setMode((m) => (m === "live" ? "login" : m));
    });
    return () => {
      alive = false;
      listener?.data.subscription.unsubscribe();
    };
  }, []);
  function go(next) {
    sessionStorage.qmazeMode = next;
    setReason("");
    setMode(next);
    nav(next === "login" ? "/login" : "/", { replace: true });
  }
  async function leave() {
    if (mode === "live") await client.auth.signOut({ scope: "local" });
    go("login");
  }
  if (mode === "loading") return <State>Loading console…</State>;
  if (mode === "login")
    return (
      <Login
        reason={reason}
        enter={() => go("live")}
        showDemo={() => go("demo")}
      />
    );
  return <Workspace key={mode} demo={mode === "demo"} leave={leave} />;
}

function Workspace({ demo, leave }) {
  const [carry, choose] = useState(
    () => sessionStorage.getItem("round") === "carry",
  );
  const app = useCompetition(demo),
    { data, now, error, connected, refresh, sync, loading } = app;
  const loc = useLocation();
  const [menu, setMenu] = useState(false),
    [dialog, setDialog] = useState(null),
    [toast, setToast] = useState(""),
    [account, setAccount] = useState(false);
  const timeout = useRef();
  const notify = (text) => {
    clearTimeout(timeout.current);
    setToast(text);
    timeout.current = setTimeout(() => setToast(""), 3500);
  };
  useEffect(() => {
    setMenu(false);
    setAccount(false);
    window.scrollTo(0, 0);
  }, [loc.pathname]);
  useEffect(() => {
    const escape = (e) => {
      if (e.key === "Escape") {
        setMenu(false);
        setAccount(false);
      }
    };
    window.addEventListener("keydown", escape);
    return () => {
      clearTimeout(timeout.current);
      window.removeEventListener("keydown", escape);
    };
  }, []);
  if (!data)
    return (
      <main className="loading">
        <State>
          {error || "Connecting to Supabase…"}
          {error && (
            <>
              <button onClick={refresh}>Retry</button>
              <button onClick={leave}>Sign out</button>
            </>
          )}
        </State>
      </main>
    );
  const { cfg } = data;
  const teams = rows(data);
  const action = (type, team, options) => setDialog({ type, team, options });
  const page = loc.pathname.startsWith("/participants/")
    ? "Team details"
    : links.find((l) => l[0] === loc.pathname)?.[1] || "Overview";
  const profile = demo ? "Demo admin" : data.admin;
  const initials = profile
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0])
    .join("")
    .toUpperCase();
  const register =
    !["/settings", "/results", "/leaderboard"].includes(loc.pathname) &&
    !loc.pathname.startsWith("/participants/");
  return (
    <Context.Provider
      value={{ ...app, demo, teams, cfg, notify, action, leave }}
    >
      <div className="layout">
        {menu && (
          <button
            aria-label="Close navigation"
            onClick={() => setMenu(false)}
            className="shade"
          />
        )}
        <aside className={menu ? "open" : ""}>
          <div className="brandWrap">
            <Link to="/" onClick={() => setMenu(false)}>
              <Logo name={cfg.event_name} />
            </Link>
            <button
              className="iconBtn mobile"
              aria-label="Close menu"
              onClick={() => setMenu(false)}
            >
              <X />
            </button>
          </div>
          <nav>
            <div className="caption">COMPETITION</div>
            {links.map(([path, name, Icon], i) => (
              <div key={path}>
                {i === 5 && <div className="rule" />}
                <NavLink to={path} end={i === 0} onClick={() => setMenu(false)}>
                  <Icon size={19} />
                  {name}
                  {!carry &&
                    i === 2 &&
                    teams.some((r) => r.status === "playing") && (
                      <span className="navCount">
                        {teams.filter((r) => r.status === "playing").length}
                      </span>
                    )}
                </NavLink>
              </div>
            ))}
          </nav>
          <div className="asideFoot">
            <div className="connection">
              <span
                className={
                  "dot " + (demo ? "amber" : connected ? "green" : "red")
                }
              />
              <b>
                {demo
                  ? "Demo mode"
                  : connected
                    ? "Realtime connected"
                    : "Polling for updates"}
              </b>
              <p>
                {demo
                  ? "Sample data only"
                  : "Last sync " + clock(sync) + " IST"}
              </p>
              {demo && (
                <button className="link" onClick={leave}>
                  <LogIn size={15} />
                  Admin sign in
                </button>
              )}
            </div>
            <div className="college">
              Ayya Nadar Janaki Ammal College<span>Computer Applications</span>
            </div>
          </div>
        </aside>
        <main className="workspace">
          <header className="topbar">
            <div className="leftHead">
              <button
                className="mobile iconBtn"
                aria-label="Open navigation"
                onClick={() => setMenu(true)}
              >
                <Menu size={22} />
              </button>
              <h1>{page}</h1>
            </div>
            <div className="topActions">
              {demo && (
                <button className="mobile demoSign" onClick={leave}>
                  Demo
                </button>
              )}
              <div className="sync">
                <Clock3 size={16} />
                <span>{clock(now)} IST</span>
              </div>
              <button
                className="iconBtn refresh"
                aria-label="Refresh data"
                title={"Last sync " + clock(sync) + " IST"}
                disabled={loading}
                onClick={async () => {
                  await refresh();
                  notify("Refresh complete");
                }}
              >
                <RefreshCw size={17} className={loading ? "spin" : ""} />
              </button>
              <div className="sep"></div>
              {register && (
                <button
                  className="primary register"
                  disabled={!cfg.registration_enabled}
                  title={
                    cfg.registration_enabled
                      ? "Register team"
                      : "Registration closed"
                  }
                  aria-label="Register team"
                  onClick={() => action("create")}
                >
                  <UserRoundPlus size={17} />
                  <span>
                    {cfg.registration_enabled ? "Register team" : "Closed"}
                  </span>
                </button>
              )}
              <button
                className="profile"
                aria-label="Account menu"
                aria-expanded={account}
                onClick={() => setAccount(!account)}
              >
                <span>{initials}</span>
                <ChevronDown size={15} />
              </button>
              {account && (
                <>
                  <button
                    className="dismiss"
                    aria-label="Close account menu"
                    onClick={() => setAccount(false)}
                  />
                  <div className="dropdown">
                    <b>{profile}</b>
                    <small>Last sync {clock(sync)} IST</small>
                    {demo && (
                      <button
                        onClick={() => {
                          setAccount(false);
                          action("restore");
                        }}
                      >
                        <RotateCcw size={16} />
                        Reset demo
                      </button>
                    )}
                    <button onClick={leave}>
                      {demo ? <LogIn size={16} /> : <LogOut size={16} />}
                      {demo ? "Admin sign in" : "Sign out"}
                    </button>
                  </div>
                </>
              )}
            </div>
          </header>
          <div className="content">
            <div className="gamePick" role="group" aria-label="Choose game">
              {["01 · Don't Drop the Body", "03 · Tech Defuse"].map(
                (name, i) => (
                  <button
                    key={name}
                    aria-pressed={carry === (i === 0)}
                    onClick={() => {
                      choose(!i);
                      sessionStorage.setItem("round", i ? "tech" : "carry");
                    }}
                  >
                    {name}
                  </button>
                ),
              )}
            </div>
            {error && (
              <div className="notice error" role="alert">
                <TriangleAlert size={18} />
                Showing saved data. {error}
                <button onClick={refresh}>Retry</button>
              </div>
            )}
            {carry ? (
              <Carry />
            ) : (
              <Routes>
                <Route path="/" element={<Overview />} />
                <Route path="/participants" element={<Teams />} />
                <Route path="/participants/:id" element={<Details />} />
                <Route path="/live" element={<Teams live />} />
                <Route path="/leaderboard" element={<Records />} />
                <Route path="/results" element={<Records results />} />
                <Route path="/settings" element={<EventSettings />} />
                <Route path="*" element={<Navigate replace to="/" />} />
              </Routes>
            )}
          </div>
        </main>
        {dialog && <Actions dialog={dialog} close={() => setDialog(null)} />}
        {toast && (
          <div className="toast" role="status">
            <CheckCircle2 size={17} />
            {toast}
          </div>
        )}
      </div>
    </Context.Provider>
  );
}
