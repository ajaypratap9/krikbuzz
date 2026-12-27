# Krikbuzz

Real-time cricket match centre with live scores, ball-by-ball updates, over predictions, fan chat, and AI commentary.

**Live demo:** https://krikbuzzbyajay.onrender.com/

## About

Krikbuzz is a mobile-first cricket app. Fans can follow a live match ball by ball, predict how many runs will come in an over, chat with other fans, and ask questions about the match. The app also shows real series, matches, and player profiles.

Scores update over WebSocket, so there is no need to refresh the page. If the connection drops, the client reconnects and replays the balls it missed, in order, without gaps or duplicates.

## Features

- **Live match centre** — ball-by-ball score updates over WebSocket, with reconnect replay using a `since=<seq>` cursor
- **Cricket scoring engine** — handles wides, no-balls, byes, leg-byes, free hits, strike rotation, maidens, current run rate, and target chase results
- **Over predictions** — predict the runs in an over (0-5, 6-10, or 11+) before it starts; points are 10 for an exact bucket, 3 for an adjacent one, and 0 for a miss
- **Live leaderboard** — prediction standings update in real time
- **Fan chat** — rate-limited (5 messages per 10 seconds) with two-tier moderation for abusive text
- **AI commentary** — one-line commentary for each ball, generated in the background so it never blocks the live feed
- **Ask the Match** — ask a question about the match and get an answer checked against the recorded match data
- **Innings summaries** — three key highlights generated for each innings
- **Real cricket data** — series, matches, scorecards, head-to-head records, and player career profiles from BigBallsData
- **Charts** — Manhattan and Worm charts, plus a win probability bar
- **Accounts** — sign up and log in with JWT auth; admin and fan roles are enforced on the server
- **Web push** — get a notification when a wicket falls
- **PWA support** — installable app with an offline scorecard snapshot
- **Voice input** — ask match questions by voice and hear answers read aloud

## Tech Stack

| Part | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite 7 |
| Backend | Node.js, Fastify 5, native `ws` WebSocket hub |
| Database | PostgreSQL with Drizzle ORM |
| Cache / messaging | Redis (Pub/Sub, replay buffer, rate limits, leader lock) |
| AI | Groq API (`llama-3.3-70b-versatile`, `llama-3.1-8b-instant`) |
| Validation | Zod |
| Package manager | pnpm (workspace / monorepo) |
| Deployment | Docker, Nginx, Render |

## Project Structure

```text
krikbuzz/
  apps/
    web/          # React + Vite frontend (PWA)
    api/          # Fastify REST API + WebSocket hub
  packages/
    shared/       # Shared cricket scoring engine and types
  infra/          # Docker Compose files and Nginx config
  tests/          # Unit, contract, and load tests
  ARCHITECTURE.md # Design notes and diagrams
  Dockerfile
  render.yaml     # Render deployment blueprint
```

## Getting Started

### Prerequisites

- Node.js 22 or newer
- pnpm
- Docker or Podman (for PostgreSQL and Redis)

### Local Setup

1. Clone the repo and install dependencies:

   ```bash
   git clone https://github.com/ajaypratap9/krikbuzz.git
   cd krikbuzz
   pnpm install
   ```

2. Create your environment file and add your API keys:

   ```bash
   cp .env.example .env
   ```

   Set `GROQ_API_KEY` and `BIGBALLSDATA_API_KEY` in `.env`.

3. Start PostgreSQL and Redis, then run migrations and seed data:

   ```bash
   docker compose -f infra/docker-compose.yml up -d
   pnpm db:migrate
   pnpm db:seed
   ```

4. Run the API and the frontend in two terminals:

   ```bash
   # Terminal 1 - API and WebSocket hub on port 4000
   pnpm dev:api

   # Terminal 2 - frontend on port 5173
   pnpm dev:web
   ```

   Open http://localhost:5173 in your browser.

### Useful Scripts

| Command | What it does |
|---|---|
| `pnpm dev:api` | Run the API in development mode |
| `pnpm dev:web` | Run the frontend in development mode |
| `pnpm build` | Build all workspace packages |
| `pnpm typecheck` | Type-check all workspace packages |
| `pnpm db:migrate` | Run database migrations |
| `pnpm db:seed` | Seed demo data |
| `pnpm test:unit` | Run unit tests |
| `pnpm test:contract` | Run API contract tests |
| `pnpm test:load` | Run the WebSocket load test |
| `pnpm test:all` | Run all test suites |

## Deployment

The live app runs on Render: https://krikbuzzbyajay.onrender.com/

The `render.yaml` blueprint in this repo sets up the web service along with PostgreSQL and Redis. Set `GROQ_API_KEY` and `BIGBALLSDATA_API_KEY` as environment variables in the Render dashboard before deploying.

For a two-instance setup behind Nginx, use the cluster compose file:

```bash
docker compose -f infra/docker-compose.cluster.yml up --build -d
```

This runs PostgreSQL, Redis, two API instances, Nginx, and the web app on http://localhost:8080. Redis Pub/Sub keeps both API instances in sync.

## Architecture

See [ARCHITECTURE.md](ARCHITECTURE.md) for diagrams and notes on the reconnect replay design, the AI answer checking, and the scaling plan.

## Author

**Ajay Pratap Singh** — [@ajaypratap9](https://github.com/ajaypratap9)

## License

This project is licensed under the [MIT License](LICENSE).
