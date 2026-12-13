/* =========================================================
   ПМ.03 — общий скрипт сайта
   ========================================================= */
(function () {
  'use strict';

  var BIM = window.BIM = window.BIM || {};

  /* ---------- Утилиты ---------- */

  function readJSON(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* приватный режим */ }
  }

  function escapeHTML(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function plural(n, forms) {
    var a = Math.abs(n) % 100;
    var b = a % 10;
    if (a > 10 && a < 20) return forms[2];
    if (b > 1 && b < 5) return forms[1];
    if (b === 1) return forms[0];
    return forms[2];
  }

  var toastTimer = null;
  function toast(message) {
    var el = document.querySelector('.toast');
    if (!el) {
      el = document.createElement('div');
      el.className = 'toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

  BIM.util = {
    readJSON: readJSON,
    writeJSON: writeJSON,
    escapeHTML: escapeHTML,
    plural: plural,
    toast: toast
  };

  /* ---------- Логотип ---------- */

  var LOGO = '' +
    '<svg viewBox="0 0 250 64" role="img" aria-label="ПМ.03 — BIM и Renga" xmlns="http://www.w3.org/2000/svg">' +
      '<g transform="translate(2 2)">' +
        '<path d="M9 23 L10 8 L25 17 Z" fill="#fff7ed" stroke="#0f172a" stroke-width="2.6" stroke-linejoin="round"/>' +
        '<path d="M51 23 L50 8 L35 17 Z" fill="#fff7ed" stroke="#0f172a" stroke-width="2.6" stroke-linejoin="round"/>' +
        '<g transform="translate(10 14)">' +
          '<path d="M0 0 C-6 -5 -10 2 -6 5 C-3 7 0 4 0 0 Z" fill="#ef4444" stroke="#7f1d1d" stroke-width="1.2"/>' +
          '<path d="M0 0 C6 -5 10 2 6 5 C3 7 0 4 0 0 Z" fill="#ef4444" stroke="#7f1d1d" stroke-width="1.2"/>' +
          '<circle cx="0" cy="1.5" r="2.4" fill="#f87171" stroke="#7f1d1d" stroke-width="1"/>' +
        '</g>' +
        '<ellipse cx="30" cy="33" rx="25" ry="21" fill="#fff7ed" stroke="#0f172a" stroke-width="2.6"/>' +
        '<ellipse cx="20.5" cy="32" rx="2.8" ry="3.8" fill="#0f172a"/>' +
        '<ellipse cx="39.5" cy="32" rx="2.8" ry="3.8" fill="#0f172a"/>' +
        '<circle cx="21.4" cy="30.8" r=".95" fill="#fff"/>' +
        '<circle cx="40.4" cy="30.8" r=".95" fill="#fff"/>' +
        '<ellipse cx="30" cy="40" rx="3.4" ry="2.3" fill="#fbbf24" stroke="#b45309" stroke-width=".8"/>' +
        '<path d="M9 39 L1 35.5 M9 42 L2 42.5 M51 39 L59 35.5 M51 42 L58 42.5" fill="none" stroke="#0f172a" stroke-width="1.7" stroke-linecap="round"/>' +
      '</g>' +
      '<text x="72" y="39" font-family="Segoe UI, system-ui, sans-serif" font-size="31" font-weight="800" letter-spacing="-1.2" fill="currentColor">ПМ.03</text>' +
      '<text x="73" y="54" font-family="Segoe UI, system-ui, sans-serif" font-size="8" font-weight="700" letter-spacing="2.1" fill="#0d9488">BIM · RENGA</text>' +
    '</svg>';

  document.querySelectorAll('[data-logo]').forEach(function (node) {
    node.innerHTML = LOGO;
  });

  /* ---------- Тема ---------- */

  var root = document.documentElement;
  var themeBtn = document.querySelector('[data-theme-toggle]');

  function setTheme(theme) {
    root.dataset.theme = theme;
    try { localStorage.setItem('bimTheme', theme); } catch (e) {}
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#07111c' : '#f4f8fc');
    if (themeBtn) {
      themeBtn.setAttribute('aria-label', theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему');
      themeBtn.setAttribute('title', theme === 'dark' ? 'Светлая тема' : 'Тёмная тема');
    }
  }

  setTheme(root.dataset.theme || 'light');

  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark');
    });
  }

  /* ---------- Мобильная навигация ---------- */

  var navToggle = document.querySelector('[data-nav-toggle]');
  var nav = document.querySelector('.nav');

  function closeNav() {
    document.body.classList.remove('nav-open');
    if (navToggle) navToggle.setAttribute('aria-expanded', 'false');
  }

  if (navToggle) {
    navToggle.addEventListener('click', function () {
      var open = document.body.classList.toggle('nav-open');
      navToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }

  if (nav) {
    nav.addEventListener('click', function (event) {
      if (event.target.closest('a')) closeNav();
    });
  }

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') {
      closeNav();
      document.querySelectorAll('.nav-more[open]').forEach(function (d) { d.removeAttribute('open'); });
    }
  });

  window.addEventListener('resize', function () {
    if (window.innerWidth > 1080) closeNav();
  });

  document.addEventListener('click', function (event) {
    if (!event.target.closest('.nav-more')) {
      document.querySelectorAll('.nav-more[open]').forEach(function (d) { d.removeAttribute('open'); });
    }
  });

  /* ---------- Активный пункт меню ---------- */

  var page = (location.pathname.split(/[\\/]/).pop() || 'index.html').toLowerCase();
  if (!page || page === '') page = 'index.html';

  document.querySelectorAll('.nav a[data-page]').forEach(function (link) {
    var pages = (link.getAttribute('data-page') || '').split(',').map(function (s) { return s.trim().toLowerCase(); });
    if (pages.indexOf(page) !== -1) link.classList.add('is-active');
  });

  document.querySelectorAll('.nav-more').forEach(function (box) {
    var summary = box.querySelector('summary');
    var pages = ((summary && summary.getAttribute('data-pages')) || '').split(',').map(function (s) { return s.trim().toLowerCase(); });
    if (pages.indexOf(page) !== -1) summary.classList.add('is-active');
  });

  /* ---------- Год ---------- */

  document.querySelectorAll('[data-year]').forEach(function (el) {
    el.textContent = new Date().getFullYear();
  });

  /* ---------- Дата экзамена ---------- */

  var DEFAULT_EXAM_DATE = (BIM && BIM.examDateDefault) || '2026-12-19';

  function getExamDate() {
    var stored = '';
    try { stored = localStorage.getItem('bimExamDate') || ''; } catch (e) {}
    return stored || DEFAULT_EXAM_DATE;
  }

  function parseDate(value) {
    var date = new Date(value + 'T00:00:00');
    return isNaN(date.getTime()) ? null : date;
  }

  function daysLeft() {
    var exam = parseDate(getExamDate());
    if (!exam) return null;
    var today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.round((exam - today) / 86400000);
  }

  function formatExamDate(value) {
    var date = parseDate(value);
    if (!date) return '';
    return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  function countdownText() {
    var n = daysLeft();
    if (n === null) return 'Дата не задана';
    if (n > 0) return n + ' ' + plural(n, ['день', 'дня', 'дней']);
    if (n === 0) return 'Сегодня';
    return 'Экзамен прошёл';
  }

  function renderCountdowns() {
    document.querySelectorAll('[data-countdown]').forEach(function (el) {
      el.textContent = countdownText();
    });
    document.querySelectorAll('[data-exam-date]').forEach(function (el) {
      el.textContent = formatExamDate(getExamDate());
    });
  }

  BIM.getExamDate = getExamDate;
  BIM.daysLeft = daysLeft;
  BIM.renderCountdowns = renderCountdowns;

  renderCountdowns();

  /* ---------- Данные прогресса ---------- */

  function trainerStats() {
    return readJSON('bimTrainerStats', { attempts: 0, best: 0, answered: 0, correct: 0, wrong: [] });
  }

  function cardsKnown() {
    var value = readJSON('bimCardsKnown', []);
    return Array.isArray(value) ? value : [];
  }

  function checklistState() {
    var value = readJSON('bimChecklist', {});
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  }

  function allTasks() {
    var tasks = [];
    (BIM.checklist || []).forEach(function (day) {
      (day.tasks || []).forEach(function (task) { tasks.push(task); });
    });
    return tasks;
  }

  function checklistProgress() {
    var tasks = allTasks();
    var state = checklistState();
    var done = tasks.filter(function (t) { return state[t.id]; }).length;
    return { done: done, total: tasks.length, percent: tasks.length ? Math.round(done / tasks.length * 100) : 0 };
  }

  function recommendedDayIndex() {
    var n = daysLeft();
    if (n === null) return 0;
    if (n >= 7) return 0;
    if (n <= 1) return 6;
    return Math.max(0, Math.min(6, 7 - n));
  }

  /* ---------- Мини-дашборд на главной ---------- */

  function renderDashboard() {
    var stats = trainerStats();
    var known = cardsKnown();
    var check = checklistProgress();
    var cardTotal = (BIM.cards || []).length;
    var readiness = Math.round(check.percent * 0.45 + (stats.best || 0) * 0.3 + (cardTotal ? known.length / cardTotal * 100 : 0) * 0.25);

    var values = {
      'quiz-best': (stats.best || 0) + '%',
      'quiz-attempts': stats.attempts || 0,
      'cards-known': known.length + (cardTotal ? ' / ' + cardTotal : ''),
      'checklist-done': check.done + ' / ' + check.total,
      'readiness': readiness + '%'
    };

    Object.keys(values).forEach(function (key) {
      document.querySelectorAll('[data-stat="' + key + '"]').forEach(function (el) {
        el.textContent = values[key];
      });
    });

    document.querySelectorAll('[data-progressbar="checklist"]').forEach(function (el) {
      el.style.width = check.percent + '%';
    });
    document.querySelectorAll('[data-progressbar="readiness"]').forEach(function (el) {
      el.style.width = readiness + '%';
    });
    document.querySelectorAll('[data-ring]').forEach(function (el) {
      el.style.setProperty('--p', readiness);
    });

    var todayBox = document.querySelector('[data-today-plan]');
    if (todayBox) {
      var idx = recommendedDayIndex();
      var day = (BIM.checklist || [])[idx];
      var state = checklistState();
      if (day) {
        var label = document.querySelector('[data-today-label]');
        if (label) label.textContent = 'День ' + (idx + 1) + ' · ' + day.title;
        var pending = (day.tasks || []).filter(function (t) { return !state[t.id]; }).slice(0, 3);
        if (!pending.length) {
          todayBox.innerHTML = '<div class="callout success"><strong>На сегодня всё закрыто.</strong> Можно повторить карточки или пройти короткий тест.</div>';
        } else {
          todayBox.innerHTML = '<ul class="list-clean">' + pending.map(function (task) {
            return '<li><span>' + escapeHTML(task.text) +
              (task.url ? ' <a class="tiny" href="' + escapeHTML(task.url) + '">открыть</a>' : '') +
              '</span></li>';
          }).join('') + '</ul>';
        }
      }
    }

    var lastResult = document.querySelector('[data-last-result]');
    if (lastResult) {
      if (stats.attempts) {
        lastResult.innerHTML = 'Последний результат: <strong>' + (stats.lastPercent || 0) + '%</strong> · попыток: ' + stats.attempts + ' · лучший: ' + (stats.best || 0) + '%';
      } else {
        lastResult.textContent = 'Тестов пока нет. Начните с короткого режима на 10 вопросов.';
      }
    }
  }

  renderDashboard();

  /* ---------- Кнопка печати ---------- */

  document.querySelectorAll('[data-print]').forEach(function (btn) {
    btn.addEventListener('click', function () { window.print(); });
  });

  /* ---------- Поиск по горячей клавише ---------- */

  document.addEventListener('keydown', function (event) {
    var tag = (event.target.tagName || '').toLowerCase();
    var typing = tag === 'input' || tag === 'textarea' || tag === 'select' || event.target.isContentEditable;

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (page === 'search.html') {
        var input = document.querySelector('[data-search-input]');
        if (input) input.focus();
      } else {
        location.href = 'search.html';
      }
      return;
    }

    if (event.key === '/' && !typing) {
      var input = document.querySelector('[data-search-input]');
      if (input) {
        event.preventDefault();
        input.focus();
      }
    }
  });

  /* ---------- Индикатор чтения ---------- */

  var readBar = document.querySelector('[data-read-progress]');
  if (readBar) {
    var updateReadBar = function () {
      var height = document.documentElement.scrollHeight - window.innerHeight;
      var percent = height > 0 ? Math.min(100, Math.max(0, window.scrollY / height * 100)) : 0;
      readBar.style.width = percent + '%';
    };
    window.addEventListener('scroll', updateReadBar, { passive: true });
    updateReadBar();
  }

  /* ---------- Мелкие улучшения ---------- */

  document.querySelectorAll('a[href^="#"]').forEach(function (link) {
    link.addEventListener('click', function () {
      var id = link.getAttribute('href');
      if (id && id.length > 1) {
        var target = document.querySelector(id);
        if (target) {
          target.setAttribute('tabindex', '-1');
          target.focus({ preventScroll: true });
        }
      }
    });
  });

  BIM.toast = toast;
})();
