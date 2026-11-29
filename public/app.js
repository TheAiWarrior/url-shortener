const $ = (id) => document.getElementById(id);
$('prefix').textContent = location.host + '/';

async function loadRecent() {
  const links = await fetch('/api/links').then((r) => r.json());
  $('recent').innerHTML = '';
  for (const l of links) {
    const tr = document.createElement('tr');
    const short = document.createElement('td');
    const a = document.createElement('a');
    a.href = l.shortUrl; a.target = '_blank'; a.textContent = '/' + l.code;
    short.append(a);
    const orig = document.createElement('td');
    orig.className = 'orig'; orig.textContent = l.originalUrl; orig.title = l.originalUrl;
    const clicks = document.createElement('td');
    clicks.textContent = l.clicks;
    tr.append(short, orig, clicks);
    $('recent').append(tr);
  }
}

$('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('error').textContent = '';
  $('result').classList.add('hidden');

  const res = await fetch('/api/shorten', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: $('url').value, alias: $('alias').value }),
  });
  const data = await res.json();
  if (!res.ok) { $('error').textContent = data.error; return; }

  $('short').href = data.shortUrl;
  $('short').textContent = data.shortUrl;
  $('result').classList.remove('hidden');
  $('copy').textContent = 'Copy';
  $('form').reset();
  loadRecent();
});

$('copy').addEventListener('click', async () => {
  await navigator.clipboard.writeText($('short').textContent);
  $('copy').textContent = 'Copied!';
});

loadRecent();
