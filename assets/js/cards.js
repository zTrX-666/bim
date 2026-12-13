/* =========================================================
   Карточки: фильтр по теме, переворот, «знаю / повторить»
   ========================================================= */
(function () {
  'use strict';

  var BIM = window.BIM || {};
  var U = BIM.util || {};
  var readJSON = U.readJSON || function (key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch (e) { return fallback; }
  };
  var writeJSON = U.writeJSON || function (key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  };
  var esc = U.escapeHTML || function (value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };
  var toast = U.toast || function () {};

  var shell = document.getElementById('flashcard');
  if (!shell) return;

  var topicSelect = document.getElementById('cardTopic');
  var shuffleBtn = document.getElementById('cardShuffle');
  var resetBtn = document.getElementById('cardReset');
  var counter = document.getElementById('cardCounter');
  var fcTopic = document.getElementById('fcTopic');
  var fcTerm = document.getElementById('fcTerm');
  var fcDef = document.getElementById('fcDef');
  var fcStatus = document.getElementById('fcStatus');
  var prevBtn = document.getElementById('cardPrev');
  var nextBtn = document.getElementById('cardNext');
  var flipBtn = document.getElementById('cardFlip');
  var knowBtn = document.getElementById('cardKnow');
  var repeatBtn = document.getElementById('cardRepeat');
  var progressText = document.getElementById('cardProgressText');
  var knownCount = document.getElementById('cardKnownCount');
  var progressBar = document.getElementById('cardBar');
  var listBox = document.getElementById('cardList');

  var all = Array.isArray(BIM.cards) ? BIM.cards.slice() : [];
  var known = readJSON('bimCardsKnown', []);
  if (!Array.isArray(known)) known = [];

  var deck = [];
  var index = 0;
  var flipped = false;

  function topicLabel(key) {
    return (BIM.cardTopics && BIM.cardTopics[key]) || key;
  }

  function isKnown(id) {
    return known.indexOf(id) !== -1;
  }

  function saveKnown() {
    writeJSON('bimCardsKnown', known);
  }

  function parseQuery() {
    var params = {};
    try {
      var query = (location.search || '').replace(/^\?/, '');
      query.split('&').forEach(function (pair) {
        if (!pair) return;
        var bits = pair.split('=');
        params[decodeURIComponent(bits[0])] = decodeURIComponent((bits[1] || '').replace(/\+/g, ' '));
      });
    } catch (e) {}
    return params;
  }

  function fillTopics() {
    if (!topicSelect) return;
    var keys = Object.keys(BIM.cardTopics || {});
    var html = '<option value="all">Все темы</option>';
    keys.forEach(function (key) {
      html += '<option value="' + esc(key) + '">' + esc(topicLabel(key)) + '</option>';
    });
    topicSelect.innerHTML = html;
  }

  function buildDeck(topic, preselectedId) {
    deck = all.filter(function (card) {
      return topic === 'all' || card.topic === topic;
    });
    index = 0;
    if (preselectedId) {
      var found = deck.findIndex(function (card) { return card.id === preselectedId; });
      if (found !== -1) index = found;
    }
  }

  function current() {
    return deck[index];
  }

  function updateProgress() {
    var total = deck.length;
    var knownHere = deck.filter(function (card) { return isKnown(card.id); }).length;
    var percent = total ? Math.round(knownHere / total * 100) : 0;

    if (counter) counter.textContent = total ? (index + 1) + ' / ' + total : '0 / 0';
    if (progressText) {
      progressText.textContent = total
        ? 'В этой колоде отмечено «знаю»: ' + knownHere + ' из ' + total
        : 'В этой теме нет карточек';
    }
    if (knownCount) {
      knownCount.textContent = 'Всего известно: ' + known.length + ' / ' + all.length;
    }
    if (progressBar) progressBar.style.width = percent + '%';
  }

  function setFlip(value) {
    flipped = value;
    shell.classList.toggle('flipped', flipped);
    shell.setAttribute('aria-pressed', flipped ? 'true' : 'false');
    shell.setAttribute('aria-label', flipped ? 'Показать термин' : 'Показать определение');
  }

  function render() {
    var card = current();
    if (!card) {
      fcTerm.textContent = 'Нет карточек';
      fcDef.textContent = 'Смените тему или сбросьте фильтр.';
      fcTopic.textContent = '';
      fcStatus.textContent = '';
      updateProgress();
      return;
    }
    fcTopic.textContent = topicLabel(card.topic);
    fcTerm.textContent = card.term;
    fcDef.textContent = card.def;
    fcStatus.textContent = isKnown(card.id) ? 'Отмечено как «знаю»' : 'Ещё не отмечено';
    fcStatus.style.color = isKnown(card.id) ? 'var(--success)' : '';
    setFlip(false);
    updateProgress();
  }

  function go(step) {
    if (!deck.length) return;
    index = (index + step + deck.length) % deck.length;
    render();
  }

  function mark(value) {
    var card = current();
    if (!card) return;
    var pos = known.indexOf(card.id);
    if (value && pos === -1) {
      known.push(card.id);
      saveKnown();
      toast('Карточка «' + card.term + '» — в списке «знаю»');
    } else if (!value && pos !== -1) {
      known.splice(pos, 1);
      saveKnown();
      toast('Карточка «' + card.term + '» вернулась в повторение');
    }
    fcStatus.textContent = value ? 'Отмечено как «знаю»' : 'Ещё не отмечено';
    fcStatus.style.color = value ? 'var(--success)' : '';
    updateProgress();
    if (value) {
      window.setTimeout(function () { go(1); }, 260);
    }
  }

  function renderList() {
    if (!listBox) return;
    var groups = {};
    all.forEach(function (card) {
      if (!groups[card.topic]) groups[card.topic] = [];
      groups[card.topic].push(card);
    });
    var html = '';
    Object.keys(groups).forEach(function (key) {
      html += '<h4 class="mt-3 mb-2">' + esc(topicLabel(key)) + ' <span class="muted tiny">(' + groups[key].length + ')</span></h4>';
      html += '<div class="table-wrap"><table class="table-compact"><thead><tr><th>Термин</th><th>Определение</th></tr></thead><tbody>';
      groups[key].forEach(function (card) {
        html += '<tr><td><button type="button" class="btn btn-ghost btn-sm" data-card-id="' + esc(card.id) + '" style="padding:0;min-height:auto;text-align:left;font-weight:700">' + esc(card.term) + '</button></td><td>' + esc(card.def) + '</td></tr>';
      });
      html += '</tbody></table></div>';
    });
    listBox.innerHTML = html || '<p class="muted">Список пока пуст.</p>';

    listBox.addEventListener('click', function (event) {
      var btn = event.target.closest('[data-card-id]');
      if (!btn) return;
      var id = btn.getAttribute('data-card-id');
      if (topicSelect) topicSelect.value = 'all';
      buildDeck('all', id);
      render();
      shell.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }

  /* ---------- События ---------- */

  fillTopics();

  var params = parseQuery();
  var initialTopic = params.topic || 'all';
  if (initialTopic !== 'all' && !(BIM.cardTopics && BIM.cardTopics[initialTopic])) initialTopic = 'all';
  if (topicSelect) topicSelect.value = initialTopic;
  buildDeck(initialTopic, params.card || null);
  render();

  if (topicSelect) {
    topicSelect.addEventListener('change', function () {
      buildDeck(topicSelect.value, null);
      render();
    });
  }

  shell.addEventListener('click', function () { setFlip(!flipped); });
  if (flipBtn) flipBtn.addEventListener('click', function () { setFlip(!flipped); });
  if (prevBtn) prevBtn.addEventListener('click', function () { go(-1); });
  if (nextBtn) nextBtn.addEventListener('click', function () { go(1); });
  if (knowBtn) knowBtn.addEventListener('click', function () { mark(true); });
  if (repeatBtn) repeatBtn.addEventListener('click', function () { mark(false); });

  if (shuffleBtn) {
    shuffleBtn.addEventListener('click', function () {
      for (var i = deck.length - 1; i > 0; i -= 1) {
        var j = Math.floor(Math.random() * (i + 1));
        var tmp = deck[i]; deck[i] = deck[j]; deck[j] = tmp;
      }
      index = 0;
      render();
      toast('Колода перемешана');
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener('click', function () {
      if (!window.confirm('Сбросить весь прогресс по карточкам?')) return;
      known = [];
      saveKnown();
      render();
      toast('Прогресс карточек сброшен');
    });
  }

  document.addEventListener('keydown', function (event) {
    var tag = (event.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'select' || tag === 'textarea' || event.target.isContentEditable) return;
    if (event.target.closest('button') && (event.key === ' ' || event.key === 'Enter')) return;

    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      setFlip(!flipped);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      go(-1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      go(1);
    } else if (event.key.toLowerCase() === 'k' || event.key.toLowerCase() === 'з') {
      mark(true);
    } else if (event.key.toLowerCase() === 'r' || event.key.toLowerCase() === 'к') {
      mark(false);
    }
  });

  renderList();

  if (params.card) {
    window.setTimeout(function () {
      shell.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
  }
})();
