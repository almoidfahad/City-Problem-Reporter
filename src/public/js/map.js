/**
 * Public complaint map (/map).
 * Loads points from GET /api/complaints/map, draws status-coloured pins and
 * re-fetches when the status / category filters change.
 */
(function () {
  'use strict';

  var el = document.getElementById('public-map');
  if (!el || typeof L === 'undefined' || !window.CPR) return;

  var CPR = window.CPR;
  var colors = {};
  try {
    colors = JSON.parse(document.getElementById('status-colors').textContent || '{}');
  } catch (e) {
    colors = {};
  }

  var DHAKA = [23.8103, 90.4125];
  var map = L.map(el, { scrollWheelZoom: true, zoomControl: true }).setView(DHAKA, 12);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);

  var layer = L.featureGroup().addTo(map);
  var filters = document.querySelector('[data-map-filters]');
  var loading = document.querySelector('[data-map-loading]');
  var countEl = document.querySelector('[data-map-count]');
  var controller = null;
  var firstLoad = true;

  /** Teardrop marker icon coloured by status. */
  function pinIcon(status) {
    var color = colors[status] || '#64748b';
    return L.divIcon({
      className: 'cpr-pin-wrap',
      html: '<div class="cpr-pin" style="background:' + color + '"></div>',
      iconSize: [26, 26],
      iconAnchor: [13, 26],
      popupAnchor: [0, -24],
    });
  }

  function popupHtml(p) {
    var color = colors[p.status] || '#64748b';
    return (
      '<div class="space-y-1.5">' +
      '<p class="text-xs font-medium" style="color:' + color + '">● ' + CPR.escape(CPR.t('status.' + p.status)) + '</p>' +
      '<p class="font-semibold leading-snug">' + CPR.escape(p.title) + '</p>' +
      '<p class="text-xs text-slate-500">' + CPR.escape(CPR.t('category.' + p.category)) + ' · ' + CPR.escape(CPR.fmtDate(p.created_at)) + '</p>' +
      (p.address ? '<p class="text-xs text-slate-500">📍 ' + CPR.escape(p.address) + '</p>' : '') +
      '<a class="inline-block pt-1 text-sm font-semibold text-blue-600 hover:underline" href="/complaint/' + encodeURIComponent(p.id) + '">' + CPR.escape(CPR.t('js.viewDetails')) + ' →</a>' +
      '</div>'
    );
  }

  function setLoading(on) {
    if (!loading) return;
    loading.classList.toggle('hidden', !on);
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
        points.forEach(function (p) {
          var lat = Number(p.latitude);
          var lng = Number(p.longitude);
          if (!isFinite(lat) || !isFinite(lng)) return;
          L.marker([lat, lng], {
            icon: pinIcon(p.status),
            title: p.title,
            alt: p.title + ' — ' + CPR.t('status.' + p.status),
            keyboard: true,
          })
            .bindPopup(popupHtml(p))
            .addTo(layer);
        });
        if (countEl) countEl.textContent = CPR.t('map.count', { count: points.length });
        if (points.length && firstLoad) {
          map.fitBounds(layer.getBounds().pad(0.15), { maxZoom: 15 });
        }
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
