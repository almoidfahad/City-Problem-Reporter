/**
 * Client-rendered complaint grid used by /complaints (public) and
 * /complaints/my (citizen). Reads filters from [data-list-filters], calls the
 * JSON API, renders cards + pagination and keeps the URL query in sync so
 * results are shareable and survive a reload / back button.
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

  var meta = { statusStyles: {}, categoryIcons: {} };
  try {
    meta = JSON.parse(document.getElementById('ui-meta').textContent || '{}');
  } catch (e) {
    /* keep defaults */
  }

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
      if (field && params.has(name)) field.value = params.get(name);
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

  // ── Rendering ────────────────────────────────────────────────────────────
  function show(el, visible) {
    if (el) el.hidden = !visible;
  }

  function statusBadge(status) {
    var st = meta.statusStyles[status] || meta.statusStyles.PENDING || { badge: '', dot: '' };
    return (
      '<span class="badge ' + st.badge + '"><span class="h-1.5 w-1.5 rounded-full ' + st.dot + '" aria-hidden="true"></span>' +
      CPR.escape(CPR.t('status.' + status)) + '</span>'
    );
  }

  function card(c) {
    var icon = meta.categoryIcons[c.category] || '📌';
    var href = '/complaint/' + encodeURIComponent(c.id);
    var media = c.image_url
      ? '<img src="' + CPR.escape(c.image_url) + '" alt="' + CPR.escape(c.title) + '" class="h-full w-full object-cover transition duration-300 group-hover:scale-105" loading="lazy">'
      : '<div class="flex h-full w-full items-center justify-center text-5xl" aria-hidden="true">' + icon + '</div>';
    var when =
      c.status === 'RESOLVED' && c.resolved_at
        ? CPR.t('detail.resolvedOn') + ': ' + CPR.fmtDate(c.resolved_at)
        : CPR.timeAgo(c.created_at);
    var ownerActions = '';
    if (isOwner && c.status === 'PENDING') {
      ownerActions =
        '<a href="/complaints/' + encodeURIComponent(c.id) + '/edit" class="text-xs font-semibold text-primary-700 hover:underline dark:text-primary-300">' +
        CPR.escape(CPR.t('common.edit')) + '</a>';
    }
    return (
      '<article class="card group flex flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-md">' +
      '<a href="' + href + '" class="relative block aspect-[16/10] overflow-hidden bg-slate-100 dark:bg-slate-800" tabindex="-1" aria-hidden="true">' +
      media +
      '<div class="absolute left-3 top-3">' + statusBadge(c.status) + '</div>' +
      '</a>' +
      '<div class="flex flex-1 flex-col p-4">' +
      '<p class="text-xs font-medium text-primary-700 dark:text-primary-300">' + icon + ' ' + CPR.escape(CPR.t('category.' + c.category)) + '</p>' +
      '<h3 class="mt-1 line-clamp-2 font-semibold leading-snug"><a href="' + href + '" class="hover:text-primary-600 focus:outline-none focus-visible:underline">' + CPR.escape(c.title) + '</a></h3>' +
      (c.address ? '<p class="mt-2 line-clamp-1 text-xs text-slate-500 dark:text-slate-400">📍 ' + CPR.escape(c.address) + '</p>' : '') +
      '<div class="mt-auto flex items-center justify-between gap-2 pt-3 text-xs text-slate-500 dark:text-slate-400">' +
      '<time datetime="' + CPR.escape(c.created_at) + '">' + CPR.escape(when) + '</time>' +
      ownerActions +
      '</div>' +
      '</div>' +
      '</article>'
    );
  }

  function renderPagination(p) {
    if (!pager || !p || p.total === 0) {
      show(pager, false);
      return;
    }
    var from = (p.page - 1) * p.limit + 1;
    var to = Math.min(p.page * p.limit, p.total);
    summary.textContent = CPR.t('common.showing', { from: from, to: to, total: p.total });
    pageLabel.textContent = CPR.t('common.pageOf', { page: p.page, total: p.totalPages });
    prevBtn.disabled = !p.hasPrev;
    nextBtn.disabled = !p.hasNext;
    show(pager, p.totalPages > 1 || p.total > 0);
  }

  // ── Loading ──────────────────────────────────────────────────────────────
  function load(opts) {
    opts = opts || {};
    var params = currentParams();
    var qs = params.toString();
    var url = location.pathname + (qs ? '?' + qs : '');
    if (opts.push) history.pushState(null, '', url);
    else history.replaceState(null, '', url);

    params.set('limit', String(PAGE_SIZE));
    if (controller) controller.abort();
    controller = typeof AbortController !== 'undefined' ? new AbortController() : null;

    results.setAttribute('aria-busy', 'true');
    show(skeleton, true);
    show(grid, false);
    show(empty, false);
    show(errorBox, false);
    show(pager, false);

    CPR.api(endpoint + '?' + params.toString(), { signal: controller ? controller.signal : undefined })
      .then(function (res) {
        var data = res.data || {};
        var items = data.items || [];
        var p = data.pagination;
        // Requested page beyond the end (e.g. after filters changed) → jump to the last page.
        if (!items.length && p && p.total > 0 && state.page > p.totalPages) {
          state.page = p.totalPages;
          load();
          return;
        }
        show(skeleton, false);
        results.setAttribute('aria-busy', 'false');
        if (!items.length) {
          show(empty, true);
          return;
        }
        grid.innerHTML = items.map(card).join('');
        show(grid, true);
        renderPagination(p);
        if (opts.scroll) root.scrollIntoView({ behavior: 'smooth', block: 'start' });
      })
      .catch(function (err) {
        if (err && err.name === 'AbortError') return;
        show(skeleton, false);
        results.setAttribute('aria-busy', 'false');
        var msg = errorBox && errorBox.querySelector('p');
        if (msg && err && err.message) msg.textContent = err.message;
        show(errorBox, true);
      });
  }

  // ── Events ───────────────────────────────────────────────────────────────
  if (form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      state.page = 1;
      load({ push: true });
    });
    form.addEventListener('change', function (e) {
      if (e.target && e.target.name === 'q') return; // handled by the debounced input listener
      state.page = 1;
      load({ push: true });
    });
    var search = form.elements.namedItem('q');
    if (search) {
      search.addEventListener('input', function () {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(function () {
          state.page = 1;
          load();
        }, 350);
      });
    }
  }
  if (prevBtn)
    prevBtn.addEventListener('click', function () {
      if (state.page > 1) {
        state.page -= 1;
        load({ push: true, scroll: true });
      }
    });
  if (nextBtn)
    nextBtn.addEventListener('click', function () {
      state.page += 1;
      load({ push: true, scroll: true });
    });
  if (retry) retry.addEventListener('click', function () { load(); });
  window.addEventListener('popstate', function () {
    readUrl();
    load();
  });

  readUrl();
  load();
})();
