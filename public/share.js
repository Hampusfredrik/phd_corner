// Remembers the poster's name in this browser (localStorage) and shows the
// "your name" box only when "+ Add me" is chosen. The form also works without this script.
(function () {
  var KEY = 'pc_person';
  var select = document.getElementById('person');
  var field = document.getElementById('new-person-field');
  var form = document.getElementById('share-form');
  var me = document.getElementById('pc-me');
  if (me && me.getAttribute('data-id')) {
    try { localStorage.setItem(KEY, me.getAttribute('data-id')); } catch (e) {}
  }
  if (!select || !form) return;
  var saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) {}
  if (!select.value && saved) {
    for (var i = 0; i < select.options.length; i++) {
      if (select.options[i].value === saved) { select.value = saved; break; }
    }
  }
  function sync() { if (field) field.hidden = select.value !== 'new'; }
  select.addEventListener('change', sync);
  sync();
  form.addEventListener('submit', function () {
    try {
      if (select.value && select.value !== 'new') localStorage.setItem(KEY, select.value);
    } catch (e) {}
  });
})();
