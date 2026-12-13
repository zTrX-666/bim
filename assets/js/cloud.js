/* =========================================================
   Облако: ник, анонимный вход, синхронизация прогресса.
   Без настроенного Supabase сайт полностью работает локально.
   ========================================================= */
(function () {
  'use strict';

  var BIM = window.BIM = window.BIM || {};
  var CFG = window.BIM_SUPABASE || {};
  var U = BIM.util || {};
  var toast = U.toast || function () {};

  var KEYS = {
    nickname: 'bimNickname',
    nicknameAsked: 'bimNicknameAsked',
    nicknamePending: 'bimNicknamePending',
    dirty: 'bimSyncDirty',
    init: 'bimSyncInit',
    syncedAt: 'bimSyncSyncedAt',
    updatedAt: 'bimSyncUpdatedAt'
  };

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

  var page = (function () {
    var name = (location.pathname.split(/[\\/]/).pop() || 'index.html').toLowerCase();
    return name || 'index.html';
  })();

  var state = {
    enabled: false,
    ready: false,
    online: false,
    connecting: false,
    pushing: false,
    pushQueued: false,
    dirty: false,
    rev: 0,
    applying: false,
    userId: null,
    profile: null,
    client: null,
    error: '',
    lastError: '',
    lastSync: null
  };

  var sdkPromise = null;
  var pushTimer = null;
  var watching = false;
  var baseline = '';
  var modal = null;
  var modalLastFocus = null;

  /* ---------- localStorage ---------- */

  function safeGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }

  function safeSet(key, value) {
    try { localStorage.setItem(key, String(value)); return true; } catch (e) { return false; }
  }

  function safeRemove(key) {
    try { localStorage.removeItem(key); } catch (e) {}
  }

  function readJSON(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
  }

  function esc(value) {
    if (U.escapeHTML) return U.escapeHTML(value);
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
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
        storageKey: 'bim-student-auth'
      }
    });
    return state.client;
  }

  /* ---------- Прогресс: нормализация ---------- */

  function number(value) {
    var n = Number(value);
    return isFinite(n) ? n : 0;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function uniqueStrings(list, limit) {
    var seen = {};
    var out = [];
    (Array.isArray(list) ? list : []).forEach(function (item) {
      var value = String(item == null ? '' : item).trim();
      if (!value || seen[value]) return;
      seen[value] = true;
      out.push(value);
    });
    return out.slice(0, limit || 1000);
  }

  function normalizeTrainer(value) {
    var src = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    return {
      attempts: Math.max(0, Math.round(number(src.attempts))),
      best: clamp(Math.round(number(src.best)), 0, 100),
      answered: Math.max(0, Math.round(number(src.answered))),
      correct: Math.max(0, Math.round(number(src.correct))),
      wrong: uniqueStrings(src.wrong, 500),
      lastPercent: clamp(Math.round(number(src.lastPercent)), 0, 100),
      lastDate: typeof src.lastDate === 'string' ? src.lastDate.slice(0, 40) : null
    };
  }

  function normalizeCards(value) {
    return uniqueStrings(value, 1000);
  }

  function normalizeChecklist(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    var out = {};
    var keys = Object.keys(value).slice(0, 1000);
    keys.forEach(function (key) {
      if (value[key]) out[String(key).slice(0, 40)] = true;
    });
    return out;
  }

  function normalizeExamDate(value) {
    var text = String(value == null ? '' : value).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
    var date = new Date(text + 'T00:00:00');
    return isNaN(date.getTime()) ? null : text;
  }

  function localSnapshot() {
    return {
      trainer: normalizeTrainer(readJSON('bimTrainerStats', {})),
      cards: normalizeCards(readJSON('bimCardsKnown', [])),
      checklist: normalizeChecklist(readJSON('bimChecklist', {})),
      examDate: normalizeExamDate(safeGet('bimExamDate'))
    };
  }

  function remoteSnapshot(row) {
    return {
      trainer: normalizeTrainer(row && row.trainer),
      cards: normalizeCards(row && row.cards),
      checklist: normalizeChecklist(row && row.checklist),
      examDate: normalizeExamDate(row && row.exam_date)
    };
  }

  function hasProgress(snap) {
    if (!snap) return false;
    return snap.trainer.attempts > 0 ||
      snap.trainer.answered > 0 ||
      snap.cards.length > 0 ||
      Object.keys(snap.checklist).length > 0 ||
      !!snap.examDate;
  }

  function snapshotKey(snap) {
    return JSON.stringify(snap);
  }

  function writeSnapshot(snap) {
    writeJSON('bimTrainerStats', snap.trainer);
    writeJSON('bimCardsKnown', snap.cards);
    writeJSON('bimChecklist', snap.checklist);
    if (snap.examDate) safeSet('bimExamDate', snap.examDate);
    else safeRemove('bimExamDate');
  }

  function fingerprint() {
    return ['bimTrainerStats', 'bimCardsKnown', 'bimChecklist', 'bimExamDate']
      .map(function (key) { return key + '=' + (safeGet(key) || ''); })
      .join('|');
  }

  /* ---------- Ник ---------- */

  function normalizeNickname(value) {
    var text = String(value == null ? '' : value)
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    return Array.from(text).slice(0, 32).join('');
  }

  function localNickname() {
    return normalizeNickname(safeGet(KEYS.nickname));
  }

  function displayName() {
    if (state.profile && state.profile.nickname) return state.profile.nickname;
    return localNickname() || 'Гость';
  }

  function firstChar(name) {
    var chars = Array.from(String(name || '').trim());
    return chars.length ? chars[0].toUpperCase() : '?';
  }

  function statusText() {
    if (!isConfigured()) {
      return 'Локальный режим: прогресс сохраняется только в этом браузере.';
    }
    if (state.connecting) return 'Подключение к облаку…';
    if (!state.online) {
      return (state.error || 'Облако недоступно') + ' Прогресс сохраняется локально.';
    }
    if (state.pushing) return 'Сохраняем изменения…';
    if (state.lastError) return state.lastError + ' Данные остались в браузере.';
    if (state.dirty) return 'Есть несохранённые изменения.';
    if (state.lastSync) {
      var time = state.lastSync.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
      return 'Синхронизировано в ' + time + '. Ник и прогресс видны в админке.';
    }
    return 'Облако подключено. Ник и прогресс видны в админке.';
  }

  /* ---------- Профиль и меню в шапке ---------- */

  function buildChip() {
    var tools = document.querySelector('.header-tools');
    if (!tools || tools.querySelector('[data-profile-wrap]')) return;

    var wrap = document.createElement('div');
    wrap.className = 'profile-wrap';
    wrap.setAttribute('data-profile-wrap', '');
    wrap.innerHTML =
      '<button class="profile-chip" type="button" data-profile-chip aria-haspopup="true" aria-expanded="false" aria-controls="profileMenu" title="Профиль и синхронизация">' +
        '<span class="profile-avatar"><span data-profile-initial>Г</span><i class="profile-dot" aria-hidden="true"></i></span>' +
        '<span class="profile-label" data-profile-label>Гость</span>' +
      '</button>' +
      '<div class="profile-menu" id="profileMenu" data-profile-menu hidden>' +
        '<div class="profile-menu-head">' +
          '<strong data-profile-menu-name>Профиль</strong>' +
          '<span data-profile-status>Локальный режим.</span>' +
        '</div>' +
        '<div class="profile-menu-actions">' +
          '<button type="button" class="profile-menu-item" data-profile-action="nickname">Сменить ник</button>' +
          '<button type="button" class="profile-menu-item" data-profile-action="sync">Синхронизировать сейчас</button>' +
          '<a class="profile-menu-item" href="admin.html" data-admin-link hidden>Админка</a>' +
        '</div>' +
        '<div class="profile-menu-foot">Ник видят только в админке. Настоящее имя указывать не обязательно.</div>' +
      '</div>';
    tools.insertBefore(wrap, tools.firstChild);

    var chip = wrap.querySelector('[data-profile-chip]');
    var menu = wrap.querySelector('[data-profile-menu]');

    function closeMenu() {
      if (menu.hidden) return;
      menu.hidden = true;
      chip.setAttribute('aria-expanded', 'false');
    }

    function openMenu() {
      if (!menu.hidden) return;
      menu.hidden = false;
      chip.setAttribute('aria-expanded', 'true');
      var first = menu.querySelector('button, a');
      if (first) first.focus();
    }

    chip.addEventListener('click', function (event) {
      event.stopPropagation();
      if (menu.hidden) openMenu();
      else closeMenu();
    });

    menu.addEventListener('click', function (event) {
      var action = event.target.closest('[data-profile-action]');
      if (!action) return;
      event.preventDefault();
      closeMenu();
      if (action.getAttribute('data-profile-action') === 'nickname') {
        openNickname(false);
      } else if (action.getAttribute('data-profile-action') === 'sync') {
        syncNow();
      }
    });

    document.addEventListener('click', function (event) {
      if (!wrap.contains(event.target)) closeMenu();
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && !menu.hidden) {
        closeMenu();
        chip.focus();
      }
    });

    updateChip();
  }

  function updateChip() {
    var chip = document.querySelector('[data-profile-chip]');
    if (!chip) return;

    var name = displayName();
    var label = chip.querySelector('[data-profile-label]');
    var initial = chip.querySelector('[data-profile-initial]');
    var menuName = document.querySelector('[data-profile-menu-name]');
    var status = document.querySelector('[data-profile-status]');
    var syncBtn = document.querySelector('[data-profile-action="sync"]');
    var adminLink = document.querySelector('[data-admin-link]');

    if (label) label.textContent = name;
    if (initial) initial.textContent = firstChar(name);
    if (menuName) menuName.textContent = name;

    var error = !!(state.error || state.lastError) || (!state.online && isConfigured());
    chip.classList.toggle('is-online', state.online && !state.connecting);
    chip.classList.toggle('is-busy', state.connecting || state.pushing);
    chip.classList.toggle('is-error', error);
    chip.setAttribute('title', statusText());

    if (status) status.textContent = statusText();
    if (syncBtn) {
      syncBtn.disabled = !isConfigured() || state.connecting || state.pushing;
      syncBtn.textContent = state.pushing ? 'Сохраняем…' : 'Синхронизировать сейчас';
    }
    if (adminLink) adminLink.hidden = !(state.profile && state.profile.role === 'admin');
  }

  /* ---------- Модальное окно ника ---------- */

  function ensureModal() {
    if (modal) return modal;

    modal = document.createElement('div');
    modal.className = 'modal-backdrop';
    modal.setAttribute('data-nickname-modal', '');
    modal.hidden = true;
    modal.innerHTML =
      '<div class="modal nickname-modal" role="dialog" aria-modal="true" aria-labelledby="nicknameTitle">' +
        '<button class="modal-close" type="button" data-nickname-close aria-label="Закрыть">×</button>' +
        '<div class="eyebrow">Профиль</div>' +
        '<h2 id="nicknameTitle">Как вас называть?</h2>' +
        '<p>Введите ник для админки. Можно любой — настоящее имя указывать не обязательно.</p>' +
        '<form data-nickname-form>' +
          '<div class="field">' +
            '<label for="nicknameInput">Ник</label>' +
            '<input id="nicknameInput" data-nickname-input type="text" maxlength="32" autocomplete="nickname" placeholder="Например, Архитектор" required>' +
            '<small>До 32 символов. Ник будет виден только в панели прогресса.</small>' +
          '</div>' +
          '<div class="callout warn mt-2" data-nickname-error hidden></div>' +
          '<div class="btn-row mt-3">' +
            '<button class="btn btn-primary" type="submit" data-nickname-save>Сохранить</button>' +
            '<button class="btn btn-ghost" type="button" data-nickname-skip>Продолжить без ника</button>' +
          '</div>' +
        '</form>' +
      '</div>';
    document.body.appendChild(modal);

    var form = modal.querySelector('[data-nickname-form]');
    var input = modal.querySelector('[data-nickname-input]');
    var error = modal.querySelector('[data-nickname-error]');
    var saveBtn = modal.querySelector('[data-nickname-save]');

    function showError(message) {
      error.textContent = message;
      error.hidden = false;
    }

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      error.hidden = true;
      var name = normalizeNickname(input.value);
      if (!name) {
        showError('Введите хотя бы один символ.');
        input.focus();
        return;
      }
      saveBtn.disabled = true;
      saveBtn.textContent = 'Сохраняем…';
      var result = await saveNickname(name);
      saveBtn.disabled = false;
      saveBtn.textContent = 'Сохранить';
      if (!result.ok) {
        showError(result.error || 'Не удалось сохранить ник.');
        return;
      }
      closeNickname(true);
      if (result.pending) toast('Ник сохранён. Облако обновится позже.');
      else toast('Ник сохранён.');
    });

    modal.querySelector('[data-nickname-skip]').addEventListener('click', function () {
      closeNickname(true);
      toast('Можно оставить как есть. Ник меняется в профиле.');
    });

    modal.querySelector('[data-nickname-close]').addEventListener('click', function () {
      closeNickname(true);
    });

    modal.addEventListener('click', function (event) {
      if (event.target === modal) closeNickname(true);
    });

    modal.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeNickname(true);
        return;
      }
      if (event.key !== 'Tab') return;
      var focusables = Array.prototype.slice.call(
        modal.querySelectorAll('button, input, a[href]')
      ).filter(function (el) { return !el.disabled && el.offsetParent !== null; });
      if (!focusables.length) return;
      var first = focusables[0];
      var last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });

    return modal;
  }

  function openNickname() {
    ensureModal();
    if (!modal.hidden) return;
    modalLastFocus = document.activeElement;
    var input = modal.querySelector('[data-nickname-input]');
    input.value = localNickname() || (state.profile && state.profile.nickname) || '';
    modal.querySelector('[data-nickname-error]').hidden = true;
    modal.hidden = false;
    document.body.classList.add('modal-open');
    setTimeout(function () {
      input.focus();
      input.select();
    }, 40);
  }

  function closeNickname(markAsked) {
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove('modal-open');
    if (markAsked) safeSet(KEYS.nicknameAsked, '1');
    if (modalLastFocus && typeof modalLastFocus.focus === 'function') {
      modalLastFocus.focus();
    }
    modalLastFocus = null;
  }

  function maybeAskNickname() {
    if (safeGet(KEYS.nicknameAsked) === '1') return;
    if (localNickname()) {
      safeSet(KEYS.nicknameAsked, '1');
      return;
    }
    openNickname();
  }

  async function saveNickname(name) {
    var clean = normalizeNickname(name);
    if (!clean) return { ok: false, error: 'Введите хотя бы один символ.' };
    safeSet(KEYS.nickname, clean);
    safeSet(KEYS.nicknameAsked, '1');
    safeSet(KEYS.nicknamePending, '1');

    if (state.online && state.client && state.userId) {
      try {
        await updateNickname(clean);
        updateChip();
        return { ok: true, pending: false };
      } catch (e) {
        state.lastError = humanError(e);
        console.warn('[BIM cloud] nickname update failed:', e);
        updateChip();
        notifyOnce('Ник сохранён в браузере. Облако обновится позже.');
        return { ok: true, pending: true };
      }
    }

    updateChip();
    return { ok: true, pending: isConfigured() };
  }

  async function updateNickname(name) {
    if (!state.client || !state.userId) return;
    var result = await state.client
      .from('profiles')
      .update({ nickname: name })
      .eq('id', state.userId);
    if (result.error) throw result.error;
    if (state.profile) state.profile.nickname = name;
    safeSet(KEYS.nickname, name);
    safeSet(KEYS.nicknamePending, '0');
  }

  /* ---------- Синхронизация ---------- */

  function setDirty(value) {
    state.dirty = !!value;
    safeSet(KEYS.dirty, value ? '1' : '0');
    updateChip();
    if (value) schedulePush();
  }

  function markDirty() {
    if (state.applying) return;
    state.rev += 1;
    setDirty(true);
  }

  function schedulePush(delay) {
    if (pushTimer) clearTimeout(pushTimer);
    if (!state.dirty) return;
    pushTimer = setTimeout(function () {
      pushTimer = null;
      doPush();
    }, delay || 1200);
  }

  function startWatcher() {
    if (watching) return;
    watching = true;
    baseline = fingerprint();
    setInterval(function () {
      var current = fingerprint();
      if (current === baseline) return;
      baseline = current;
      if (state.applying) return;
      markDirty();
    }, 1200);
  }

  async function fetchProfile() {
    var result = await state.client
      .from('profiles')
      .select('id,nickname,email,role,last_seen,last_page')
      .eq('id', state.userId)
      .limit(1);
    if (result.error) throw result.error;
    return result.data && result.data.length ? result.data[0] : null;
  }

  async function ensureProfile(session) {
    var profile = await fetchProfile();
    if (!profile) {
      var nickname = localNickname() || ('Гость-' + String(session.user.id).slice(0, 4));
      var insert = await state.client.from('profiles').insert({
        id: session.user.id,
        nickname: nickname,
        email: session.user.email || null,
        role: 'student'
      });
      if (insert.error && !/duplicate|unique/i.test(insert.error.message)) {
        console.warn('[BIM cloud] profile insert failed:', insert.error);
      }
      profile = await fetchProfile();
      if (!profile) {
        throw new Error('Профиль не найден. Проверьте SQL-триггер on_auth_user_created.');
      }
    }

    var local = localNickname();
    var pending = safeGet(KEYS.nicknamePending) === '1';
    var autoName = /^Гость-[a-z0-9]{4}$/i.test(profile.nickname || '');

    if (local && pending && local !== profile.nickname) {
      try {
        await updateNickname(local);
        profile.nickname = local;
      } catch (e) {
        console.warn('[BIM cloud] pending nickname update failed:', e);
      }
    } else if (local && !pending && local !== profile.nickname) {
      /* Если ник изменили в админке, показываем новое значение. */
      profile.nickname = profile.nickname || local;
      safeSet(KEYS.nickname, profile.nickname);
    } else if (local && !pending && !profile.nickname) {
      profile.nickname = local;
    } else if (local && autoName && local !== profile.nickname && !pending) {
      profile.nickname = local;
    }

    if (!local && profile.nickname) {
      /* Автоним не считаем выбором пользователя: окно ника всё равно спросит. */
    }

    return profile;
  }

  async function pullRemote() {
    var result = await state.client
      .from('progress')
      .select('trainer,cards,checklist,exam_date,updated_at')
      .eq('user_id', state.userId)
      .limit(1);
    if (result.error) throw result.error;
    return result.data && result.data.length ? result.data[0] : null;
  }

  function applyRemote(row) {
    var remote = remoteSnapshot(row);
    var local = localSnapshot();
    var changed = snapshotKey(local) !== snapshotKey(remote);

    state.applying = true;
    writeSnapshot(remote);
    baseline = fingerprint();
    state.applying = false;
    setDirty(false);
    safeSet(KEYS.init, '1');
    state.lastError = '';
    if (row && row.updated_at) safeSet(KEYS.updatedAt, row.updated_at);

    if (changed) {
      var guardKey = state.userId + ':' + ((row && row.updated_at) || '');
      var guard = '';
      try { guard = sessionStorage.getItem('bimSyncReloadFor') || ''; } catch (e) {}
      if (guard !== guardKey) {
        try { sessionStorage.setItem('bimSyncReloadFor', guardKey); } catch (e) {}
        setTimeout(function () { location.reload(); }, 40);
        return true;
      }
      notifyOnce('Прогресс обновлён из облака. Обновите страницу, если данные не изменились.');
    }
    return false;
  }

  async function doPush() {
    if (!state.online || !state.client || !state.userId) {
      updateChip();
      return false;
    }
    if (state.pushing) {
      state.pushQueued = true;
      return false;
    }
    if (!state.dirty) return true;

    state.pushing = true;
    var rev = state.rev;
    var snap = localSnapshot();
    var ok = false;
    updateChip();

    try {
      var result = await state.client
        .from('progress')
        .upsert({
          user_id: state.userId,
          trainer: snap.trainer,
          cards: snap.cards,
          checklist: snap.checklist,
          exam_date: snap.examDate
        }, { onConflict: 'user_id' })
        .select('updated_at');

      if (result.error) throw result.error;
      var row = Array.isArray(result.data) ? result.data[0] : result.data;
      state.lastSync = new Date();
      state.lastError = '';
      safeSet(KEYS.init, '1');
      safeSet(KEYS.syncedAt, state.lastSync.toISOString());
      if (row && row.updated_at) safeSet(KEYS.updatedAt, row.updated_at);

      if (rev === state.rev) setDirty(false);
      else state.pushQueued = true;
      ok = true;
    } catch (e) {
      state.lastError = humanError(e);
      console.warn('[BIM cloud] progress push failed:', e);
      notifyOnce('Не удалось сохранить прогресс в облако. Данные остались в браузере.');
    } finally {
      state.pushing = false;
      updateChip();
      if (state.pushQueued) {
        state.pushQueued = false;
        if (state.dirty) schedulePush(600);
      }
    }

    return ok;
  }

  async function syncProgress(firstRun) {
    var remote = await pullRemote();
    var local = localSnapshot();
    var remoteSnap = remote ? remoteSnapshot(remote) : null;

    if (state.dirty) {
      await doPush();
      return;
    }

    if (firstRun) {
      if (remote && hasProgress(remoteSnap)) {
        applyRemote(remote);
        return;
      }
      if (hasProgress(local) || !remote) {
        setDirty(true);
        await doPush();
        return;
      }
      safeSet(KEYS.init, '1');
      return;
    }

    if (remote) {
      applyRemote(remote);
    } else {
      setDirty(true);
      await doPush();
    }
  }

  async function touchPresence() {
    if (!state.client || !state.userId) return;
    var result = await state.client.rpc('touch_profile', { p_page: page });
    if (!result.error) return;
    var fallback = await state.client
      .from('profiles')
      .update({ last_seen: new Date().toISOString(), last_page: page })
      .eq('id', state.userId);
    if (fallback.error) console.warn('[BIM cloud] presence update failed:', fallback.error);
  }

  async function initCloud() {
    if (!isConfigured()) {
      state.enabled = false;
      state.error = '';
      updateChip();
      return;
    }
    if (state.connecting) return;

    state.enabled = true;
    state.connecting = true;
    state.error = '';
    updateChip();

    try {
      await loadSdk();
      var client = createClient();

      var sessionResult = await client.auth.getSession();
      if (sessionResult.error) throw sessionResult.error;
      var session = sessionResult.data && sessionResult.data.session;

      if (!session) {
        var anonymous = await client.auth.signInAnonymously({
          options: { data: { nickname: localNickname() || '' } }
        });
        if (anonymous.error) throw anonymous.error;
        session = anonymous.data && anonymous.data.session;
      }

      if (!session || !session.user) {
        throw new Error('Не удалось создать гостевую сессию Supabase.');
      }

      state.userId = session.user.id;
      state.profile = await ensureProfile(session);
      state.online = true;
      state.ready = true;
      await touchPresence();

      var firstRun = safeGet(KEYS.init) !== '1';
      await syncProgress(firstRun);
      state.lastError = state.lastError || '';
      state.lastSync = state.lastSync || null;
    } catch (e) {
      state.online = false;
      state.ready = false;
      state.error = humanError(e);
      console.warn('[BIM cloud] init failed:', e);
      notifyOnce('Облако недоступно — прогресс сохраняется в этом браузере.');
    } finally {
      state.connecting = false;
      updateChip();
    }
  }

  async function syncNow() {
    if (!isConfigured()) {
      toast('Облако не настроено: прогресс хранится только в этом браузере.');
      return;
    }
    if (!state.online) {
      toast('Подключаем облако…');
      await initCloud();
      if (state.online) toast('Синхронизация включена.');
      return;
    }

    if (state.dirty) {
      var ok = await doPush();
      if (ok) toast('Прогресс синхронизирован.');
      return;
    }

    try {
      var remote = await pullRemote();
      if (remote) {
        var willReload = applyRemote(remote);
        if (!willReload) toast('Прогресс синхронизирован.');
      } else {
        setDirty(true);
        var created = await doPush();
        if (created) toast('Прогресс синхронизирован.');
      }
    } catch (e) {
      state.lastError = humanError(e);
      console.warn('[BIM cloud] manual sync failed:', e);
      updateChip();
      toast('Не удалось синхронизировать. Данные остались в браузере.');
    }
  }

  /* ---------- Ошибки и уведомления ---------- */

  function humanError(error) {
    var message = String((error && (error.message || error.error_description)) || error || '');
    if (/anonymous_provider_disabled|Anonymous sign-ins are disabled/i.test(message)) {
      return 'В Supabase выключен анонимный вход (Anonymous Sign-Ins).';
    }
    if (/Invalid API key|No API key|InvalidJWT|apikey/i.test(message)) {
      return 'Неверный anon key в настройках Supabase.';
    }
    if (/Failed to fetch|NetworkError|Load failed|fetch/i.test(message)) {
      return 'Нет связи с Supabase.';
    }
    if (/relation .* does not exist|Could not find the table|schema cache/i.test(message)) {
      return 'Таблицы не созданы. Выполните supabase/schema.sql.';
    }
    if (/permission denied|row-level security|violates row-level/i.test(message)) {
      return 'Нет доступа к таблицам. Проверьте RLS-политики.';
    }
    if (/JWT expired|refresh_token/i.test(message)) {
      return 'Сессия истекла. Перезагрузите страницу.';
    }
    return 'Ошибка синхронизации.';
  }

  function notifyOnce(message) {
    try {
      if (sessionStorage.getItem('bimCloudNotice') === '1') return;
      sessionStorage.setItem('bimCloudNotice', '1');
    } catch (e) {}
    toast(message);
  }

  /* ---------- Запуск ---------- */

  function boot() {
    buildChip();
    updateChip();
    startWatcher();

    if (safeGet(KEYS.dirty) === '1') {
      state.dirty = true;
      state.rev = 1;
    }

    if (isConfigured()) {
      initCloud();
      setTimeout(maybeAskNickname, 1600);
    } else {
      setTimeout(maybeAskNickname, 350);
    }

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        if (state.dirty) doPush();
      } else if (isConfigured()) {
        if (!state.online) initCloud();
        else if (state.dirty) doPush();
      }
    });

    window.addEventListener('online', function () {
      if (isConfigured() && !state.online) initCloud();
      else if (state.dirty) doPush();
    });

    window.addEventListener('offline', function () {
      updateChip();
      notifyOnce('Нет сети. Прогресс сохраняется в браузере и отправится позже.');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  BIM.cloud = {
    isConfigured: isConfigured,
    init: initCloud,
    syncNow: syncNow,
    openNickname: openNickname,
    state: state,
    getProfile: function () { return state.profile; },
    pageLabel: function (name) { return PAGE_NAMES[name] || name || '—'; }
  };
})();
