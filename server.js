import express from 'express';
import crypto from 'node:crypto';
import { createLink, getLink, recordClick, recentLinks } from './db.js';

const app = express();
const PORT = process.env.PORT || 3000;
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;

const ALPHABET = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ALIAS_RE = /^[a-zA-Z0-9_-]{3,30}$/;
const RESERVED = new Set(['api', 'stats', 'static', 'favicon.ico']);

app.use(express.json());
app.use(express.static('public'));

// --- Simple in-memory rate limiter: 30 shorten requests / minute / IP ---
const hits = new Map();
function rateLimit(req, res, next) {
  const now = Date.now();
  const entry = hits.get(req.ip) || { count: 0, start: now };
  if (now - entry.start > 60_000) { entry.count = 0; entry.start = now; }
  entry.count++;
  hits.set(req.ip, entry);
  if (entry.count > 30) return res.status(429).json({ error: 'Too many requests, slow down.' });
  next();
}

function randomCode(len = 6) {
  const bytes = crypto.randomBytes(len);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

function validUrl(str) {
  try {
    const u = new URL(str);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

const toJson = (link) => ({
  code: link.code,
  shortUrl: `${BASE_URL}/${link.code}`,
  originalUrl: link.original_url,
  clicks: link.clicks,
  createdAt: link.created_at,
});

// Create a short link
app.post('/api/shorten', rateLimit, (req, res) => {
  let { url, alias } = req.body || {};
  url = (url || '').trim();
  alias = (alias || '').trim();

  if (!validUrl(url)) return res.status(400).json({ error: 'Please enter a valid http(s) URL.' });

  let code;
  if (alias) {
    if (!ALIAS_RE.test(alias)) {
      return res.status(400).json({ error: 'Alias must be 3-30 chars: letters, numbers, - or _.' });
    }
    if (RESERVED.has(alias.toLowerCase()) || getLink(alias)) {
      return res.status(409).json({ error: 'That alias is already taken.' });
    }
    code = alias;
  } else {
    do { code = randomCode(); } while (getLink(code));
  }

  createLink(code, url);
  res.status(201).json(toJson(getLink(code)));
});

// Stats for one link
app.get('/api/links/:code', (req, res) => {
  const link = getLink(req.params.code);
  if (!link) return res.status(404).json({ error: 'Link not found.' });
  res.json(toJson(link));
});

// Recent links (for the homepage list)
app.get('/api/links', (req, res) => {
  res.json(recentLinks(10).map(toJson));
});

// Redirect
app.get('/:code', (req, res) => {
  const link = getLink(req.params.code);
  if (!link) return res.status(404).sendFile('404.html', { root: 'public' });
  recordClick(link.code);
  res.redirect(302, link.original_url);
});

app.listen(PORT, () => console.log(`URL shortener running at ${BASE_URL}`));
