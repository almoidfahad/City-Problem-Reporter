/**
 * Complaint detail page (/complaint/:id) and admin complaint page.
 *  • Read-only Leaflet map with a status-coloured pin.
 *  • Delete button ([data-delete-complaint]) with confirmation.
 */
(function () {
  'use strict';

  var CPR = window.CPR;

  // ── Map ──────────────────────────────────────────────────────────────────
  var mapEl = document.getElementById('detail-map');
  if (mapEl && typeof L !== 'undefined') {
    var lat = Number(mapEl.getAttribute('data-lat'));
    var lng = Number(mapEl.getAttribute('data-lng'));
    var color = mapEl.getAttribute('data-color') || '#2563eb';
    if (isFinite(lat) && isFinite(lng)) {
      var map = L.map(mapEl, { scrollWheelZoom: false, dragging: !L.Browser.mobile, tap: false }).setView([lat, lng], 16);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(map);
      L.marker([lat, lng], {
        keyboard: false,
        icon: L.divIcon({
          className: 'cpr-pin-wrap',
          html: '<div class="cpr-pin" style="background:' + color + '"></div>',
          iconSize: [26, 26],
          iconAnchor: [13, 26],
        }),
      }).addTo(map);
      // Enable scroll-zoom only after the user interacts with the map.
      map.once('focus click', function () {
        map.scrollWheelZoom.enable();
      });
    }
  }

  // ── Delete ───────────────────────────────────────────────────────────────
  document.querySelectorAll('[data-delete-complaint]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (!CPR) return;
      var id = btn.getAttribute('data-delete-complaint');
      var question = btn.getAttribute('data-confirm') || CPR.t('js.confirm');
      if (!window.confirm(question)) return;
      CPR.setLoading(btn, true);
      CPR.api('/api/complaints/' + encodeURIComponent(id), { method: 'DELETE' })
        .then(function (res) {
          CPR.toastNextPage((res && res.message) || CPR.t('js.deleted'), 'success');
          window.location.assign(CPR.safePath(btn.getAttribute('data-redirect'), '/'));
        })
        .catch(function (err) {
          CPR.setLoading(btn, false);
          CPR.toast(err.message, 'error');
        });
    });
  });
})();
