/**
 * Public complaint map (/map).
 * Loads points from GET /api/complaints/map, draws custom animated pins (open
 * complaints pulse, markers drop in), shows mini-card popups and re-fetches
 * when the status / category filters change.
 */
(function () {
  'use strict';

  var el = document.getElementById('public-map');
  if (!el || typeof L === 'undefined' || !window.CPR) return;

  var CPR = window.CPR;
  var meta = CPR.readJson('map-meta');
  var styles = meta.statusStyles || {};
  var categoryIcons = meta.categoryIcons || {};
  var categoryTones = meta.categoryTones || {};

  function colorFor(status) {
    return (styles[status] && styles[status].color) || '#64748b';
  }

  var DHAKA = [23.8103, 90.4125];
  var map = L.map(el, { scrollWheelZoom: true, zoomControl: true }).setView(DHAKA, 12);
  CPR.addTiles(map);

  var layer = L.featureGroup().addTo(map);
  var filters = document.querySelector('[data-map-filters]');
  var loading = document.querySelector('[data-map-loading]');
  var countEl = document.querySelector('[data-map-count]');
  var controller = null;
  var firstLoad = true;

  /** Mini-card popup: photo (or category tile), status badge, title, meta, link. */
  function popupHtml(p) {
    var st = styles[p.status] || {};
    var media = p.image_url
      ? '<div class="relative aspect-[16/9] overflow-hidden bg-soft"><img src="' + CPR.escape(p.image_url) + '" alt="" class="h-full w-full object-cover" loading="lazy">' +
        '<div class="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent"></div></div>'
      : '<div class="flex aspect-[16/9] items-center justify-center ' + (categoryTones[p.category] || 'bg-soft text-muted') + '">' + CPR.icon(categoryIcons[p.category] || 'map-pin', 'h-10 w-10') + '</div>';
    return (
      '<article class="text-fg">' + media +
      '<div class="space-y-2 p-3.5">' +
      '<span class="badge ' + (st.badge || '') + '"><span class="h-1.5 w-1.5 rounded-full ' + (st.dot || '') + '"></span>' + CPR.escape(CPR.t('status.' + p.status)) + '</span>' +
      '<p class="line-clamp-2 text-sm font-semibold leading-snug">' + CPR.escape(p.title) + '</p>' +
      '<p class="flex items-center gap-1 text-xs text-muted">' + CPR.icon(categoryIcons[p.category] || 'map-pin', 'h-3.5 w-3.5') + CPR.escape(CPR.t('category.' + p.category)) + ' · ' + CPR.escape(CPR.timeAgo(p.created_at)) + '</p>' +
      (p.address ? '<p class="line-clamp-1 flex items-center gap-1 text-xs text-muted">' + CPR.icon('map-pin', 'h-3.5 w-3.5 shrink-0') + '<span class="truncate">' + CPR.escape(p.address) + '</span></p>' : '') +
      '<a class="inline-flex items-center gap-1 pt-1 text-sm font-semibold text-primary hover:underline" href="/complaint/' + encodeURIComponent(p.id) + '">' +
      CPR.escape(CPR.t('js.viewDetails')) + CPR.icon('arrow-right', 'h-4 w-4') + '</a>' +
      '</div></article>'
    );
  }

  function setLoading(on) {
    if (!loading) return;
    loading.style.opacity = on ? '1' : '0';
    loading.style.pointerEvents = on ? 'auto' : 'none';
    el.setAttribute('aria-busy', on ? 'true' : 'false');
  }

  function load() {
    var params = new URLSearchParams();
    if (filters) {
      new FormData(filters).forEach(function (v, k) {
        if (v) params.set(k, v);
      });
    }
    // Keep the URL shareable (/map?status=PENDING).
    var qs = params.toString();
    history.replaceState(null, '', qs ? '?' + qs : location.pathname);

    if (controller) controller.abort();
    controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    setLoading(true);

    CPR.api('/api/complaints/map' + (qs ? '?' + qs : ''), { signal: controller ? controller.signal : undefined })
      .then(function (res) {
        var points = (res.data && res.data.points) || [];
        layer.clearLayers();
        var weekAgo = Date.now() - 7 * 86400000;
        points.forEach(function (p) {
          var lat = Number(p.latitude);
          var lng = Number(p.longitude);
          if (!isFinite(lat) || !isFinite(lng)) return;
          // Open complaints pulse; recently changed ones too.
          var live = p.status === 'PENDING' || p.status === 'IN_PROGRESS' || new Date(p.updated_at || p.created_at).getTime() > weekAgo;
          L.marker([lat, lng], {
            icon: CPR.markerIcon(colorFor(p.status), { live: live, drop: true }),
            title: p.title,
            alt: p.title + ' — ' + CPR.t('status.' + p.status),
            keyboard: true,
            riseOnHover: true,
          })
            .bindPopup(popupHtml(p), { maxWidth: 260, minWidth: 248, closeButton: true, autoPanPadding: [24, 24] })
            .addTo(layer);
        });
        if (countEl) countEl.textContent = CPR.t('map.count', { count: points.length });
        if (points.length && firstLoad) map.fitBounds(layer.getBounds().pad(0.15), { maxZoom: 15 });
        if (!points.length && !firstLoad) CPR.toast(CPR.t('common.noResults'), 'info', 2500);
        firstLoad = false;
        setLoading(false);
      })
      .catch(function (err) {
        if (err && err.name === 'AbortError') return;
        setLoading(false);
        CPR.toast(err.message, 'error');
      });
  }

  if (filters) {
    // Restore filters from the URL.
    var initial = new URLSearchParams(location.search);
    ['status', 'category'].forEach(function (name) {
      var field = filters.elements.namedItem(name);
      if (field && initial.get(name)) field.value = initial.get(name);
    });
    filters.addEventListener('change', load);
    filters.addEventListener('submit', function (e) {
      e.preventDefault();
      load();
    });
  }

  load();
})();
