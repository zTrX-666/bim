/* =========================================================
   План подготовки: 7 дней, отметки, прогресс, дата экзамена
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

  var daysBox = document.getElementById('checklistDays');
  if (!daysBox) return;

  var ring = document.getElementById('checkRing');
  var ringText = document.getElementById('checkRingText');
  var summaryTitle = document.getElementById('checkSummaryTitle');
  var summaryText = document.getElementById('checkSummaryText');
  var totalBar = document.getElementById('checkTotalBar');
  var resetBtn = document.getElementById('checkReset');
  var dateInput = document.getElementById('examDateInput');
  var saveDateBtn = document.getElementById('saveExamDate');
  var resetDateBtn = document.getElementById('resetExamDate');
  var todayLabel = document.getElementById('checkTodayLabel');

  var days = Array.isArray(BIM.checklist) ? BIM.checklist : [];
  var state = readJSON('bimChecklist', {});
  if (!state || typeof state !== 'object' || Array.isArray(state)) state = {};

  function save() {
    writeJSON('bimChecklist', state);
  }

  function allTasks() {
    var list = [];
    days.forEach(function (day) {
      (day.tasks || []).forEach(function (task) { list.push(task); });
    });
    return list;
  }

  function dayProgress(day) {
    var tasks = day.tasks || [];
    var done = tasks.filter(function (task) { return !!state[task.id]; }).length;
    return { done: done, total: tasks.length, percent: tasks.length ? Math.round(done / tasks.length * 100) : 0 };
  }

  function overall() {
    var tasks = allTasks();
    var done = tasks.filter(function (task) { return !!state[task.id]; }).length;
    return { done: done, total: tasks.length, percent: tasks.length ? Math.round(done / tasks.length * 100) : 0 };
  }

  function recommendedIndex() {
    var left = typeof BIM.daysLeft === 'function' ? BIM.daysLeft() : null;
    if (left === null) return 0;
    if (left >= 7) return 0;
    if (left <= 1) return 6;
    return Math.max(0, Math.min(6, 7 - left));
  }

  function updateOverall() {
    var total = overall();
    if (ring) ring.style.setProperty('--p', total.percent);
    if (ringText) ringText.textContent = total.percent + '%';
    if (totalBar) totalBar.style.width = total.percent + '%';
    if (summaryTitle) {
      summaryTitle.textContent = total.percent === 100
        ? 'План закрыт полностью'
        : total.done === 0
          ? 'Пока ничего не отмечено'
          : 'Отмечено ' + total.done + ' из ' + total.total;
    }
    if (summaryText) {
      if (total.percent === 100) {
        summaryText.textContent = 'Все задачи выполнены. Осталось повторить шпаргалки и выспаться.';
      } else if (total.done === 0) {
        summaryText.textContent = 'Начните с дня 1: база и нормативы. Отмечайте задачи по мере выполнения — прогресс сохраняется в браузере.';
      } else {
        summaryText.textContent = 'Осталось ' + (total.total - total.done) + ' задач. Двигайтесь по дням, но не пытайтесь закрыть всё сразу.';
      }
    }
  }

  function updateDay(day, element) {
    var progress = dayProgress(day);
    var bar = element.querySelector('[data-day-progress] i');
    var count = element.querySelector('[data-day-count]');
    if (bar) bar.style.width = progress.percent + '%';
    if (count) count.textContent = progress.done + ' / ' + progress.total;
    element.classList.toggle('is-complete', progress.percent === 100);
  }

  function render() {
    var html = '';
    days.forEach(function (day, i) {
      var progress = dayProgress(day);
      html += '<section class="check-day" id="' + esc(day.id) + '">' +
        '<div class="check-day-head">' +
          '<span class="day-num">' + (i + 1) + '</span>' +
          '<div style="min-width:0">' +
            '<h3>' + esc(day.title) + '</h3>' +
            '<div class="day-sub">' + esc(day.sub || '') + (day.focus ? ' · ' + esc(day.focus) : '') + '</div>' +
          '</div>' +
          '<span class="day-count" data-day-count>' + progress.done + ' / ' + progress.total + '</span>' +
          '<div class="progress" data-day-progress><i style="width:' + progress.percent + '%"></i></div>' +
        '</div>' +
        '<ul class="check-tasks">' +
          (day.tasks || []).map(function (task) {
            var checked = state[task.id] ? ' checked' : '';
            return '<li class="check-task">' +
              '<input type="checkbox" id="' + esc(task.id) + '" data-task="' + esc(task.id) + '"' + checked + '>' +
              '<label for="' + esc(task.id) + '">' + esc(task.text) + '</label>' +
              (task.url ? '<a class="task-link" href="' + esc(task.url) + '">открыть →</a>' : '') +
            '</li>';
          }).join('') +
        '</ul>' +
      '</section>';
    });
    daysBox.innerHTML = html;

    var todayIndex = recommendedIndex();
    var today = daysBox.querySelector('#' + (days[todayIndex] ? days[todayIndex].id : 'day1'));
    if (today) today.classList.add('is-today');
    if (todayLabel && days[todayIndex]) {
      todayLabel.textContent = 'По календарю сегодня: день ' + (todayIndex + 1) + ' — ' + days[todayIndex].title;
    }
    updateOverall();
  }

  /* ---------- События ---------- */

  daysBox.addEventListener('change', function (event) {
    var input = event.target.closest('[data-task]');
    if (!input) return;
    var id = input.getAttribute('data-task');
    if (input.checked) state[id] = true;
    else delete state[id];
    save();
    var dayElement = input.closest('.check-day');
    var day = days.find(function (item) { return item.id === (dayElement && dayElement.id); });
    if (day && dayElement) updateDay(day, dayElement);
    updateOverall();
  });

  if (resetBtn) {
    resetBtn.addEventListener('click', function () {
      if (!window.confirm('Сбросить все отметки в плане подготовки?')) return;
      state = {};
      save();
      render();
      toast('Отметки плана сброшены');
    });
  }

  function readDate() {
    if (typeof BIM.getExamDate === 'function') return BIM.getExamDate();
    return BIM.examDateDefault || '2026-12-19';
  }

  if (dateInput) dateInput.value = readDate();

  if (saveDateBtn && dateInput) {
    saveDateBtn.addEventListener('click', function () {
      var value = dateInput.value;
      if (!value) {
        toast('Выберите дату экзамена');
        return;
      }
      try { localStorage.setItem('bimExamDate', value); } catch (e) {}
      if (typeof BIM.renderCountdowns === 'function') BIM.renderCountdowns();
      render();
      toast('Дата экзамена сохранена');
    });
  }

  if (resetDateBtn && dateInput) {
    resetDateBtn.addEventListener('click', function () {
      try { localStorage.removeItem('bimExamDate'); } catch (e) {}
      dateInput.value = BIM.examDateDefault || '2026-12-19';
      if (typeof BIM.renderCountdowns === 'function') BIM.renderCountdowns();
      render();
      toast('Дата возвращена по умолчанию');
    });
  }

  render();

  var params = (location.search || '').replace(/^\?/, '').split('&').reduce(function (acc, pair) {
    var bits = pair.split('=');
    if (bits[0]) acc[bits[0]] = decodeURIComponent(bits[1] || '');
    return acc;
  }, {});
  if (params.day) {
    var target = document.getElementById('day' + params.day);
    if (target) window.setTimeout(function () { target.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 140);
  }
})();
