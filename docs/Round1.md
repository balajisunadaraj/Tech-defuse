# QMAZE • Don't Drop the Body
Admin console https://qmaze-tech-defuse-anjac.distinctvenus64.chatgpt.site

API https://qmaze-tech-defuse-api.onrender.com/coffin/

## Organizer
Run supabase/migrations/Round1.sql then supabase/migrations/UnlimitedPenalties.sql once in the existing QMAZE Supabase project. Do not reinstall QMAZE_Setup.sql. GET /coffin/ready should return ok true. Existing Tech Defuse uses /ready. Choose Round 1 on the dashboard. Registration and credentials are shared with Tech Defuse. Changing a PIN disconnects the phones. Disabling a team aborts active attempts. Round 1 resets are separate.

Set the duration (20 minutes initially) and checkpoint count (0 disables). Log both phones in, verify both ready in Live monitor, then press Start round. Both players must check in within 30 seconds to enter play. The clock runs even during disconnects. Late teams get the time remaining. End round stops active runs. Reset each team before replaying. Previous attempts are archived and excluded from ranking. There is no penalty cutoff in either game. Leaderboard uses elapsed milliseconds to the second player's finish, then fewer falls. Equal values share rank.

## Unity 6 mobile
1. Copy RoundOneClient.cs into Assets/Scripts. Add one component to a persistent root GameObject. Keep it active with DontDestroyOnLoad across scene changes. Avoid duplicate instances.
2. Subscribe to Changed and Failed before calling Login(teamId, pin). Pass PIN as an eight-character string. Clear the PIN field. Never include admin credentials. Read Current when entering a scene. Unsubscribe scene callbacks on destruction.
3. Use Current.session_id for your private multiplayer room and Current.role to choose the front or back controller. Each phone must have its own app installation. Reinstalling or clearing storage changes the device ID. A third installation is rejected until the organizer resets the attempt.
4. Stay in the lobby while status is waiting. Enter gameplay once when status changes to playing. Show SecondsLeft. Stop input on timeout or connection loss and wait for server confirmation. The other player's online flag can take 30 seconds to expire. A retry retains the same event ID while the app stays open. After a restart log back in and restore from Current. Pending unsent reports are not persisted across app termination.
5. On the front phone call BodyFell() ONCE per distinct drop, never every physics frame. Use a latch until respawn. Reset both players and the carried object to the last checkpoint through your multiplayer layer. Call ReachedCheckpoint(1), then 2 and so on, once per team crossing. Checkpoints measure progress only. Validate the actual course and finish in the game.
6. Each phone calls CrossedLine() once for its own player. Wait for completed. Other terminal states are time_expired and aborted. AbortTeam() ends both players' attempt.
7. Test with two real devices and a test team before the event. The API tracks competition events. You still need multiplayer transport, physics, room authentication, movement sync, respawn and authoritative gameplay validation. Do not treat client-reported events as proof of physical gameplay.

## HTTP contract
POST JSON to the base above plus one action. Login accepts team_id, pin and device_id (persistent random UUID). Save token in memory and send Authorization Bearer followed by a space and that token on all other actions. Keep the login token, subsequent responses have token null. Tickets expire after 30 minutes of inactivity. A login on the same device rotates its ticket.
- join, status, heartbeat, start and state accept session_id. None can start the admin round. Poll every 2–4 seconds.
- penalty, finish and abort accept session_id and event_id (UUID). Reuse the ID on network retry. Only the front reports falls.
- checkpoint additionally requires integer checkpoint and is front only.
- The response includes status, phase, role, session_id, team_id, team_name, front_online, back_online, front_done, back_done, falls, checkpoint, total, progress, server_time, deadline and remaining_seconds.
- Handle HTTP 400 malformed event, 401 invalid credentials or expired ticket, 403 disabled or wrong role, 409 team full or round closed, 429 rate limited and 5xx temporarily unavailable. Never log PINs or tokens.

Local integration test from repository root after installing root development dependencies — node backend/test/carry-flow.mjs
