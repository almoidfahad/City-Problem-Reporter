/**
 * Client-rendered complaint grid used by /complaints (public) and
 * /complaints/my (citizen). Reads filters from [data-list-filters], calls the
 * JSON API, renders cards (same markup as partials/complaint-card.ejs) with
 * shimmer skeletons while loading, an SVG empty state, and pagination that
 * smooth-scrolls back to the top. The URL query stays in sync so results are
 * shareable and survive a reload / back button.
 */
(function () {
  'use strict';

  var root = document.querySelector('[data-complaint-list]');
  if (!root || !window.CPR) return;

  var CPR = window.CPR;
  var endpoint = root.getAttribute('data-endpoint') || '/api/complaints';
  var isOwner = root.hasAttribute('data-owner');
  var PAGE_SIZE = 12;

  var form = root.querySelector('[data-list-filters]');
  var results = root.querySelector('[data-list-results]');
  var skeleton = root.querySelector('[data-list-skeleton]');
  var grid = root.querySelector('[data-list-grid]');
  var empty = root.querySelector('[data-list-empty]');
  var errorBox = root.querySelector('[data-list-error]');
  var retry = root.querySelector('[data-list-retry]');
  var pager = root.querySelector('[data-list-pagination]');
  var summary = root.querySelector('[data-list-summary]');
  var prevBtn = root.querySelector('[data-list-prev]');
  var nextBtn = root.querySelector('[data-list-next]');
  var pageLabel = root.querySelector('[data-list-page]');

  var meta = CPR.readJson('ui-meta');
  var statusStyles = meta.statusStyles || {};
  var categoryIcons = meta.categoryIcons || {};
  var categoryTones = meta.categoryTones || {};

  var FIELDS = ['q', 'status', 'category', 'sort'];
  var state = { page: 1 };
  var controller = null;
  var debounceTimer = null;

  // ── State <-> URL ────────────────────────────────────────────────────────
  function readUrl() {
    var params = new URLSearchParams(location.search);
    state.page = Math.max(1, parseInt(params.get('page') || '1', 10) || 1);
    FIELDS.forEach(function (name) {
      var field = form && form.elements.namedItem(name);
      if (field) field.value = params.get(name) || (name === 'sort' ? 'newest' : '');
    });
  }

  function currentParams() {
    var params = new URLSearchParams();
    if (form) {
      FIELDS.forEach(function (name) {
        var field = form.elements.namedItem(name);
        var value = field ? String(field.value || '').trim() : '';
        if (value && !(name === 'sort' && value === 'newest')) params.set(name, value);
      });
    }
    if (state.page > 1) params.set('page', String(state.page));
    return params;
  }

  function syncUrl(push) {
    var qs = currentParams().toString();
    var url = location.pathname + (qs ? '?' + qs : '');
    if (url === location.pathname + location.search) return;
    if (push) history.pushState({ list: true }, '', url);
    else history.replaceState({ list: true }, '', url);
  }

  // ── Rendering ────────────────────────────────────────────────────────────
  function badge(status) {
    var st = statusStyles[status] || statusStyles.PENDING || {};
    return (
      '<span class="badge ' + (st.badge || '') + '"><span class="h-1.5 w-1.5 rounded-full ' + (st.dot || '') + '" aria-hidden="true"></span>' +
      CPR.escape(CPR.t('status.' + status)) + '</span>'
    );
  }

  function card(c) {
    var catIcon = categoryIcons[c.category] || 'map-pin';
    var media = c.image_url
      ? '<img src="' + CPR.escape(c.image_url) + '" alt="" class="h-full w-full object-cover" loading="lazy" width="640" height="400">'
      : '<div class="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-50 to-slate-100 dark:from-slate-800/40 dark:to-slate-900" aria-hidden="true">' +
        '<span class="chip-icon h-14 w-14 ' + (categoryTones[c.category] || '') + '">' + CPR.icon(catIcon, 'h-7 w-7') + '</span></div>';
    var when = c.status === 'RESOLVED' && c.resolved_at ? CPR.fmtDate(c.resolved_at) : CPR.timeAgo(c.created_at);
    // Owners can still edit while a complaint is pending (sits above the stretched link).
    var ownerAction =
      isOwner && c.status === 'PENDING'
        ? '<a href="/complaints/' + encodeURIComponent(c.id) + '/edit" class="relative z-10 -my-2 inline-flex min-h-[40px] items-center gap-1 rounded-lg px-2 font-semibold text-primary transition-colors hover:bg-primary/10">' +
          CPR.icon('pencil', 'h-3.5 w-3.5') + CPR.escape(CPR.t('common.edit')) + '</a>'
        : '<span class="card-arrow text-primary">' + CPR.icon('arrow-right', 'h-4 w-4') + '</span>';
    return (
      '<article class="complaint-card card group relative flex flex-col overflow-hidden" data-reveal>' +
      '<div class="card-media relative aspect-[16/10] overflow-hidden bg-soft">' + media +
      '<div class="absolute left-3 top-3">' + badge(c.status) + '</div></div>' +
      '<div class="flex flex-1 flex-col p-5">' +
      '<p class="flex items-center gap-1.5 text-sm font-medium text-muted">' + CPR.icon(catIcon, 'h-4 w-4') + CPR.escape(CPR.t('category.' + c.category)) + '</p>' +
      '<h3 class="mt-1.5 line-clamp-2 text-base font-semibold leading-snug"><a href="/complaint/' + encodeURIComponent(c.id) +
      '" class="after:absolute after:inset-0 focus-visible:underline focus-visible:ring-0 focus-visible:ring-offset-0">' + CPR.escape(c.title) + '</a></h3>' +
      (c.address
        ? '<p class="mt-2 flex items-center gap-1.5 text-sm text-muted">' + CPR.icon('map-pin', 'h-4 w-4 shrink-0') + '<span class="line-clamp-1">' + CPR.escape(c.address) + '</span></p>'
        : '') +
      '<div class="mt-auto pt-4"><div class="flex items-center justify-between gap-2 border-t border-line pt-4 text-sm text-muted">' +
      '<span class="flex items-center gap-1.5">' + CPR.icon('calendar', 'h-4 w-4') + CPR.escape(when) + '</span>' + ownerAction +
      '</div></div></div></article>'
    );
  }

  function show(which) {
    skeleton.hidden = which !== 'loading';
    grid.hidden = which !== 'grid';
    empty.hidden = which !== 'empty';
    errorBox.hidden = which !== 'error';
    results.setAttribute('aria-busy', which === 'loading' ? 'true' : 'false');
  }

  function renderPager(p) {
    if (!pager) return;
    if (!p || p.total === 0) {
      pager.hidden = true;
      return;
    }
    pager.hidden = false;
    var from = (p.page - 1) * p.limit + 1;
    var to = Math.min(p.page * p.limit, p.total);
    if (summary) summary.textContent = CPR.t('common.showing', { from: from, to: to, total: p.total });
    if (pageLabel) pageLabel.textContent = CPR.t('common.page', { page: p.page, total: Math.max(1, p.totalPages) });
    if (prevBtn) prevBtn.disabled = !p.hasPrev;
    if (nextBtn) nextBtn.disabled = !p.hasNext;
  }

  function scrollToResults() {
    var nav = document.querySelector('[data-navbar]');
    var offset = (nav ? nav.getBoundingClientRect().height : 64) + 16;
    var target = form || results;
    var top = target.getBoundingClientRect().top + window.scrollY - offset;
    if (window.scrollY > top) window.scrollTo({ top: Math.max(0, top), behavior: CPR.reduceMotion ? 'auto' : 'smooth' });
  }

  // ── Loading ──────────────────────────────────────────────────────────────
  function load(opts) {
    opts = opts || {};
    if (controller) controller.abort();
    controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    // Keep the old grid visible (dimmed) for quick pager clicks; full skeleton otherwise.
    show('loading');
    if (opts.scroll) scrollToResults();

    var params = currentParams();
    params.set('limit', String(PAGE_SIZE));
    params.set('page', String(state.page));
    CPR.api(endpoint + '?' + params.toString(), { signal: controller ? controller.signal : undefined })
      .then(function (res) {
        var data = (res && res.data) || {};
        var items = data.items || [];
        var p = data.pagination;
        // Out-of-range page (e.g. after filtering) → jump back to the last page.
        if (!items.length && p && p.total > 0 && state.page > 1) {
          state.page = Math.max(1, p.totalPages);
          syncUrl(false);
          load();
          return;
        }
        if (!items.length) {
          show('empty');
          CPR.reveal(empty);
          renderPager(null);
        } else {
          grid.innerHTML = items.map(card).join('');
          show('grid');
          CPR.reveal(grid);
          renderPager(p);
        }
      })
      .catch(function (err) {
        if (err && err.name === 'AbortError') return;
        show('error');
        renderPager(null);
        CPR.toast(err.message, 'error');
      });
  }

  // ── Events ───────────────────────────────────────────────────────────────
  if (form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      clearTimeout(debounceTimer);
      state.page = 1;
      syncUrl(true);
      load();
    });
    form.addEventListener('change', function (e) {
      if (e.target.tagName !== 'SELECT') return;
      state.page = 1;
      syncUrl(true);
      load();
    });
    form.addEventListener('input', function (e) {
      if (e.target.name !== 'q') return;
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(function () {
        state.page = 1;
        syncUrl(false);
        load();
      }, 350);
    });
  }
  if (prevBtn) {
    prevBtn.addEventListener('click', function () {
      if (state.page <= 1) return;
      state.page -= 1;
      syncUrl(true);
      load({ scroll: true });
    });
  }
  if (nextBtn) {
    nextBtn.addEventListener('click', function () {
      state.page += 1;
      syncUrl(true);
      load({ scroll: true });
    });
  }
  if (retry) retry.addEventListener('click', function () { load(); });

  window.addEventListener('popstate', function () {
    readUrl();
    load({ scroll: true });
  });

  readUrl();
  load();
})();
