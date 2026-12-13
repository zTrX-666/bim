/* =========================================================
   Админка: вход по email, список пользователей, прогресс, роли.
   ========================================================= */
(function () {
  'use strict';

  var BIM = window.BIM || {};
  var U = BIM.util || {};
  var CFG = window.BIM_SUPABASE || {};
  var toast = BIM.toast || function (message) { console.log(message); };

  var PAGE_NAMES = {
    'index.html': 'Главная',
    'topics.html': 'Темы',
    'notes.html': 'Конспект',
    'renga.html': 'Renga',
    'exam.html': 'Экзамен',
    'trainer.html': 'Тренажёр',
    'cards.html': 'Карточки',
    'cheatsheets.html': 'Шпаргалки',
    'checklist.html': 'План на 7 дней',
    'search.html': 'Поиск',
    'sources.html': 'Источники'
  };

  var state = {
    client: null,
    session: null,
    profile: null,
    users: [],
    progress: {},
    metrics: {},
    filtered: [],
    query: '',
    filter: 'all',
    sort: 'lastSeen',
    loading: false,
    timer: null,
    detailUserId: null,
    detailLastFocus: null
  };

  var els = {};
  var sdkPromise = null;

  var TOTAL_CARDS = Array.isArray(BIM.cards) ? BIM.cards.length : 0;
  var TOTAL_TASKS = 0;
  var validCardIds = {};
  var validTaskIds = {};

  (Array.isArray(BIM.cards) ? BIM.cards : []).forEach(function (card) {
    if (card && card.id) validCardIds[card.id] = true;
  });
  (Array.isArray(BIM.checklist) ? BIM.checklist : []).forEach(function (day) {
    (day.tasks || []).forEach(function (task) {
      if (task && task.id) {
        validTaskIds[task.id] = true;
        TOTAL_TASKS += 1;
      }
    });
  });

  /* ---------- Утилиты ---------- */

  function esc(value) {
    if (U.escapeHTML) return U.escapeHTML(value);
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function number(value) {
    var n = Number(value);
    return isFinite(n) ? n : 0;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function percent(part, total) {
    return total > 0 ? Math.round(part / total * 100) : 0;
  }

  function parseDate(value) {
    if (!value) return null;
    var date = new Date(value);
    return isNaN(date.getTime()) ? null : date;
  }

  function formatDateTime(value) {
    var date = parseDate(value);
    if (!date) return '—';
    return date.toLocaleString('ru-RU', {
      day: 'numeric', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    });
  }

  function formatDate(value) {
    var date = parseDate(value);
    if (!date) return '—';
    return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  function plural(n, forms) {
    if (U.plural) return U.plural(n, forms);
    var a = Math.abs(n) % 100;
    var b = a % 10;
    if (a > 10 && a < 20) return forms[2];
    if (b > 1 && b < 5) return forms[1];
    if (b === 1) return forms[0];
    return forms[2];
  }

  function timeAgo(value) {
    var date = parseDate(value);
    if (!date) return '—';
    var diff = Math.max(0, Date.now() - date.getTime()) / 1000;
    if (diff < 60) return 'только что';
    if (diff < 3600) {
      var minutes = Math.floor(diff / 60);
      return minutes + ' ' + plural(minutes, ['минуту', 'минуты', 'минут']) + ' назад';
    }
    if (diff < 86400) {
      var hours = Math.floor(diff / 3600);
      return hours + ' ' + plural(hours, ['час', 'часа', 'часов']) + ' назад';
    }
    if (diff < 604800) {
      var days = Math.floor(diff / 86400);
      return days + ' ' + plural(days, ['день', 'дня', 'дней']) + ' назад';
    }
    return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
  }

  function pageLabel(value) {
    return PAGE_NAMES[value] || value || '—';
  }

  function normalizeNickname(value) {
    var text = String(value == null ? '' : value)
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    return Array.from(text).slice(0, 32).join('');
  }

  function uniqueStrings(list) {
    var seen = {};
    var out = [];
    (Array.isArray(list) ? list : []).forEach(function (item) {
      var value = String(item == null ? '' : item).trim();
      if (!value || seen[value]) return;
      seen[value] = true;
      out.push(value);
    });
    return out;
  }

  function normalizeTrainer(value) {
    var src = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    return {
      attempts: Math.max(0, Math.round(number(src.attempts))),
      best: clamp(Math.round(number(src.best)), 0, 100),
      answered: Math.max(0, Math.round(number(src.answered))),
      correct: Math.max(0, Math.round(number(src.correct))),
      wrong: uniqueStrings(src.wrong),
      lastPercent: clamp(Math.round(number(src.lastPercent)), 0, 100),
      lastDate: typeof src.lastDate === 'string' ? src.lastDate : null
    };
  }

  function normalizeChecklist(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    var out = {};
    Object.keys(value).slice(0, 1000).forEach(function (key) {
      if (value[key]) out[String(key).slice(0, 40)] = true;
    });
    return out;
  }

  function normalizeExamDate(value) {
    var text = String(value == null ? '' : value).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
    return isNaN(new Date(text + 'T00:00:00').getTime()) ? null : text;
  }

  function initials(name) {
    var chars = Array.from(String(name || '?').trim());
    return chars.length ? chars[0].toUpperCase() : '?';
  }

  /* ---------- Конфигурация и SDK ---------- */

  function isConfigured() {
    var url = String(CFG.url || '').trim().replace(/\/+$/, '');
    var key = String(CFG.anonKey || '').trim();
    if (!url || !key) return false;
    if (/PASTE|YOUR_|example|xxxx|подстав/i.test(url + ' ' + key)) return false;
    var okUrl = /^https:\/\/[^\s]+$/i.test(url) ||
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(url);
    return okUrl && key.length >= 20;
  }

  function loadSdk() {
    if (window.supabase && typeof window.supabase.createClient === 'function') {
      return Promise.resolve();
    }
    if (sdkPromise) return sdkPromise;
    sdkPromise = new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = 'assets/js/vendor/supabase.js';
      script.async = true;
      script.onload = function () {
        if (window.supabase && typeof window.supabase.createClient === 'function') resolve();
        else reject(new Error('Библиотека Supabase загрузилась без createClient.'));
      };
      script.onerror = function () {
        reject(new Error('Не удалось загрузить assets/js/vendor/supabase.js.'));
      };
      document.head.appendChild(script);
    });
    return sdkPromise;
  }

  function createClient() {
    if (state.client) return state.client;
    state.client = window.supabase.createClient(CFG.url.trim().replace(/\/+$/, ''), CFG.anonKey.trim(), {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storageKey: 'bim-admin-auth'
      }
    });
    return state.client;
  }

  /* ---------- Ошибки ---------- */

  function humanError(error) {
    var message = String((error && (error.message || error.error_description)) || error || '');
    if (/Invalid login credentials/i.test(message)) return 'Неверный email или пароль.';
    if (/Email not confirmed/i.test(message)) return 'Email не подтверждён. Подтвердите почту или создайте пользователя с авто-подтверждением.';
    if (/Too many requests|rate limit/i.test(message)) return 'Слишком много попыток. Подождите минуту и повторите.';
    if (/Invalid API key|No API key|apikey/i.test(message)) return 'Неверный anon key в настройках Supabase.';
    if (/Failed to fetch|NetworkError|Load failed/i.test(message)) return 'Нет связи с Supabase. Проверьте интернет и Project URL.';
    if (/relation .* does not exist|Could not find the table|schema cache/i.test(message)) return 'Таблицы не созданы. Выполните supabase/schema.sql в SQL Editor.';
    if (/permission denied|row-level security|violates row-level/i.test(message)) return 'Нет доступа. Проверьте роль администратора и RLS-политики.';
    if (/JWT expired|refresh_token/i.test(message)) return 'Сессия истекла. Войдите заново.';
    if (/User not found/i.test(message)) return 'Пользователь не найден.';
    return message ? 'Ошибка: ' + message : 'Неизвестная ошибка.';
  }

  /* ---------- Экраны ---------- */

  function show(view) {
    if (!els.setup) return;
    els.setup.hidden = view !== 'setup';
    els.auth.hidden = view !== 'auth';
    els.app.hidden = view !== 'app';
    els.logout.hidden = view !== 'app' && !state.session;

    if (view !== 'app') {
      stopAutoRefresh();
      els.who.hidden = true;
    }
  }

  function setAuthMessage(message, type) {
    if (!els.authMessage) return;
    if (!message) {
      els.authMessage.hidden = true;
      els.authMessage.textContent = '';
      return;
    }
    els.authMessage.hidden = false;
    els.authMessage.className = 'callout ' + (type || 'warn') + ' mt-3';
    els.authMessage.textContent = message;
  }

  function setWho(value) {
    if (!els.who) return;
    if (!value) {
      els.who.hidden = true;
      els.who.textContent = '';
      els.who.removeAttribute('title');
      return;
    }
    els.who.hidden = false;
    els.who.textContent = value;
    els.who.setAttribute('title', value);
  }

  function showError(message) {
    if (!els.error) return;
    els.error.hidden = false;
    els.error.textContent = message;
  }

  function clearError() {
    if (!els.error) return;
    els.error.hidden = true;
    els.error.textContent = '';
  }

  /* ---------- Данные ---------- */

  function metricsFor(user) {
    var row = state.progress[user.id] || {};
    var trainer = normalizeTrainer(row.trainer);
    var cards = uniqueStrings(row.cards).filter(function (id) { return validCardIds[id]; });
    var checklist = normalizeChecklist(row.checklist);
    var tasksDone = Object.keys(checklist).filter(function (id) { return validTaskIds[id]; }).length;
    var cardsKnown = cards.length;
    var checklistPercent = percent(tasksDone, TOTAL_TASKS);
    var cardsPercent = percent(cardsKnown, TOTAL_CARDS);
    var readiness = Math.round(checklistPercent * 0.45 + trainer.best * 0.3 + cardsPercent * 0.25);
    var accuracy = trainer.answered ? Math.round(trainer.correct / trainer.answered * 100) : 0;

    return {
      trainer: trainer,
      cards: cards,
      checklist: checklist,
      tasksDone: tasksDone,
      cardsKnown: cardsKnown,
      checklistPercent: checklistPercent,
      cardsPercent: cardsPercent,
      readiness: clamp(readiness, 0, 100),
      accuracy: clamp(accuracy, 0, 100),
      examDate: normalizeExamDate(row.exam_date),
      updatedAt: row.updated_at || null,
      hasProgress: tasksDone > 0 || cardsKnown > 0 || trainer.attempts > 0 || !!normalizeExamDate(row.exam_date)
    };
  }

  function computeAll() {
    state.metrics = {};
    state.users.forEach(function (user) {
      state.metrics[user.id] = metricsFor(user);
    });
  }

  function isActiveSince(user, since) {
    var date = parseDate(user.last_seen);
    return date ? date.getTime() >= since.getTime() : false;
  }

  function renderStats() {
    if (!els.stats) return;
    var now = new Date();
    var startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var weekAgo = new Date(now.getTime() - 7 * 86400000);
    var activeToday = 0;
    var active7 = 0;
    var admins = 0;
    var attempts = 0;
    var readinessSum = 0;
    var readinessCount = 0;

    state.users.forEach(function (user) {
      if (isActiveSince(user, startToday)) activeToday += 1;
      if (isActiveSince(user, weekAgo)) active7 += 1;
      if (user.role === 'admin') admins += 1;
      var m = state.metrics[user.id];
      if (m.hasProgress) {
        readinessSum += m.readiness;
        readinessCount += 1;
      }
      attempts += m.trainer.attempts;
    });

    var average = readinessCount ? Math.round(readinessSum / readinessCount) : 0;
    var items = [
      [state.users.length, 'профилей всего'],
      [activeToday, 'заходили сегодня'],
      [active7, 'активны за 7 дней'],
      [admins, 'администраторов'],
      [average + '%', 'средняя готовность'],
      [attempts, 'попыток теста']
    ];

    els.stats.innerHTML = items.map(function (item) {
      return '<div class="admin-stat"><b>' + esc(item[0]) + '</b><span>' + esc(item[1]) + '</span></div>';
    }).join('');
  }

  function applyFilterAndSort() {
    var query = state.query.trim().toLowerCase();
    var now = new Date();
    var weekAgo = new Date(now.getTime() - 7 * 86400000);

    var list = state.users.filter(function (user) {
      var nickname = String(user.nickname || '').toLowerCase();
      var email = String(user.email || '').toLowerCase();
      if (query && nickname.indexOf(query) === -1 && email.indexOf(query) === -1) return false;

      var m = state.metrics[user.id];
      if (state.filter === 'admins') return user.role === 'admin';
      if (state.filter === 'students') return user.role !== 'admin' && !!user.email;
      if (state.filter === 'guests') return !user.email;
      if (state.filter === 'active7') return isActiveSince(user, weekAgo);
      if (state.filter === 'noprogress') return !m.hasProgress;
      return true;
    });

    function lastSeenValue(user) {
      var date = parseDate(user.last_seen);
      return date ? date.getTime() : 0;
    }

    list.sort(function (a, b) {
      var ma = state.metrics[a.id];
      var mb = state.metrics[b.id];
      var diff = 0;
      if (state.sort === 'name') {
        diff = String(a.nickname || '').localeCompare(String(b.nickname || ''), 'ru');
      } else if (state.sort === 'readiness') {
        diff = mb.readiness - ma.readiness;
      } else if (state.sort === 'checklist') {
        diff = mb.tasksDone - ma.tasksDone;
      } else if (state.sort === 'trainer') {
        diff = mb.trainer.best - ma.trainer.best;
      } else if (state.sort === 'cards') {
        diff = mb.cardsKnown - ma.cardsKnown;
      } else {
        diff = lastSeenValue(b) - lastSeenValue(a);
      }
      if (diff === 0) diff = lastSeenValue(b) - lastSeenValue(a);
      return diff;
    });

    state.filtered = list;
  }

  function renderTable() {
    if (!els.rows) return;
    applyFilterAndSort();

    els.rows.innerHTML = state.filtered.map(function (user) {
      var m = state.metrics[user.id];
      var name = user.nickname || 'Без ника';
      var role = user.role === 'admin'
        ? '<span class="role-badge admin">админ</span>'
        : '<span class="role-badge">ученик</span>';
      var account = user.email
        ? '<span>' + esc(user.email) + '</span>'
        : '<span>гость</span>';
      var lastSeen = timeAgo(user.last_seen);

      return '<tr data-user-id="' + esc(user.id) + '">' +
        '<td>' +
          '<div class="admin-user">' +
            '<span class="admin-avatar">' + esc(initials(name)) + '</span>' +
            '<div><strong>' + esc(name) + '</strong><div class="admin-user-sub">' + role + account + '</div></div>' +
          '</div>' +
        '</td>' +
        '<td><div class="admin-cell-progress"><b>' + m.tasksDone + ' / ' + TOTAL_TASKS + '</b>' +
          '<div class="progress slim"><i style="width:' + m.checklistPercent + '%"></i></div></div></td>' +
        '<td><div class="admin-cell-progress"><b>' + m.trainer.best + '%</b>' +
          '<div class="progress slim"><i style="width:' + m.trainer.best + '%"></i></div></div></td>' +
        '<td><b>' + m.cardsKnown + '</b> <span class="muted tiny">/ ' + TOTAL_CARDS + '</span></td>' +
        '<td><b>' + m.readiness + '%</b></td>' +
        '<td><div class="admin-last" title="' + esc(formatDateTime(user.last_seen)) + '">' + esc(lastSeen) + '</div>' +
          '<div class="muted tiny">' + esc(pageLabel(user.last_page)) + '</div></td>' +
        '<td><button class="admin-open" type="button" data-open-user="' + esc(user.id) + '" aria-label="Открыть профиль ' + esc(name) + '">→</button></td>' +
      '</tr>';
    }).join('');

    if (els.empty) els.empty.hidden = state.filtered.length !== 0;
    if (els.count) {
      els.count.textContent = 'Показано ' + state.filtered.length + ' из ' + state.users.length;
    }
    if (els.subtitle) {
      els.subtitle.textContent = 'Всего ' + state.users.length + ' ' +
        plural(state.users.length, ['профиль', 'профиля', 'профилей']) +
        ' · список обновляется автоматически';
    }
  }

  function renderAll() {
    computeAll();
    renderStats();
    renderTable();
  }

  /* ---------- Загрузка ---------- */

  async function loadData() {
    if (state.loading || !state.client || !state.session) return;
    state.loading = true;
    clearError();
    if (els.refresh) els.refresh.disabled = true;

    try {
      var results = await Promise.all([
        state.client.from('profiles')
          .select('id,nickname,email,role,created_at,last_seen,last_page')
          .order('last_seen', { ascending: false, nullsFirst: false })
          .limit(1000),
        state.client.from('progress')
          .select('user_id,trainer,cards,checklist,exam_date,updated_at')
          .limit(1000)
      ]);

      if (results[0].error) throw results[0].error;
      if (results[1].error) throw results[1].error;

      state.users = Array.isArray(results[0].data) ? results[0].data : [];
      state.progress = {};
      (Array.isArray(results[1].data) ? results[1].data : []).forEach(function (row) {
        state.progress[row.user_id] = row;
      });

      var me = state.users.find(function (user) { return user.id === state.session.user.id; });
      if (!me || me.role !== 'admin') {
        await handleAccessLost();
        return;
      }
      state.profile = me;
      setWho(me.email || state.session.user.email || me.nickname);

      renderAll();
      if (els.updated) {
        els.updated.textContent = 'Обновлено в ' + new Date().toLocaleTimeString('ru-RU', {
          hour: '2-digit', minute: '2-digit'
        });
      }
    } catch (error) {
      console.warn('[BIM admin] load failed:', error);
      showError(humanError(error));
    } finally {
      state.loading = false;
      if (els.refresh) els.refresh.disabled = false;
    }
  }

  async function handleAccessLost() {
    stopAutoRefresh();
    try { await state.client.auth.signOut(); } catch (e) {}
    state.session = null;
    state.profile = null;
    state.users = [];
    state.progress = {};
    show('auth');
    setWho('');
    setAuthMessage('Сессия больше не имеет роли администратора. Войдите заново или попросите назначить роль.', 'warn');
  }

  async function checkAdmin(session) {
    state.session = session;
    setAuthMessage('');

    var result = await state.client
      .from('profiles')
      .select('id,nickname,email,role')
      .eq('id', session.user.id)
      .limit(1);

    if (result.error) throw result.error;
    var profile = result.data && result.data.length ? result.data[0] : null;

    if (!profile) {
      show('auth');
      setWho(session.user.email || '');
      setAuthMessage('Профиль не найден. Выполните supabase/schema.sql и обновите страницу.', 'danger');
      return;
    }

    state.profile = profile;

    if (profile.role !== 'admin') {
      show('auth');
      setWho(session.user.email || profile.nickname);
      setAuthMessage('Аккаунт вошёл, но роль администратора не назначена. Попросите текущего админа назначить роль или выполните SQL из конца schema.sql.', 'warn');
      return;
    }

    show('app');
    setWho(profile.email || session.user.email || profile.nickname);
    await loadData();
    startAutoRefresh();
  }

  /* ---------- Детали пользователя ---------- */

  function openDetail(userId) {
    var user = state.users.find(function (item) { return item.id === userId; });
    if (!user || !els.detail || !els.detailBody) return;

    var m = state.metrics[user.id];
    var name = user.nickname || 'Без ника';
    var isSelf = state.session && user.id === state.session.user.id;
    var isGuest = !user.email;
    var roleButton = '';

    if (isSelf) {
      roleButton = '<button class="btn btn-secondary" type="button" disabled>Это ваш аккаунт</button>';
    } else if (isGuest) {
      roleButton = '<button class="btn btn-secondary" type="button" disabled title="Сначала создайте для человека аккаунт email + пароль">Сделать админом</button>';
    } else if (user.role === 'admin') {
      roleButton = '<button class="btn btn-danger" type="button" data-detail-action="demote">Снять админку</button>';
    } else {
      roleButton = '<button class="btn btn-primary" type="button" data-detail-action="promote">Сделать админом</button>';
    }

    var guestNote = isGuest
      ? '<div class="callout warn mt-2"><strong>Гостевой профиль.</strong> У него нет email и пароля, поэтому войти в админку он не сможет. Создайте человеку аккаунт в Supabase → Authentication → Users, после чего назначьте роль здесь.</div>'
      : '';

    els.detailBody.innerHTML =
      '<div class="admin-detail-head">' +
        '<span class="admin-avatar lg">' + esc(initials(name)) + '</span>' +
        '<div><h2 id="adminDetailTitle">' + esc(name) + '</h2>' +
          '<div class="admin-detail-sub">' +
            (user.role === 'admin' ? '<span class="role-badge admin">админ</span>' : '<span class="role-badge">ученик</span>') +
            '<span>' + esc(user.email || 'гость без email') + '</span>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="admin-meta-grid">' +
        '<div><span>Создан</span><b>' + esc(formatDateTime(user.created_at)) + '</b></div>' +
        '<div><span>Последний визит</span><b>' + esc(timeAgo(user.last_seen)) + '</b></div>' +
        '<div><span>Последняя страница</span><b>' + esc(pageLabel(user.last_page)) + '</b></div>' +
        '<div><span>Прогресс обновлён</span><b>' + esc(formatDateTime(m.updatedAt)) + '</b></div>' +
      '</div>' +
      '<div class="admin-readiness">' +
        '<div class="ring" style="--p:' + m.readiness + '"><b>' + m.readiness + '%</b></div>' +
        '<div><strong>Условная готовность</strong><p>45% план, 30% лучший тест, 25% карточки.</p></div>' +
      '</div>' +
      '<div class="admin-detail-progress">' +
        '<div class="admin-progress-row"><header><strong>План подготовки</strong><span>' + m.tasksDone + ' / ' + TOTAL_TASKS + ' задач</span></header>' +
          '<div class="progress"><i style="width:' + m.checklistPercent + '%"></i></div></div>' +
        '<div class="admin-progress-row"><header><strong>Тренажёр</strong><span>' + m.trainer.best + '% лучший · ' + m.trainer.attempts + ' ' + plural(m.trainer.attempts, ['попытка', 'попытки', 'попыток']) + '</span></header>' +
          '<div class="progress"><i style="width:' + m.trainer.best + '%"></i></div>' +
          '<div class="tiny muted">Точность ' + m.accuracy + '% · ошибок в базе: ' + m.trainer.wrong.length + '</div></div>' +
        '<div class="admin-progress-row"><header><strong>Карточки</strong><span>' + m.cardsKnown + ' / ' + TOTAL_CARDS + '</span></header>' +
          '<div class="progress"><i style="width:' + m.cardsPercent + '%"></i></div></div>' +
        '<div class="admin-progress-row"><header><strong>Дата экзамена</strong><span>' + esc(m.examDate ? formatDate(m.examDate + 'T00:00:00') : 'не задана') + '</span></header></div>' +
      '</div>' +
      guestNote +
      '<div class="admin-actions">' +
        '<div class="field">' +
          '<label for="adminRenameInput">Ник</label>' +
          '<div class="btn-row">' +
            '<input id="adminRenameInput" type="text" maxlength="32" value="' + esc(name) + '" style="flex:1 1 180px">' +
            '<button class="btn btn-secondary" type="button" data-detail-action="rename">Сохранить ник</button>' +
          '</div>' +
        '</div>' +
        '<div class="btn-row">' +
          roleButton +
          '<button class="btn btn-danger" type="button" data-detail-action="reset">Сбросить прогресс</button>' +
        '</div>' +
        '<p class="small-note mb-0">Сброс очищает облачную копию. На устройстве ученика она обновится при следующем открытии сайта, если там нет несохранённых изменений.</p>' +
      '</div>';

    state.detailUserId = user.id;
    state.detailLastFocus = document.activeElement;
    els.detail.hidden = false;
    document.body.classList.add('modal-open');
    var close = document.getElementById('adminDetailClose');
    if (close) close.focus();
  }

  function closeDetail() {
    if (!els.detail || els.detail.hidden) return;
    els.detail.hidden = true;
    document.body.classList.remove('modal-open');
    state.detailUserId = null;
    if (state.detailLastFocus && typeof state.detailLastFocus.focus === 'function') {
      state.detailLastFocus.focus();
    }
    state.detailLastFocus = null;
  }

  async function setRole(userId, role) {
    var user = state.users.find(function (item) { return item.id === userId; });
    if (!user) return;
    var name = user.nickname || 'этого пользователя';
    var question = role === 'admin'
      ? 'Назначить «' + name + '» администратором? Он увидит прогресс всех пользователей.'
      : 'Снять роль администратора с «' + name + '»?';
    if (!window.confirm(question)) return;

    try {
      var result = await state.client.from('profiles').update({ role: role }).eq('id', userId);
      if (result.error) throw result.error;
      closeDetail();
      toast(role === 'admin' ? 'Роль администратора назначена.' : 'Роль администратора снята.');
      await loadData();
    } catch (error) {
      console.warn('[BIM admin] role update failed:', error);
      toast('Не удалось изменить роль: ' + humanError(error));
    }
  }

  async function renameUser(userId) {
    var input = document.getElementById('adminRenameInput');
    if (!input) return;
    var name = normalizeNickname(input.value);
    if (!name) {
      toast('Ник не может быть пустым.');
      input.focus();
      return;
    }

    try {
      var result = await state.client.from('profiles').update({ nickname: name }).eq('id', userId);
      if (result.error) throw result.error;
      closeDetail();
      toast('Ник сохранён.');
      await loadData();
    } catch (error) {
      console.warn('[BIM admin] rename failed:', error);
      toast('Не удалось сохранить ник: ' + humanError(error));
    }
  }

  async function resetProgress(userId) {
    var user = state.users.find(function (item) { return item.id === userId; });
    if (!user) return;
    var name = user.nickname || 'этого пользователя';
    if (!window.confirm('Сбросить весь прогресс «' + name + '»? Действие нельзя отменить.')) return;

    try {
      var result = await state.client.from('progress').upsert({
        user_id: userId,
        trainer: {},
        cards: [],
        checklist: {},
        exam_date: null
      }, { onConflict: 'user_id' });
      if (result.error) throw result.error;
      closeDetail();
      toast('Прогресс сброшен.');
      await loadData();
    } catch (error) {
      console.warn('[BIM admin] reset failed:', error);
      toast('Не удалось сбросить прогресс: ' + humanError(error));
    }
  }

  /* ---------- CSV ---------- */

  function csvCell(value) {
    return '"' + String(value == null ? '' : value).replace(/"/g, '""') + '"';
  }

  function exportCsv() {
    if (!state.filtered.length) {
      toast('В текущем списке нет пользователей.');
      return;
    }

    var rows = [[
      'Ник', 'Роль', 'Email', 'Создан', 'Последний визит', 'Последняя страница',
      'Попыток', 'Лучший тест, %', 'Точность, %', 'Карточки', 'План', 'Готовность, %',
      'Дата экзамена', 'Прогресс обновлён'
    ]];

    state.filtered.forEach(function (user) {
      var m = state.metrics[user.id];
      rows.push([
        user.nickname || 'Без ника',
        user.role === 'admin' ? 'админ' : 'ученик',
        user.email || '',
        formatDateTime(user.created_at),
        formatDateTime(user.last_seen),
        pageLabel(user.last_page),
        m.trainer.attempts,
        m.trainer.best,
        m.accuracy,
        m.cardsKnown + ' / ' + TOTAL_CARDS,
        m.tasksDone + ' / ' + TOTAL_TASKS,
        m.readiness,
        m.examDate || '',
        formatDateTime(m.updatedAt)
      ]);
    });

    var csv = '\uFEFF' + rows.map(function (row) {
      return row.map(csvCell).join(';');
    }).join('\r\n');

    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = 'pm03-progress-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast('CSV выгружен.');
  }

  /* ---------- Автообновление ---------- */

  function startAutoRefresh() {
    stopAutoRefresh();
    state.timer = setInterval(function () {
      if (!document.hidden && !state.loading) loadData();
    }, 60000);
  }

  function stopAutoRefresh() {
    if (state.timer) clearInterval(state.timer);
    state.timer = null;
  }

  /* ---------- События ---------- */

  function cacheElements() {
    els.setup = document.getElementById('adminSetup');
    els.auth = document.getElementById('adminAuth');
    els.app = document.getElementById('adminApp');
    els.loginForm = document.getElementById('adminLoginForm');
    els.email = document.getElementById('adminEmail');
    els.password = document.getElementById('adminPassword');
    els.loginBtn = document.getElementById('adminLoginBtn');
    els.authMessage = document.getElementById('adminAuthMessage');
    els.who = document.getElementById('adminWho');
    els.logout = document.getElementById('adminLogout');
    els.refresh = document.getElementById('adminRefresh');
    els.export = document.getElementById('adminExport');
    els.stats = document.getElementById('adminStats');
    els.search = document.getElementById('adminSearch');
    els.filter = document.getElementById('adminFilter');
    els.sort = document.getElementById('adminSort');
    els.count = document.getElementById('adminCount');
    els.updated = document.getElementById('adminUpdated');
    els.rows = document.getElementById('adminRows');
    els.empty = document.getElementById('adminEmpty');
    els.error = document.getElementById('adminError');
    els.detail = document.getElementById('adminDetail');
    els.detailBody = document.getElementById('adminDetailBody');
    els.subtitle = document.getElementById('adminSubtitle');
  }

  function bindEvents() {
    if (els.loginForm) {
      els.loginForm.addEventListener('submit', async function (event) {
        event.preventDefault();
        setAuthMessage('');
        var email = els.email.value.trim();
        var password = els.password.value;
        if (!email || !password) {
          setAuthMessage('Введите email и пароль.', 'warn');
          return;
        }

        els.loginBtn.disabled = true;
        els.loginBtn.textContent = 'Вход…';
        try {
          var result = await state.client.auth.signInWithPassword({ email: email, password: password });
          if (result.error) throw result.error;
          els.password.value = '';
          await checkAdmin(result.data.session);
        } catch (error) {
          console.warn('[BIM admin] login failed:', error);
          setAuthMessage(humanError(error), 'danger');
        } finally {
          els.loginBtn.disabled = false;
          els.loginBtn.textContent = 'Войти';
        }
      });
    }

    if (els.logout) {
      els.logout.addEventListener('click', async function () {
        els.logout.disabled = true;
        try { await state.client.auth.signOut(); } catch (e) {}
        state.session = null;
        state.profile = null;
        state.users = [];
        state.progress = {};
        show('auth');
        setWho('');
        setAuthMessage('', '');
        els.logout.disabled = false;
      });
    }

    if (els.refresh) {
      els.refresh.addEventListener('click', function () {
        loadData().then(function () { toast('Список обновлён.'); });
      });
    }

    if (els.export) els.export.addEventListener('click', exportCsv);

    if (els.search) {
      els.search.addEventListener('input', function () {
        state.query = els.search.value;
        renderTable();
      });
    }

    if (els.filter) {
      els.filter.addEventListener('change', function () {
        state.filter = els.filter.value;
        renderTable();
      });
    }

    if (els.sort) {
      els.sort.addEventListener('change', function () {
        state.sort = els.sort.value;
        renderTable();
      });
    }

    if (els.rows) {
      els.rows.addEventListener('click', function (event) {
        var button = event.target.closest('[data-open-user]');
        if (button) openDetail(button.getAttribute('data-open-user'));
      });
    }

    var detailClose = document.getElementById('adminDetailClose');
    if (detailClose) detailClose.addEventListener('click', closeDetail);

    if (els.detail) {
      els.detail.addEventListener('click', function (event) {
        if (event.target === els.detail) closeDetail();
      });
      els.detail.addEventListener('click', function (event) {
        var action = event.target.closest('[data-detail-action]');
        if (!action || !state.detailUserId) return;
        var kind = action.getAttribute('data-detail-action');
        if (kind === 'promote') setRole(state.detailUserId, 'admin');
        else if (kind === 'demote') setRole(state.detailUserId, 'student');
        else if (kind === 'rename') renameUser(state.detailUserId);
        else if (kind === 'reset') resetProgress(state.detailUserId);
      });
    }

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && els.detail && !els.detail.hidden) closeDetail();
    });

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && state.session && state.profile && state.profile.role === 'admin') {
        loadData();
      }
    });
  }

  /* ---------- Запуск ---------- */

  function boot() {
    cacheElements();
    bindEvents();

    if (!isConfigured()) {
      show('setup');
      return;
    }

    loadSdk().then(function () {
      state.client = createClient();
      state.client.auth.onAuthStateChange(function (event, session) {
        if (event === 'SIGNED_OUT') {
          state.session = null;
          state.profile = null;
          state.users = [];
          state.progress = {};
          show('auth');
          setWho('');
        } else if (event === 'SIGNED_IN' && session && !state.session) {
          state.session = session;
        }
      });
      return state.client.auth.getSession();
    }).then(function (result) {
      if (result && result.error) throw result.error;
      var session = result && result.data ? result.data.session : null;
      if (session) return checkAdmin(session);
      show('auth');
    }).catch(function (error) {
      console.warn('[BIM admin] boot failed:', error);
      show('auth');
      setAuthMessage(humanError(error), 'danger');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
