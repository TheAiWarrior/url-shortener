const $ = (id) => document.getElementById(id);
$('prefix').textContent = location.host + '/';

// Tiny DOM helper: el('a', { href: '/x', textContent: 'hi' }, child1, child2)
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

const fmtExpiry = (l) =>
  !l.expiresAt ? 'Never expires' : l.expired ? 'Expired' : `Expires ${new Date(l.expiresAt).toLocaleString()}`;

async function loadRecent() {
  const links = await fetch('/api/links').then((r) => r.json());
  const body = $('recent');
  body.innerHTML = '';
  if (!links.length) {
    body.append(el('tr', {}, el('td', { colSpan: 4, className: 'muted', textContent: 'No links yet.' })));
    return;
  }
  for (const l of links) {
    const short = el('a', { href: l.shortUrl, target: '_blank', textContent: '/' + l.code });
    const shortCell = el('td', {}, short);
    if (l.expired) shortCell.append(' ', el('span', { className: 'badge', textContent: 'expired' }));
    body.append(
      el('tr', {},
        shortCell,
        el('td', { className: 'orig', textContent: l.originalUrl, title: l.originalUrl }),
        el('td', { textContent: l.clicks }),
        el('td', {}, el('a', { href: `/stats/${encodeURIComponent(l.code)}`, textContent: 'Stats' })),
      ),
    );
  }
}

$('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('error').textContent = '';
  $('result').classList.add('hidden');
  $('submit').disabled = true;

  try {
    const res = await fetch('/api/shorten', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: $('url').value, alias: $('alias').value, expiresIn: $('expiresIn').value }),
    });
    const data = await res.json();
    if (!res.ok) { $('error').textContent = data.error; return; }

    const qr = `/api/links/${encodeURIComponent(data.code)}/qr`;
    $('short').href = data.shortUrl;
    $('short').textContent = data.shortUrl;
    $('expiry').textContent = fmtExpiry(data);
    $('qr').src = qr;
    $('download').href = qr;
    $('download').download = `qr-${data.code}.svg`;
    $('stats').href = `/stats/${encodeURIComponent(data.code)}`;
    $('copy').textContent = 'Copy';
    $('result').classList.remove('hidden');
    $('form').reset();
    loadRecent();
  } catch {
    $('error').textContent = 'Network error, please try again.';
  } finally {
    $('submit').disabled = false;
  }
});

$('copy').addEventListener('click', async () => {
  await navigator.clipboard.writeText($('short').textContent);
  $('copy').textContent = 'Copied!';
  setTimeout(() => ($('copy').textContent = 'Copy'), 1500);
});

loadRecent();
