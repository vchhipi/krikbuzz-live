# Krikbuzz Live

A live cricket match centre. One Node/Express backend and one React frontend, backed by SQLite.
The `demo` match is always running: the simulator bowls one delivery every three seconds, forever,
whether or not anyone is watching.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the design, data model, trade-offs and the walkthrough answers.

## Setup

Requirements: Node.js 18 or newer (tested on Node 22).

```bash
npm install
cp .env.example .env        # then edit JWT_SECRET and, if you like, the admin password
npm run build               # builds the React app into client/dist
npm start                   # http://localhost:3000
```

For frontend development, run the backend with `npm start` and, in another terminal, `npm run dev`.
Vite serves the app on http://localhost:5173 and forwards `/api` and `/ws` to port 3000.

Run the tests with:

```bash
npm test
```

## Environment variables

| Name | Required | Purpose |
| --- | --- | --- |
| `PORT` | no | HTTP port, default 3000 |
| `JWT_SECRET` | yes, for any shared use | Signs login tokens. A development fallback exists, so always set your own. |
| `DB_PATH` | no | SQLite file, default `./data/krikbuzz.db` |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | no | Admin account created at startup if it does not exist |
| `GROQ_API_KEY` | no | Enables the LLM features. Without it, the fallbacks below are used. |
| `GROQ_MODEL` | no | Model name, default `llama-3.1-8b-instant` |
| `AI_TIMEOUT_MS` | no | Time an AI call may take before its fallback is used, default 2500 |

Secrets are read only from the environment. Nothing is hardcoded, and the admin password never
appears in frontend code. `.env` is git-ignored.

## Test logins

| Role | Email | Password | Notes |
| --- | --- | --- | --- |
| Admin | `admin@krikbuzz.local` | `admin12345` | From `.env.example`. Created at startup. Can use Simulate next ball. |
| Fan | (create one) | at least 8 characters | Use **Sign in → New here? Create an account**. Fans cannot simulate. |

The admin password above is for local development only. Change it before sharing a server.

## Feature status

| Feature | Status | Notes |
| --- | --- | --- |
| Always-live `demo` match, one ball every 3 s, looping | Done | Runs in the server process |
| WebSocket `/ws?matchId=demo&since=<seq>` with replay, then live | Done | Replays every missed delivery in order, then streams live ones |
| Reconnect with the last seen seq | Done | Frontend backs off 1 s → 10 s and resumes from its last seq |
| Sign up, sign in, JWT, roles (`fan`, `admin`) | Done | Role is checked on the server for every admin route |
| `POST /api/matches/:id/simulate` (admin only) | Done | `pause`, `resume`, `next` |
| Predictions: 0–5, 6–10, 11+, one per fan per over | Done | Locked when the over starts, scored when it ends: 10 exact, 3 adjacent, 0 otherwise |
| Leaderboard | Done | Ordered by points, then correct calls, then name |
| Fan chat, 5 messages per 10 s | Done | 429 with `Retry-After` when over the limit |
| Chat moderation | Done, with fallback | 422 when blocked, 503 when the LLM check fails (fail closed) |
| AI commentary, one line per ball | Done, with fallback | Asynchronous. Template line when the LLM is off, slow or invents a number |
| Ask the Match | Done | Answers come from the database. The LLM only rewords them. Unsupported questions are refused. |
| Frontend (supplied UI, connected to the APIs) | Done | Loading, empty, error and reconnecting states. Responsive. |

Not done or not verified:

- **Load testing.** Nothing here has been load tested. This build is not claimed to handle 100,000 fans. See the "What breaks first" section of ARCHITECTURE.md.
- **Live LLM calls.** The Groq integration is written and configurable, but this build was tested without a `GROQ_API_KEY`. The fallbacks were exercised. The live model path was not.
- **Automated frontend tests.** The UI was checked by driving headless Chrome through sign-up, predictions, chat, Ask, admin simulate and a server restart. Those checks are not committed as a test suite.

## Endpoints

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET | `/api/health` | none | `{ "status": "ok" }` |
| POST | `/api/auth/signup` | none | `{ token, user }`, 201 |
| POST | `/api/auth/login` | none | `{ token, user }` |
| GET | `/api/auth/me` | token | `{ user }` |
| GET | `/api/matches` | none | List of matches |
| GET | `/api/matches/:id` | none | Match details, teams, latest seq, scoreboard |
| GET | `/api/matches/:id/balls?since=` | none | `{ balls: [...] }` in seq order |
| GET | `/api/matches/:id/scoreboard` | none | Scoreboard and latest seq |
| POST | `/api/matches/:id/simulate` | admin | `{ action: "pause" \| "resume" \| "next" }` |
| GET | `/api/matches/:id/predictions/current` | optional | Open over, crowd split, your pick |
| POST | `/api/matches/:id/predictions` | fan | `{ innings, over, bucket }`, `over` is 0-based |
| GET | `/api/matches/:id/leaderboard` | none | `{ leaderboard: [...] }` |
| GET | `/api/matches/:id/chat` | none | Recent messages |
| POST | `/api/matches/:id/chat` | fan | `{ text }`, 201, 422 if blocked, 429 if too fast, 503 if moderation is down |
| POST | `/api/matches/:id/ask` | none | `{ question }` → `{ answer, analysis, grounded }`. 10 questions per minute per IP. |

## AI usage log

This section records every place the product uses AI, and what happens without it.

| Feature | Model and provider | When it runs | Without a key |
| --- | --- | --- | --- |
| Ball commentary | Groq, `GROQ_MODEL` (default `llama-3.1-8b-instant`) | After each delivery, asynchronously, one line | A template line, labelled "Auto line" in the UI. Never blocks the feed. |
| Chat moderation | Same model, asked for ALLOW or BLOCK | Before each chat message is saved | A keyword list decides instead. |
| Ask the Match analyst line | Same model, given only the facts the database returned | After a grounded answer | No analyst line. The UI says so. |

Guardrails on the AI output:

- Commentary and analyst lines are rejected if they contain a number that is not in the facts they were given.
- A chat moderation error refuses the message (503). It does not let the message through.
- Every AI call has a timeout (`AI_TIMEOUT_MS`), after which the fallback is used.

Build-time AI use: the code, tests and this documentation were written with Claude (Anthropic) assisting. No AI output is used at runtime unless `GROQ_API_KEY` is set.

## Known limitations

- **No WebSocket heartbeat yet.** A connection that dies without a TCP close is only noticed when a send fails. Adding ping/pong is the next step.
- **Single process.** The rate limiters, the WebSocket room list and the simulator all live in one Node process. Running two processes would split them.
- **Ask is pattern-based.** It answers the topics it knows (score, top scorer, run rate, wickets, last over, batting) and refuses everything else. It does not understand arbitrary questions.
- **The number guard does not check names.** The guard blocks an AI line that invents a number, but a model could still invent a player name. The analyst line is optional and labelled, but treat it as commentary, not as data.
- **Keyword moderation is minimal.** Without a key, chat moderation is a short list of slurs. It will miss most abuse.
- **Teams are fictional.** The demo teams are "Northern Kings" and "Southern Strikers", so the simulated match is not mistaken for a real one. Change them in `server/innings.js`.
- **The supplied hero image is a real stadium photo.** The featured boundary uses a photo that shows a real player. It is captioned as illustrative. Replace it before any public use.
- **Google Fonts** load from the web. Without them, the page falls back to system fonts.
- **Password hashing uses `bcryptjs`** (pure JavaScript), not the native `bcrypt` package. It is the same algorithm, chosen so the project installs without a native build step.
