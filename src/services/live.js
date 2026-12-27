import { createClient } from "@supabase/supabase-js";
const url =
  import.meta.env.VITE_SUPABASE_URL ??
  "https://vpkiazpjgelornnhypiy.supabase.co";
const publicKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
  import.meta.env.VITE_SUPABASE_ANON_KEY ??
  "sb_publishable_ApBSS5_zkknrFd2UZytlTg_54TO6_XF";
export const client =
  url && publicKey
    ? createClient(url, publicKey, { auth: { detectSessionInUrl: false } })
    : null;
export async function command(task, payload = {}) {
  const { chosen_pin, ...team } = payload;
  const manual = chosen_pin !== undefined;
  const { data, error } = manual
    ? await client.rpc("qmaze_custom_pin", { task, payload: team, chosen_pin })
    : await client.rpc("qmaze_admin", { task, payload });
  if (error) {
    if (manual && error.code === "PGRST202")
      throw Error("Install the custom PIN SQL update in Supabase first.");
    if (error.code === "23505") throw Error("Team ID already in use.");
    if (error.code === "PGRST202")
      throw Error("Run the QMAZE setup SQL in Supabase first.");
    if (error.code === "42501")
      throw Error("This account is not a QMAZE administrator.");
    throw Error(error.message);
  }
  return manual ? { ...data, pin: chosen_pin } : data;
}
async function all(table) {
  let items = [];
  for (let i = 0; ; i += 500) {
    const { data, error } = await client
      .from(table)
      .select("*")
      .order("id")
      .range(i, i + 499);
    if (error) throw Error(error.message);
    items = items.concat(data);
    if (data.length < 500) return items;
  }
}
export async function readLive() {
  const sent = Date.now(),
    info = await command("clock"),
    offset = Date.parse(info.now) - (Date.now() + sent) / 2;
  const [teams, sessions, progress, activity, settings] = await Promise.all(
    [
      "participants",
      "game_sessions",
      "module_progress",
      "game_activity",
      "event_settings",
    ].map(all),
  );
  if (!settings[0])
    throw Error("Event configuration unavailable. Check administrator access.");
  activity.sort((a, b) => b.created_at.localeCompare(a.created_at));
  teams.sort((a, b) =>
    a.team_id.localeCompare(b.team_id, undefined, { numeric: true }),
  );
  return {
    cfg: settings[0],
    teams,
    sessions,
    progress,
    activity,
    offset,
    admin: info.name,
  };
}
