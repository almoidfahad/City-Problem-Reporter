/**
 * Admin complaints table (/admin/complaints): row selection + bulk status update.
 * Filtering, sorting and pagination are server-rendered and swapped in place by
 * app.js (PJAX), so every handler here is delegated and re-syncs after a swap.
 */
(function () {
  'use strict';

  var CPR = window.CPR;
  if (!CPR) return;

  function q(sel) {
    return document.querySelector(sel);
  }
  function rowChecks() {
    return Array.prototype.slice.call(document.querySelectorAll('[data-row-check]'));
  }
  function selectedIds() {
    return rowChecks().filter(function (c) { return c.checked; }).map(function (c) { return c.value; });
  }

  function sync() {
    var applyBtn = q('[data-bulk-apply]');
    var statusSelect = q('[data-bulk-status]');
    var noteInput = q('[data-bulk-note]');
    var countEl = q('[data-bulk-count]');
    var bar = q('[data-bulk-bar]');
    if (!applyBtn || !statusSelect) return;
    var checks = rowChecks();
    var n = selectedIds().length;
    var template = (countEl && countEl.getAttribute('data-template')) || '{count}';
    if (countEl) countEl.textContent = template.replace('{count}', CPR.fmtNum(n));
    if (!applyBtn.hasAttribute('aria-busy')) applyBtn.disabled = n === 0 || !statusSelect.value;
    document.querySelectorAll('[data-select-all]').forEach(function (all) {
      all.disabled = checks.length === 0;
      all.checked = n > 0 && n === checks.length;
      all.indeterminate = n > 0 && n < checks.length;
    });
    if (bar) {
      bar.classList.toggle('ring-2', n > 0);
      bar.classList.toggle('ring-primary/30', n > 0);
    }
    // A rejection always needs a reason.
    if (noteInput) noteInput.required = statusSelect.value === 'REJECTED';
  }

  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.matches('[data-select-all]')) {
      rowChecks().forEach(function (c) { c.checked = t.checked; });
      sync();
    } else if (t.matches('[data-row-check], [data-bulk-status]')) {
      sync();
    }
  });
  document.addEventListener('cpr:pjax', sync);

  document.addEventListener('click', function (e) {
    var applyBtn = e.target.closest('[data-bulk-apply]');
    if (!applyBtn) return;
    var statusSelect = q('[data-bulk-status]');
    var noteInput = q('[data-bulk-note]');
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
      noteInput.setAttribute('aria-invalid', 'true');
      noteInput.focus();
      return;
    }
    if (noteInput) noteInput.removeAttribute('aria-invalid');

    CPR.confirm({
      title: CPR.t('ui.confirmTitle'),
      message: CPR.t('admin.bulk.selected', { count: ids.length }) + ' → ' + CPR.t('status.' + statusSelect.value),
      confirmLabel: CPR.t('admin.bulk.apply'),
      tone: statusSelect.value === 'REJECTED' ? 'danger' : 'primary',
      icon: 'list-checks',
    }).then(function (ok) {
      if (!ok) return;
      var body = { ids: ids, status: statusSelect.value };
      if (note) body.note = note;
      CPR.setLoading(applyBtn, true);
      CPR.api('/api/admin/complaints/bulk', { method: 'PATCH', body: body })
        .then(function (res) {
          var updated = res.data && typeof res.data.updated === 'number' ? res.data.updated : ids.length;
          CPR.toast(CPR.t('admin.bulk.done', { count: updated }), 'success');
          // Refresh the table in place (keeps filters, sort and page).
          return CPR.pjax(location.pathname + location.search, document.getElementById('manage-region'), { push: false, scroll: false });
        })
        .catch(function (err) {
          CPR.setLoading(applyBtn, false);
          var detail = err && err.errors ? Object.keys(err.errors).map(function (k) { return err.errors[k]; }).join(' · ') : '';
          CPR.toast(detail || (err && err.message), 'error');
        });
    });
  });

  sync();
})();
