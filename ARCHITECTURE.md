# Krikbuzz Live — System Architecture & Engineering Deep Dive

**Krikbuzz Live** is a horizontally scalable, fault-tolerant real-time cricket match centre engineered around sub-second WebSocket delivery, zero-gap reconnect catch-up, deterministic cricket scoring, and hallucination-proof AI features.

---

## 1. High-Level System Architecture

```mermaid
flowchart LR
    Client["Mobile / Desktop PWA\n(React 19 · Tailwind · SW · IndexedDB · Voice)"]
    Nginx["Nginx L7 Reverse Proxy\n(least_conn · /api/* & WS /ws upgrade)"]
    API1["API + WS Hub (api-1)\nFastify · native ws · Simulator Leader"]
    API2["API + WS Hub (api-2)\nFastify · native ws · Standby Leader"]
    Redis[("Redis 7/8\nPub/Sub Bus · ZSET Replay Ring\nLua Sliding Window · Leader Lock\nAI & BigBallsData Cache")]
    PG[("PostgreSQL 16\nACID Sequence · Predictions\nUsers · Chat · Push Subs")]
    Groq["Groq Cloud LLM\nllama-3.1-8b-instant (Commentary/Mod)\nllama-3.3-70b-versatile (Ask/Summary)"]
    BBS["BigBallsData Cricket API\nReal Series · Fixtures · Scorecards\nLive State · H2H · Player Career"]

    Client <-- "HTTPS / WSS" --> Nginx
    Nginx <--> API1
    Nginx <--> API2
    API1 <--> Redis
    API2 <--> Redis
    API1 <--> PG
    API2 <--> PG
    API1 -. "Async + Circuit Breaker" .-> Groq
    API2 -. "Async + Circuit Breaker" .-> Groq
    API1 -. "2-Tier Cached Read-Through" .-> BBS
```

### Core Architectural Invariants
1. **Live Feed Never Blocks on AI (`M3` + `M6a`):** Ball delivery commits to PostgreSQL (`<5ms`), updates the Redis replay `ZSET`, and publishes `{ type: "ball", seq, ... }` to Redis Pub/Sub immediately. Groq commentary and Web Push run asynchronously via `queueMicrotask` with a bounded concurrency cap (`MAX_INFLIGHT_COMMENTARY = 4`), `1.6s` timeout, and deterministic fallback, then emit a `{ type: "commentary", seq, commentary }` delta.
2. **Single Source of Truth Domain Engine (`packages/shared`):** All cricket laws (legal balls vs `WD`/`NB`, Free Hit carryover, `B`/`LB` bowler-run exclusion, strike swaps, maidens, `0.5 -> 1.0` overs, target chase termination, prediction over-locks, `10/3/0` scoring) live in one pure, unit-tested TypeScript package shared by backend simulation, transaction validation, and UI types.
3. **2-Instance Horizontal Scale (`G1`):** Multiple stateless API+WS Hub instances (`api-1`, `api-2`) share state exclusively through PostgreSQL and Redis. A client connected to `api-2` receives balls committed on `api-1` in milliseconds over Redis Pub/Sub, while a distributed Lua-backed lease (`kb:sim:leader:demo`) guarantees exactly one instance advances the `demo` simulator loop.

---

## 2. Data Model & Monotonic Sequencing

| Table | Key Columns & Integrity Guarantees |
|---|---|
| `users` | `id (uuid PK)`, `email (unique)`, `password_hash (bcrypt)`, `name`, `role ('fan' \| 'admin')` — `POST /api/auth/signup` strictly hardcodes `role = 'fan'`. |
| `matches` | `id (text PK)`, `cycle`, `last_seq`, `max_overs`, `status`, `rosters_json`, `scoreboard_json`. Locked with `SELECT ... FOR UPDATE` during every delivery to guarantee gapless `seq` assignment. |
| `balls` | `match_id`, `cycle`, `seq`, `innings`, `over_no`, `ball_in_over`, `runs`, `runs_off_bat`, `extra_type`, `is_legal`, `is_wicket`, `commentary`, `scoreboard_json`. **`UNIQUE(match_id, seq)`** + index `(match_id, cycle, seq)`. |
| `predictions` | `match_id`, `cycle`, `user_id`, `innings`, `over_no`, `bucket ('0-5' \| '6-10' \| '11+')`, `points_awarded`, `scored_at`. **`UNIQUE(match_id, cycle, user_id, innings, over_no)`** prevents double picks even under concurrent HTTP races. |
| `chat_messages` | `id`, `match_id`, `user_id`, `user_name`, `text`, `created_at` indexed by `(match_id, created_at)`. |
| `innings_summaries` | `match_id`, `cycle`, `innings`, `summary`, `highlights_json` (`UNIQUE(match_id, cycle, innings)`). |
| `push_subscriptions` | `endpoint (unique)`, `match_id`, `p256dh`, `auth`, `user_id` for VAPID Web Push alerts on wickets. |
| `real_api_cache` | `cache_key (PK)`, `payload_json`, `fetched_at` — persistent DB backup behind Redis cache for BigBallsData resilience. |

### Continuous `demo` Loop Without Breaking `since=<seq>`
When `demo` finishes Innings 2, it holds the final result for ~12.5 seconds (`5` ticks), then increments `matches.cycle` and resets `scoreboard_json` to `0/0 (0.0 ov)` — **while keeping `balls.seq` strictly monotonically increasing (`seq = prevMax + 1`)**:
- `GET /api/matches/:id/balls?since=<seq>` filters by `cycle = current_cycle AND seq > since`, ensuring scorecard reconciliation from `since=0` is exact to the current cycle.
- Connected sockets receive `{ type: "match_reset", cycle, match, scoreboard }` and continue consuming monotonically increasing `seq` values with zero sequence collision.

---

## 3. Walkthrough Deep Dive #1: Zero-Gap Reconnect Replay

```mermaid
sequenceDiagram
    participant Client
    participant Hub as WsHub (api-2)
    participant Redis as Redis Pub/Sub + ZSET
    participant PG as PostgreSQL

    Note over Client: Network drops at seq=10
    Note over Hub,PG: Balls 11, 12, 13 committed while offline
    Client->>Hub: Connect WS /ws?matchId=demo&since=10
    Note over Hub: State = REPLAYING (lastSentSeq = 10)
    Hub->>Redis: SUBSCRIBE kb:match:demo (FIRST!)
    Note over Hub: Ball 14 arrives via Pub/Sub -> queued in liveBuffer!
    Hub->>Redis: ZRANGEBYSCORE kb:replay:balls:demo (10 +inf
    alt Cache covers since=10 without eviction gap
        Redis-->>Hub: Balls [11, 12, 13]
    else Cache miss or partial eviction
        Hub->>PG: SELECT * FROM balls WHERE cycle=current AND seq > 10 ORDER BY seq ASC
        PG-->>Hub: Balls [11, 12, 13]
    end
    Hub-->>Client: Send ball 11, 12, 13 (lastSentSeq = 13)
    Hub->>Hub: drainReplayBuffer(liveBuffer, 13) -> deduplicate seq <= 13, sort ASC
    Hub-->>Client: Send ball 14 (lastSentSeq = 14)
    Note over Hub: State = LIVE (pre-serialized fan-out + 20s ping + 512KB backpressure guard)
```

Why there are **zero gaps and zero duplicates**:
1. **Subscribe before Read:** The socket registers in the room and subscribes to `kb:match:<id>` *before* querying Redis/Postgres. Any ball emitted during the historical fetch is captured in `session.liveBuffer`.
2. **Gap-Safe Redis Ring Buffer:** `kb:replay:meta:<id>` tracks `cycle`, `cycleStartSeq`, and `minSeq`. Cache reads are used only when `sinceSeq >= meta.minSeq - 1 || meta.minSeq === meta.cycleStartSeq`; otherwise the hub transparently falls back to PostgreSQL.
3. **Watermark Deduplication:** `drainReplayBuffer()` sorts buffered live events by `seq ASC` and drops any `seq <= session.lastSentSeq` from the overlap window before transitioning the socket to `LIVE`.
4. **Slow-Consumer Protection:** Each broadcast message is serialized once per Redis message (`rawPayload`), and sockets exceeding `512 KB` in `ws.bufferedAmount` are cleanly evicted (`1013`) so one stalled mobile device never degrades the event loop for everyone else.

---

## 4. Walkthrough Deep Dive #2: Zero-Hallucination Grounded AI

```mermaid
flowchart TD
    Q["POST /api/matches/:id/ask\n'Who is the top scorer?'"] --> C{"Redis Stampede Cache?\nmatchId:cycle:lastSeq:sha1(q)"}
    C -- Hit --> R1["Return Cached Verified Answer"]
    C -- Miss --> U{"Unsupported Metric?\n(km/h, Hawk-Eye, weather,\nodds, external career, future win)"}
    U -- Yes --> Ref["Explicit Guardrail Refusal\n(supported: false)"]
    U -- No --> FS["Build Deterministic MatchFactSheet\nfrom Postgres Scoreboard + Recent Balls\n+ Build allowedNumbers Whitelist"]
    FS --> G["Groq llama-3.3-70b-versatile\n(JSON mode, temperature=0)"]
    G --> V{"verifyGroundedNumbers()\nEvery digit in answer\nin allowedNumbers?"}
    V -- Yes --> OK["Cache & Return (groq-verified)"]
    V -- "No / Timeout / No Key" --> Det["Deterministic Grounded Synthesizer\n(fact-sheet.ts)"]
    Det --> OK2["Cache & Return"]
```

How hallucination is structurally prevented:
1. **Pre-Computed Closed-World Fact-Sheet:** The LLM never performs cricket arithmetic or scans raw text logs; PostgreSQL + `@krikbuzz/shared` pre-compute exact batting/bowling figures, extras, FOW, run rates, and top performers (`apps/api/src/modules/ai/fact-sheet.ts`).
2. **Explicit Refusal Boundary:** Questions requesting unrecorded data (bowling speed `km/h`, Hawk-Eye pitch maps, stadium weather, bookmaker odds, external career records, or future outcome predictions) are intercepted immediately and refused clearly (`supported: false`).
3. **Post-LLM Numeric Verifier:** `verifyGroundedNumbers()` extracts every numeric token in the LLM output via regex and checks it against `sheet.allowedNumbers`. If Groq invents or rounds a number not present in Postgres state, the response is discarded and replaced by the deterministic grounded synthesizer.
4. **2-Tier Chat Moderation (`M5`):** An atomic **Redis Lua Sliding-Window Rate Limiter** (`5 messages / 10 seconds -> HTTP 429`) executes *before* moderation to protect LLM quota. Clean bursts pass to Tier-1 deterministic profanity/leetspeak normalization (`<1ms`), then Tier-2 Groq (`llama-3.1-8b-instant`) cricket-aware moderation (`HTTP 422` on abuse while permitting cricket metaphors like *"deadly yorker"* or *"smashed"*).

---

## 5. Walkthrough Deep Dive #3: What Breaks First at 100,000 Fans?

Scaling from 50 test clients to **100,000 concurrent fans** exposes four distinct bottlenecks in strict order of arrival:

| Order | Component | Failure Mode at 100,000 Concurrent Fans | Production Mitigation Strategy |
|---:|---|---|---|
| **1 (First to Break)** | **Single-Node WS Fan-out & OS File Descriptors / Nginx Buffers** | A single Node.js process or un-tuned Nginx proxy hits `ulimit -n` / ephemeral port exhaustion (`65k` ports per backend IP), TLS handshake CPU spikes, and `O(N)` `ws.send()` loop time across 100k sockets exceeds the `1s` SLA. | **Horizontally sharded WS Edge Fleet:** Run 15–20 stateless WS edge pods (`~5k–7k` sockets/pod), give Nginx multiple local upstream aliases / direct L4 NLB (`SO_REUSEPORT`), raise `nofile` & `somaxconn`, disable `perMessageDeflate` on tiny ball JSON frames, and keep pre-serialized single-buffer broadcasts. |
| **2** | **PostgreSQL Connection Pool & Lock Contention** | On a network blip or pre-over prediction rush, 100k clients hitting `/api/matches/:id`, `/balls?since=`, or `/predictions` simultaneously exhaust `pg.Pool (max=20)` and cause row lock contention on `matches` and `predictions`. | **PgBouncer + Read Offloading:** Deploy PgBouncer (transaction pooling), serve `GET /api/matches` and `snapshot` via CDN/Redis (`1s` micro-cache), serve `balls?since=` 99.9% from Redis `ZSET` / read replicas, and partition `predictions` by `(match_id, cycle)` or buffer prediction writes through a queue. |
| **3** | **Redis Pub/Sub Global Room Amplification (Chat Storm)** | If 100k fans sit in one chat room and just 1% send 1 message/sec, `1,000 msg/s × 100,000 sockets = 100,000,000 deliveries/sec` saturates Redis single-thread network egress and browser clients. | **Sharded Pub/Sub + Room Partitioning:** Use Redis Cluster Sharded Pub/Sub (`SPUBLISH`/`SSUBSCRIBE`) or Kafka/NATS, shard fan chat into regional/team rooms (`~500–2,000` fans/room), and apply server-side room coalescing/batching (flush chat batches every `200ms`). |
| **4** | **LLM Quota & Stampede on `/ask`** | Simultaneous `"Who is top scorer?"` requests from 10k+ fans or abusive chat floods burn Groq RPM/TPM limits within seconds. | **Already Mitigated in Design + Edge Caching:** Redis cache keyed by `(matchId, cycle, lastSeq, questionHash)` collapses 10,000 identical questions per ball into **1 Groq call**; rate-limiter sits *before* moderation; circuit breaker (`3` failures -> `30s` open) seamlessly degrades to local deterministic grounding (`fact-sheet.ts`). |

---

## 6. External Cricket Data Integration (`BigBallsData`)

`@bigballsdata/sdk` powers both real-world squad/player enrichment and a dedicated **Real Cricket Hub** (`/api/real/*`):
- **Free Tier Guardrails:** BigBallsData Free tier allows `100 req/min` and `2,000 req/day` (without paid `/deliveries` or `/odds`). Krikbuzz wraps every SDK call in a **2-tier read-through cache**:
  1. Redis TTL (`90s` live lists, `120s` match details/scorecards/state/H2H/weather, `900s` series, `1800s` player career profiles).
  2. PostgreSQL `real_api_cache` table fallback so cached fixtures and career profiles remain inspectable even if upstream quotas or network fail.
- **Live Hydration:** The `demo` match automatically hydrates real IPL 2026 player names & UUIDs (e.g., GT vs RCB) so clicking any batter or bowler on the live scorecard opens their authentic BigBallsData multi-format career stats.
