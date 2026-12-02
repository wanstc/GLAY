const DB_URL = 'https://glayawards-default-rtdb.firebaseio.com';

const ceremonyDate = new Date(2026, 11, 12, 20, 0);

const daysEl = document.getElementById('days');
const hoursEl = document.getElementById('hours');
const minutesEl = document.getElementById('minutes');

function updateTimer() {
  const diff = ceremonyDate - new Date();

  if (diff <= 0) {
    daysEl.textContent = hoursEl.textContent = minutesEl.textContent = '00';
    return;
  }

  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor(diff / (1000 * 60 * 60)) % 24;
  const minutes = Math.floor(diff / (1000 * 60)) % 60;

  daysEl.textContent = String(days).padStart(2, '0');
  hoursEl.textContent = String(hours).padStart(2, '0');
  minutesEl.textContent = String(minutes).padStart(2, '0');
}

updateTimer();
setInterval(updateTimer, 1000);

// ----- окно голосования -----
const modal = document.getElementById('modal');
const modalTitle = document.getElementById('modalTitle');
const modalList = document.getElementById('modalList');

document.querySelectorAll('.open-btn').forEach(function (btn) {
  btn.addEventListener('click', function () {
    const card = btn.closest('.card');
    modalTitle.textContent = 'Выбери участника в номинации «' + card.querySelector('h3').textContent + '»';
    modalList.innerHTML = card.querySelector('.candidates').innerHTML;
    modal.dataset.nomination = card.dataset.nomination;
    refreshModal();
    modal.classList.add('open');
  });
});

function closeModal() {
  modal.classList.remove('open');
}

document.getElementById('modalClose').addEventListener('click', closeModal);

modal.addEventListener('click', function (e) {
  if (e.target === modal) closeModal();
});

document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape') closeModal();
});

// ----- вход по нику и PIN -----
const loginEl = document.getElementById('login');
const nickInput = document.getElementById('nickInput');
const pinInput = document.getElementById('pinInput');
const nickError = document.getElementById('nickError');

let currentNick = localStorage.getItem('glayNick');

if (currentNick) {
  loginEl.classList.add('hidden');
}

async function hashPin(pin) {
  const bytes = new TextEncoder().encode('glay:' + pin);
  const buf = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(buf)).map(function (b) {
    return b.toString(16).padStart(2, '0');
  }).join('');
}

async function submitNick() {
  const nick = nickInput.value.trim();
  const pin = pinInput.value.trim();

  if (nick.length < 2) {
    nickError.textContent = 'Ник должен быть хотя бы из 2 символов';
    return;
  }

  if (!/^\d{4}$/.test(pin)) {
    nickError.textContent = 'PIN должен состоять ровно из 4 цифр';
    return;
  }

  nickError.textContent = 'Проверяю...';

  const key = nick.toLowerCase().replace(/[.$#\[\]\/]/g, '_');
  const url = DB_URL + '/users/' + encodeURIComponent(key) + '.json';

  try {
    const hash = await hashPin(pin);
    const saved = await (await fetch(url)).json();

    if (saved && saved.pin !== hash) {
      nickError.textContent = 'Этот ник уже занят, а PIN не подходит';
      return;
    }

    if (!saved) {
      await fetch(url, { method: 'PUT', body: JSON.stringify({ pin: hash }) });
    }
  } catch (err) {
    nickError.textContent = 'Нет связи с базой, попробуй ещё раз';
    return;
  }

  nickError.textContent = '';
  localStorage.setItem('glayNick', nick);
  currentNick = nick;
  loginEl.classList.add('hidden');
  loadMyVotes();
}

document.getElementById('nickBtn').addEventListener('click', submitNick);

nickInput.addEventListener('keydown', function (e) {
  if (e.key === 'Enter') submitNick();
});

pinInput.addEventListener('keydown', function (e) {
  if (e.key === 'Enter') submitNick();
});

// ----- база данных -----
function nickKey() {
  return currentNick.toLowerCase().replace(/[.$#\[\]\/]/g, '_');
}

function dbPath(tail) {
  return 'votes/' + encodeURIComponent(nickKey()) + '/' + tail;
}

function dbSend(path, method, data) {
  const options = { method: method };
  if (data !== undefined) options.body = JSON.stringify(data);

  return fetch(DB_URL + '/' + path + '.json', options).catch(function (err) {
    console.log('Не удалось отправить в базу', err);
  });
}

// ----- голосование -----
let votes = JSON.parse(localStorage.getItem('glayVotes') || '{}');

function saveVotes() {
  localStorage.setItem('glayVotes', JSON.stringify(votes));
  updateCards();
}

function refreshModal() {
  const chosen = votes[modal.dataset.nomination];
  const closed = votingClosed();

  cancelBtn.classList.toggle('show', Boolean(chosen) && !closed);

  modalList.querySelectorAll('.candidate').forEach(function (li) {
    const name = li.querySelector('.candidate-name').textContent;
    const btn = li.querySelector('.vote-btn');

    li.classList.toggle('chosen', name === chosen);
    btn.disabled = Boolean(chosen) || closed;

    if (name === chosen) {
      btn.textContent = 'Твой выбор';
    } else {
      btn.textContent = closed ? 'Закрыто' : 'Голосовать';
    }
  });
}
modalList.addEventListener('click', async function (e) {
  const btn = e.target.closest('.vote-btn');
  if (!btn || btn.disabled) return;
  if (votingClosed()) { refreshModal(); return; }

  const name = btn.closest('.candidate').querySelector('.candidate-name').textContent;

  if (!(await askConfirm(name))) return;
  if (votingClosed()) { refreshModal(); return; }

  votes[modal.dataset.nomination] = name;
  playVote();
  voteConfetti(btn);
  saveVotes();
  dbSend(dbPath('nick'), 'PUT', currentNick);
  dbSend(dbPath('picks/' + modal.dataset.nomination), 'PUT', name);
  refreshModal();
});

const cancelBtn = document.getElementById('cancelBtn');

cancelBtn.addEventListener('click', function () {
  if (votingClosed()) return;
  delete votes[modal.dataset.nomination];
  playCancel();
  saveVotes();
  dbSend(dbPath('picks/' + modal.dataset.nomination), 'DELETE');
  refreshModal();
});
function loadMyVotes() {
  if (!currentNick) return;

  fetch(DB_URL + '/' + dbPath('picks') + '.json')
    .then(function (r) { return r.json(); })
    .then(function (data) {
      votes = data || {};
      saveVotes();
    })
    .catch(function () {});
}

loadMyVotes();

// ----- гирлянда -----
const garland = document.getElementById('garland');
const bulbColors = ['#ff3b3b', '#ffc93c', '#2cff8a', '#3bb7ff', '#ff5ad9'];
const segCount = Math.ceil(screen.width / 90) + 1;

for (let i = 0; i < segCount; i++) {
  const seg = document.createElement('div');
  seg.className = 'garland-seg';

  const bulb = document.createElement('span');
  bulb.className = 'bulb';
  bulb.style.setProperty('--c', bulbColors[i % bulbColors.length]);
  bulb.style.animationDelay = (i % 5) * 0.4 + 's';

  seg.appendChild(bulb);
  garland.appendChild(seg);
}

// ----- снег -----
const snow = document.getElementById('snow');

for (let i = 0; i < 45; i++) {
  const flake = document.createElement('span');
  flake.className = 'flake';
  flake.style.left = Math.random() * 100 + '%';
  flake.style.width = flake.style.height = 3 + Math.random() * 5 + 'px';
  flake.style.animationDuration = 7 + Math.random() * 9 + 's';
  flake.style.animationDelay = -Math.random() * 14 + 's';
  flake.style.opacity = 0.4 + Math.random() * 0.5;
  snow.appendChild(flake);
}

// ----- гирлянда на ёлке -----
const tree = document.querySelector('.tree-left');
let lightNum = 0;

tree.querySelectorAll('.tree-wire').forEach(function (wire) {
  const len = wire.getTotalLength();

  for (let i = 0; i <= 5; i++) {
    const p = wire.getPointAtLength(len * i / 5);
    const bulb = document.createElementNS('http://www.w3.org/2000/svg', 'circle');

    bulb.setAttribute('cx', p.x);
    bulb.setAttribute('cy', p.y);
    bulb.setAttribute('r', 4.5);
    bulb.setAttribute('class', 'tl');
    bulb.style.setProperty('--c', bulbColors[lightNum % bulbColors.length]);
    bulb.style.animationDelay = (lightNum % 5) * 0.4 + 's';

    tree.appendChild(bulb);
    lightNum++;
  }
});

const treeRight = tree.cloneNode(true);
treeRight.setAttribute('class', 'tree tree-right');
tree.parentNode.appendChild(treeRight);

// ----- панель судьи -----
const ADMIN_PASSWORD = 'KAZAGULOV';

const NOMINATIONS = {
  gay: 'Гей года',
  woman: 'Женщина года',
  breakthrough: 'Прорыв года',
  meme: 'Мем года',
  zavoz: 'Завоз года',
  project: 'Проект года',
  donkey: 'Ишак года',
  football: 'Гейболист года'
};


const adminEl = document.getElementById('admin');
const adminTable = document.getElementById('adminTable');
const adminInfo = document.getElementById('adminInfo');

function closeAdmin() {
  adminEl.classList.remove('open');
  history.replaceState(null, '', location.pathname);
}

function renderAdmin(data) {
  const keys = Object.keys(NOMINATIONS);
  const users = Object.keys(data);
  const table = document.createElement('table');
  const head = document.createElement('tr');

  ['Ник'].concat(keys.map(function (k) { return NOMINATIONS[k]; })).forEach(function (text) {
    const th = document.createElement('th');
    th.textContent = text;
    head.appendChild(th);
  });
  table.appendChild(head);

  users.forEach(function (id) {
    const user = data[id] || {};
    const picks = user.picks || {};
    const tr = document.createElement('tr');

    const tdNick = document.createElement('td');
    tdNick.className = 'nick';
    tdNick.textContent = user.nick || id;
    tr.appendChild(tdNick);

    keys.forEach(function (k) {
      const td = document.createElement('td');
      if (picks[k]) {
        td.textContent = picks[k];
      } else {
        td.textContent = '—';
        td.className = 'empty';
      }
      tr.appendChild(td);
    });

    table.appendChild(tr);
  });

  adminTable.innerHTML = '';
  adminTable.appendChild(table);
  adminInfo.textContent = 'Участников в базе: ' + users.length;
  renderTotals(data);
}


function openAdmin() {
  const pass = prompt('Пароль судьи:');

  if (pass !== ADMIN_PASSWORD) {
    history.replaceState(null, '', location.pathname);
    return;
  }

  adminInfo.textContent = 'Загружаю...';
  adminEl.classList.add('open');

  fetch(DB_URL + '/votes.json')
    .then(function (r) { return r.json(); })
    .then(function (data) { renderAdmin(data || {}); })
    .catch(function () { adminInfo.textContent = 'Не удалось загрузить данные'; });
}

document.getElementById('adminClose').addEventListener('click', closeAdmin);

function checkAdminHash() {
  if (location.hash === '#admin') openAdmin();
}

window.addEventListener('hashchange', checkAdminHash);
checkAdminHash();

const PHOTOS = {
  'Влад': 'photos/vlad.png',
  'Валерия': 'photos/lera.png',
  'Франклин': 'photos/franklin.png',
  'Маура': 'photos/maura.png',
  'Генри': 'photos/genri.png',
  'Вилскер': 'photos/dima.png',
  'Левак': 'photos/levak.png',
  'Хамза': 'photos/xamza.png',
  'Роман Казагулов': 'photos/kazagulov.png',
  'Денис': 'photos/denis.png',
  'Вешка': 'photos/veshka.png',
  'Чечня': 'photos/milana.png',
  'Ралина': 'photos/ralina.png',
  'Ничка': 'photos/nichka.png',
  'Ася': 'photos/asya.png',
  'Кенг': 'photos/keng.png',
  'Альберт': 'photos/albert.png',
  'Артем': 'photos/artem.png',
  'Сергей': 'photos/sergey.png',
  'Темплар': 'photos/templar.png',
  'Ройм': 'photos/roim.png',
  'Олег': 'photos/oleg.png',
  'Иван': 'photos/ivan.png',
  'Алексей': 'photos/aleksei.png'
};

function makePlaceholder(name) {
  const ph = document.createElement('div');
  ph.className = 'avatar avatar-empty';
  ph.textContent = name.trim().charAt(0).toUpperCase();
  return ph;
}

document.querySelectorAll('.candidate').forEach(function (li) {
  const name = li.querySelector('.candidate-name').textContent.trim();
  let avatar;

  if (PHOTOS[name]) {
    avatar = document.createElement('img');
    avatar.className = 'avatar';
    avatar.src = PHOTOS[name];
    avatar.alt = name;
    avatar.addEventListener('error', function () {
      avatar.replaceWith(makePlaceholder(name));
    });
  } else {
    avatar = makePlaceholder(name);
  }

  li.prepend(avatar);
});

function updateCards() {
  const cards = document.querySelectorAll('.card[data-nomination]');
  let done = 0;

  cards.forEach(function (card) {
    const chosen = votes[card.dataset.nomination];
    let status = card.querySelector('.card-status');

    if (!status) {
      status = document.createElement('p');
      status.className = 'card-status';
      card.insertBefore(status, card.querySelector('.open-btn'));
    }

    card.classList.toggle('voted', Boolean(chosen));
    status.textContent = chosen ? '✓ Твой выбор: ' + chosen : '';
    if (chosen) done++;
  });

  document.getElementById('progressText').textContent =
    (votingClosed() ? 'Голосование закрыто · ' : '') + 'Проголосовано: ' + done + ' из ' + cards.length;
  document.getElementById('progressFill').style.width = (cards.length ? done / cards.length * 100 : 0) + '%';
}

updateCards();

function votingClosed() {
  return new Date() >= ceremonyDate;
}

// если страница открыта в момент закрытия, всё обновится само
const msLeft = ceremonyDate - new Date();
if (msLeft > 0 && msLeft < 2147483647) {
  setTimeout(function () {
    updateCards();
    refreshModal();
  }, msLeft);
}

function renderTotals(data) {
  const box = document.createElement('div');
  box.className = 'totals';

  Object.keys(NOMINATIONS).forEach(function (k) {
    const counts = {};
    let total = 0;

    Object.keys(data).forEach(function (id) {
      const pick = data[id] && data[id].picks && data[id].picks[k];
      if (pick) {
        counts[pick] = (counts[pick] || 0) + 1;
        total++;
      }
    });

    const block = document.createElement('div');
    block.className = 'total-block';

    const title = document.createElement('h4');
    title.textContent = NOMINATIONS[k] + ' · голосов: ' + total;
    block.appendChild(title);

    const names = Object.keys(counts).sort(function (a, b) {
      return counts[b] - counts[a];
    });

    if (names.length === 0) {
      const none = document.createElement('p');
      none.className = 'total-none';
      none.textContent = 'Пока никто не голосовал';
      block.appendChild(none);
    }

    names.forEach(function (name) {
      const isLeader = counts[name] === counts[names[0]];

      const row = document.createElement('div');
      row.className = 'total-row' + (isLeader ? ' leader' : '');

      const label = document.createElement('span');
      label.textContent = (isLeader ? '👑 ' : '') + name;

      const num = document.createElement('b');
      num.textContent = counts[name];

      const bar = document.createElement('i');
      bar.style.width = (counts[name] / counts[names[0]] * 100) + '%';

      row.appendChild(label);
      row.appendChild(num);
      row.appendChild(bar);
      block.appendChild(row);
    });

    box.appendChild(block);
  });

  adminTable.appendChild(box);
}

const revealEls = document.querySelectorAll(
  '.sponsor-label, .sponsor-banner, #nominations h2, .section-sub, .progress, .card, .footer'
);

if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) {
        entry.target.classList.add('in');
        io.unobserve(entry.target);
      }
    });
  }, { threshold: 0.15 });

  let cardNum = 0;

  revealEls.forEach(function (el) {
    el.classList.add('reveal');

    if (el.classList.contains('card')) {
      el.style.animationDelay = (cardNum % 3) * 0.12 + 's';
      cardNum++;
    }

    io.observe(el);
  });
}

const topnav = document.getElementById('topnav');

function updateNav() {
  topnav.classList.toggle('show', window.scrollY > 300);
}

window.addEventListener('scroll', updateNav);
updateNav();

document.querySelectorAll('.faq-item').forEach(function (item) {
  const summary = item.querySelector('summary');
  const content = item.querySelector('p');

  summary.addEventListener('click', function (e) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    e.preventDefault();
    if (item.dataset.busy) return;
    item.dataset.busy = '1';

    const padding = getComputedStyle(content).paddingBottom;

    if (!item.open) {
      item.open = true;
      const h = content.offsetHeight + 'px';

      content.animate(
        [
          { height: '0px', paddingBottom: '0px', opacity: 0 },
          { height: h, paddingBottom: padding, opacity: 1 }
        ],
        { duration: 350, easing: 'ease' }
      ).onfinish = function () {
        delete item.dataset.busy;
      };
    } else {
      const h = content.offsetHeight + 'px';
      item.classList.add('closing');

      content.animate(
        [
          { height: h, paddingBottom: padding, opacity: 1 },
          { height: '0px', paddingBottom: '0px', opacity: 0 }
        ],
        { duration: 300, easing: 'ease' }
      ).onfinish = function () {
        item.open = false;
        item.classList.remove('closing');
        delete item.dataset.busy;
      };
    }
  });
});

// ----- звуки -----
let audioCtx = null;
let soundOn = localStorage.getItem('glaySound') !== 'off';

function getCtx() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    audioCtx = new AC();
  }
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

function tone(freq, start, dur, type, vol) {
  const ctx = getCtx();
  if (!ctx || !soundOn) return;

  const t = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type || 'sine';
  osc.frequency.setValueAtTime(freq, t);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol || 0.15, t + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

function playClick() {
  tone(660, 0, 0.08, 'triangle', 0.1);
}

function playOpen() {
  tone(392, 0, 0.12, 'sine', 0.12);
  tone(587, 0.08, 0.18, 'sine', 0.12);
}

function playVote() {
  [523, 659, 784, 1047].forEach(function (f, i) {
    tone(f, i * 0.09, 0.4, 'triangle', 0.14);
  });
}

function playCancel() {
  tone(440, 0, 0.12, 'sine', 0.1);
  tone(330, 0.1, 0.2, 'sine', 0.1);
}

// звуки на кнопках без правки старого кода
document.addEventListener('click', function (e) {
  if (e.target.closest('.open-btn')) {
    playOpen();
  } else if (e.target.closest('.btn, .topnav a, .modal-close, .faq-item summary')) {
    playClick();
  }
});

// кнопка включения и выключения звука
const soundBtn = document.createElement('button');
soundBtn.className = 'sound-btn';
soundBtn.setAttribute('aria-label', 'Включить или выключить звук');

function paintSoundBtn() {
  soundBtn.textContent = soundOn ? '🔊' : '🔇';
}

paintSoundBtn();

soundBtn.addEventListener('click', function () {
  soundOn = !soundOn;
  localStorage.setItem('glaySound', soundOn ? 'on' : 'off');
  paintSoundBtn();
  if (soundOn) playClick();
});

document.body.appendChild(soundBtn);

// музыка: кнопка появится только если есть файл music/theme.mp3
const music = new Audio('music/theme.mp3');
music.loop = true;
music.volume = 0.25;
music.preload = 'auto';

music.addEventListener('canplaythrough', function () {
  const btn = document.createElement('button');
  btn.className = 'music-btn off';
  btn.textContent = '🎵';
  btn.setAttribute('aria-label', 'Включить или выключить музыку');

  btn.addEventListener('click', function () {
    if (music.paused) {
      music.play().catch(function () {});
      btn.classList.remove('off');
    } else {
      music.pause();
      btn.classList.add('off');
    }
  });

  document.body.appendChild(btn);
}, { once: true });

document.querySelectorAll(
  '.card[data-nomination="zavoz"] .candidate, .card[data-nomination="project"] .candidate'
).forEach(function (li) {
  const old = li.querySelector('.avatar');
  if (old) old.remove();

  if (!li.dataset.link) return;

  let url;
  try {
    url = new URL(li.dataset.link);
  } catch (err) {
    return;
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') return;

  const link = document.createElement('a');
  link.className = 'watch-link';
  link.href = url.href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';

  const icon = document.createElement('span');
  icon.className = 'watch-icon';
  icon.textContent = '▶';

  const label = document.createElement('span');
  label.textContent = 'Смотреть';

  link.appendChild(icon);
  link.appendChild(label);
  li.insertBefore(link, li.querySelector('.vote-btn'));
});

const cerEl = document.getElementById('ceremony');
const cerKicker = document.getElementById('cerKicker');
const cerTitle = document.getElementById('cerTitle');
const cerSub = document.getElementById('cerSub');
const cerWinner = document.getElementById('cerWinner');
const cerNext = document.getElementById('cerNext');

let cerData = {};
let cerIndex = 0;
let cerPhase = 'intro';
let cerTimer = null;

function tallyNomination(key) {
  const counts = {};
  let total = 0;

  Object.keys(cerData).forEach(function (id) {
    const pick = cerData[id] && cerData[id].picks && cerData[id].picks[key];
    if (pick) {
      counts[pick] = (counts[pick] || 0) + 1;
      total++;
    }
  });

  const values = Object.keys(counts).map(function (n) { return counts[n]; });
  const max = Math.max.apply(null, values.concat([0]));
  const winners = Object.keys(counts).filter(function (n) { return counts[n] === max; });

  return { total: total, max: max, winners: winners };
}

function cerConfetti() {
  const colors = ['#ffc93c', '#ff5a1f', '#d9261c', '#2cff8a', '#3bb7ff', '#ff5ad9', '#ffffff'];

  for (let i = 0; i < 140; i++) {
    const p = document.createElement('i');
    p.className = 'confetti';
    p.style.left = Math.random() * 100 + 'vw';
    p.style.background = colors[i % colors.length];
    p.style.width = 6 + Math.random() * 6 + 'px';
    p.style.height = 10 + Math.random() * 8 + 'px';
    p.style.setProperty('--dx', (Math.random() * 200 - 100) + 'px');
    p.style.animationDuration = 2.5 + Math.random() * 2.5 + 's';
    p.style.animationDelay = Math.random() * 0.6 + 's';
    cerEl.appendChild(p);
    setTimeout(function () { p.remove(); }, 6500);
  }
}

function cerShowIntro() {
  const keys = Object.keys(NOMINATIONS);
  const key = keys[cerIndex];

  cerPhase = 'intro';
  cerKicker.textContent = 'Номинация ' + (cerIndex + 1) + ' из ' + keys.length;
  cerTitle.textContent = NOMINATIONS[key];
  cerSub.textContent = 'Победитель определён. Готовы узнать?';
  cerWinner.className = 'cer-winner';
  cerWinner.replaceChildren();
  cerNext.textContent = 'Объявить победителя';
  cerNext.disabled = false;
}

function cerDrum() {
  cerPhase = 'drum';
  cerNext.disabled = true;
  cerSub.textContent = 'Барабанная дробь...';

  if (typeof tone === 'function') {
    for (let i = 0; i < 26; i++) {
      tone(120 + i * 6, i * 0.1, 0.09, 'triangle', 0.08 + i * 0.004);
    }
  }

  cerTimer = setTimeout(cerReveal, 2800);
}

function cerReveal() {
  const keys = Object.keys(NOMINATIONS);
  const r = tallyNomination(keys[cerIndex]);

  cerPhase = 'reveal';
  cerWinner.className = 'cer-winner';
  cerWinner.replaceChildren();

  if (r.total === 0) {
    cerSub.textContent = 'В этой номинации никто не голосовал';
  } else {
    cerSub.textContent = r.winners.length > 1 ? 'Ничья! Побеждают сразу несколько' : 'И победитель...';

    r.winners.forEach(function (name) {
      const box = document.createElement('div');
      box.className = 'cer-person';

      if (PHOTOS[name]) {
        const img = document.createElement('img');
        img.className = 'cer-photo';
        img.src = PHOTOS[name];
        img.alt = name;
        img.addEventListener('error', function () { img.remove(); });
        box.appendChild(img);
      }

      const nm = document.createElement('div');
      nm.className = 'cer-name';
      nm.textContent = name;
      box.appendChild(nm);

      cerWinner.appendChild(box);
    });

    const votesLine = document.createElement('p');
    votesLine.className = 'cer-votes';
    votesLine.textContent = 'Голосов: ' + r.max + ' из ' + r.total;
    cerWinner.appendChild(votesLine);

    cerWinner.classList.add('show');
    cerConfetti();

    if (typeof tone === 'function') {
      [523, 659, 784, 1047, 1319].forEach(function (f, i) {
        tone(f, i * 0.1, 0.7, 'triangle', 0.14);
      });
    }
  }

  cerNext.disabled = false;
  cerNext.textContent = cerIndex === keys.length - 1 ? 'Завершить церемонию' : 'Следующая номинация';
}

function closeCeremony() {
  clearTimeout(cerTimer);
  cerEl.classList.remove('open');
  cerEl.querySelectorAll('.confetti').forEach(function (c) { c.remove(); });
}

cerNext.addEventListener('click', function () {
  if (cerPhase === 'intro') {
    cerDrum();
  } else if (cerPhase === 'reveal') {
    if (cerIndex >= Object.keys(NOMINATIONS).length - 1) {
      closeCeremony();
      return;
    }
    cerIndex++;
    cerShowIntro();
  }
});

document.getElementById('cerClose').addEventListener('click', closeCeremony);

document.getElementById('ceremonyStart').addEventListener('click', function () {
  fetch(DB_URL + '/votes.json')
    .then(function (r) { return r.json(); })
    .then(function (data) {
      cerData = data || {};
      cerIndex = 0;
      cerShowIntro();
      cerEl.classList.add('open');
    })
    .catch(function () {
      alert('Не удалось загрузить голоса');
    });
});

function voteConfetti(origin) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const rect = origin.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const colors = ['#ffc93c', '#ff5a1f', '#d9261c', '#2cff8a', '#3bb7ff', '#ff5ad9', '#ffffff'];

  const layer = document.createElement('div');
  layer.className = 'fx-layer';
  document.body.appendChild(layer);

  for (let i = 0; i < 44; i++) {
    const p = document.createElement('i');
    const angle = Math.random() * Math.PI * 2;
    const dist = 90 + Math.random() * 170;

    p.className = 'burst';
    p.style.left = cx + 'px';
    p.style.top = cy + 'px';
    p.style.background = colors[i % colors.length];
    p.style.width = 6 + Math.random() * 6 + 'px';
    p.style.height = 8 + Math.random() * 8 + 'px';
    p.style.setProperty('--dx', Math.cos(angle) * dist + 'px');
    p.style.setProperty('--dy', Math.sin(angle) * dist - 60 + 'px');
    p.style.setProperty('--rot', (Math.random() * 900 - 450) + 'deg');
    p.style.animationDuration = 0.9 + Math.random() * 0.7 + 's';
    layer.appendChild(p);
  }

  setTimeout(function () { layer.remove(); }, 1800);
}

const confirmEl = document.getElementById('confirm');
const confirmName = document.getElementById('confirmName');
const confirmYes = document.getElementById('confirmYes');
const confirmNo = document.getElementById('confirmNo');

function askConfirm(name) {
  return new Promise(function (resolve) {
    confirmName.textContent = name;
    confirmEl.classList.add('open');

    function finish(answer) {
      confirmEl.classList.remove('open');
      confirmYes.removeEventListener('click', onYes);
      confirmNo.removeEventListener('click', onNo);
      confirmEl.removeEventListener('click', onBackdrop);
      window.removeEventListener('keydown', onKey, true);
      resolve(answer);
    }

    function onYes() { finish(true); }
    function onNo() { finish(false); }
    function onBackdrop(e) { if (e.target === confirmEl) finish(false); }
    function onKey(e) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        finish(false);
      }
    }

    confirmYes.addEventListener('click', onYes);
    confirmNo.addEventListener('click', onNo);
    confirmEl.addEventListener('click', onBackdrop);
    window.addEventListener('keydown', onKey, true);
  });
}