# Architecture

## Overview

```mermaid
flowchart LR
  subgraph Browser
    UI[React app<br/>supplied UI, Tailwind]
    WSC[WebSocket client<br/>resumes from last seq]
  end

  subgraph Server[Node process]
    API[Express REST API<br/>auth, predictions, chat, ask]
    HUB[WebSocket hub<br/>replay, then live]
    SIM[Simulator<br/>one ball every 3 s]
    AI[AI helpers<br/>commentary, moderation, analyst line]
    LIM[In-memory limiters]
  end

  DB[(SQLite<br/>WAL mode)]
  LLM[(Groq LLM<br/>optional)]

  UI -->|REST| API
  UI --> WSC
  WSC <-->|/ws?matchId&since| HUB
  SIM -->|insert ball| DB
  SIM -->|scores finished overs| DB
  SIM --> HUB
  SIM -->|queue commentary| AI
  API --> DB
  API --> AI
  API --> LIM
  HUB --> DB
  AI -->|timeout, fallback| LLM
  AI -->|commentary row| DB
```

One Node process serves the REST API, the WebSocket and the simulator. The React app is built into `client/dist`
and served by the same process. In development, Vite proxies `/api` and `/ws` to the backend.

## Request and event flow

1. **Delivery.** The simulator computes the next delivery from the stored state (`innings.js`), inserts it,
   scores any over that has just finished, broadcasts the ball and the scoreboard, and queues a commentary line.
2. **Commentary.** The commentary queue runs after the ball is already stored. If the model is slow, offline or
   invents a number, the template line is stored instead. The feed is never held up.
3. **Live fans.** The hub sends each new ball and scoreboard to every socket in the match room.
4. **Actions.** REST requests check the token, then the role (on the server, every time), then the rules
   (for example, a prediction is only accepted for the open over).

## Data model

| Table | Key columns | Notes |
| --- | --- | --- |
| `users` | `id`, `email` (unique), `name`, `password_hash`, `role` (`fan` or `admin`) | Passwords are hashed with bcrypt (bcryptjs). The role is read from the database on each request. |
| `matches` | `id` (text, e.g. `demo`), `title`, `series`, `venue`, `status` | |
| `balls` | `seq` (autoincrement primary key), `match_id`, `innings`, `over` (0-based), `batter`, `non_striker`, `bowler`, `runs_off_bat`, `extra_type`, `extra_runs`, `is_legal`, `wicket_kind`, `dismissed` | `seq` is the ordering and replay key. Indexed on `(match_id, seq)`, `(match_id, innings, seq)` and `(match_id, innings, over)`. |
| `commentary` | `seq` (primary key, references `balls`), `text`, `source` (`llm` or `template`) | Kept apart from `balls` so a late line never rewrites a delivery. |
| `predictions` | `match_id`, `user_id`, `innings`, `over`, `bucket`, `points` (null until scored) | Unique on `(match_id, user_id, innings, over)`: one call per fan per over. |
| `scored_overs` | `(match_id, innings, over)` primary key, `runs` | Records that an over has been scored, so scoring runs once. |
| `chat_messages` | `id`, `match_id`, `user_id`, `text` | Indexed on `(match_id, id)`. |

Innings, batters, bowlers, the scoreboard and the next-ball context are not stored. They are derived from the
balls by `scoring.js` and `innings.js`. This keeps one source of truth: the deliveries.

## Key decisions and trade-offs

**SQLite with synchronous access (better-sqlite3).** Every write and read is on one thread, so the reconnect
replay and the join to the live room happen in one block that nothing can interrupt. The cost is that one
process is the only writer, which caps throughput (see below). For a single demo match this is the right trade.

**Sequence numbers from the database, not the clock.** `seq` is an autoincrement key. The client resumes from
the last `seq` it saw, so ordering and gaps are defined by the data, not by timing.

**Derived state, not stored state.** The scoreboard is recomputed from the balls. It costs CPU on each ball but
removes a class of bugs where two copies of the score disagree.

**Predictions scored from the deliveries.** An over is scored when its sixth legal delivery is stored. The
simulator also re-checks the last over on each tick, so a restart cannot leave an over unscored.

**Fail closed on moderation.** If the moderation model errors, the chat message is refused (503), not posted.
Without a key, a keyword list decides instead.

**Commentary never blocks.** Commentary is queued after the delivery is stored. If the queue is backed up beyond
ten lines, new lines use the template immediately.

**Fictional teams.** The demo teams are invented so that nobody mistakes the simulation for a real match.

**bcryptjs instead of bcrypt.** Same algorithm, pure JavaScript, no native build step. A native build would be
faster; that is a deliberate trade for easier setup.

## Walkthrough answers

### 1. Reconnect replay

A client connects with `/ws?matchId=demo&since=N`. The hub, in one synchronous block:

1. reads every ball with `seq > N`, and sends them in order;
2. sends the current scoreboard;
3. adds the socket to the match room.

Because better-sqlite3 is synchronous and the simulator writes on the same thread, no ball can be stored or
broadcast between steps 1 and 3. So the client gets every missed ball, then every live one, with no gap and no
double.

The hub also tracks the last `seq` it has sent to each socket, so a live broadcast skips anything the replay
already covered. The client keeps its own copy keyed by `seq`, so a duplicate is ignored. When the connection
drops, the client reconnects with the last `seq` it has, backing off from 1 s to 10 s. An unknown match or a bad
cursor is closed with code 1008, and the client stops retrying instead of looping.

Tested: the replay tests reconnect a client part way through, check that it receives exactly the missing balls
and then the live ones, and check that `since=0` returns the whole history. In the browser, I stopped the server
for several seconds: the page showed the reconnecting banner, and after the restart the status returned to live.
The stored sequence was checked afterwards: 83 deliveries, no gaps, no duplicates.

### 2. Preventing invented statistics

Ask the Match answers only from the database.

- Each question is matched to a known topic (score, top scorer, run rate, wickets, last over, batting).
  The answer is computed from the stored deliveries.
- A question outside those topics gets a fixed refusal that lists what can be asked. It does not guess.
- The LLM, when configured, is shown only the facts the database returned, and is asked to phrase them. Its line
  is dropped if it contains a number that is not in those facts.
- Without a key, the analyst line is absent and the UI says so. It is not filled in from memory.

Test coverage: each factual answer is checked against an independent recount from the raw deliveries; a
refusal is checked for an unrelated question; an analyst line that adds a number is checked to be dropped.

Known gap: the number guard does not check names. A model could name a player who does not exist. This is why
the analyst line is labelled as commentary and the facts sit beside it, not in place of it.

### 3. What breaks first at 100,000 fans

Nothing here has been load tested, and this build is not claimed to support 100,000 fans. The list below is
reasoning about the design, in the order I expect things to fail.

1. **Polling reads.** Each open page polls the predictions, leaderboard and scoreboard every 10 s. At 100,000
   open pages that is roughly 10,000 requests per second, and the leaderboard query groups every prediction for
   the match on every call. This is probably the first failure. Mitigation: cache the leaderboard and the
   predictions summary once per over (they change only when an over is scored or a call is placed), and push
   them over the WebSocket rather than polling.
2. **Fan-out from one process.** Each ball is sent to every socket in one event loop. With the scoreboard sent
   after every ball, that is about two messages per socket every 3 seconds. Sockets, memory and the send loop all
   live in one process. Mitigation: several gateway processes behind a pub/sub bus, with sticky connections.
3. **Chat moderation.** At the chat limit, 100,000 fans could send tens of thousands of messages per second, and
   each one waits on an LLM call. The provider's rate limit would be hit almost immediately. Mitigation: a cheap
   local filter first, the LLM only for messages it flags, and a queue with back-pressure.
4. **Single SQLite writer.** Predictions and chat writes all go through one writer. Mitigation: move to a
   server database such as Postgres, and batch prediction writes.
5. **In-memory limiters.** The rate-limit maps live in one process and never evict old keys, so memory grows
   with users. Behind a shared proxy, the Ask limiter would see one IP for everyone. Mitigation: a shared store
   such as Redis, a proper key eviction policy, and the real client address from the proxy.
6. **Auth lookup on every request.** `requireAuth` reads the user row each time, so the database handles one
   query per authenticated request. Mitigation: a short cache of the user record, with the token's role checked
   against it.

Before any claim of 100,000-fan support, the next step is a load test against a copy of the deployment,
measuring the polling endpoints, WebSocket fan-out, and chat moderation latency.

## Not in this build

- A WebSocket heartbeat (ping/pong) to detect dead connections.
- Real-time push of predictions and the leaderboard (currently polled every 10 s).
- Automated frontend tests.
- Live LLM calls, which need a `GROQ_API_KEY` and have not been exercised in this build.
