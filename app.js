import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import QRCode from 'qrcode';
import { createLink, getLink, recordClick, recentLinks, dailyClicks } from './db.js';

const PUBLIC = path.join(import.meta.dirname, 'public');
const ALPHABET = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ALIAS_RE = /^[a-zA-Z0-9_-]{3,30}$/;
const RESERVED = new Set(['api', 'stats', 'static', 'favicon.ico', 'style.css', 'main.js', 'stats.js']);
const EXPIRY = { '1h': 3_600_000, '1d': 86_400_000, '7d': 7 * 86_400_000, '30d': 30 * 86_400_000 };

export function randomCode(len = 6) {
  const bytes = crypto.randomBytes(len);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

export function validUrl(str) {
  try {
    const u = new URL(str);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

const isExpired = (link) => !!link.expires_at && new Date(link.expires_at) <= new Date();

export function createApp({ baseUrl = 'http://localhost:3000', rateLimitPerMin = 30 } = {}) {
  const app = express();
  app.set('trust proxy', 1); // correct client IPs when deployed behind a proxy
  app.use(express.json());
  app.use(express.static(PUBLIC));

  // Simple in-memory rate limiter (fixed window): N shorten requests / minute / IP
  const WINDOW_MS = 60_000;
  const hits = new Map(); // ip -> { count, start }
  function rateLimit(req, res, next) {
    const now = Date.now();
    let entry = hits.get(req.ip);
    if (!entry || now - entry.start >= WINDOW_MS) {
      entry = { count: 0, start: now };
      hits.set(req.ip, entry);
    }
    entry.count++;

    const resetSec = Math.ceil((entry.start + WINDOW_MS - now) / 1000);
    res.set('X-RateLimit-Limit', String(rateLimitPerMin));
    res.set('X-RateLimit-Remaining', String(Math.max(0, rateLimitPerMin - entry.count)));
    res.set('X-RateLimit-Reset', String(resetSec));

    if (entry.count > rateLimitPerMin) {
      res.set('Retry-After', String(resetSec));
      return res.status(429).json({ error: `Too many requests, try again in ${resetSec}s.` });
    }
    next();
  }

  // Cleanup: drop IPs whose window has ended so the Map doesn't grow forever
  const sweeper = setInterval(() => {
    const now = Date.now();
    for (const [ip, entry] of hits) if (now - entry.start >= WINDOW_MS) hits.delete(ip);
  }, WINDOW_MS);
  sweeper.unref(); // don't keep the process alive just for this timer
  app.locals.rateLimitHits = hits; // exposed for tests

  const toJson = (link) => ({
    code: link.code,
    shortUrl: `${baseUrl}/${link.code}`,
    statsUrl: `${baseUrl}/stats/${link.code}`,
    originalUrl: link.original_url,
    clicks: link.clicks,
    createdAt: link.created_at,
    expiresAt: link.expires_at,
    expired: isExpired(link),
  });

  // Create a short link
  app.post('/api/shorten', rateLimit, (req, res) => {
    let { url, alias, expiresIn } = req.body || {};
    url = String(url || '').trim();
    alias = String(alias || '').trim();

    if (!validUrl(url)) return res.status(400).json({ error: 'Please enter a valid http(s) URL.' });
    if (url.length > 2048) return res.status(400).json({ error: 'URL is too long (max 2048 chars).' });
    if (expiresIn && !EXPIRY[expiresIn]) {
      return res.status(400).json({ error: `expiresIn must be one of: ${Object.keys(EXPIRY).join(', ')}.` });
    }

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

    const expiresAt = expiresIn ? new Date(Date.now() + EXPIRY[expiresIn]).toISOString() : null;
    createLink(code, url, expiresAt);
    res.status(201).json(toJson(getLink(code)));
  });

  // Recent links (for the homepage list)
  app.get('/api/links', (req, res) => res.json(recentLinks(10).map(toJson)));

  // Stats for one link, incl. clicks per day for the last 7 days
  app.get('/api/links/:code', (req, res) => {
    const link = getLink(req.params.code);
    if (!link) return res.status(404).json({ error: 'Link not found.' });
    res.json({ ...toJson(link), daily: dailyClicks(link.code, 7) });
  });

  // QR code (SVG) pointing at the short URL
  app.get('/api/links/:code/qr', async (req, res) => {
    const link = getLink(req.params.code);
    if (!link) return res.status(404).json({ error: 'Link not found.' });
    const svg = await QRCode.toString(`${baseUrl}/${link.code}`, { type: 'svg', margin: 1, width: 240 });
    res.type('image/svg+xml').set('Cache-Control', 'public, max-age=86400').send(svg);
  });

  // Stats page
  app.get('/stats/:code', (req, res) => res.sendFile('stats.html', { root: PUBLIC }));

  // Redirect
  app.get('/:code', (req, res) => {
    const link = getLink(req.params.code);
    if (!link) return res.status(404).sendFile('404.html', { root: PUBLIC });
    if (isExpired(link)) return res.status(410).sendFile('expired.html', { root: PUBLIC });
    recordClick(link.code);
    res.redirect(302, link.original_url);
  });

  return app;
}
