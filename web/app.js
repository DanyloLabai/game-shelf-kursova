// Інтерфейс GameShelf: звичайний JavaScript без фреймворків.
// Ключ API надсилається в заголовку X-API-Key — так само, як із curl чи Swagger.
//
// Де API:
//  - сайт відкрито на основному домені (danylo-labai...) → API на api.danylo-labai...
//    Це інший домен, тому працює через CORS (див. enableCors у src/main.ts);
//  - сайт відкрито з самого API (/app/ на api.* або локально 127.0.0.1:3000) → той самий домен.
const host = location.hostname;
const API_BASE =
  host.startsWith('api.') || host === 'localhost' || host === '127.0.0.1' ? '' : `https://api.${host}`;

const STATUS_LABELS = {
  backlog: 'Backlog',
  playing: 'Playing',
  completed: 'Completed',
  dropped: 'Dropped',
};

const $ = (sel) => document.querySelector(sel);

// Екранування тексту перед вставкою в HTML (захист від XSS)
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}

function toast(message, isError = false) {
  const el = $('#toast');
  el.textContent = message;
  el.className = isError ? 'error' : '';
  el.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (el.hidden = true), 3500);
}

// ---------- Ключ API ----------
// Зберігається в localStorage браузера, щоб не вводити щоразу

function getKey() {
  return localStorage.getItem('gameshelfKey') || '';
}

$('#apiKey').value = getKey();

// Після зміни ключа на екрані не має лишитися нічого від попередньої бібліотеки:
// очищаємо пошук, статистику, рекомендації, закриваємо вікно гри і показуємо бібліотеку нового ключа.
function onKeyChanged() {
  $('#searchQ').value = '';
  $('#searchResults').innerHTML = '';
  $('#stats').innerHTML = '';
  $('#recs').innerHTML = '';
  if ($('#gameDialog').open) $('#gameDialog').close();
  document.querySelector('nav button[data-tab="library"]').click(); // перемкнутись на вкладку Library
}

$('#saveKey').addEventListener('click', () => {
  localStorage.setItem('gameshelfKey', $('#apiKey').value.trim());
  toast('Key saved');
  onKeyChanged();
});

// Отримати новий ключ: POST /keys (публічний ендпоінт, ключ не потрібен).
// Кожен новий ключ = нова порожня бібліотека.
$('#getKey').addEventListener('click', () =>
  safe(async () => {
    if (
      getKey() &&
      !confirm(
        'A new key gives you a NEW EMPTY library and replaces the key saved in this browser.\n' +
          'Save your current key first if you want to keep access to your library. Continue?',
      )
    ) {
      return;
    }
    const name = prompt('Your name (optional, it is just a label):', '');
    if (name === null) return; // натиснули "Скасувати"

    const res = await api('/keys', { method: 'POST', body: name.trim() ? { name: name.trim() } : {} });
    localStorage.setItem('gameshelfKey', res.key);
    $('#apiKey').value = res.key;
    $('#newKey').value = res.key;
    onKeyChanged();
    $('#keyDialog').showModal();
  }),
);

$('#copyKey').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('#newKey').value);
    toast('Key copied');
  } catch {
    $('#newKey').select(); // буфер обміну недоступний — виділяємо, щоб скопіювати вручну
    toast('Select the key and press Ctrl+C');
  }
});

// ---------- Запити до API ----------

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(API_BASE + path, {
    method,
    headers: {
      'X-API-Key': getKey(),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const msg = Array.isArray(data.message) ? data.message.join(', ') : data.message;
    const hints = {
      401: 'A valid API key is required (paste it in the top right or click "Get key")',
      429: `Too many requests, wait ${res.headers.get('Retry-After') || 60} s`,
      503: 'External source RAWG is unavailable right now',
    };
    throw new Error(hints[res.status] ? `${hints[res.status]}. ${msg || ''}` : msg || `HTTP ${res.status}`);
  }
  return data;
}

// Обгортка: показати помилку користувачу замість мовчазного падіння
async function safe(fn) {
  try {
    return await fn();
  } catch (err) {
    toast(err.message, true);
  }
}

// ---------- Вкладки ----------

document.querySelectorAll('nav button').forEach((btn) =>
  btn.addEventListener('click', () => {
    document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('main > section').forEach((s) => (s.hidden = s.id !== `tab-${btn.dataset.tab}`));
    if (btn.dataset.tab === 'library') loadLibrary();
    if (btn.dataset.tab === 'stats') loadStats();
    if (btn.dataset.tab === 'recs') loadRecs();
  }),
);

// ---------- Картки ігор ----------

function cover(url) {
  return url
    ? `<div class="cover" style="background-image:url('${esc(url)}')"></div>`
    : `<div class="cover">🎮</div>`;
}

function gameCard(g) {
  const genres = g.genres.map((x) => x.name).join(', ');
  return `
    <div class="card clickable" data-id="${g.id}">
      ${cover(g.coverUrl)}
      <div class="body">
        <div class="title">${esc(g.title)}</div>
        <div><span class="badge ${g.status}">${STATUS_LABELS[g.status]}</span>
          ${g.rating ? `<span class="badge">★ ${g.rating}/10</span>` : ''}</div>
        <div class="meta">${esc(genres)}${g.released ? ' · ' + esc(g.released.slice(0, 4)) : ''}</div>
      </div>
    </div>`;
}

// Картка результату з RAWG (пошук / рекомендації) з кнопкою "додати".
// owned — rawgId ігор, які вже є в бібліотеці ПОТОЧНОГО ключа: для них кнопка неактивна.
function rawgCard(g, owned = new Set()) {
  const button = owned.has(g.rawgId)
    ? '<button class="primary" disabled>✓ In library</button>'
    : `<button class="primary" data-add="${g.rawgId}">+ Add to library</button>`;
  return `
    <div class="card">
      ${cover(g.coverUrl)}
      <div class="body">
        <div class="title">${esc(g.title)}</div>
        <div class="meta">${esc(g.genres.map((x) => x.name).join(', '))}
          ${g.released ? ' · ' + esc(g.released.slice(0, 4)) : ''}
          ${g.metacritic ? ' · MC ' + g.metacritic : ''}</div>
      </div>
      <div class="actions">${button}</div>
    </div>`;
}

// rawgId усіх ігор з бібліотеки поточного ключа (щоб позначити "✓ In library" у пошуку)
async function ownedRawgIds() {
  const lib = await api('/games?limit=100');
  return new Set(lib.items.map((g) => g.rawgId).filter(Boolean));
}

// ---------- Бібліотека ----------

async function loadLibrary() {
  if (!getKey()) {
    $('#games').innerHTML = '<div class="empty">Enter your API key in the top right, or click "Get key" to get a new one.</div>';
    return;
  }
  const params = new URLSearchParams({ sort: $('#sort').value, order: $('#sort').value === 'title' ? 'asc' : 'desc', limit: 100 });
  if ($('#filterStatus').value) params.set('status', $('#filterStatus').value);
  if ($('#filterQ').value.trim()) params.set('q', $('#filterQ').value.trim());

  await safe(async () => {
    const data = await api(`/games?${params}`);
    $('#games').innerHTML = data.items.length
      ? data.items.map(gameCard).join('')
      : '<div class="empty">Nothing here yet. Add a game on the "Add game" tab.</div>';
  });
}

let filterTimer;
$('#filterQ').addEventListener('input', () => {
  clearTimeout(filterTimer);
  filterTimer = setTimeout(loadLibrary, 300); // не слати запит на кожну літеру
});
$('#filterStatus').addEventListener('change', loadLibrary);
$('#sort').addEventListener('change', loadLibrary);

$('#games').addEventListener('click', (e) => {
  const card = e.target.closest('[data-id]');
  if (card) openGame(Number(card.dataset.id));
});

$('#randomBtn').addEventListener('click', () =>
  safe(async () => {
    const g = await api('/backlog/random');
    openGame(g.id);
  }),
);

// ---------- Деталі гри: редагування, сесії, видалення ----------

async function openGame(id) {
  await safe(async () => {
    const [g, sessions] = await Promise.all([api(`/games/${id}`), api(`/games/${id}/sessions`)]);
    const hours = (sessions.totalMinutes / 60).toFixed(1);

    $('#gameDetails').innerHTML = `
      ${g.coverUrl ? `<img class="details-cover" src="${esc(g.coverUrl)}" alt="">` : ''}
      <h2>${esc(g.title)}</h2>
      <div class="meta muted">${esc(g.genres.map((x) => x.name).join(', '))}
        ${g.released ? ' · ' + esc(g.released) : ''} ${g.metacritic ? ' · Metacritic ' + g.metacritic : ''}</div>

      <form id="editForm" class="form-grid">
        <select name="status">${Object.entries(STATUS_LABELS)
          .map(([v, l]) => `<option value="${v}" ${v === g.status ? 'selected' : ''}>${l}</option>`)
          .join('')}</select>
        <input name="rating" type="number" min="1" max="10" placeholder="Rating 1–10" value="${g.rating ?? ''}">
        <input name="platform" placeholder="Platform" value="${esc(g.platform)}">
        <button class="primary">Save</button>
        <textarea name="notes" placeholder="Notes">${esc(g.notes)}</textarea>
      </form>

      <h2>Sessions · ${sessions.count} · ${hours} h</h2>
      <form id="sessionForm" class="row">
        <input name="minutes" type="number" min="1" max="1440" placeholder="Minutes" required style="width:110px">
        <input name="playedOn" type="date" value="${new Date().toISOString().slice(0, 10)}">
        <input name="note" placeholder="Note" style="flex:1">
        <button>+ Session</button>
      </form>
      <table>${sessions.items
        .map(
          (s) => `<tr><td>${esc(s.playedOn)}</td><td>${s.minutes} min</td><td>${esc(s.note)}</td>
                  <td><button class="danger" data-del-session="${s.id}">✕</button></td></tr>`,
        )
        .join('')}</table>

      <p><button class="danger" id="deleteGame">Delete game</button></p>`;

    $('#editForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const body = { status: f.get('status'), platform: f.get('platform'), notes: f.get('notes') };
      if (f.get('rating')) body.rating = Number(f.get('rating'));
      safe(async () => {
        await api(`/games/${id}`, { method: 'PATCH', body });
        toast('Saved');
        loadLibrary();
      });
    });

    $('#sessionForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const body = { minutes: Number(f.get('minutes')) };
      if (f.get('playedOn')) body.playedOn = f.get('playedOn');
      if (f.get('note')) body.note = f.get('note');
      safe(async () => {
        await api(`/games/${id}/sessions`, { method: 'POST', body });
        openGame(id);
        loadLibrary();
      });
    });

    $('#gameDetails').querySelectorAll('[data-del-session]').forEach((btn) =>
      btn.addEventListener('click', () =>
        safe(async () => {
          await api(`/sessions/${btn.dataset.delSession}`, { method: 'DELETE' });
          openGame(id);
        }),
      ),
    );

    $('#deleteGame').addEventListener('click', () => {
      if (!confirm(`Delete "${g.title}" with all its sessions?`)) return;
      safe(async () => {
        await api(`/games/${id}`, { method: 'DELETE' });
        $('#gameDialog').close();
        toast('Game deleted');
        loadLibrary();
      });
    });

    if (!$('#gameDialog').open) $('#gameDialog').showModal();
  });
}

// ---------- Додавання ----------

$('#searchForm').addEventListener('submit', (e) => {
  e.preventDefault();
  safe(async () => {
    $('#searchResults').innerHTML = '<div class="empty">Searching...</div>';
    const [results, owned] = await Promise.all([
      api(`/search?q=${encodeURIComponent($('#searchQ').value.trim())}&limit=12`),
      ownedRawgIds(),
    ]);
    $('#searchResults').innerHTML = results.length
      ? results.map((g) => rawgCard(g, owned)).join('')
      : '<div class="empty">Nothing found</div>';
  });
});

// Кнопки "+ Add to library" і в пошуку, і в рекомендаціях
document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-add]');
  if (!btn) return;
  safe(async () => {
    const g = await api('/games', { method: 'POST', body: { rawgId: Number(btn.dataset.add) } });
    btn.disabled = true;
    btn.textContent = '✓ Added';
    toast(`"${g.title}" added to library`);
  });
});

$('#manualForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const body = { title: f.get('title').trim() };
  const genres = f.get('genres').split(',').map((s) => s.trim()).filter(Boolean);
  if (genres.length) body.genres = genres;
  if (f.get('platform').trim()) body.platform = f.get('platform').trim();
  safe(async () => {
    const g = await api('/games', { method: 'POST', body });
    e.target.reset();
    toast(`"${g.title}" added to library`);
  });
});

// ---------- Статистика ----------

async function loadStats() {
  await safe(async () => {
    const s = await api('/stats');
    const tile = (num, label) => `<div class="stat"><div class="num">${num}</div><div class="label">${label}</div></div>`;
    $('#stats').innerHTML = `
      <div class="stats-grid">
        ${tile(s.totalGames, 'games in library')}
        ${tile(s.byStatus.playing, 'playing now')}
        ${tile(s.byStatus.completed, 'completed')}
        ${tile(s.byStatus.backlog, 'in backlog')}
        ${tile(s.totalHoursPlayed, 'hours total')}
        ${tile(s.hoursLast30Days, 'hours in last 30 days')}
        ${tile(s.averageRating ?? '—', 'average rating')}
      </div>
      <h2>Most played</h2>
      <table>${s.mostPlayed.map((g) => `<tr><td>${esc(g.title)}</td><td>${(g.minutes / 60).toFixed(1)} h</td></tr>`).join('') || '<tr><td class="muted">No sessions yet</td></tr>'}</table>
      <h2>Favourite genres</h2>
      <table>${s.topGenres.map((g) => `<tr><td>${esc(g.name)}</td><td>${g.games} games</td></tr>`).join('') || '<tr><td class="muted">No data</td></tr>'}</table>`;
  });
}

// ---------- Рекомендації ----------

async function loadRecs() {
  $('#recs').innerHTML = '<div class="empty">Looking for picks...</div>';
  await safe(async () => {
    const r = await api('/recommendations');
    $('#recs').innerHTML = r.items.length
      ? r.items.map((g) => rawgCard(g)).join('')
      : '<div class="empty">Nothing new found</div>';
  });
}

// ---------- Старт ----------

$('#docsLink').href = API_BASE + '/docs';

// Службові ендпоінти — без ключа
fetch(API_BASE + '/version')
  .then((r) => r.json())
  .then((v) => ($('#version').textContent = `GameShelf ${v.version} (${v.git.short})`))
  .catch(() => ($('#version').textContent = 'API unavailable'));

fetch(API_BASE + '/author')
  .then((r) => r.json())
  .then((a) => ($('#author').textContent = `${a.name}, ${a.group}`))
  .catch(() => {});

loadLibrary();

// Закрити вікно гри кліком по затемненому фону навколо нього (Esc працює і так)
$('#gameDialog').addEventListener('click', (e) => {
  // Кліки по елементах усередині вікна (select, кнопки) не чіпаємо: target — саме вікно лише
  // для кліку по фону або по відступах. Вибір пункту в <select> дає координати (0, 0),
  // тому без цієї перевірки вікно закривалося б при зміні статусу.
  if (e.target !== e.currentTarget) return;
  // Клік саме за межами прямокутника вікна (а не по його внутрішніх відступах)
  const r = e.currentTarget.getBoundingClientRect();
  const outside = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  if (outside) e.currentTarget.close();
});
