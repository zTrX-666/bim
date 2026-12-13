/* =========================================================
   Тренажёр: вопросы, таймер, объяснения, ошибки, статистика
   ========================================================= */
(function () {
  'use strict';

  var BIM = window.BIM || {};
  var U = (BIM.util || {});
  var readJSON = U.readJSON || function (k, f) { try { return JSON.parse(localStorage.getItem(k)) || f; } catch (e) { return f; } };
  var writeJSON = U.writeJSON || function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

  var setupView = document.getElementById('setupView');
  var quizView = document.getElementById('quizView');
  var resultView = document.getElementById('resultView');
  if (!setupView || !quizView || !resultView) return;

  var modeSelect = document.getElementById('modeSelect');
  var topicSelect = document.getElementById('topicSelect');
  var timerToggle = document.getElementById('timerToggle');
  var startBtn = document.getElementById('startBtn');
  var setupStats = document.getElementById('setupStats');

  var qTopic = document.getElementById('qTopic');
  var qCounter = document.getElementById('qCounter');
  var qTimer = document.getElementById('qTimer');
  var qProgress = document.getElementById('qProgress');
  var questionText = document.getElementById('questionText');
  var optionsBox = document.getElementById('options');
  var checkBtn = document.getElementById('checkBtn');
  var nextBtn = document.getElementById('nextBtn');
  var abortBtn = document.getElementById('abortBtn');
  var explainBox = document.getElementById('explain');
  var quizHint = document.getElementById('quizHint');

  var resultScore = document.getElementById('resultScore');
  var resultGrade = document.getElementById('resultGrade');
  var resultTitle = document.getElementById('resultTitle');
  var resultStats = document.getElementById('resultStats');
  var resultBreakdown = document.getElementById('resultBreakdown');
  var wrongList = document.getElementById('wrongList');
  var retryBtn = document.getElementById('retryBtn');
  var retryMistakesBtn = document.getElementById('retryMistakesBtn');
  var newTestBtn = document.getElementById('newTestBtn');

  var stats = readJSON('bimTrainerStats', {});
  stats.attempts = stats.attempts || 0;
  stats.best = stats.best || 0;
  stats.answered = stats.answered || 0;
  stats.correct = stats.correct || 0;
  stats.wrong = Array.isArray(stats.wrong) ? stats.wrong : [];
  stats.lastPercent = stats.lastPercent || 0;

  var session = null;

  function plural(n, forms) {
    if (U.plural) return U.plural(n, forms);
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) return forms[2];
    if (b > 1 && b < 5) return forms[1];
    if (b === 1) return forms[0];
    return forms[2];
  }

  function esc(value) {
    if (U.escapeHTML) return U.escapeHTML(value);
    return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function shuffle(list) {
    var arr = list.slice();
    for (var i = arr.length - 1; i > 0; i -= 1) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }

  function formatTime(seconds) {
    var m = Math.floor(seconds / 60);
    var s = seconds % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  function saveStats() {
    writeJSON('bimTrainerStats', stats);
    refreshSetupStats();
  }

  function refreshSetupStats() {
    var totalQ = (BIM.quiz || []).length;
    var wrongCount = stats.wrong.length;
    var mistakesOption = modeSelect ? modeSelect.querySelector('option[value="mistakes"]') : null;
    if (mistakesOption) {
      mistakesOption.textContent = 'Работа над ошибками' + (wrongCount ? ' (' + wrongCount + ')' : ' — пока пусто');
      mistakesOption.disabled = wrongCount === 0;
    }
    if (setupStats) {
      if (!stats.attempts) {
        setupStats.textContent = 'Пока нет попыток. В банке ' + totalQ + ' ' + plural(totalQ, ['вопрос', 'вопроса', 'вопросов']) + '.';
      } else {
        var accuracy = stats.answered ? Math.round(stats.correct / stats.answered * 100) : 0;
        setupStats.innerHTML = 'Попыток: <strong>' + stats.attempts + '</strong> · лучший результат: <strong>' + stats.best + '%</strong> · общая точность: <strong>' + accuracy + '%</strong> · ошибок в базе: <strong>' + wrongCount + '</strong>';
      }
    }
  }

  function fillTopics() {
    if (!topicSelect || !BIM.quizTopics) return;
    var html = '<option value="all">Все темы</option>';
    Object.keys(BIM.quizTopics).forEach(function (key) {
      html += '<option value="' + key + '">' + esc(BIM.quizTopics[key]) + '</option>';
    });
    topicSelect.innerHTML = html;
  }

  function showView(view) {
    setupView.hidden = view !== 'setup';
    quizView.hidden = view !== 'quiz';
    resultView.hidden = view !== 'result';
    if (view !== 'quiz' && session && session.tickId) {
      clearInterval(session.tickId);
      session.tickId = null;
    }
  }

  function getPool() {
    var mode = modeSelect.value;
    var topic = topicSelect.value;
    var list = (BIM.quiz || []).slice();

    if (topic !== 'all') {
      list = list.filter(function (q) { return q.topic === topic; });
    }
    if (mode === 'mistakes') {
      list = list.filter(function (q) { return stats.wrong.indexOf(q.id) !== -1; });
    }
    if (!list.length) return [];

    list = shuffle(list);
    if (mode === '10') list = list.slice(0, 10);
    else if (mode === '20') list = list.slice(0, 20);
    else if (mode === '40') list = list.slice(0, 40);
    return list;
  }

  function startQuiz(pool) {
    var questions = pool || getPool();
    if (!questions.length) {
      if (U.toast) U.toast('По этому фильтру нет вопросов. Смените тему или режим.');
      return;
    }
    session = {
      questions: questions,
      index: 0,
      selected: null,
      checked: false,
      answers: [],
      startedAt: Date.now(),
      elapsed: 0,
      remaining: 60,
      timerOn: !!(timerToggle && timerToggle.checked),
      tickId: null,
      finished: false,
      mode: modeSelect.value,
      topic: topicSelect.value
    };

    showView('quiz');
    renderQuestion();
    session.tickId = setInterval(tick, 1000);
    updateTimer();
    window.scrollTo({ top: quizView.offsetTop - 90, behavior: 'smooth' });
  }

  function tick() {
    if (!session || session.finished) return;
    session.elapsed += 1;
    if (session.timerOn && !session.checked) {
      session.remaining -= 1;
      if (session.remaining <= 0) {
        session.remaining = 0;
        updateTimer();
        checkAnswer(true);
        return;
      }
    }
    updateTimer();
  }

  function updateTimer() {
    if (!qTimer || !session) return;
    if (session.timerOn && !session.checked) {
      qTimer.hidden = false;
      qTimer.textContent = '⏱ ' + formatTime(Math.max(0, session.remaining));
      qTimer.classList.toggle('low', session.remaining <= 10);
    } else if (session.timerOn && session.checked) {
      qTimer.hidden = false;
      qTimer.textContent = '⏱ ' + formatTime(session.elapsed);
      qTimer.classList.remove('low');
    } else {
      qTimer.hidden = false;
      qTimer.textContent = '⏱ ' + formatTime(session.elapsed);
    }
  }

  function renderQuestion() {
    if (!session) return;
    var q = session.questions[session.index];
    session.selected = null;
    session.checked = false;
    session.remaining = 60;

    qTopic.textContent = (BIM.quizTopics && BIM.quizTopics[q.topic]) || q.topic;
    qCounter.textContent = 'Вопрос ' + (session.index + 1) + ' из ' + session.questions.length;
    qProgress.style.width = ((session.index) / session.questions.length * 100) + '%';
    questionText.textContent = q.q;

    optionsBox.innerHTML = q.options.map(function (option, i) {
      return '<button type="button" class="option" data-index="' + i + '">' +
        '<span class="key">' + (i + 1) + '</span>' +
        '<span>' + esc(option) + '</span>' +
        '</button>';
    }).join('');

    optionsBox.querySelectorAll('.option').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (session.checked) return;
        session.selected = Number(btn.dataset.index);
        optionsBox.querySelectorAll('.option').forEach(function (other) {
          other.classList.toggle('is-selected', other === btn);
        });
      });
    });

    explainBox.hidden = true;
    explainBox.className = 'explain';
    explainBox.innerHTML = '';
    checkBtn.hidden = false;
    checkBtn.disabled = true;
    nextBtn.hidden = true;
    quizHint.innerHTML = 'Выберите ответ клавишами <span class="kbd">1</span>–<span class="kbd">4</span>, затем <span class="kbd">Enter</span>.';
    updateTimer();
  }

  function selectByNumber(num) {
    if (!session || session.checked) return;
    var btn = optionsBox.querySelector('.option[data-index="' + num + '"]');
    if (btn) btn.click();
  }

  function checkAnswer(auto) {
    if (!session || session.checked) return;
    var q = session.questions[session.index];
    var selected = session.selected;
    var correct = selected === q.answer;
    if (auto && selected === null) correct = false;

    session.checked = true;
    session.answers.push({
      id: q.id,
      topic: q.topic,
      selected: selected,
      correct: correct,
      q: q
    });

    stats.answered += 1;
    if (correct) {
      stats.correct += 1;
      var wrongIndex = stats.wrong.indexOf(q.id);
      if (wrongIndex !== -1) stats.wrong.splice(wrongIndex, 1);
    } else if (stats.wrong.indexOf(q.id) === -1) {
      stats.wrong.push(q.id);
    }
    saveStats();

    optionsBox.querySelectorAll('.option').forEach(function (btn) {
      var i = Number(btn.dataset.index);
      btn.disabled = true;
      btn.classList.remove('is-selected');
      if (i === q.answer) btn.classList.add('is-correct');
      if (!correct && i === selected) btn.classList.add('is-wrong');
    });

    explainBox.hidden = false;
    explainBox.className = 'explain ' + (correct ? 'correct' : 'incorrect');
    var title = correct ? 'Верно' : (selected === null && auto ? 'Время вышло' : 'Неверно');
    var rightText = 'Правильный ответ: ' + esc(q.options[q.answer]);
    explainBox.innerHTML = '<b>' + title + '.</b>' + (correct ? '' : rightText + '.<br>') + esc(q.explain);

    checkBtn.hidden = true;
    nextBtn.hidden = false;
    nextBtn.textContent = session.index === session.questions.length - 1 ? 'Показать результат' : 'Следующий вопрос →';
    quizHint.innerHTML = 'Нажмите <span class="kbd">Enter</span>, чтобы продолжить.';
    qProgress.style.width = (((session.index + 1) / session.questions.length) * 100) + '%';
    updateTimer();
  }

  function nextQuestion() {
    if (!session || !session.checked) return;
    if (session.index >= session.questions.length - 1) {
      finishQuiz();
      return;
    }
    session.index += 1;
    renderQuestion();
    window.scrollTo({ top: quizView.offsetTop - 90, behavior: 'smooth' });
  }

  function finishQuiz() {
    if (!session || session.finished) return;
    session.finished = true;
    if (session.tickId) clearInterval(session.tickId);
    session.tickId = null;

    var total = session.answers.length;
    var correct = session.answers.filter(function (a) { return a.correct; }).length;
    var percent = total ? Math.round(correct / total * 100) : 0;
    var grade = percent >= 90 ? 5 : percent >= 75 ? 4 : percent >= 60 ? 3 : 2;
    var gradeText = grade === 5 ? 'Отлично' : grade === 4 ? 'Хорошо' : grade === 3 ? 'Нормально' : 'Нужно повторить';

    stats.attempts += 1;
    stats.lastPercent = percent;
    stats.best = Math.max(stats.best, percent);
    stats.lastDate = new Date().toISOString();
    saveStats();

    resultScore.textContent = percent + '%';
    resultGrade.textContent = grade;
    resultTitle.textContent = gradeText;
    resultStats.innerHTML =
      '<div class="result-stat"><b>' + correct + ' / ' + total + '</b><span>правильных</span></div>' +
      '<div class="result-stat"><b>' + formatTime(session.elapsed) + '</b><span>время</span></div>' +
      '<div class="result-stat"><b>' + stats.best + '%</b><span>лучший результат</span></div>' +
      '<div class="result-stat"><b>' + (stats.answered ? Math.round(stats.correct / stats.answered * 100) : 0) + '%</b><span>общая точность</span></div>';

    var byTopic = {};
    session.answers.forEach(function (a) {
      if (!byTopic[a.topic]) byTopic[a.topic] = { correct: 0, total: 0 };
      byTopic[a.topic].total += 1;
      if (a.correct) byTopic[a.topic].correct += 1;
    });
    resultBreakdown.innerHTML = Object.keys(byTopic).map(function (key) {
      var item = byTopic[key];
      var p = item.total ? Math.round(item.correct / item.total * 100) : 0;
      return '<div class="breakdown-row"><span>' + esc(BIM.quizTopics[key] || key) + '</span>' +
        '<div class="progress"><i style="width:' + p + '%"></i></div><b>' + p + '%</b></div>';
    }).join('');

    var wrong = session.answers.filter(function (a) { return !a.correct; });
    if (wrong.length) {
      wrongList.innerHTML = '<h3 class="mt-4">Разбор ошибок</h3>' + wrong.map(function (a) {
        var userText = a.selected === null ? 'Ответ не выбран' : a.q.options[a.selected];
        return '<div class="wrong-item">' +
          '<div class="q">' + esc(a.q.q) + '</div>' +
          '<div class="a">Правильно: ' + esc(a.q.options[a.q.answer]) + '</div>' +
          '<div class="x">Ваш ответ: ' + esc(userText) + '</div>' +
          '<div class="tiny muted mt-1">' + esc(a.q.explain) + '</div>' +
          '</div>';
      }).join('');
    } else {
      wrongList.innerHTML = '<div class="callout success mt-4"><strong>Ошибок нет.</strong> Можно увеличить сложность или перейти к другому разделу.</div>';
    }

    retryMistakesBtn.hidden = stats.wrong.length === 0;
    retryMistakesBtn.textContent = 'Повторить мои ошибки (' + stats.wrong.length + ')';

    showView('result');
    window.scrollTo({ top: resultView.offsetTop - 90, behavior: 'smooth' });
  }

  function abortQuiz() {
    if (!session) return;
    if (session.tickId) clearInterval(session.tickId);
    session = null;
    showView('setup');
    refreshSetupStats();
  }

  function retrySame() {
    if (!session) return;
    startQuiz(session.questions.slice());
  }

  function retryMistakes() {
    if (!stats.wrong.length) return;
    topicSelect.value = 'all';
    modeSelect.value = 'mistakes';
    startQuiz();
  }

  /* ---------- События ---------- */

  fillTopics();
  refreshSetupStats();

  if (startBtn) {
    startBtn.addEventListener('click', function () { startQuiz(); });
  }
  if (checkBtn) {
    checkBtn.addEventListener('click', function () {
      if (session && session.selected !== null) checkAnswer(false);
    });
  }
  if (optionsBox) {
    optionsBox.addEventListener('click', function () {
      if (checkBtn && session && !session.checked) checkBtn.disabled = session.selected === null;
    });
  }
  if (nextBtn) nextBtn.addEventListener('click', nextQuestion);
  if (abortBtn) abortBtn.addEventListener('click', abortQuiz);
  if (retryBtn) retryBtn.addEventListener('click', retrySame);
  if (retryMistakesBtn) retryMistakesBtn.addEventListener('click', retryMistakes);
  if (newTestBtn) {
    newTestBtn.addEventListener('click', function () {
      session = null;
      showView('setup');
      refreshSetupStats();
    });
  }

  document.addEventListener('keydown', function (event) {
    if (!session || session.finished || quizView.hidden) return;
    var tag = (event.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

    if (event.key >= '1' && event.key <= '9') {
      selectByNumber(Number(event.key) - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (session.checked) nextQuestion();
      else if (session.selected !== null) checkAnswer(false);
    }
  });

  /* Если пользователь ушёл со страницы — таймер не должен жить вечно */
  window.addEventListener('beforeunload', function () {
    if (session && session.tickId) clearInterval(session.tickId);
  });
})();
