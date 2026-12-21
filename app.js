/* Miami Beach & Miami local news — front end.
   Loads data/digests.json (issues sorted newest first), renders one issue at a time,
   routes by URL hash (#YYYY-MM-DD), and searches the current issue or the whole archive. */
(function () {
  'use strict';

  var SECTION_ORDER = [
    'Miami Beach',
    'City of Miami Beach press releases',
    'Miami / Miami-Dade',
    'Interesting news'
  ];

  var state = { digests: [], byDate: {}, current: null, query: '', scope: 'issue' };

  var $ = function (id) { return document.getElementById(id); };
  var issueEl = $('issue');
  var resultsEl = $('results');
  var archiveList = $('archive-list');
  var searchInput = $('search-input');

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function storyCount(d) {
    return (d.sections || []).reduce(function (n, s) { return n + (s.stories || []).length; }, 0);
  }

  function fmtShort(iso) {
    var p = iso.split('-');
    var dt = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    return dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
  }

  function monthLabel(iso) {
    var p = iso.split('-');
    var dt = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    return dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  }

  function badgeClass(b) {
    var t = b.toLowerCase();
    if (t.indexOf('new development') !== -1 || t.indexOf('follow') !== -1) return 'badge-new';
    if (t.indexOf('roundup') !== -1) return 'badge-roundup';
    if (t.indexOf('older') !== -1) return 'badge-older';
    return 'badge-other';
  }

  function badgesHtml(badge) {
    if (!badge) return '';
    var list = Array.isArray(badge) ? badge : [badge];
    return list.map(function (b) {
      return ' <span class="badge ' + badgeClass(b) + '">' + esc(b) + '</span>';
    }).join('');
  }

  // Highlight query terms inside already-escaped text.
  function highlight(text, q) {
    var safe = esc(text);
    if (!q) return safe;
    var terms = q.split(/\s+/).filter(Boolean).map(function (t) {
      return esc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    });
    if (!terms.length) return safe;
    return safe.replace(new RegExp('(' + terms.join('|') + ')', 'gi'), '<mark>$1</mark>');
  }

  function link(url, text, cls) {
    return '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer"' + (cls ? ' class="' + cls + '"' : '') + '>' + text + '</a>';
  }

  function storyHtml(st, q, sectionName) {
    var h = '<li class="story"><div class="story-body">';
    h += '<h3 class="story-headline">' + link(st.url, highlight(st.headline, q)) + badgesHtml(st.badge) + '</h3>';
    if (st.summary) h += '<p class="story-summary">' + highlight(st.summary, q) + '</p>';
    h += '<p class="story-meta">';
    if (st.source) h += '<span class="source">' + highlight(st.source, q) + '</span>';
    if (st.date) h += '<span>' + esc(st.date) + '</span>';
    if (sectionName) h += '<span class="result-section">' + esc(sectionName) + '</span>';
    h += link(st.url, 'Read more', 'read-more');
    h += '</p></div></li>';
    return h;
  }

  function matches(st, sectionName, q) {
    if (!q) return true;
    var hay = [st.headline, st.source, st.date, st.summary, Array.isArray(st.badge) ? st.badge.join(' ') : st.badge, sectionName]
      .filter(Boolean).join(' ').toLowerCase();
    return q.toLowerCase().split(/\s+/).filter(Boolean).every(function (t) { return hay.indexOf(t) !== -1; });
  }

  function orderedSections(d) {
    var secs = (d.sections || []).slice();
    secs.sort(function (a, b) {
      var ia = SECTION_ORDER.indexOf(a.name), ib = SECTION_ORDER.indexOf(b.name);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
    return secs;
  }

  /* ---------- Archive sidebar ---------- */
  function renderArchive() {
    var html = '';
    var month = '';
    state.digests.forEach(function (d) {
      var m = monthLabel(d.date);
      if (m !== month) { html += '<p class="archive-month">' + esc(m) + '</p>'; month = m; }
      var n = storyCount(d);
      html += '<a class="archive-item' + (d.date === state.current ? ' is-active' : '') + '" href="#' + esc(d.date) + '" data-date="' + esc(d.date) + '">' +
        '<span>' + esc(fmtShort(d.date)) + '</span><span class="count">' + n + (n === 1 ? ' story' : ' stories') + '</span></a>';
    });
    archiveList.innerHTML = html || '<p class="empty">No issues yet.</p>';
    var c = state.digests.length;
    $('archive-count').textContent = c + (c === 1 ? ' issue' : ' issues');
    var picker = $('date-picker');
    if (c) {
      picker.min = state.digests[c - 1].date;
      picker.max = state.digests[0].date;
      if (state.current) picker.value = state.current;
    }
  }

  /* ---------- Issue view ---------- */
  function dayNav(idx) {
    // digests are newest first: previous day is idx+1, next day is idx-1
    var prev = state.digests[idx + 1];
    var next = state.digests[idx - 1];
    return '<nav class="day-nav" aria-label="Day navigation">' +
      (prev ? '<a class="day-btn" href="#' + esc(prev.date) + '" rel="prev">← Previous day</a>' : '<span class="day-btn is-disabled" aria-disabled="true">← Previous day</span>') +
      (next ? '<a class="day-btn" href="#' + esc(next.date) + '" rel="next">Next day →</a>' : '<span class="day-btn is-disabled" aria-disabled="true">Next day →</span>') +
      '</nav>';
  }

  function renderIssue() {
    var d = state.byDate[state.current];
    if (!d) { issueEl.innerHTML = '<p class="empty">No digest found.</p>'; return; }
    var idx = state.digests.indexOf(d);
    var q = state.scope === 'issue' ? state.query : '';
    var total = storyCount(d);
    var shown = 0;

    var html = '<article class="issue">';
    html += '<header class="issue-head"><div>' +
      '<p class="issue-eyebrow">' + (idx === 0 ? 'Latest issue' : 'Archive issue') + '</p>' +
      '<h2 class="issue-date">' + esc(d.displayDate || d.date) + '</h2>' +
      '<p class="issue-meta">' + total + (total === 1 ? ' story' : ' stories') + '</p>' +
      '</div>' + dayNav(idx) + '</header>';

    if (q) {
      html += '<p class="filter-note">Filtering this issue for “' + esc(q) + '”. <button type="button" class="clear-btn" data-clear>Clear search</button></p>';
    }

    orderedSections(d).forEach(function (sec) {
      var stories = (sec.stories || []).filter(function (st) { return matches(st, sec.name, q); });
      if (q && !stories.length) return;
      shown += stories.length;
      html += '<section class="section"><div class="section-head"><h2 class="section-title">' + esc(sec.name) + '</h2>' +
        (stories.length ? '<span class="section-count">' + stories.length + '</span>' : '') + '</div><hr class="section-rule">';
      if (stories.length) {
        html += '<ol class="stories">';
        var n = 0;
        (sec.stories || []).forEach(function (st) {
          if (stories.indexOf(st) === -1) return;
          n++;
          html += storyHtml(st, q).replace('<div class="story-body">', '<span class="story-num">' + n + '</span><div class="story-body">');
        });
        html += '</ol>';
      }
      if (!q) {
        (sec.notes || []).forEach(function (note) {
          html += '<p class="note">' + esc(note.text);
          if (note.url) html += ' ' + link(note.url, esc(note.linkText || note.url));
          html += '</p>';
        });
        if (!stories.length && !(sec.notes || []).length) html += '<p class="note">Nothing new in this section today.</p>';
      }
      html += '</section>';
    });

    if (q && shown === 0) html += '<p class="empty">No stories in this issue match “' + esc(q) + '”.</p>';

    if (!q) {
      var src = d.sourcesNote || [];
      html += '<aside class="sources"><h2>Sources that didn’t load</h2>';
      if (!src.length) html += '<p>None noted.</p>';
      else if (src.length === 1) html += '<p>' + esc(src[0]) + '</p>';
      else html += '<ul>' + src.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul>';
      html += '</aside>';
    }

    html += '<div class="issue-foot">' + dayNav(idx) + '</div></article>';
    issueEl.innerHTML = html;
    document.title = (d.displayDate || d.date) + ' · Miami Beach & Miami local news';
  }

  /* ---------- Archive-wide search ---------- */
  function renderArchiveSearch() {
    var q = state.query;
    var groups = [];
    var total = 0;
    state.digests.forEach(function (d) {
      var hits = [];
      orderedSections(d).forEach(function (sec) {
        (sec.stories || []).forEach(function (st) {
          if (matches(st, sec.name, q)) hits.push({ st: st, sec: sec.name });
        });
      });
      if (hits.length) { groups.push({ d: d, hits: hits }); total += hits.length; }
    });
    var html = '<div class="results-head"><h2>Search results</h2><p>' + total + (total === 1 ? ' story' : ' stories') +
      ' in ' + groups.length + (groups.length === 1 ? ' issue' : ' issues') + ' match “' + esc(q) + '”. ' +
      '<button type="button" class="clear-btn" data-clear>Clear search</button></p></div>';
    groups.forEach(function (g) {
      html += '<section class="result-day"><h3><a href="#' + esc(g.d.date) + '" data-goto="' + esc(g.d.date) + '">' + esc(g.d.displayDate || g.d.date) + '</a></h3>';
      html += '<ol class="stories">' + g.hits.map(function (h) { return storyHtml(h.st, q, h.sec); }).join('') + '</ol></section>';
    });
    if (!total) html += '<p class="empty">No stories in the archive match “' + esc(q) + '”.</p>';
    resultsEl.innerHTML = html;
  }

  function render() {
    var archiveSearch = state.query && state.scope === 'archive';
    resultsEl.hidden = !archiveSearch;
    issueEl.hidden = !!archiveSearch;
    if (archiveSearch) renderArchiveSearch(); else renderIssue();
    renderArchive();
  }

  /* ---------- Routing ---------- */
  function dateFromHash() {
    var h = (location.hash || '').replace(/^#/, '');
    return state.byDate[h] ? h : null;
  }

  function onRoute() {
    var d = dateFromHash();
    state.current = d || (state.digests[0] && state.digests[0].date) || null;
    if (state.query && state.scope === 'archive') { state.query = ''; searchInput.value = ''; }
    render();
    window.scrollTo(0, 0);
  }

  /* ---------- Theme ---------- */
  function setupTheme() {
    var btn = $('theme-toggle');
    function label() {
      var dark = document.documentElement.getAttribute('data-theme') === 'dark';
      btn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
    }
    btn.addEventListener('click', function () {
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('newsbot-theme', next); } catch (e) {}
      label();
    });
    label();
  }

  /* ---------- Init ---------- */
  function init(data) {
    var list = Array.isArray(data) ? data : (data.digests || []);
    state.digests = list.slice().sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
    state.digests.forEach(function (d) { state.byDate[d.date] = d; });
    state.current = dateFromHash() || (state.digests[0] && state.digests[0].date) || null;
    render();
  }

  searchInput.addEventListener('input', function () {
    state.query = searchInput.value.trim();
    render();
  });

  document.querySelectorAll('.scope-btn').forEach(function (b) {
    b.addEventListener('click', function () {
      state.scope = b.getAttribute('data-scope');
      document.querySelectorAll('.scope-btn').forEach(function (x) {
        var on = x === b;
        x.classList.toggle('is-active', on);
        x.setAttribute('aria-checked', on ? 'true' : 'false');
      });
      render();
    });
  });

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (t && t.hasAttribute && t.hasAttribute('data-clear')) {
      state.query = ''; searchInput.value = ''; render(); searchInput.focus();
    }
    if (t && t.hasAttribute && t.hasAttribute('data-goto')) {
      state.query = ''; searchInput.value = '';
    }
    if (t && t.closest && t.closest('.archive-item')) {
      $('archive').classList.remove('is-open');
      $('archive-toggle').setAttribute('aria-expanded', 'false');
    }
  });

  $('date-picker').addEventListener('change', function () {
    var v = this.value;
    if (!v) return;
    if (state.byDate[v]) { location.hash = v; return; }
    // No issue on that exact day: jump to the nearest older issue, else the oldest.
    var older = state.digests.filter(function (d) { return d.date <= v; })[0];
    location.hash = (older || state.digests[state.digests.length - 1]).date;
  });

  $('archive-toggle').addEventListener('click', function () {
    var open = $('archive').classList.toggle('is-open');
    this.setAttribute('aria-expanded', open ? 'true' : 'false');
  });

  $('home-link').addEventListener('click', function (e) {
    e.preventDefault();
    state.query = ''; searchInput.value = '';
    if (location.hash) location.hash = ''; else onRoute();
  });

  // Keep the sticky archive below the (variable-height) sticky masthead.
  var masthead = document.querySelector('.masthead');
  function syncMastheadHeight() {
    document.documentElement.style.setProperty('--masthead-h', masthead.offsetHeight + 'px');
  }
  syncMastheadHeight();
  window.addEventListener('resize', syncMastheadHeight);
  if (window.ResizeObserver) new ResizeObserver(syncMastheadHeight).observe(masthead);

  window.addEventListener('hashchange', onRoute);
  setupTheme();

  fetch('data/digests.json', { cache: 'no-cache' })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(init)
    .catch(function (err) {
      issueEl.innerHTML = '<p class="empty">Could not load the news archive (' + esc(err.message) + ').</p>';
    });
})();
