/**
 * Admin user management (/admin/users): promote/demote and ban/unban buttons.
 * Each button carries data-user-action (role | ban), data-user-id and data-value.
 */
(function () {
  'use strict';

  var CPR = window.CPR;
  if (!CPR) return;

  document.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('[data-user-action]') : null;
    if (!btn) return;
    var action = btn.getAttribute('data-user-action');
    var id = btn.getAttribute('data-user-id');
    var value = btn.getAttribute('data-value');
    var question = btn.getAttribute('data-confirm');
    if (question && !window.confirm(question)) return;

    var url = '/api/admin/users/' + encodeURIComponent(id) + '/' + (action === 'role' ? 'role' : 'ban');
    var body = action === 'role' ? { role: value } : { banned: value === 'true' };

    CPR.setLoading(btn, true);
    CPR.api(url, { method: 'PATCH', body: body })
      .then(function (res) {
        CPR.toastNextPage(res.message || CPR.t('js.saved'), 'success');
        window.location.reload();
      })
      .catch(function (err) {
        CPR.setLoading(btn, false);
        CPR.toast(err.message, 'error');
      });
  });
})();
