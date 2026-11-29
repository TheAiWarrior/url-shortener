const $ = (id) => document.getElementById(id);
const code = decodeURIComponent(location.pathname.split('/').pop());

// SQLite returns "YYYY-MM-DD HH:MM:SS" in UTC; make it parseable as UTC
const parseDate = (s) => new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');
const fmtDate = (s) => parseDate(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

async function load() {
  const res = await fetch(`/api/links/${encodeURIComponent(code)}`);
  const data = await res.json();
  if (!res.ok) { $('error').textContent = data.error || 'Could not load stats.'; return; }

  document.title = `/${data.code} Stats - Shortly`;
  const qr = `/api/links/${encodeURIComponent(data.code)}/qr`;
  $('short').href = data.shortUrl;
  $('short').textContent = data.shortUrl;
  $('original').href = data.originalUrl;
  $('original').textContent = data.originalUrl;
  $('qr').src = qr;
  $('download').href = qr;
  $('download').download = `qr-${data.code}.svg`;
  $('clicks').textContent = data.clicks;
  $('created').textContent = fmtDate(data.createdAt);
  $('expires').textContent = !data.expiresAt ? 'Never' : data.expired ? 'Expired' : fmtDate(data.expiresAt);
  if (data.expired) $('expires').classList.add('danger');

  const max = Math.max(1, ...data.daily.map((d) => d.clicks));
  $('chart').innerHTML = '';
  for (const d of data.daily) {
    const col = document.createElement('div');
    col.className = 'bar-col';
    const label = new Date(d.day + 'T00:00:00Z').toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' });
    col.innerHTML = `
      <span class="bar-val">${d.clicks}</span>
      <div class="bar" style="height:${(d.clicks / max) * 100}%"></div>
      <span class="bar-label">${label}</span>`;
    col.title = `${d.day}: ${d.clicks} clicks`;
    $('chart').append(col);
  }

  $('content').classList.remove('hidden');
}

$('copy').addEventListener('click', async () => {
  await navigator.clipboard.writeText($('short').textContent);
  $('copy').textContent = 'Copied!';
  setTimeout(() => ($('copy').textContent = 'Copy'), 1500);
});

load();
