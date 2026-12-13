/* Тема применяется до отрисовки страницы, чтобы не было вспышки */
(function () {
  try {
    var stored = localStorage.getItem('bimTheme');
    var theme = stored || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    document.documentElement.dataset.theme = theme;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#07111c' : '#f4f8fc');
  } catch (e) {
    document.documentElement.dataset.theme = 'light';
  }
})();
