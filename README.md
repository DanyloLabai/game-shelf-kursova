# GameShelf API

A video game library service: add games (data is pulled from [RAWG](https://rawg.io/apidocs)),
track your progress status, ratings and play sessions, view statistics and get recommendations.
**Every API key has its own library**: anyone can get a key and start their own collection.

Coursework for the course "Network Information Technologies".
Labai Danylo, KISK-11, Lviv Polytechnic National University.

- API: `https://api.danylo-labai.politechlinux.webuniverseua.com`
- Documentation (Swagger / OpenAPI): `/docs`, JSON spec: `/docs-json`
- Web interface: `https://danylo-labai.politechlinux.webuniverseua.com`

## Stack

| What | With |
|---|---|
| Language, framework | TypeScript, Node.js 22, NestJS (on top of Express) |
| Database | SQLite (`better-sqlite3`), file `data/gameshelf.db` |
| External source | RAWG Video Games Database API |
| Documentation | `@nestjs/swagger` (OpenAPI 3) |
| Rate limit | `@nestjs/throttler` with a per-key counter |
| Server | Ubuntu 24.04, systemd, Nginx (reverse proxy + HTTPS), Let's Encrypt |

## Authentication

### Getting a key

- **Self-service:** `POST /keys` (public, no key needed) → returns a new key with its own **empty library**.
  The site has a **Get key** button for this. Limit: at most **3 new keys per hour per IP** → `429` + `Retry-After`.
- **By the administrator** on the server: `npm run keys -- create <name>`.

The name is only a label (not a login) and does not have to be unique: the service identifies you by the key.
A key is shown **once** and cannot be recovered, because only its hash is stored.

### Using a key

Every request (except service endpoints and `POST /keys`) must include the header:

```
X-API-Key: gs_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

- No key, or a wrong/revoked key → `401 Unauthorized`.
- Only the **SHA-256 hash** of a key is stored in the database.
- **Data is bound to the key:** games, sessions, stats, recommendations and the request log
  are filtered by `key_id`. Another key's game simply "does not exist" for you → `404`.
  Use the same key on all your devices to see the same library.
- Admin: `npm run keys -- list` lists keys, `npm run keys -- revoke <id>` revokes a key.

## Endpoint map

### Service endpoints (public, no key; not counted towards the required 10)

| Method | Path | Description |
|---|---|---|
| GET | `/` | Service name and link to the docs |
| GET | `/health` | Is the service up (uptime) |
| GET | `/version` | Version from `package.json` + git commit hash (detected automatically) |
| GET | `/author` | Author: name and group |
| GET | `/docs` | Swagger UI: interactive endpoint map |
| GET | `/docs-json` | OpenAPI spec in JSON |

### Getting a key (public)

| Method | Path | Description |
|---|---|---|
| POST | `/keys` | Get a new API key: `{ "name": "Danylo" }` (name optional) → `201 { id, name, key }`. 3 per hour per IP |

### Main endpoints (require `X-API-Key`)

| # | Method | Path | Description |
|---|---|---|---|
| 1 | GET | `/games` | List games. Query: `status`, `q`, `sort` (added/title/rating/released), `order`, `limit`, `offset` |
| 2 | POST | `/games` | Add a game: `{ "rawgId": 3328 }` (data from RAWG) or manually `{ "title": "...", "genres": [...] }` |
| 3 | GET | `/games/:id` | One game |
| 4 | PATCH | `/games/:id` | Update `status`, `rating` (1–10), `platform`, `notes`, `title` |
| 5 | DELETE | `/games/:id` | Delete a game (and its sessions) → `204` |
| 6 | GET | `/search?q=` | Search games in RAWG |
| 7 | GET | `/external/:rawgId` | Game details from RAWG (description, developers, platforms) |
| 8 | POST | `/games/:id/sessions` | Log a session: `{ "minutes": 90, "playedOn": "2026-12-01", "note": "..." }` |
| 9 | GET | `/games/:id/sessions` | Sessions of a game + total time |
| 10 | DELETE | `/sessions/:id` | Delete a session → `204` |
| 11 | GET | `/stats` | Stats: by status, hours, average rating, top games and genres |
| 12 | GET | `/recommendations` | Recommendations from RAWG by favourite genres (excluding games you already have) |
| 13 | GET | `/backlog/random` | Random game with status `backlog` |
| 14 | GET | `/logs` | Your own request log: `?limit=` |
| 15 | GET | `/me` | Who am I: key id, name, number of games in your library |

Game statuses: `backlog`, `playing`, `completed`, `dropped`.

### Response codes

| Code | When |
|---|---|
| 200 / 201 / 204 | Success / created / deleted |
| 400 | Invalid data (DTO validation, malformed JSON) |
| 401 | Missing or wrong `X-API-Key` |
| 404 | Not found |
| 409 | A game with this `rawgId` is already in your library |
| 429 | Rate limit exceeded, or too many new keys from one IP (`Retry-After` header is set) |
| 503 | External source RAWG is unavailable |

## External source: RAWG

- Used by `/search`, `/external/:rawgId`, `/recommendations` and `POST /games` with `rawgId`.
- RAWG responses are cached in memory for 10 minutes; a request times out after 8 s.
- **If RAWG is unavailable** (no network, no key, timeout, 5xx error), these endpoints return `503`,
  while the rest of the API keeps working, because the data of added games (title, genres, cover)
  is already stored in our database.

## Rate limit and logging

- At most `RATE_LIMIT` requests per `RATE_WINDOW_SEC` seconds **per key** across all endpoints
  (60/min by default). Over the limit → `429`. Requests without a key are counted by IP.
- Every request is written to the `request_logs` table: time, key (id and name), method, path, status,
  duration, IP. Rejected requests (401, 429) are logged too. Records older than `LOG_RETENTION_DAYS` days
  are deleted on startup. Via `GET /logs` each key sees only its own requests;
  the full log is visible to the administrator in `journalctl -u gameshelf`.

## How a request reaches the app

```
Client ──HTTPS:443──► Nginx ──HTTP──► 127.0.0.1:3000 NestJS
                       │                  │
                       │ TLS certificate  ├─ request logger   (log)
                       │ Let's Encrypt    ├─ ApiKeyGuard       (401)
                       │ 80 → 301 https   ├─ KeyThrottlerGuard (429)
                       │                  ├─ ValidationPipe    (400)
                       │                  └─ Controller → Service → SQLite / RAWG
```

## Running locally

```
npm install
copy .env.example .env        # put your RAWG_API_KEY here
npm run build
npm run keys -- create local  # get a key
npm start                     # or npm run dev for auto-restart
```

Open `http://127.0.0.1:3000/docs` → Authorize → paste the key.

Example:

```
curl -H "X-API-Key: gs_..." "http://127.0.0.1:3000/search?q=witcher"
curl -X POST -H "X-API-Key: gs_..." -H "Content-Type: application/json" -d "{\"rawgId\":3328}" http://127.0.0.1:3000/games
```

## Project structure

```
src/
  main.ts               startup: logging, validation, Swagger, static site
  app.module.ts         root module
  service/              service endpoints /, /health, /version, /author (+ git hash detection)
  auth/                 API keys, ApiKeyGuard, @Public(), @KeyId(), per-key rate limit,
                        POST /keys and GET /me
  database/             opening SQLite, table schema and migration to per-key libraries
  games/                games CRUD
  rawg/                 RAWG client, /search, /external/:rawgId
  sessions/             play sessions
  stats/                /stats, /recommendations, /backlog/random
  logging/              request log and /logs
  cli/keys.ts           command-line key management
web/                    web interface (HTML/CSS/JS)
deploy/                 systemd, Nginx, deploy instructions
```

Deploying to the server: [deploy/DEPLOY.md](deploy/DEPLOY.md).
