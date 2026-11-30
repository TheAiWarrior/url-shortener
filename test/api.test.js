import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

// Use a throwaway in-memory database for tests (must be set before importing db.js)
process.env.DB_PATH = ':memory:';
const { createApp, randomCode, validUrl } = await import('../app.js');

let server, base;
before(async () => {
  server = createApp({ baseUrl: 'http://short.test', rateLimitPerMin: 1000 }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://localhost:${server.address().port}`;
});
after(() => server.close());

const shorten = (body) =>
  fetch(`${base}/api/shorten`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

test('randomCode makes 6 chars from the safe alphabet', () => {
  for (let i = 0; i < 100; i++) assert.match(randomCode(), /^[a-km-zA-HJ-NP-Z2-9]{6}$/);
});

test('validUrl only accepts http(s)', () => {
  assert.ok(validUrl('https://example.com'));
  assert.ok(validUrl('http://example.com/a?b=c'));
  assert.ok(!validUrl('javascript:alert(1)'));
  assert.ok(!validUrl('ftp://example.com'));
  assert.ok(!validUrl('not a url'));
});

test('shortens a URL with a random code', async () => {
  const res = await shorten({ url: 'https://example.com/long' });
  assert.equal(res.status, 201);
  const data = await res.json();
  assert.match(data.code, /^[A-Za-z0-9]{6}$/);
  assert.equal(data.shortUrl, `http://short.test/${data.code}`);
  assert.equal(data.clicks, 0);
  assert.equal(data.expiresAt, null);
});

test('rejects invalid URLs', async () => {
  const res = await shorten({ url: 'javascript:alert(1)' });
  assert.equal(res.status, 400);
});

test('custom alias works and duplicates are rejected', async () => {
  assert.equal((await shorten({ url: 'https://a.com', alias: 'my-alias' })).status, 201);
  assert.equal((await shorten({ url: 'https://b.com', alias: 'my-alias' })).status, 409);
});

test('rejects bad and reserved aliases', async () => {
  assert.equal((await shorten({ url: 'https://a.com', alias: 'a b' })).status, 400);
  assert.equal((await shorten({ url: 'https://a.com', alias: 'x' })).status, 400);
  assert.equal((await shorten({ url: 'https://a.com', alias: 'stats' })).status, 409);
});

test('redirects and counts clicks, with daily stats', async () => {
  await shorten({ url: 'https://example.com/target', alias: 'go-here' });
  for (let i = 0; i < 3; i++) {
    const r = await fetch(`${base}/go-here`, { redirect: 'manual' });
    assert.equal(r.status, 302);
    assert.equal(r.headers.get('location'), 'https://example.com/target');
  }
  const stats = await (await fetch(`${base}/api/links/go-here`)).json();
  assert.equal(stats.clicks, 3);
  assert.equal(stats.daily.length, 7);
  assert.equal(stats.daily.at(-1).clicks, 3);
});

test('unknown code returns 404', async () => {
  assert.equal((await fetch(`${base}/doesnotexist`, { redirect: 'manual' })).status, 404);
  assert.equal((await fetch(`${base}/api/links/doesnotexist`)).status, 404);
});

test('expiry: sets expiresAt and rejects bad values', async () => {
  const res = await shorten({ url: 'https://a.com', expiresIn: '1d' });
  const data = await res.json();
  const ms = new Date(data.expiresAt) - Date.now();
  assert.ok(ms > 86_000_000 && ms <= 86_400_000);
  assert.equal(data.expired, false);
  assert.equal((await shorten({ url: 'https://a.com', expiresIn: '5y' })).status, 400);
});

test('expired links return 410 and do not count clicks', async () => {
  const { createLink } = await import('../db.js');
  createLink('old-link', 'https://a.com', new Date(Date.now() - 1000).toISOString());
  const r = await fetch(`${base}/old-link`, { redirect: 'manual' });
  assert.equal(r.status, 410);
  const stats = await (await fetch(`${base}/api/links/old-link`)).json();
  assert.equal(stats.expired, true);
  assert.equal(stats.clicks, 0);
});

test('QR code endpoint returns SVG', async () => {
  await shorten({ url: 'https://a.com', alias: 'qr-test' });
  const r = await fetch(`${base}/api/links/qr-test/qr`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /image\/svg\+xml/);
  assert.match(await r.text(), /<svg/);
});

test('stats page is served', async () => {
  const r = await fetch(`${base}/stats/qr-test`);
  assert.equal(r.status, 200);
  assert.match(await r.text(), /<title>.*Stats/);
});

test('rate limiter returns 429 with Retry-After and rate-limit headers', async () => {
  const s = createApp({ rateLimitPerMin: 2 }).listen(0);
  await new Promise((r) => s.once('listening', r));
  const url = `http://localhost:${s.address().port}/api/shorten`;
  const post = () => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"url":"https://a.com"}' });

  const r1 = await post();
  assert.equal(r1.status, 201);
  assert.equal(r1.headers.get('x-ratelimit-limit'), '2');
  assert.equal(r1.headers.get('x-ratelimit-remaining'), '1');
  assert.equal((await post()).headers.get('x-ratelimit-remaining'), '0');

  const blocked = await post();
  assert.equal(blocked.status, 429);
  const retry = Number(blocked.headers.get('retry-after'));
  assert.ok(retry >= 1 && retry <= 60, `Retry-After was ${retry}`);
  s.close();
});

test('rate limiter cleanup removes expired entries', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'] });
  const app = createApp({ rateLimitPerMin: 5 });
  const hits = app.locals.rateLimitHits;
  hits.set('1.2.3.4', { count: 3, start: Date.now() });
  t.mock.timers.tick(30_000);
  hits.set('5.6.7.8', { count: 1, start: Date.now() });
  t.mock.timers.tick(30_000); // sweep at 60s: first IP's window ended, second's hasn't
  assert.ok(!hits.has('1.2.3.4'));
  assert.ok(hits.has('5.6.7.8'));
  t.mock.timers.tick(60_000);
  assert.equal(hits.size, 0);
});
