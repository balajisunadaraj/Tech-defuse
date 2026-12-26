# QMAZE Tech Defuse API

The Unity 6 client can send requests to this Node.js 24 service once it is hosted. It calls the existing Supabase functions qmaze_login and qmaze_play. Your admin website keeps using Supabase Auth and Realtime directly. The two clients share the same database.

**Keep the existing Supabase project.** Do not rerun QMAZE_Setup.sql or create a second database. No existing Unity or admin website files are changed by deploying this service.

## Add the backend to your project

Copy the entire **backend** folder into **Tech-defuse** beside the existing **src** and **supabase** folders. Keep the website's package.json in the repository root. The backend has its own package.json inside backend/.

### Test without a live account

From the repository root, run the following commands with Node.js 24. The first command installs the existing admin project's dependencies, including PGlite.

```powershell
npm ci
cd backend
npm ci
npm test
npm run test:game
```

The eight API tests run independently of the website. The optional game test uses the SQL from the same repository and a temporary in-memory database. It exercises two teams, login, session isolation, duplicate events, penalties, reconnection, completion and abort. No real credentials are required.

## Render web service

When ready, use either a manual web service with the settings below or the optional Blueprint at **backend/render.yaml**. Choose just one. If using the Blueprint, enter **backend/render.yaml** as the Blueprint path. It asks for the two Supabase values during setup.


Keep the React admin website at the repository root. Configure the API with the following settings. Do not upload an .env file to GitHub.

| Render setting | Value |
| --- | --- |
| Service type | Web Service |
| Root directory | backend |
| Runtime | Node 24 |
| Branch | main |
| Build | npm ci && npm test |
| Start | npm start |
| Health check | /health |
| Region | Singapore |
| Plan | Free |
| SUPABASE_URL | Project URL from Supabase |
| SUPABASE_PUBLISHABLE_KEY | The project's publishable key |
| WEBGL_ORIGINS | Comma-separated origins if hosting the game in a browser |

Use Render's environment settings for the values. No service-role key, database password or admin password is required. Open the service's HTTPS URL with /ready appended to check its connection to the existing game RPC. Expect HTTP 200 and a JSON response with ok true and supabase reachable.

The client instructions below apply when Unity connects through Render. The original Supabase RPC guide in the admin project describes the direct connection option. Use one route per game event to keep the activity timeline accurate.

## Run locally

Install Node.js 24. In PowerShell, inside the backend folder, run the following commands.

```powershell
npm ci
npm test
Copy-Item .env.example .env
notepad .env
```

Enter your project URL and publishable key and save. Run **npm start**. Open http://localhost:10000/health and http://localhost:10000/ready in your browser. The included unit tests use simulated responses. Running the service with this project URL uses your real database.

## Connect the Unity login scene

Set the base URL to the HTTPS address Render supplies. Use UnityWebRequest and JSON. Only the login route accepts a PIN. For the remaining routes include the Authorization header shown below. All POST requests use Content-Type application/json.

```text
Authorization: Bearer <token returned by participant-login>
```

| Method and path | Input |
| --- | --- |
| POST /participant-login | team_id and pin, both strings |
| POST /session-start | request_id, a new UUID for each logical start request |
| GET /session-state?session_id=... | Current session UUID as the query value |
| POST /session-state | session_id as a JSON field, an alternative for Unity |
| POST /heartbeat | session_id |
| POST /module-complete | session_id, module_number and event_id |
| POST /wrong-attempt | session_id, module_number and event_id |
| POST /session-abort | session_id and event_id |

Example login body with fictional credentials

```json
{"team_id":"QM-001","pin":"00123456"}
```

Keep leading zeros. The reply includes token, expires_at, team_id and team_name. Retain the token in memory across scenes. Do not print the token, PIN, login request or response to Unity logs. A new sign-in revokes that team's previous token.

In **Admin → Settings**, start the round before allowing attempts. After login and asset loading, send **/session-start**. Starting an official attempt starts the timer. The server can also return an existing attempt with the same deadline. Only enable gameplay if status is playing. The other statuses are completed, time_expired, penalty_limit_reached and aborted.

Generate IDs with Guid.NewGuid().ToString(). Reuse the exact same event_id on a retry. Never retry a timed-out gameplay request with a fresh ID. Send module numbers 1 Wire, 2 Maze, 3 Password, 4 Memory and 5 the remaining puzzle. Send each wrong attempt once. Supabase calculates marks from completed modules. Each is worth 100 and penalties deduct zero. A repeated request can return result duplicate, already_completed or session_ended. Always use the returned snapshot.

Send **/heartbeat** at the interval returned in heartbeat_seconds. Use remaining_seconds and deadline for the timer. On reconnect, fetch session state and restore solved modules, penalties and elapsed time. Closing the game or going offline does not stop the timer. A successful login alone does not start it.

## Browser access and troubleshooting

- A native Windows build does not need a browser origin. For a hosted WebGL build, set WEBGL_ORIGINS in Render's Environment tab to the exact game origin, such as https://example.netlify.app. For several origins use commas. Local testing can use http://localhost:5173. Omit paths. Redeploy after changing settings.
- HTTP 400 or 415 indicates invalid fields, UUIDs, PIN format or content type. HTTP 401 means sign in again. HTTP 403 can indicate a disabled team or blocked WebGL origin. HTTP 404 means the path or session is unknown. HTTP 409 can mean a closed round, archived attempt or reused event ID for a different action. HTTP 429 means wait before trying again. For 502, 503 or 504, check the Supabase settings and service logs, then retry transient errors with the original IDs.
- **/health** checks the Node process. **/ready** checks whether the live Supabase game RPC responds to a request with no session token. The SQL returns before any team lookup. The check is cached for 15 seconds. It never starts a game.
- The Free web service can sleep after 15 minutes without incoming traffic. Open **/ready** before a rehearsal and shortly before the round. Allow for startup delay and test the event network. Never begin the Unity countdown before the server accepts an attempt.
- For the first real rehearsal use a dedicated test team. Real gameplay requests write official attempts. Watch its status change in Live monitor and verify that a completed module adds exactly 100 marks. Avoid using a competing team's credentials for testing.
- This API maps Unity events to the existing RPCs. The rules and account checks remain in Supabase. This service does not independently validate a puzzle solution. Supervise play. The original Supabase RPCs remain reachable. The current SQL login limits also apply when several clients share one outbound IP.

## References

- [Render web services](https://render.com/docs/web-services)
- [Blueprints](https://render.com/docs/infrastructure-as-code)
- [Free service limits](https://render.com/docs/free)
- [Supabase publishable keys](https://supabase.com/docs/guides/getting-started/api-keys)
