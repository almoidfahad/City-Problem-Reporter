/**
 * Admin complaints table (/admin/complaints): row selection + bulk status update.
 * Sorting, filtering and pagination are plain links / GET forms (server-rendered).
 */
(function () {
  'use strict';

  var CPR = window.CPR;
  var selectAll = document.querySelector('[data-select-all]');
  var checks = Array.prototype.slice.call(document.querySelectorAll('[data-row-check]'));
  var countEl = document.querySelector('[data-bulk-count]');
  var statusSelect = document.querySelector('[data-bulk-status]');
  var noteInput = document.querySelector('[data-bulk-note]');
  var applyBtn = document.querySelector('[data-bulk-apply]');
  if (!CPR || !applyBtn) return;

  var template = (countEl && countEl.getAttribute('data-template')) || '{count}';

  function selectedIds() {
    return checks.filter(function (c) { return c.checked; }).map(function (c) { return c.value; });
  }

  function sync() {
    var n = selectedIds().length;
    if (countEl) countEl.textContent = template.replace('{count}', CPR.fmtNum(n));
    applyBtn.disabled = n === 0 || !statusSelect.value;
    if (selectAll) {
      selectAll.checked = n > 0 && n === checks.length;
      selectAll.indeterminate = n > 0 && n < checks.length;
    }
    checks.forEach(function (c) {
      var row = c.closest('[data-row]');
      if (row) row.classList.toggle('bg-primary-50/60', c.checked);
      if (row) row.classList.toggle('dark:bg-primary-500/10', c.checked);
    });
    // A rejection always needs a reason.
    if (noteInput) noteInput.required = statusSelect.value === 'REJECTED';
  }

  if (selectAll) {
    selectAll.disabled = checks.length === 0;
    selectAll.addEventListener('change', function () {
      checks.forEach(function (c) { c.checked = selectAll.checked; });
      sync();
    });
  }
  checks.forEach(function (c) { c.addEventListener('change', sync); });
  statusSelect.addEventListener('change', sync);

  applyBtn.addEventListener('click', function () {
    var ids = selectedIds();
    if (!ids.length) {
      CPR.toast(CPR.t('js.selectFirst'), 'warning');
      return;
    }
    if (!statusSelect.value) {
      CPR.toast(CPR.t('js.chooseStatus'), 'warning');
      statusSelect.focus();
      return;
    }
    var note = noteInput ? noteInput.value.trim() : '';
    if (statusSelect.value === 'REJECTED' && !note) {
      CPR.toast(CPR.t('js.rejectReason'), 'warning');
      noteInput.focus();
      return;
    }
    if (!window.confirm(CPR.t('js.confirm'))) return;

    var body = { ids: ids, status: statusSelect.value };
    if (note) body.note = note;
    CPR.setLoading(applyBtn, true);
    CPR.api('/api/admin/complaints/bulk', { method: 'PATCH', body: body })
      .then(function (res) {
        var updated = res.data && typeof res.data.updated === 'number' ? res.data.updated : ids.length;
        CPR.toastNextPage(CPR.t('admin.bulk.done', { count: updated }), 'success');
        window.location.reload();
      })
      .catch(function (err) {
        CPR.setLoading(applyBtn, false);
        var detail = err.errors ? Object.keys(err.errors).map(function (k) { return err.errors[k]; }).join(' · ') : '';
        CPR.toast(detail || err.message, 'error');
      });
  });

  sync();
})();
