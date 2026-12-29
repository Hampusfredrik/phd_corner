// The feed's behaviour: theme toggle, "Posting as", tag filters, "new since your last visit",
// relative times and the "Read it" toggle. Interface text comes from the page (src/strings.ts).
(function () {
  'use strict';
  var cfgEl = document.getElementById('pc-config');
  var cfg = cfgEl ? JSON.parse(cfgEl.textContent || '{}') : {};
  var S = cfg.strings || {};
  var people = cfg.people || [];
  var $ = function (id) { return document.getElementById(id); };
  var cards = Array.prototype.slice.call(document.querySelectorAll('article.card'));

  function store(key, value) { try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch (e) {} }
  function load(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function plural(forms, n) { return (n === 1 ? forms.one : forms.other).replace('{n}', String(n)); }
  function say(text) { var live = $('live'); if (live) { live.textContent = ''; setTimeout(function () { live.textContent = text; }, 30); } }

  // --- Theme -------------------------------------------------------------------------------
  var root = document.documentElement;
  var themeBtn = $('theme-toggle');
  function isDark() {
    var set = root.getAttribute('data-theme');
    if (set) return set === 'dark';
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  function syncTheme() { if (themeBtn) themeBtn.setAttribute('aria-pressed', isDark() ? 'true' : 'false'); }
  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      var next = isDark() ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      store('pc_theme', next);
      syncTheme();
    });
    syncTheme();
  }

  // --- Posting as --------------------------------------------------------------------------
  var ME_KEY = 'pc_person';
  if (cfg.me) store(ME_KEY, String(cfg.me));
  function personById(id) { for (var i = 0; i < people.length; i++) if (String(people[i].id) === String(id)) return people[i]; return null; }
  function me() { var p = personById(load(ME_KEY)); return p; }
  var meBox = $('me'), meShow = $('me-show'), meName = $('me-name'), meChange = $('me-change'), meChoose = $('me-choose');
  var panel = $('me-panel'), meSelect = $('me-select'), meNewField = $('me-new-field'), meNew = $('me-new');
  function renderMe() {
    if (!meBox) return;
    meBox.hidden = false;
    var p = me();
    meShow.hidden = !p;
    meChoose.hidden = !!p;
    if (p) meName.textContent = p.name;
    if (meSelect) meSelect.value = p ? String(p.id) : '';
    fillGroup('me', p ? p.id : '');
    if (meNewField) meNewField.hidden = !meSelect || meSelect.value !== 'new';
  }
  // A message under a name box, read out by screen readers.
  function showNameError(input, errorEl, text) {
    errorEl.textContent = text;
    errorEl.hidden = !text;
    input.setAttribute('aria-invalid', text ? 'true' : 'false');
  }
  function addOption(select, p) {
    if (!select) return;
    for (var i = 0; i < select.options.length; i++) if (select.options[i].value === String(p.id)) return;
    var opt = document.createElement('option');
    opt.value = String(p.id); opt.textContent = p.name;
    select.insertBefore(opt, select.lastElementChild);
  }
  /**
   * Saves the choice in a name list: an existing person, or "+ Add me" with a new name.
   * Calls done() once the name is remembered; shows a message if the name is taken.
   */
  function chooseName(select, newInput, errorEl, done) {
    var v = select.value;
    if (v && v !== 'new') { store(ME_KEY, v); done(); return; }
    if (v !== 'new' || !newInput.value.trim()) { newInput.focus(); return; }
    fetch('/api/people', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: newInput.value }) })
      .then(function (r) {
        if (r.status === 409) return r.json().then(function (j) { throw { taken: j.taken }; });
        if (!r.ok) throw new Error();
        return r.json();
      })
      .then(function (p) {
        if (!personById(p.id)) people.push(p);
        addOption(meSelect, p);
        addOption($('welcome-select'), p);
        store(ME_KEY, String(p.id));
        newInput.value = '';
        done();
      })
      .catch(function (err) {
        if (err && err.taken) { showNameError(newInput, errorEl, S.nameTaken.replace('{name}', err.taken)); newInput.focus(); }
        else showNameError(newInput, errorEl, S.nameFailed);
      });
  }
  // --- Research group (optional), under each name list --------------------------------------
  var groups = cfg.groups || [];
  function groupParts(prefix) {
    return { select: $(prefix + '-group'), field: $(prefix + '-group-new-field'), input: $(prefix + '-group-new'), error: $(prefix === 'me' ? 'me-error' : 'welcome-error') };
  }
  /** Shows the chosen person's group in the group list (or none for a new or no name). */
  function fillGroup(prefix, personId) {
    var g = groupParts(prefix);
    if (!g.select) return;
    var p = personById(personId);
    g.select.value = p && p.group ? String(p.group) : '';
    g.field.hidden = true;
  }
  function addGroupOption(group) {
    ['me', 'welcome'].forEach(function (prefix) {
      var sel = groupParts(prefix).select;
      if (!sel) return;
      for (var i = 0; i < sel.options.length; i++) if (sel.options[i].value === String(group.id)) return;
      var opt = document.createElement('option');
      opt.value = String(group.id); opt.textContent = group.name;
      sel.insertBefore(opt, sel.lastElementChild);
    });
  }
  ['me', 'welcome'].forEach(function (prefix) {
    var g = groupParts(prefix);
    if (!g.select) return;
    g.select.addEventListener('change', function () { g.field.hidden = g.select.value !== 'new'; if (!g.field.hidden) g.input.focus(); });
  });
  /** Saves the group chosen under the name list for the current person, if it changed; then done(). */
  function saveGroup(prefix, done) {
    var g = groupParts(prefix), p = me();
    if (!g.select || !p) { done(); return; }
    var v = g.select.value;
    if (v !== 'new' && v === (p.group ? String(p.group) : '')) { done(); return; }
    if (v === 'new' && !g.input.value.trim()) { g.input.focus(); return; }
    fetch('/api/people/' + p.id + '/group', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(v === 'new' ? { group: 'new', newGroup: g.input.value } : { group: v ? Number(v) : null }),
    })
      .then(function (r) { if (!r.ok) return r.json().then(function (j) { throw { message: j.error }; }); return r.json(); })
      .then(function (res) {
        if (res.group && !groups.some(function (x) { return x.id === res.group.id; })) { groups.push(res.group); addGroupOption(res.group); }
        p.group = res.group ? res.group.id : null;
        g.input.value = '';
        fillGroup('me', p.id); fillGroup('welcome', p.id);
        done();
      })
      .catch(function (err) { showNameError(g.input, g.error, (err && err.message) || S.groupFailed); });
  }

  function openPanel(open) {
    panel.hidden = !open;
    meChange.setAttribute('aria-expanded', open ? 'true' : 'false');
    meChoose.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) meSelect.focus();
  }
  if (meBox) {
    renderMe();
    meChange.addEventListener('click', function () { openPanel(panel.hidden); });
    meChoose.addEventListener('click', function () { openPanel(panel.hidden); });
    meNew.addEventListener('input', function () { showNameError(meNew, $('me-error'), ''); });
    meSelect.addEventListener('change', function () { meNewField.hidden = meSelect.value !== 'new'; fillGroup('me', meSelect.value); if (!meNewField.hidden) meNew.focus(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) { openPanel(false); (me() ? meChange : meChoose).focus(); } });
    panel.addEventListener('submit', function (e) {
      e.preventDefault();
      chooseName(meSelect, meNew, $('me-error'), function () {
        saveGroup('me', function () { renderMe(); openPanel(false); syncReads(); syncLater(); apply(); meChange.focus(); });
      });
    });
  }

  // --- Feedback (for the admin) ---------------------------------------------------------------
  var fb = $('feedback'), fbOpen = $('feedback-open');
  if (fb && fbOpen && typeof fb.showModal === 'function') {
    var fbBody = $('feedback-body'), fbName = $('feedback-name'), fbError = $('feedback-error');
    fbOpen.hidden = false;
    fbOpen.addEventListener('click', function () {
      var p = me();
      if (p && !fbName.value) fbName.value = p.name;
      showNameError(fbBody, fbError, '');
      fb.showModal();
    });
    fb.addEventListener('close', function () { fbOpen.focus(); });
    $('feedback-cancel').addEventListener('click', function () { fb.close(); });
    fbBody.addEventListener('input', function () { showNameError(fbBody, fbError, ''); });
    $('feedback-form').addEventListener('submit', function (e) {
      e.preventDefault();
      if (!fbBody.value.trim()) { showNameError(fbBody, fbError, S.feedbackEmpty); fbBody.focus(); return; }
      fetch('/api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body: fbBody.value, name: fbName.value }) })
        .then(function (r) { if (!r.ok) return r.json().then(function (j) { throw { message: j.error }; }); })
        .then(function () { fbBody.value = ''; fb.close(); say(S.feedbackSent); })
        .catch(function (err) { showNameError(fbBody, fbError, (err && err.message) || S.feedbackFailed); });
    });
  }

  // --- Welcome box (first visit in this browser, and from "How this site works") --------------
  var WELCOME_KEY = 'pc_welcomed';
  var welcome = $('welcome');
  if (welcome && typeof welcome.showModal === 'function') {
    var wSelect = $('welcome-select'), wNewField = $('welcome-new-field'), wNew = $('welcome-new'), wError = $('welcome-error');
    var opener = null;
    var openWelcome = function () {
      opener = document.activeElement;
      var p = me();
      wSelect.value = p ? String(p.id) : '';
      wNewField.hidden = wSelect.value !== 'new';
      fillGroup('welcome', wSelect.value);
      showNameError(wNew, wError, '');
      welcome.showModal();
    };
    var closeWelcome = function () {
      store(WELCOME_KEY, '1');
      if (welcome.open) welcome.close();
    };
    // Esc closes the box (the browser does that); count it as "Not now".
    welcome.addEventListener('close', function () {
      store(WELCOME_KEY, '1');
      if (opener && opener.focus) opener.focus();
    });
    wSelect.addEventListener('change', function () { wNewField.hidden = wSelect.value !== 'new'; fillGroup('welcome', wSelect.value); if (!wNewField.hidden) wNew.focus(); });
    wNew.addEventListener('input', function () { showNameError(wNew, wError, ''); });
    $('welcome-later').addEventListener('click', closeWelcome);
    $('welcome-form').addEventListener('submit', function (e) {
      e.preventDefault();
      chooseName(wSelect, wNew, wError, function () {
        saveGroup('welcome', function () { renderMe(); syncReads(); syncLater(); apply(); closeWelcome(); });
      });
    });
    var howLink = $('how-link');
    if (howLink) { howLink.hidden = false; howLink.addEventListener('click', openWelcome); }
    if (!load(WELCOME_KEY)) openWelcome();
  }

  // --- Relative times ----------------------------------------------------------------------
  var rtf = window.Intl && Intl.RelativeTimeFormat ? new Intl.RelativeTimeFormat('en', { numeric: 'auto' }) : null;
  function relative(ms) {
    var diff = (ms - Date.now()) / 1000, abs = Math.abs(diff);
    var units = [[60, 'second', 1], [3600, 'minute', 60], [86400, 'hour', 3600], [604800, 'day', 86400], [2629800, 'week', 604800], [31557600, 'month', 2629800], [Infinity, 'year', 31557600]];
    for (var i = 0; i < units.length; i++) {
      if (abs < units[i][0]) {
        var text = rtf.format(Math.round(diff / units[i][2]), units[i][1]);
        return text.charAt(0).toUpperCase() + text.slice(1);
      }
    }
  }
  if (rtf) {
    Array.prototype.forEach.call(document.querySelectorAll('time[data-ms]'), function (el) {
      el.setAttribute('title', el.textContent);
      el.textContent = relative(Number(el.getAttribute('data-ms')));
    });
  }

  // --- New since your last visit -----------------------------------------------------------
  // The previous visit is kept for the whole browser session, so reloading does not clear "New".
  var prev = null;
  try {
    prev = sessionStorage.getItem('pc_prev_visit');
    if (prev === null) {
      prev = load('pc_last_visit') || '';
      sessionStorage.setItem('pc_prev_visit', prev);
    }
  } catch (e) { prev = load('pc_last_visit') || ''; }
  store('pc_last_visit', String(Date.now()));
  var since = prev ? Number(prev) : 0;
  var newCount = 0;
  cards.forEach(function (c) {
    var isNew = since > 0 && Number(c.getAttribute('data-added')) > since;
    c.setAttribute('data-new', isNew ? '1' : '0');
    c.querySelector('.newpill').hidden = !isNew;
    if (isNew) newCount++;
  });
  var kicker = $('kicker');
  if (kicker && newCount > 0) kicker.textContent = kicker.textContent + ' \u00B7 ' + plural(S.newSince, newCount);

  // --- Filters and search -----------------------------------------------------------------
  // Same rules as src/lib/search.ts: accents removed, lower case, punctuation as spaces, every word must occur.
  function searchKey(text) {
    return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }
  var filters = Array.prototype.slice.call(document.querySelectorAll('button.filter'));
  var heading = $('feed-heading'), countEl = $('feed-count'), emptyEl = $('empty-filter');
  var divider = $('new-divider'), dividerText = $('new-divider-text');
  var searchBox = $('search');
  var state = { tag: 'all', q: '' };
  function setLink(id, base, params) {
    var a = $(id);
    if (!a) return;
    var qs = Object.keys(params).filter(function (k) { return params[k]; }).map(function (k) { return k + '=' + encodeURIComponent(params[k]); }).join('&');
    a.setAttribute('href', base + (qs ? '?' + qs : ''));
  }
  function apply() {
    var tag = state.tag, words = searchKey(state.q).split(' ').filter(Boolean);
    var mine = me();
    if (tag === 'later' && !mine) tag = state.tag = 'all';
    var shown = 0, shownNew = 0, firstNew = null;
    cards.forEach(function (c) {
      var tags = (c.getAttribute('data-tags') || '').split(',');
      var text = c.getAttribute('data-search') || '';
      var inTag = tag === 'all'
        || (tag === 'later' ? laterOf(c).indexOf(String(mine.id)) !== -1
          : tag.charAt(0) === 'g' ? c.getAttribute('data-group') === tag.slice(1)
          : tag.charAt(0) === 'p' ? c.getAttribute('data-by') === tag.slice(1)
          : tags.indexOf(tag) !== -1);
      var show = inTag && words.every(function (w) { return text.indexOf(w) !== -1; });
      c.hidden = !show;
      if (show) { shown++; if (c.getAttribute('data-new') === '1') { shownNew++; if (!firstNew) firstNew = c; } }
    });
    var name = words.length && tag === 'all' ? S.searchResults : S.allPapers;
    filters.forEach(function (b) {
      var on = b.getAttribute('data-tag') === tag;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (on && tag !== 'all') name = b.getAttribute('data-name');
    });
    heading.textContent = name;
    countEl.textContent = plural(S.count, shown);
    var emptyLater = $('empty-later');
    if (emptyLater) emptyLater.hidden = !(tag === 'later' && shown === 0 && !words.length);
    if (emptyEl) emptyEl.hidden = !(cards.length > 0 && shown === 0) || !(emptyLater && emptyLater.hidden);
    if (divider) {
      divider.hidden = shownNew === 0;
      if (firstNew) { dividerText.textContent = plural(S.divider, shownNew); firstNew.parentNode.insertBefore(divider, firstNew); }
    }
    // The read-later list is personal and lives in this page only: exports and RSS show all papers then.
    var params = { tag: tag === 'all' || tag === 'later' ? '' : tag, q: state.q.trim() };
    setLink('export-ris', '/export.ris', params);
    setLink('export-bib', '/export.bib', params);
    var rss = $('rss');
    if (rss) setLink('rss', rss.getAttribute('data-base'), { tag: params.tag });
    try {
      var url = new URL(location.href);
      ['saved', 'updated', 'me', 'looked', 'tag', 'q'].forEach(function (k) { url.searchParams.delete(k); });
      if (params.tag) url.searchParams.set('tag', params.tag);
      if (params.q) url.searchParams.set('q', params.q);
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    } catch (e) {}
  }
  filters.forEach(function (b) {
    b.addEventListener('click', function () {
      state.tag = b.getAttribute('data-tag');
      if (state.tag !== 'all' && state.tag !== 'later' && state.tag.charAt(0) !== 'g' && state.tag.charAt(0) !== 'p') countOpen([state.tag]);
      apply();
    });
  });
  if (searchBox) {
    searchBox.addEventListener('input', function () { state.q = searchBox.value; apply(); });
    $('search-form').addEventListener('submit', function (e) { e.preventDefault(); state.q = searchBox.value; apply(); });
  }

  // --- "Opened" tags, counted in this browser --------------------------------------------------
  // A tag counts as opened when its filter is clicked, or when a paper with that tag is opened
  // (its title, PubMed, Publisher or Free full text link).
  var OPENS_KEY = 'pc_opens';
  function opens() { try { return JSON.parse(load(OPENS_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function countOpen(tagIds) {
    var o = opens();
    tagIds.forEach(function (id) { if (id) o[id] = (o[id] || 0) + 1; });
    store(OPENS_KEY, JSON.stringify(o));
  }
  cards.forEach(function (c) {
    Array.prototype.forEach.call(c.querySelectorAll('a.lp, h3 a'), function (a) {
      a.addEventListener('click', function () { countOpen((c.getAttribute('data-tags') || '').split(',')); });
    });
  });

  var startParams = new URLSearchParams(location.search);
  var startTag = startParams.get('tag');
  if (filters.some(function (b) { return b.getAttribute('data-tag') === startTag; })) state.tag = startTag;
  state.q = startParams.get('q') || '';
  if (searchBox) searchBox.value = state.q;
  apply();

  // --- Read it -----------------------------------------------------------------------------
  var CHECK = '<svg aria-hidden="true" class="check" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"></path></svg>';
  function setRead(btn, read, count, animate) {
    btn.setAttribute('aria-pressed', read ? 'true' : 'false');
    var tick = btn.querySelector('.tick');
    tick.innerHTML = read ? CHECK : '';
    if (read && !animate) tick.firstChild.setAttribute('class', 'check static');
    btn.querySelector('.rc').textContent = String(count);
    btn.querySelector('.rcl').textContent = ', ' + plural(S.readCount, count);
  }
  function laterOf(card) { return (card.getAttribute('data-later') || '').split(',').filter(Boolean); }
  function readers(card) { return (card.getAttribute('data-readers') || '').split(',').filter(Boolean); }
  function syncReads() {
    var p = me();
    cards.forEach(function (c) {
      var r = readers(c);
      setRead(c.querySelector('button.read'), !!p && r.indexOf(String(p.id)) !== -1, r.length, false);
    });
  }
  syncReads();

  // --- Read later ----------------------------------------------------------------------------
  // A personal list per name. Marking a paper "Read it" takes it off the list (the server does the same).
  function syncLater() {
    var p = me();
    var n = 0;
    cards.forEach(function (c) {
      var on = !!p && laterOf(c).indexOf(String(p.id)) !== -1;
      if (on) n++;
      c.querySelector('button.later').setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var f = $('later-filter');
    if (f) { f.hidden = !p; $('later-count').textContent = String(n); }
  }
  function setLater(c, personId, on) {
    var list = laterOf(c).filter(function (id) { return id !== String(personId); });
    if (on) list.push(String(personId));
    c.setAttribute('data-later', list.join(','));
  }
  cards.forEach(function (c) {
    var btn = c.querySelector('button.later');
    btn.addEventListener('click', function () {
      var p = me();
      if (!p) { say(S.needNameLater); if (meBox) { openPanel(true); } return; }
      var want = btn.getAttribute('aria-pressed') !== 'true';
      setLater(c, p.id, want); syncLater();
      btn.disabled = true;
      fetch('/api/papers/' + c.getAttribute('data-id') + '/later', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ person: p.id, on: want }),
      })
        .then(function (r) { if (!r.ok) throw new Error(); say(want ? S.laterAdded : S.laterRemoved); })
        .catch(function () { setLater(c, p.id, !want); syncLater(); say(S.laterFailed); })
        .then(function () { btn.disabled = false; if (state.tag === 'later') apply(); btn.focus(); });
    });
  });
  syncLater();

  cards.forEach(function (c) {
    var btn = c.querySelector('button.read');
    btn.addEventListener('click', function () {
      var p = me();
      if (!p) { say(S.needName); if (meBox) { openPanel(true); } return; }
      var want = btn.getAttribute('aria-pressed') !== 'true';
      var before = readers(c);
      var after = before.filter(function (id) { return id !== String(p.id); });
      if (want) after.push(String(p.id));
      setRead(btn, want, after.length, true);
      btn.disabled = true;
      fetch('/api/papers/' + c.getAttribute('data-id') + '/read', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ person: p.id, read: want }),
      })
        .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
        .then(function (res) {
          c.setAttribute('data-readers', after.join(','));
          if (want) { setLater(c, p.id, false); syncLater(); if (state.tag === 'later') apply(); }
          btn.querySelector('.rc').textContent = String(res.count);
          btn.querySelector('.rcl').textContent = ', ' + plural(S.readCount, res.count);
        })
        .catch(function () { setRead(btn, !want, before.length, false); say(S.readFailed); })
        .then(function () { btn.disabled = false; btn.focus(); });
    });
  });

  // --- Picked for you --------------------------------------------------------------------------
  // Up to three papers with the tags this browser opens most. Left out: papers you shared or have
  // marked as read. The row stays hidden until at least PICKS_MIN_OPENS tags have been opened.
  var PICKS_MIN_OPENS = 3;
  (function picks() {
    var section = $('picks'), row = $('pick-row');
    if (!section || !row) return;
    var o = opens();
    var total = Object.keys(o).reduce(function (n, k) { return n + o[k]; }, 0);
    if (total < PICKS_MIN_OPENS) return;
    var p = me();
    var tagNames = {}, tagStyles = {};
    filters.forEach(function (b) { tagNames[b.getAttribute('data-tag')] = b.getAttribute('data-name'); tagStyles[b.getAttribute('data-tag')] = b.getAttribute('style') || ''; });
    var ranked = Object.keys(o).filter(function (k) { return tagNames[k]; }).sort(function (a, b) { return o[b] - o[a]; });
    var chosen = [], used = {};
    ranked.forEach(function (tag) {
      if (chosen.length >= 3) return;
      for (var i = 0; i < cards.length; i++) {
        var c = cards[i], id = c.getAttribute('data-id');
        if (used[id]) continue;
        if ((c.getAttribute('data-tags') || '').split(',').indexOf(tag) === -1) continue;
        if (p && (c.getAttribute('data-by') === String(p.id) || readers(c).indexOf(String(p.id)) !== -1)) continue;
        used[id] = true;
        chosen.push({ card: c, tag: tag });
        break;
      }
    });
    if (chosen.length === 0) return;
    chosen.forEach(function (pick) {
      var a = document.createElement('a');
      a.className = 'pick press';
      a.href = '/papers/' + pick.card.getAttribute('data-id');
      var blob = document.createElement('span');
      blob.className = 'pblob' + (tagStyles[pick.tag] ? ' tc' : '');
      blob.setAttribute('aria-hidden', 'true');
      if (tagStyles[pick.tag]) blob.setAttribute('style', tagStyles[pick.tag]);
      var title = document.createElement('strong');
      title.textContent = pick.card.querySelector('h3').textContent;
      var why = document.createElement('span');
      why.textContent = S.because.replace('{tag}', tagNames[pick.tag]);
      a.appendChild(blob); a.appendChild(title); a.appendChild(why);
      a.addEventListener('click', function () { countOpen((pick.card.getAttribute('data-tags') || '').split(',')); });
      row.appendChild(a);
    });
    section.hidden = false;
  })();
})();
