# Unity 6 integration for Tech Defuse

The website and SQL are separate from the Unity project. This document describes a future login scene and event wiring. The web app never needs a copy of the Unity project.

## Scene flow

1. Add LoginScene before the existing game scene. Provide team ID and PIN fields, a sign-in button, loading indicator and error label. Keep leading zeros in PINs. Never log the PIN or the game token.
2. LoginManager calls qmaze_login. A single SessionManager survives scene transitions with DontDestroyOnLoad and holds the token in memory. A new login revokes an earlier token for that team.
3. After the game assets load, call start with a freshly generated request ID. Keep controls disabled until the server returns playing. An existing official attempt resumes at its original deadline. A terminal response opens the results panel. A new attempt requires an administrator reset.
4. GameProgressManager maps Wire to 1, Maze to 2, Password to 3, Memory to 4 and the remaining puzzle to 5. On success, call complete once for that module and use the response to set the green indicator. Send wrong once from the central penalty handler, with its module number. Avoid double reporting from both a module and PenaltyManager. Never send or store a score calculated on the client as an authoritative result.
5. Use heartbeat to keep the connection visible. Display remaining time from the server snapshot and a local monotonic clock between responses. On returning from a pause or network loss, fetch state. Restore solved indicators, lock previously completed modules and refresh penalty and timer displays. If unfinished puzzle layouts must survive restart, preserve their state separately. The server tracks completion and penalties only.
6. GameResultManager handles all terminal statuses. Stop input on deadline, request state and wait for a definitive result. Abort sends an abort event. Erase the token on exit and return to LoginScene.

## HTTPS transport

Use UnityWebRequest POST on Windows or WebGL. The RPC base for this project is **https://vpkiazpjgelornnhypiy.supabase.co/rest/v1/rpc/**. Append the RPC name from the table. Use Content-Type application/json, Accept application/json and the **apikey** header containing the publishable key. The participant token is an opaque value passed as the p_token JSON argument to qmaze_play. No Supabase user JWT is needed for a gameplay request. Keep privileged keys out of the build. The Supabase client on the admin site handles its own authenticated session separately.

| Operation | RPC | Action | Required payload keys |
| --- | --- | --- | --- |
| Team login | qmaze_login | — | p_team_id and p_pin at the top level |
| Start or resume | qmaze_play | start | request_id |
| Fetch progress | qmaze_play | state | session_id |
| Keep connected | qmaze_play | heartbeat | session_id |
| Solve a module | qmaze_play | complete | session_id, module_number, event_id |
| Record a mistake | qmaze_play | wrong | session_id, module_number, event_id |
| Stop playing | qmaze_play | abort | session_id, event_id |

### Example login

```json
{"p_team_id":"QM-001","p_pin":"<eight digits as a string>"}
```

The login response includes token, expires_at, team_id and team_name. Login itself does not start the timer.

### Example start

```json
{"p_token":"<returned token>","action":"start","payload":{"request_id":"<new UUID>"}}
```

### Example module completion

```json
{"p_token":"<returned token>","action":"complete","payload":{"session_id":"<session UUID>","module_number":3,"event_id":"<new UUID>"}}
```

Use Guid.NewGuid().ToString() per distinct action. Reuse the same UUID for every retry of that action. Use serializable DTO fields matching the JSON names and a string for every UUID. Never include credentials in URLs. The server accepts events in transaction order under a session lock. Ignore delayed responses from previously closed sessions. A serialized client event queue helps prevent older snapshots from replacing newer ones.

### Response and recovery

Successful gameplay responses include result, session_id, status, started_at, finished_at, server_time, deadline, elapsed_seconds, remaining_seconds, penalty_count, penalty_limit, completed_modules, total_score, progress_percentage, token_expires_at, heartbeat_seconds and modules. Each module includes module_number, module_name, is_completed, marks, completed_at and wrong_attempts. The statuses are playing, completed, time_expired, penalty_limit_reached and aborted.

Check the HTTP response and the JSON body. Domain errors can arrive with HTTP 200. A result of duplicate or already_completed is a no-op. A result of session_ended returns the final snapshot. Handle error fields as follows.

| Error | Response in Unity |
| --- | --- |
| invalid_credentials, disabled | Show an error and return to sign-in |
| login_limited | Wait one minute before trying again |
| invalid_token | Authenticate again and resume |
| game_closed | Wait for the organizer to enable starts |
| unknown_session, archived | Discard stale session state and consult the organizer |
| missing_request_id, missing_event_id, invalid_action, bad_request, invalid_module, event_conflict | Correct the request and avoid blindly retrying |

On HTTP 400 check request structure. On HTTP 401 or 403 check project configuration and permissions. On HTTP 429, temporary 5xx or network errors, back off and retry with the original event ID. Never award marks locally after a failed request. Tokens have a 30-minute lifetime extended by active start and heartbeat responses. The default heartbeat is 10 seconds and the default disconnected threshold is 30 seconds. The timer keeps running while offline.

Use HTTPS for WebGL hosting and test the browser's cross-origin OPTIONS preflight for POST, apikey and Content-Type on the actual hosted game origin. The Windows client should also validate TLS. Never disable certificate checks. Avoid logging request bodies in builds or proxies. The backend enforces ownership, sequencing and scoring, but organizers must supervise puzzle solving until there is server-side answer validation.
