import { useEffect, useState, useCallback, useRef } from "react";
import { sample, changeDemo } from "../services/demo";
import { client, command, readLive } from "../services/live";
export function useCompetition(demo) {
  const [data, setData] = useState(() => (demo ? sample() : null)),
    [error, setError] = useState(""),
    [sync, setSync] = useState(Date.now),
    [connected, setConnected] = useState(false),
    [loading, setLoading] = useState(false);
  const [time, tick] = useState(Date.now),
    running = useRef(null);
  const refresh = useCallback(async () => {
    if (running.current) return running.current;
    setLoading(true);
    running.current = Promise.resolve().then(async () => {
      try {
        const d = demo ? sample() : await readLive();
        setData(d);
        setError("");
        setSync(Date.now());
      } catch (e) {
        setError(e.message);
        if (e.message.includes("administrator")) setData(null);
      } finally {
        running.current = null;
        setLoading(false);
      }
    });
    return running.current;
  }, [demo]);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 1000);
    const poll = setInterval(refresh, demo ? 5000 : 15000);
    let channel, debounce;
    const offline = () => setConnected(false);
    const update = () => {
      if (!debounce)
        debounce = setTimeout(() => {
          debounce = null;
          refresh();
        }, 600);
    };
    if (!demo) {
      refresh();
      channel = client.channel("qmaze-" + crypto.randomUUID());
      for (const table of [
        "participants",
        "event_settings",
        "game_sessions",
        "module_progress",
        "game_activity",
      ])
        channel.on(
          "postgres_changes",
          { event: "*", schema: "public", table },
          update,
        );
      channel.subscribe((status) => {
        setConnected(status === "SUBSCRIBED");
        if (status === "SUBSCRIBED") refresh();
      });
      window.addEventListener("online", refresh);
      window.addEventListener("offline", offline);
    }
    return () => {
      clearInterval(timer);
      clearInterval(poll);
      clearTimeout(debounce);
      if (channel) client.removeChannel(channel);
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", offline);
    };
  }, [refresh, demo]);
  async function mutate(task, payload = {}) {
    const res = demo ? changeDemo(task, payload) : await command(task, payload);
    await running.current;
    await refresh();
    return res;
  }
  return {
    data,
    refresh,
    loading,
    connected,
    now: time + (data?.offset || 0),
    sync: sync + (data?.offset || 0),
    error,
    mutate,
  };
}
