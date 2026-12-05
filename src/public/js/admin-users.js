/**
 * Admin user management (/admin/users): promote/demote and ban/unban buttons.
 * Each button carries data-user-action (role | ban), data-user-id, data-value
 * and an optional data-confirm question (shown in the confirmation modal).
 * After a change the table region is refreshed in place (PJAX).
 */
(function () {
  'use strict';

  var CPR = window.CPR;
  if (!CPR) return;

  function run(btn) {
    var action = btn.getAttribute('data-user-action');
    var id = btn.getAttribute('data-user-id');
    var value = btn.getAttribute('data-value');
    var url = '/api/admin/users/' + encodeURIComponent(id) + '/' + (action === 'role' ? 'role' : 'ban');
    var body = action === 'role' ? { role: value } : { banned: value === 'true' };

    CPR.setLoading(btn, true);
    CPR.api(url, { method: 'PATCH', body: body })
      .then(function (res) {
        CPR.toast(res.message || CPR.t('js.saved'), 'success');
        return CPR.pjax(location.pathname + location.search, document.getElementById('users-region'), { push: false, scroll: false });
      })
      .catch(function (err) {
        CPR.setLoading(btn, false);
        CPR.toast(err.message, 'error');
      });
  }

  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-user-action]');
    if (!btn || btn.disabled) return;
    var question = btn.getAttribute('data-confirm');
    if (!question) {
      run(btn);
      return;
    }
    var isBan = btn.getAttribute('data-user-action') === 'ban';
    CPR.confirm({
      title: CPR.t('ui.confirmTitle'),
      message: question,
      confirmLabel: btn.textContent.trim(),
      tone: isBan ? 'danger' : 'primary',
      icon: isBan ? 'ban' : 'shield-check',
    }).then(function (ok) {
      if (ok) run(btn);
    });
  });
})();
