/**
 * Complaint detail page (/complaint/:id) and admin complaint page.
 *  • Read-only Leaflet map with the custom status-coloured pin (pulses while the complaint is open).
 *  • Delete button ([data-delete-complaint]) with the confirmation modal.
 */
(function () {
  'use strict';

  var CPR = window.CPR;
  if (!CPR) return;

  // ── Map ──────────────────────────────────────────────────────────────────
  var mapEl = document.getElementById('detail-map');
  if (mapEl && typeof L !== 'undefined') {
    var lat = Number(mapEl.getAttribute('data-lat'));
    var lng = Number(mapEl.getAttribute('data-lng'));
    var color = mapEl.getAttribute('data-color') || '#2563eb';
    var live = mapEl.getAttribute('data-live') === '1';
    if (isFinite(lat) && isFinite(lng)) {
      var map = L.map(mapEl, { scrollWheelZoom: false, dragging: !L.Browser.mobile, tap: false }).setView([lat, lng], 16);
      CPR.addTiles(map);
      L.marker([lat, lng], { keyboard: false, icon: CPR.markerIcon(color, { live: live, drop: true }) }).addTo(map);
      // Enable scroll-zoom only after the user interacts with the map.
      map.once('focus click', function () {
        map.scrollWheelZoom.enable();
        map.dragging.enable();
      });
    }
  }

  // ── Delete ───────────────────────────────────────────────────────────────
  document.querySelectorAll('[data-delete-complaint]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var id = btn.getAttribute('data-delete-complaint');
      CPR.confirm({
        title: CPR.t('ui.deleteTitle'),
        message: btn.getAttribute('data-confirm') || CPR.t('ui.cannotUndo'),
        confirmLabel: CPR.t('common.delete'),
        tone: 'danger',
        icon: 'trash-2',
      }).then(function (ok) {
        if (!ok) return;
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
  });
})();
