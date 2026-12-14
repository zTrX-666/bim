/* =========================================================
   Интерфейс тем: карточки, фильтр и флеш-карточки
   ========================================================= */
(function () {
  'use strict';

  var topics = Array.isArray(window.BIM_TOPICS) ? window.BIM_TOPICS : [];
  if (!topics.length) return;

  var PLANNED_TOTAL = 17;

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function norm(value) {
    return String(value == null ? '' : value)
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[^a-zа-я0-9]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function truncate(value, length) {
    var text = String(value || '').replace(/\s+/g, ' ').trim();
    if (text.length <= length) return text;
    return text.slice(0, length).replace(/\s+\S*$/, '') + '…';
  }

  function readyTopics() {
    return topics.filter(function (topic) { return topic.status !== 'draft' && topic.page; });
  }

  function topicHaystack(topic) {
    var parts = [topic.title, topic.shortTitle, topic.module, topic.definition, topic.lead]
      .concat(topic.tags || [])
      .concat((topic.terms || []).map(function (item) { return item.term + ' ' + item.def; }));
    return norm(parts.join(' '));
  }

  function matchesQuery(haystack, query) {
    if (!query) return true;
    var words = query.split(' ');
    return words.every(function (word) {
      return haystack.split(' ').some(function (token) {
        return token.indexOf(word) === 0;
      });
    });
  }

  function renderCard(topic) {
    var isDraft = topic.status === 'draft';
    var tagHtml = (topic.tags || []).slice(0, 4).map(function (tag) {
      return '<span class="tag">' + esc(tag) + '</span>';
    }).join('');
    var inner = '' +
      '<div class="topic-top"><span class="topic-num">' + esc(topic.num || '') + '</span>' +
      '<span class="chip' + (isDraft ? '' : ' chip-brand') + '">' + esc(isDraft ? 'готовится' : (topic.module || 'Тема')) + '</span></div>' +
      '<h3>' + esc(topic.shortTitle || topic.title) + '</h3>' +
      '<p class="topic-card-def">' + esc(truncate(topic.definition, 155)) + '</p>' +
      '<div class="tags">' + tagHtml + '</div>' +
      '<span class="topic-open">' + (isDraft ? 'Скоро' : 'Открыть тему →') + '</span>';

    if (isDraft) {
      return '<article class="card topic-card is-soon">' + inner + '</article>';
    }
    return '<a class="card card-hover card-link topic-card" href="' + esc(topic.page) + '">' + inner + '</a>';
  }

  function initCards() {
    document.querySelectorAll('[data-topic-cards]').forEach(function (box) {
      var scope = box.closest('[data-topic-section]') || document;
      var input = scope.querySelector('[data-topic-filter]');
      var count = scope.querySelector('[data-topic-count]');
      var pool = topics;

      function draw() {
        var query = input ? norm(input.value) : '';
        var visible = pool.filter(function (topic) {
          return matchesQuery(topicHaystack(topic), query);
        });

        box.innerHTML = visible.length
          ? visible.map(renderCard).join('')
          : '<div class="empty-state" style="grid-column:1/-1"><strong>Ничего не найдено.</strong><p>Попробуйте другое слово: например, «нагрузки», «ТИМ» или «жизненный цикл».</p></div>';

        if (count) {
          var ready = readyTopics().length;
          count.textContent = query
            ? 'Найдено: ' + visible.length
            : 'Готово ' + ready + ' из ' + Math.max(PLANNED_TOTAL, topics.length) + ' тем';
        }
      }

      if (input) {
        input.addEventListener('input', draw);
        input.addEventListener('search', draw);
      }
      draw();
    });
  }

  function initFlashcards() {
    var deck = [];
    readyTopics().forEach(function (topic) {
      (topic.flashcards || []).forEach(function (card) {
        if (card && card.q && card.a) {
          deck.push({ q: card.q, a: card.a, topic: topic });
        }
      });
    });

    document.querySelectorAll('[data-flashcard-deck]').forEach(function (box) {
      if (!deck.length) {
        box.hidden = true;
        return;
      }

      var position = 0;
      var shown = false;

      box.innerHTML = '' +
        '<div class="flashcard-top">' +
          '<span class="chip chip-brand" data-fc-topic></span>' +
          '<span class="flashcard-counter" data-fc-counter></span>' +
        '</div>' +
        '<p class="flashcard-question" data-fc-question></p>' +
        '<div class="flashcard-answer" data-fc-answer hidden></div>' +
        '<div class="flashcard-actions">' +
          '<button class="btn btn-primary btn-sm" type="button" data-fc-reveal>Показать ответ</button>' +
          '<button class="btn btn-secondary btn-sm" type="button" data-fc-next>Следующая</button>' +
          '<a class="btn btn-ghost btn-sm" data-fc-link>К теме</a>' +
        '</div>';

      var topicEl = box.querySelector('[data-fc-topic]');
      var counterEl = box.querySelector('[data-fc-counter]');
      var questionEl = box.querySelector('[data-fc-question]');
      var answerEl = box.querySelector('[data-fc-answer]');
      var revealBtn = box.querySelector('[data-fc-reveal]');
      var nextBtn = box.querySelector('[data-fc-next]');
      var linkEl = box.querySelector('[data-fc-link]');

      function draw() {
        var card = deck[position];
        topicEl.textContent = card.topic.shortTitle || card.topic.title;
        counterEl.textContent = (position + 1) + ' / ' + deck.length;
        questionEl.textContent = card.q;
        answerEl.textContent = card.a;
        answerEl.hidden = !shown;
        revealBtn.textContent = shown ? 'Скрыть ответ' : 'Показать ответ';
        revealBtn.setAttribute('aria-expanded', shown ? 'true' : 'false');
        linkEl.setAttribute('href', card.topic.page);
        linkEl.textContent = 'К теме';
      }

      revealBtn.addEventListener('click', function () {
        shown = !shown;
        draw();
        if (shown) answerEl.setAttribute('tabindex', '-1');
      });

      nextBtn.addEventListener('click', function () {
        position = (position + 1) % deck.length;
        shown = false;
        draw();
        questionEl.setAttribute('tabindex', '-1');
        questionEl.focus({ preventScroll: true });
      });

      draw();
    });
  }

  function init() {
    initCards();
    initFlashcards();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
