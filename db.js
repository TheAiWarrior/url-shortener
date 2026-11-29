// SQLite storage using Node's built-in sqlite module (no native deps needed)
import { DatabaseSync } from 'node:sqlite';

const db = new DatabaseSync(process.env.DB_PATH || 'links.db');

db.exec(`
  CREATE TABLE IF NOT EXISTS links (
    code         TEXT PRIMARY KEY,
    original_url TEXT NOT NULL,
    created_at   TEXT NOT NULL DEFAULT (datetime('now')),
    clicks       INTEGER NOT NULL DEFAULT 0
  )
`);

const insertStmt = db.prepare('INSERT INTO links (code, original_url) VALUES (?, ?)');
const getStmt = db.prepare('SELECT * FROM links WHERE code = ?');
const clickStmt = db.prepare('UPDATE links SET clicks = clicks + 1 WHERE code = ?');
const recentStmt = db.prepare('SELECT * FROM links ORDER BY created_at DESC, rowid DESC LIMIT ?');

export const createLink = (code, url) => insertStmt.run(code, url);
export const getLink = (code) => getStmt.get(code);
export const recordClick = (code) => clickStmt.run(code);
export const recentLinks = (limit = 10) => recentStmt.all(limit);
