// SQLite storage using Node's built-in sqlite module (no native deps needed)
import { DatabaseSync } from 'node:sqlite';

const db = new DatabaseSync(process.env.DB_PATH || 'links.db');

db.exec(`
  CREATE TABLE IF NOT EXISTS links (
    code         TEXT PRIMARY KEY,
    original_url TEXT NOT NULL,
    created_at   TEXT NOT NULL DEFAULT (datetime('now')),
    clicks       INTEGER NOT NULL DEFAULT 0,
    expires_at   TEXT
  );
  CREATE TABLE IF NOT EXISTS clicks (
    code       TEXT NOT NULL,
    clicked_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_clicks_code ON clicks(code, clicked_at);
`);

// Migration: databases created before link expiry existed lack this column
const cols = db.prepare('PRAGMA table_info(links)').all().map((c) => c.name);
if (!cols.includes('expires_at')) db.exec('ALTER TABLE links ADD COLUMN expires_at TEXT');

const insertStmt = db.prepare('INSERT INTO links (code, original_url, expires_at) VALUES (?, ?, ?)');
const getStmt = db.prepare('SELECT * FROM links WHERE code = ?');
const clickStmt = db.prepare('UPDATE links SET clicks = clicks + 1 WHERE code = ?');
const clickLogStmt = db.prepare('INSERT INTO clicks (code) VALUES (?)');
const recentStmt = db.prepare('SELECT * FROM links ORDER BY created_at DESC, rowid DESC LIMIT ?');
const dailyStmt = db.prepare(`
  SELECT date(clicked_at) AS day, COUNT(*) AS clicks
  FROM clicks
  WHERE code = ? AND clicked_at >= date('now', ?)
  GROUP BY day
`);

export const createLink = (code, url, expiresAt = null) => insertStmt.run(code, url, expiresAt);
export const getLink = (code) => getStmt.get(code);
export const recentLinks = (limit = 10) => recentStmt.all(limit);

export function recordClick(code) {
  clickStmt.run(code);
  clickLogStmt.run(code);
}

// Clicks per day for the last `days` days (UTC), zero-filled, oldest first
export function dailyClicks(code, days = 7) {
  const rows = dailyStmt.all(code, `-${days - 1} days`);
  const byDay = Object.fromEntries(rows.map((r) => [r.day, r.clicks]));
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10);
    out.push({ day, clicks: byDay[day] || 0 });
  }
  return out;
}
