/* =========================================================
   Банк экзаменационных вопросов: фильтры, поиск, случайный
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

  var bank = document.getElementById('examBank');
  if (!bank) return;

  var moduleSelect = document.getElementById('examModule');
  var searchInput = document.getElementById('examSearch');
  var countBox = document.getElementById('examCount');
  var randomBtn = document.getElementById('randomQuestion');
  var randomCard = document.getElementById('randomCard');
  var randomTopic = document.getElementById('randomTopic');
  var randomQ = document.getElementById('randomQ');
  var randomPlan = document.getElementById('randomPlan');
  var randomAnswer = document.getElementById('randomAnswer');
  var randomNext = document.getElementById('randomNext');
  var randomLink = document.getElementById('randomLink');
  var printBtn = document.getElementById('examPrint');

  var questions = Array.isArray(BIM.examQuestions) ? BIM.examQuestions : [];
  var lastRandom = null;
  var timer = null;

  function moduleLabel(key) {
    return (BIM.examModules && BIM.examModules[key]) || key;
  }

  function fillModules() {
    if (!moduleSelect) return;
    var html = '<option value="all">Все блоки</option>';
    Object.keys(BIM.examModules || {}).forEach(function (key) {
      html += '<option value="' + esc(key) + '">' + esc(moduleLabel(key)) + '</option>';
    });
    moduleSelect.innerHTML = html;
  }

  function norm(value) {
    return String(value == null ? '' : value).toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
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

  function filtered() {
    var module = moduleSelect ? moduleSelect.value : 'all';
    var query = norm(searchInput ? searchInput.value : '');
    return questions.filter(function (q) {
      if (module !== 'all' && q.module !== module) return false;
      if (!query) return true;
      var text = norm(q.q + ' ' + (q.plan || []).join(' ') + ' ' + q.answer + ' ' + moduleLabel(q.module));
      return query.split(' ').every(function (token) { return text.indexOf(token) !== -1; });
    });
  }

  function cardHTML(q) {
    return '<article class="exam-q" id="' + esc(q.id) + '">' +
      '<div class="q-meta">' +
        '<span class="chip chip-brand">' + esc(moduleLabel(q.module)) + '</span>' +
        '<span class="chip">План: ' + (q.plan || []).length + ' ' + plural((q.plan || []).length, ['пункт', 'пункта', 'пунктов']) + '</span>' +
      '</div>' +
      '<h3>' + esc(q.q) + '</h3>' +
      '<ol class="q-plan">' + (q.plan || []).map(function (point) { return '<li>' + esc(point) + '</li>'; }).join('') + '</ol>' +
      '<details class="answer q-answer"><summary></summary><div class="answer-body"><p>' + esc(q.answer) + '</p></div></details>' +
    '</article>';
  }

  function render() {
    var list = filtered();
    if (countBox) {
      countBox.textContent = list.length + ' из ' + questions.length + ' вопросов';
    }
    if (!list.length) {
      bank.innerHTML = '<div class="empty-state"><strong>Ничего не найдено</strong>Смените блок или сократите поисковый запрос. Например, оставьте одно слово: «коллизия», «LOD», «AIM».</div>';
      return;
    }
    bank.innerHTML = list.map(cardHTML).join('');
  }

  function openQuestion(id) {
    var q = questions.find(function (item) { return item.id === id; });
    if (!q) return;
    if (moduleSelect) moduleSelect.value = 'all';
    if (searchInput) searchInput.value = '';
    render();
    var card = document.getElementById(id);
    if (!card) return;
    var details = card.querySelector('details');
    if (details) details.open = true;
    window.setTimeout(function () {
      card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      card.style.outline = '3px solid color-mix(in srgb, var(--brand) 40%, transparent)';
      window.setTimeout(function () { card.style.outline = ''; }, 1600);
    }, 80);
  }

  function showRandom() {
    if (!questions.length) return;
    var pool = questions.filter(function (q) { return q.id !== lastRandom; });
    var q = pool[Math.floor(Math.random() * pool.length)] || questions[0];
    lastRandom = q.id;

    if (randomCard) randomCard.hidden = false;
    if (randomTopic) randomTopic.textContent = moduleLabel(q.module);
    if (randomQ) randomQ.textContent = q.q;
    if (randomPlan) randomPlan.innerHTML = (q.plan || []).map(function (point) { return '<li>' + esc(point) + '</li>'; }).join('');
    if (randomAnswer) randomAnswer.innerHTML = '<p>' + esc(q.answer) + '</p>';
    if (randomLink) randomLink.setAttribute('href', 'exam.html?q=' + encodeURIComponent(q.id));
    var details = randomCard ? randomCard.querySelector('details') : null;
    if (details) details.open = false;

    if (randomCard) randomCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  /* ---------- События ---------- */

  fillModules();

  if (moduleSelect) moduleSelect.addEventListener('change', render);

  if (searchInput) {
    searchInput.addEventListener('input', function () {
      window.clearTimeout(timer);
      timer = window.setTimeout(render, 110);
    });
  }

  if (randomBtn) randomBtn.addEventListener('click', showRandom);
  if (randomNext) randomNext.addEventListener('click', showRandom);
  if (printBtn) printBtn.addEventListener('click', function () { window.print(); });

  render();

  var params = {};
  (location.search || '').replace(/^\?/, '').split('&').forEach(function (pair) {
    if (!pair) return;
    var bits = pair.split('=');
    params[decodeURIComponent(bits[0])] = decodeURIComponent((bits[1] || '').replace(/\+/g, ' '));
  });
  if (params.q) openQuestion(params.q);
})();
