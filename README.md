# Shortly - URL Shortener

A simple, self-hosted URL shortener built with Node.js, Express and SQLite.

## Features

- Shorten any http(s) URL to a random 6-character code
- Custom aliases (e.g. `/my-link`)
- Click counter for every link
- Recent links table on the homepage
- Copy-to-clipboard button
- URL validation, reserved-word protection and basic rate limiting (30 req/min per IP)
- Custom 404 page

## Requirements

- Node.js 22.5+ (uses the built-in `node:sqlite` module, no native deps)

## Getting started

```bash
npm install
npm start
```

Open http://localhost:3000

Use `npm run dev` to auto-restart on file changes.

## Configuration

| Env var    | Default                  | Description                  |
|------------|--------------------------|------------------------------|
| `PORT`     | `3000`                   | Port to listen on            |
| `BASE_URL` | `http://localhost:PORT`  | Used to build short links    |
| `DB_PATH`  | `links.db`               | SQLite database file         |

## API

| Method | Path               | Description                                   |
|--------|--------------------|-----------------------------------------------|
| POST   | `/api/shorten`     | Body: `{ "url": "...", "alias": "optional" }` |
| GET    | `/api/links`       | 10 most recent links                          |
| GET    | `/api/links/:code` | Stats for one link                            |
| GET    | `/:code`           | Redirects (302) to the original URL           |

Example:

```bash
curl -X POST http://localhost:3000/api/shorten \
  -H 'Content-Type: application/json' \
  -d '{"url":"https://github.com","alias":"gh"}'
```

## How it works

Each link gets a random code generated with `crypto.randomBytes`, mapped onto a
57-character alphabet (no look-alikes like `0/O`, `1/l/I`), giving ~34 billion
possible 6-char codes. The `code -> url` mapping is stored in SQLite; visiting
`/:code` increments the click counter and issues a 302 redirect.

## Project structure

```
server.js       Express app: API routes + redirects
db.js           SQLite storage
public/         Frontend (HTML, CSS, JS, 404 page)
```
