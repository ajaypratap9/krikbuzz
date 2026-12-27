# Krikbuzz Live — Real-Time AI Cricket Match Centre

> Mobile-first, horizontally scalable cricket match centre featuring sub-second WebSocket fan-out across 2+ API instances via Redis Pub/Sub, zero-gap `since=<seq>` reconnect replay, deterministic cricket scoring, over predictions & live leaderboard, rate-limited & AI-moderated fan chat, hallucination-proof Groq AI Q&A, real BigBallsData cricket API integration, and PWA Offline + Web Push + Voice bonus capabilities.

---

## Feature Checklist & Engineering Coverage

| Requirement | Implementation Highlights |
|---|---|
| **M1 · Auth & RBAC** | `POST /api/auth/signup` (strictly assigns `role: "fan"`), `POST /api/auth/login`, JWT Bearer auth, server-enforced `requireRole('admin')`, bcrypt password hashing, Helmet + CORS + Zod validation. |
| **M2 · Live Feed & Cricket Rules** | Atomic `seq` allocation (`SELECT ... FOR UPDATE`), pure deterministic cricket engine (`packages/shared`): legal balls vs `WD`/`NB`/`B`/`LB`, `0.5 -> 1.0` overs, Free Hit carryover, odd-run + over-end strike swaps, maidens, `0/0` CRR guard, target chase win detection, and infinite `demo` loop preserving monotonic `seq`. |
| **M3 & G1 · Realtime & Multi-Instance** | Native `ws` Hub scaled across `api-1` and `api-2` via Redis Pub/Sub (`infra/nginx/nginx.conf`). Per-socket **Buffer-During-Replay + Watermark Deduplication** backed by Redis `ZSET` ring buffer (`300` balls) + Postgres fallback. Distributed Redis Lua leader lock prevents duplicate `demo` balls. |
| **M4 · Over Predictions & Leaderboard** | Atomic over-lock (locks on first delivery including wides/no-balls), `UNIQUE(match_id, cycle, user_id, innings, over_no)`, transactional scoring (`10` exact / `3` adjacent / `0` miss), live WS leaderboard updates. |
| **M5 · Fan Chat** | Atomic Redis **Lua Sliding-Window** (`5 msgs / 10s -> HTTP 429` + `Retry-After`) executed *before* 2-tier cricket-aware moderation (Tier-1 regex/leetspeak + Tier-2 Groq `llama-3.1-8b-instant` -> `HTTP 422` on abuse). |
| **M6 & G2 · Grounded AI Features** | Async non-blocking 1-line ball commentary; **"Ask the Match"** powered by Groq `llama-3.3-70b-versatile` + Postgres `MatchFactSheet` + Post-LLM numeric verifier + Redis stampede cache + explicit refusal for unrecorded metrics (`km/h`, weather, Hawk-Eye, odds); G2 3-highlight innings summaries. |
| **M7 · Broadcast UI & Accessibility** | Mobile-first dark stadium SaaS UI (`apps/web`): loading skeletons, per-ball animated stage (`4`, `6`, `W` tumbling stumps, `NB`/`WD`), SVG Manhattan & Worm charts, Win Probability bar, `aria-live` score/wicket announcers, keyboard navigation, and clickable **BigBallsData** Real Cricket Hub & player career profiles. |
| **Bonus (+30)** | **1. Web Push on Wickets** (VAPID + Service Worker), **2. Offline Scorecard PWA** (`manifest.webmanifest` + `sw.js` + IndexedDB snapshot + automatic `since=<seq>` catch-up), **3. Voice "Ask the Match"** (Web Speech API mic + Read-Aloud toggle). |

---

## Repository Structure

```text
krikbuzz-live/
├── apps/
│   ├── api/                 # Fastify REST + native WS Hub + Drizzle PG + Redis + Groq + BigBallsData
│   │   ├── Dockerfile
│   │   └── src/
│   │       ├── config/      # Zod-validated environment configuration
│   │       ├── db/          # Drizzle schema, SQL migrations, seed users
│   │       ├── modules/     # auth, matches + simulator, predictions, chat, ai, push, real-data
│   │       ├── realtime/    # WsHub (Buffer-During-Replay) + Redis Pub/Sub events
│   │       └── redis/       # Client pools, Lua rate limiter, ZSET replay cache, leader lock
│   └── web/                 # React 19 + Vite + Tailwind v4 PWA + SW + IndexedDB + Voice
│       ├── Dockerfile
│       └── public/          # manifest.webmanifest, sw.js, brand SVG logo & favicon
├── packages/
│   └── shared/              # Deterministic cricket engine, Zod schemas, TypeScript contracts
├── infra/
│   ├── docker-compose.yml           # Local dev Postgres 16 + Redis 7
│   ├── docker-compose.cluster.yml   # Full 2-instance API + Nginx + Web + Postgres + Redis cluster
│   └── nginx/nginx.conf             # Least-conn /api and /ws upgrade reverse proxy
├── tests/
│   ├── unit/                # Cricket laws, auth RBAC, WS replay dedup, AI numeric guardrail
│   ├── contract/            # End-to-end API + DB + Redis + WS contract suite
│   └── load/                # 50-concurrent-WS-client benchmark across api-1 & api-2
├── Dockerfile               # Single-container production image (API + WS + built Web PWA)
├── render.yaml              # One-click Render Blueprint (Postgres + Redis + Docker web service)
└── ARCHITECTURE.md          # System design, Mermaid diagrams & 100k-fan bottleneck deep dive
```

---

## API & WebSocket Contract

| Method / Endpoint | Auth | Purpose |
|---|---|---|
| `GET /api/health` | Public | `{ status: "ok", instanceId, db, redis, ws }` |
| `POST /api/auth/signup` | Public | `{ email, password, name }` -> `201 { token, user }` (enforces `role: "fan"`) |
| `POST /api/auth/login` | Public | `{ email, password }` -> `200 { token, user }` |
| `GET /api/matches` | Public | `{ matches: [...] }` (always includes live `"demo"` match) |
| `GET /api/matches/:id/balls?since=<seq>` | Public | `{ balls: [...] }` (active-cycle balls strictly after `seq`, ASC) |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Replays missed `{ type: "ball", seq, ... }` in order before live stream |
| `POST /api/matches/:id/predictions` | Bearer | `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`), `409` on locked/duplicate |
| `GET /api/matches/:id/leaderboard` | Public | `{ leaderboard: [...], currentUser }` |
| `POST /api/matches/:id/chat` | Bearer | `{ text }` -> `429` (`>5 / 10s`), `422` (abusive), `201` + WS fan-out |
| `POST /api/matches/:id/ask` | Public | `{ question }` -> `{ answer, grounded, supported, verifiedNumbers }` |
| `POST /api/matches/:id/simulate` | Admin | Supports `step` (random or deterministic override), `step_over`, `pause`, `resume`, `reset` |
| `GET /api/real/series \| matches \| players/:id` | Public | BigBallsData live/historical series, scorecards, H2H, weather & career profiles |
| `GET /api/push/vapid-key` & `POST /api/push/subscribe` | Public / Opt Bearer | Web Push VAPID key & wicket alert subscriptions |

---

## Quick Start (Local Development)

### 1. Prerequisites & Environment
- Node.js `>= 22`, `pnpm`, Docker / Podman (for PostgreSQL & Redis)

```bash
cp .env.example .env
# Add your GROQ_API_KEY and BIGBALLSDATA_API_KEY inside .env
```

### 2. Boot Database & Run Migrations
```bash
pnpm install
docker compose -f infra/docker-compose.yml up -d
pnpm db:migrate
pnpm db:seed
```

Seeded demo accounts:
- **Admin:** `admin@krikbuzz.live` / `Admin@12345`
- **Fan:** `fan@krikbuzz.live` / `Fan@12345`

### 3. Run API & Frontend in Development
```bash
# Terminal 1 (API + WS Hub + demo simulator on :4000)
pnpm dev:api

# Terminal 2 (Vite PWA on :5173 with proxy to :4000)
pnpm dev:web
```

---

## Full 2-Instance Clustered Deployment (`G1`)

Run **Postgres + Redis + `api-1` + `api-2` + Nginx + Web** on `http://localhost:8080`:

```bash
docker compose -f infra/docker-compose.cluster.yml up --build -d
```

Nginx balances `/api/*` and WebSocket `/ws` upgrades across `api-1` and `api-2` using `least_conn`, while Redis Pub/Sub synchronizes all rooms and `kb:sim:leader:demo` keeps the live `demo` loop single-leader.

---

## Verification & Benchmark Results

Run all automated suites after building:

```bash
pnpm -r build
pnpm typecheck
pnpm test:all
```

Observed results across the full verification suite:
- **Unit Tests (`pnpm test:unit`):** `4` files, `13 / 13` tests passed (cricket rules/edge cases, auth/RBAC, WS replay buffer deduplication, Tier-1 moderation, AI Fact-Sheet & Post-LLM numeric verifier).
- **Contract Tests (`pnpm test:contract`):** `3` files, `8 / 8` tests passed against live PostgreSQL + Redis (health, RBAC, over-lock on wide, duplicate prediction `409`, `10/3/0` scoring, REST & WS `?since=` replay, chat `429`/`422`, async commentary `<1s` non-blocking delivery, G2 3-highlight summary, grounded Ask + refusal, VAPID Web Push).
- **50-Client Multi-Instance WS Benchmark (`pnpm test:load`):** Spawned two real API processes (`api-1` on `:4101` & `api-2` on `:4102`) sharing PostgreSQL + Redis with 50 concurrent WebSocket clients (`25` per instance) + mid-stream cross-instance `?since=` reconnects:
  - `250` ball deliveries measured across 50 clients: **`p50 < 20ms`**, **`p95 < 35ms`**, **`max < 40ms`** (observed `p50 = 17.4ms`, `p95 = 28.7ms`, `max = 29.2ms` — over **30x faster** than the `1,000ms` SLA), with zero gaps and zero duplicates on reconnect.

---

## One-Click / Cloud Production Deployment

### Option A: Render (Unified Web + Postgres + Redis via `render.yaml`)
1. Push repository to GitHub (already configured).
2. In Render Dashboard -> **New +** -> **Blueprint** -> connect `ajaypratap9/krikbuzz`.
3. Render provisions `krikbuzz-db` (PostgreSQL), `krikbuzz-redis`, and builds `./Dockerfile` as web service `krikbuzzbyajay` (`https://krikbuzzbyajay.onrender.com`).
4. Set secret env vars `GROQ_API_KEY` and `BIGBALLSDATA_API_KEY` -> Deploy!

### Option B: Railway (Auto-detects root `Dockerfile`)
1. **New Project** -> **Deploy from GitHub repo** (`ajaypratap9/krikbuzz`).
2. Add **PostgreSQL** and **Redis** plugins in the same project.
3. Set `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `GROQ_API_KEY`, `BIGBALLSDATA_API_KEY`, `NODE_ENV=production`, `SERVE_WEB=1`.

### Option C: VPS / Cloud VM (2-Instance Cluster with Nginx)
```bash
git clone https://github.com/ajaypratap9/krikbuzz.git && cd krikbuzz
cp .env.example .env  # Fill JWT_SECRET, GROQ_API_KEY, BIGBALLSDATA_API_KEY
docker compose -f infra/docker-compose.cluster.yml up --build -d
```

---

## Architecture & Walkthrough Reference

See **[ARCHITECTURE.md](./ARCHITECTURE.md)** for full Mermaid architecture/sequence diagrams and detailed walkthrough explanations covering:
1. **Zero-gap reconnect replay** (`Buffer-During-Replay` + Redis `ZSET` + watermark deduplication)
2. **Zero-hallucination AI** (`MatchFactSheet` + `verifyGroundedNumbers` + refusal boundaries)
3. **What breaks first at 100,000 concurrent fans** and the phased production scaling roadmap.
