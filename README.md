# Shortly - URL Shortener

A simple, self-hosted URL shortener built with Node.js, Express and SQLite.

## Features

- Shorten any http(s) URL to a random 6-character code
- Custom aliases (e.g. `/my-link`)
- Link expiry: never, 1 hour, 1 day, 7 days or 30 days (expired links return 410)
- QR code for every link (view + download as SVG)
- Stats page per link (`/stats/:code`): total clicks, created/expiry dates, clicks-per-day chart for the last 7 days
- Recent links table on the homepage, copy-to-clipboard button
- URL validation, reserved-word protection and basic rate limiting (30 link creations/min per IP,
  with `Retry-After` and `X-RateLimit-*` headers; stale entries are cleaned up every minute)
- Custom 404 and 410 pages, mobile-friendly layout
- Automated API tests (`npm test`)

## Requirements

- Node.js 22.13+ (uses the built-in `node:sqlite` module, no native deps)

## Getting started

```bash
npm install
npm start
```

Open http://localhost:3000

Use `npm run dev` to auto-restart on file changes, and `npm test` to run the tests.

## Configuration

| Env var    | Default                  | Description                  |
|------------|--------------------------|------------------------------|
| `PORT`     | `3000`                   | Port to listen on            |
| `BASE_URL` | `http://localhost:PORT`  | Used to build short links    |
| `DB_PATH`  | `links.db`               | SQLite database file         |

## API

| Method | Path                  | Description                                                        |
|--------|-----------------------|--------------------------------------------------------------------|
| POST   | `/api/shorten`        | Body: `{ "url": "...", "alias": "optional", "expiresIn": "1h\|1d\|7d\|30d" }` |
| GET    | `/api/links`          | 10 most recent links                                               |
| GET    | `/api/links/:code`    | Stats for one link, incl. `daily` clicks for the last 7 days       |
| GET    | `/api/links/:code/qr` | QR code (SVG) for the short link                                   |
| GET    | `/stats/:code`        | Stats page                                                         |
| GET    | `/:code`              | Redirects (302) to the original URL, 404 if unknown, 410 if expired |

Example:

```bash
curl -X POST http://localhost:3000/api/shorten \
  -H 'Content-Type: application/json' \
  -d '{"url":"https://github.com","alias":"gh","expiresIn":"7d"}'
```

## How it works

Each link gets a random code generated with `crypto.randomBytes`, mapped onto a
57-character alphabet (no look-alikes like `0/O`, `1/l/I`), giving ~34 billion
possible 6-char codes. The `code -> url` mapping is stored in SQLite; visiting
`/:code` checks expiry, logs the click (total counter + per-click row for the
daily chart) and issues a 302 redirect.

## Deploying (Fly.io)

Live at https://url-shortener-59xnrq.fly.dev

Config lives in `fly.toml` + `Dockerfile` (Node 24, port 8080, SQLite on a 1 GB volume at `/data`).
Run one machine only: each machine has its own SQLite file and rate-limit counter.

```bash
fly deploy --ha=false     # deploy current code
fly logs                  # tail logs
fly status                # machine + health check state
```

## Project structure

```
server.js         Entry point: reads env vars, starts the server
app.js            Express app: API routes, redirects, rate limiter
db.js             SQLite storage + schema migration
public/           Frontend (home page, stats page, 404/410 pages, CSS)
test/             API tests (node:test)
```
