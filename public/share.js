// Remembers the poster's name in this browser (localStorage), preselects it in every name list,
// and shows a "your name" box only when "+ Add me" is chosen. The forms also work without this script.
(function () {
  // The moon button (on the paper page): switch light or dark, remembered in this browser.
  var root = document.documentElement;
  var themeBtn = document.getElementById('theme-toggle');
  function isDark() {
    var set = root.getAttribute('data-theme');
    if (set) return set === 'dark';
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  if (themeBtn) {
    themeBtn.setAttribute('aria-pressed', isDark() ? 'true' : 'false');
    themeBtn.addEventListener('click', function () {
      var next = isDark() ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      try { localStorage.setItem('pc_theme', next); } catch (e) {}
      themeBtn.setAttribute('aria-pressed', next === 'dark' ? 'true' : 'false');
    });
  }

  var KEY = 'pc_person';
  var me = document.getElementById('pc-me');
  if (me && me.getAttribute('data-id')) {
    try { localStorage.setItem(KEY, me.getAttribute('data-id')); } catch (e) {}
  }
  var saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) {}
  // [name list, its "your name" box]: the share/edit form, and the comment form.
  var pairs = [['person', 'new-person-field'], ['comment-person', 'comment-new-person-field']];
  pairs.forEach(function (pair) {
    var select = document.getElementById(pair[0]);
    var field = document.getElementById(pair[1]);
    if (!select) return;
    if (!select.value && saved) {
      for (var i = 0; i < select.options.length; i++) {
        if (select.options[i].value === saved) { select.value = saved; break; }
      }
    }
    function sync() { if (field) field.hidden = select.value !== 'new'; }
    select.addEventListener('change', sync);
    sync();
    if (select.form) {
      select.form.addEventListener('submit', function () {
        try { if (select.value && select.value !== 'new') localStorage.setItem(KEY, select.value); } catch (e) {}
      });
    }
  });
})();
