/* =========================================================
   Поиск по страницам, конспекту, Renga, карточкам и вопросам
   ========================================================= */
(function () {
  'use strict';

  var BIM = window.BIM || {};
  var U = BIM.util || {};
  var esc = U.escapeHTML || function (value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };

  var input = document.getElementById('searchInput');
  var resultsBox = document.getElementById('searchResults');
  var filtersBox = document.getElementById('searchFilters');
  var metaBox = document.getElementById('searchMeta');
  var clearBtn = document.getElementById('searchClear');
  if (!input || !resultsBox) return;

  var index = [];
  var activeCat = 'all';
  var timer = null;

  function norm(value) {
    return String(value == null ? '' : value)
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[^a-zа-я0-9]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function add(item) {
    if (!item || !item.title || !item.url) return;
    index.push({
      title: String(item.title),
      desc: String(item.desc || ''),
      url: String(item.url),
      cat: String(item.cat || 'Материал'),
      keywords: String(item.keywords || '')
    });
  }

  (BIM.search || []).forEach(add);

  (window.BIM_TOPICS || []).forEach(function (topic) {
    if (!topic || topic.status === 'draft' || !topic.page) return;
    var keywords = [topic.module, topic.shortTitle]
      .concat(topic.tags || [])
      .concat((topic.terms || []).map(function (term) { return term.term + ' ' + term.def; }))
      .concat((topic.content || []).map(function (item) { return item.title; }))
      .join(' ');
    add({
      title: topic.title,
      desc: topic.definition,
      url: topic.page,
      cat: 'Тема',
      keywords: keywords
    });
  });

  (BIM.cards || []).forEach(function (card) {
    add({
      title: card.term,
      desc: card.def,
      url: 'cards.html?card=' + encodeURIComponent(card.id),
      cat: 'Карточка',
      keywords: (BIM.cardTopics && BIM.cardTopics[card.topic] ? BIM.cardTopics[card.topic] : card.topic) + ' ' + card.term
    });
  });

  (BIM.examQuestions || []).forEach(function (q) {
    add({
      title: q.q,
      desc: (q.plan || []).join(' · ') + ' — ' + q.answer,
      url: 'exam.html?q=' + encodeURIComponent(q.id),
      cat: 'Экзамен',
      keywords: (BIM.examModules && BIM.examModules[q.module] ? BIM.examModules[q.module] : q.module) + ' ' + (q.plan || []).join(' ')
    });
  });

  (BIM.quiz || []).forEach(function (q) {
    add({
      title: q.q,
      desc: (q.options || []).join(' · ') + ' — ' + q.explain,
      url: 'trainer.html',
      cat: 'Тренажёр',
      keywords: (BIM.quizTopics && BIM.quizTopics[q.topic] ? BIM.quizTopics[q.topic] : q.topic) + ' ' + (q.options || []).join(' ')
    });
  });

  function categories() {
    var seen = {};
    index.forEach(function (item) { seen[item.cat] = true; });
    return Object.keys(seen);
  }

  function renderFilters() {
    if (!filtersBox) return;
    var cats = ['all'].concat(categories());
    filtersBox.innerHTML = cats.map(function (cat) {
      var label = cat === 'all' ? 'Всё' : cat;
      return '<button type="button" class="filter-chip' + (cat === activeCat ? ' is-active' : '') + '" data-cat="' + esc(cat) + '">' + esc(label) + '</button>';
    }).join('');
  }

  function escapeRE(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function highlight(text, tokens) {
    var safe = esc(text);
    var list = tokens.filter(function (token) { return token.length > 1; });
    if (!list.length) return safe;
    var pattern = list.map(escapeRE).join('|');
    try {
      return safe.replace(new RegExp('(' + pattern + ')', 'gi'), '<mark>$1</mark>');
    } catch (e) {
      return safe;
    }
  }

  function search(query) {
    var normalized = norm(query);
    var tokens = normalized ? normalized.split(' ').filter(function (t) { return t.length > 0; }) : [];
    var rawTokens = String(query).trim().split(/\s+/).filter(Boolean);

    var pool = index.filter(function (item) {
      return activeCat === 'all' || item.cat === activeCat;
    });

    if (!tokens.length) {
      return pool.filter(function (item) { return item.cat === 'Страница'; }).slice(0, 10).map(function (item) {
        return { item: item, score: 0 };
      });
    }

    var found = [];
    pool.forEach(function (item) {
      var title = norm(item.title);
      var keywords = norm(item.keywords);
      var desc = norm(item.desc);
      var all = title + ' ' + keywords + ' ' + desc;
      var score = 0;
      var ok = true;

      tokens.forEach(function (token) {
        var inTitle = title.indexOf(token) !== -1;
        var inKeywords = keywords.indexOf(token) !== -1;
        var inDesc = desc.indexOf(token) !== -1;
        if (!inTitle && !inKeywords && !inDesc) {
          ok = false;
          return;
        }
        if (inTitle) score += 14;
        if (inKeywords) score += 7;
        if (inDesc) score += 3;
      });

      if (!ok) return;
      if (title === normalized) score += 120;
      else if (title.indexOf(normalized) === 0) score += 60;
      else if (title.indexOf(normalized) !== -1) score += 35;
      if (all.indexOf(normalized) !== -1) score += 8;
      found.push({ item: item, score: score });
    });

    found.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return a.item.title.localeCompare(b.item.title, 'ru');
    });

    return found;
  }

  function truncate(text, length) {
    var value = String(text || '').replace(/\s+/g, ' ').trim();
    if (value.length <= length) return value;
    return value.slice(0, length).replace(/\s+\S*$/, '') + '…';
  }

  function render(query) {
    var rawTokens = String(query).trim().split(/\s+/).filter(Boolean);
    var found = search(query);
    var limited = found.slice(0, 60);

    if (metaBox) {
      if (!String(query).trim()) {
        metaBox.textContent = 'Быстрый переход по разделам сайта. Введите запрос, чтобы искать по всему содержимому.';
      } else {
        metaBox.innerHTML = 'Найдено: <strong>' + found.length + '</strong>' +
          (found.length > limited.length ? ' · показаны первые ' + limited.length : '') +
          (activeCat !== 'all' ? ' · раздел «' + esc(activeCat) + '»' : '');
      }
    }

    if (!limited.length) {
      resultsBox.innerHTML = '<div class="search-empty">' +
        '<strong>Ничего не найдено.</strong>' +
        '<p>Попробуйте другое слово, сократите запрос или снимите фильтр раздела.</p>' +
        '<p class="tiny">Например: LOD, коллизия, BEP, Renga, AIM, верификация, КС-2.</p>' +
        '</div>';
      return;
    }

    resultsBox.innerHTML = limited.map(function (entry) {
      var item = entry.item;
      return '<a class="search-result" href="' + esc(item.url) + '">' +
        '<div class="res-top"><span class="res-cat">' + esc(item.cat) + '</span></div>' +
        '<h3>' + highlight(item.title, rawTokens) + '</h3>' +
        '<p>' + highlight(truncate(item.desc, 170), rawTokens) + '</p>' +
        '</a>';
    }).join('');
  }

  function run() {
    render(input.value);
    if (clearBtn) clearBtn.hidden = !input.value;
  }

  function schedule() {
    window.clearTimeout(timer);
    timer = window.setTimeout(run, 110);
  }

  /* ---------- События ---------- */

  input.addEventListener('input', schedule);
  input.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') {
      event.preventDefault();
      run();
    }
    if (event.key === 'Escape') {
      input.value = '';
      run();
      input.blur();
    }
  });

  if (clearBtn) {
    clearBtn.addEventListener('click', function () {
      input.value = '';
      activeCat = 'all';
      renderFilters();
      run();
      input.focus();
    });
  }

  if (filtersBox) {
    filtersBox.addEventListener('click', function (event) {
      var chip = event.target.closest('[data-cat]');
      if (!chip) return;
      activeCat = chip.getAttribute('data-cat');
      renderFilters();
      run();
    });
  }

  renderFilters();

  var params = {};
  (location.search || '').replace(/^\?/, '').split('&').forEach(function (pair) {
    if (!pair) return;
    var bits = pair.split('=');
    params[decodeURIComponent(bits[0])] = decodeURIComponent((bits[1] || '').replace(/\+/g, ' '));
  });

  if (params.q) input.value = params.q;
  run();

  if (params.q) {
    window.setTimeout(function () { input.focus(); }, 120);
  }
})();
