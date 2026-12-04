/**
 * City Problem Reporter — shared client runtime (loaded on every page).
 *
 * Exposes a small global `CPR` namespace used by the page scripts:
 *   CPR.t(key, vars)          translate using the dictionary embedded in #i18n-data
 *   CPR.api(url, options)     fetch wrapper (CSRF header, JSON/FormData, standard errors)
 *   CPR.toast(msg, type)      accessible toast notifications
 *   CPR.showErrors / clearErrors / setLoading   inline form helpers
 *   CPR.escape(str)           HTML escaping for client-rendered markup
 *
 * It also wires up the generic UI behaviours declared with data-* attributes:
 * theme toggle, dropdowns, mobile menu, sidebar, flash messages, animated
 * counters, AJAX forms, password tools, avatar preview and copy buttons.
 */
(function () {
  'use strict';

  // ─── i18n ────────────────────────────────────────────────────────────────
  var dict = {};
  try {
    var i18nEl = document.getElementById('i18n-data');
    if (i18nEl) dict = JSON.parse(i18nEl.textContent || '{}') || {};
  } catch (e) {
    dict = {};
  }
  var lang = document.documentElement.getAttribute('lang') || 'bn';
  var locale = lang === 'bn' ? 'bn-BD' : 'en-GB';

  /** Translate a key with {placeholder} interpolation; falls back to `fallback` or the key. */
  function t(key, vars, fallback) {
    var template = Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : fallback != null ? fallback : key;
    if (!vars) return template;
    return String(template).replace(/\{(\w+)\}/g, function (m, name) {
      if (vars[name] === undefined || vars[name] === null) return m;
      return typeof vars[name] === 'number' ? fmtNum(vars[name]) : String(vars[name]);
    });
  }

  function fmtNum(n) {
    try {
      return Number(n || 0).toLocaleString(locale);
    } catch (e) {
      return String(n);
    }
  }

  function fmtDate(value, withTime) {
    if (!value) return '—';
    var d = new Date(value);
    if (isNaN(d.getTime())) return '—';
    var opts = { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short', year: 'numeric' };
    if (withTime) {
      opts.hour = '2-digit';
      opts.minute = '2-digit';
    }
    try {
      return d.toLocaleString(locale, opts);
    } catch (e) {
      return d.toISOString().slice(0, 10);
    }
  }

  function timeAgo(value) {
    var diff = (Date.now() - new Date(value).getTime()) / 1000;
    var steps = [
      [60, 'second', 1],
      [3600, 'minute', 60],
      [86400, 'hour', 3600],
      [2592000, 'day', 86400],
      [31536000, 'month', 2592000],
    ];
    try {
      var rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
      for (var i = 0; i < steps.length; i++) {
        if (diff < steps[i][0]) return rtf.format(-Math.floor(diff / steps[i][2]), steps[i][1]);
      }
      return rtf.format(-Math.floor(diff / 31536000), 'year');
    } catch (e) {
      return fmtDate(value);
    }
  }

  var ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return ESCAPES[c];
    });
  }

  // ─── Toasts ──────────────────────────────────────────────────────────────
  var TOAST_STYLES = {
    success: { ring: 'ring-emerald-200 dark:ring-emerald-500/30', icon: 'text-emerald-600 dark:text-emerald-400', path: 'M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z' },
    error: { ring: 'ring-red-200 dark:ring-red-500/30', icon: 'text-red-600 dark:text-red-400', path: 'M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z' },
    warning: { ring: 'ring-amber-200 dark:ring-amber-500/30', icon: 'text-amber-600 dark:text-amber-400', path: 'M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z' },
    info: { ring: 'ring-blue-200 dark:ring-blue-500/30', icon: 'text-blue-600 dark:text-blue-400', path: 'm11.25 11.25.041-.02a.75.75 0 0 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.853l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z' },
  };

  function dismissToast(el) {
    if (!el || el.hasAttribute('data-leaving')) return;
    el.setAttribute('data-leaving', '');
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 200);
  }

  /** Show a toast. type: success | error | warning | info. */
  function toast(message, type, timeoutMs) {
    var root = document.getElementById('toast-root');
    if (!root || !message) return;
    var style = TOAST_STYLES[type] || TOAST_STYLES.info;
    var el = document.createElement('div');
    el.className =
      'toast pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl bg-white px-4 py-3 text-sm text-slate-800 shadow-lg ring-1 dark:bg-slate-900 dark:text-slate-100 ' +
      style.ring;
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.innerHTML =
      '<svg class="mt-0.5 h-5 w-5 shrink-0 ' + style.icon + '" fill="none" viewBox="0 0 24 24" stroke-width="1.8" stroke="currentColor" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="' + style.path + '"/></svg>' +
      '<p class="flex-1 leading-snug"></p>' +
      '<button type="button" class="-m-1 rounded p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200" aria-label="' + escapeHtml(t('common.close', null, 'Close')) + '">' +
      '<svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18 18 6M6 6l12 12"/></svg></button>';
    el.querySelector('p').textContent = message;
    el.querySelector('button').addEventListener('click', function () {
      dismissToast(el);
    });
    root.appendChild(el);
    // Keep at most 4 toasts on screen.
    while (root.children.length > 4) root.removeChild(root.firstElementChild);
    var ms = timeoutMs || (type === 'error' ? 7000 : 4500);
    var timer = setTimeout(function () {
      dismissToast(el);
    }, ms);
    el.addEventListener('mouseenter', function () {
      clearTimeout(timer);
    });
    el.addEventListener('mouseleave', function () {
      timer = setTimeout(function () {
        dismissToast(el);
      }, 2500);
    });
  }

  /** Queue a toast that is shown after the next page load (survives reload / redirect). */
  function toastNextPage(message, type) {
    try {
      sessionStorage.setItem('cpr:toast', JSON.stringify({ message: message, type: type || 'success' }));
    } catch (e) {
      /* storage unavailable — skip */
    }
  }

  function flushQueuedToast() {
    try {
      var raw = sessionStorage.getItem('cpr:toast');
      if (!raw) return;
      sessionStorage.removeItem('cpr:toast');
      var data = JSON.parse(raw);
      if (data && data.message) toast(data.message, data.type);
    } catch (e) {
      /* ignore */
    }
  }

  // ─── API wrapper ─────────────────────────────────────────────────────────
  function csrfToken() {
    var meta = document.querySelector('meta[name="csrf-token"]');
    return meta ? meta.getAttribute('content') || '' : '';
  }

  /** Error thrown by CPR.api for non-2xx responses or network failures. */
  function ApiError(message, status, errors) {
    this.name = 'ApiError';
    this.message = message;
    this.status = status || 0;
    this.errors = errors || null;
  }
  ApiError.prototype = Object.create(Error.prototype);
  ApiError.prototype.constructor = ApiError;

  /**
   * fetch() with sensible defaults. `body` may be a plain object (sent as JSON)
   * or FormData (sent as multipart). Resolves with the parsed `{ success, message, data }`.
   */
  function api(url, options) {
    options = options || {};
    var method = (options.method || 'GET').toUpperCase();
    var headers = { Accept: 'application/json', 'X-Requested-With': 'fetch' };
    if (method !== 'GET' && method !== 'HEAD') headers['X-CSRF-Token'] = csrfToken();
    var body = options.body;
    if (body && !(body instanceof FormData) && typeof body === 'object') {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(body);
    }
    if (options.headers) {
      Object.keys(options.headers).forEach(function (k) {
        headers[k] = options.headers[k];
      });
    }
    return fetch(url, {
      method: method,
      headers: headers,
      body: body,
      credentials: 'same-origin',
      signal: options.signal,
    }).then(
      function (res) {
        var type = res.headers.get('content-type') || '';
        var parse = type.indexOf('application/json') !== -1 ? res.json() : res.text().then(function () { return null; });
        return parse.then(function (json) {
          if (res.ok && (!json || json.success !== false)) return json || { success: true, message: 'OK' };
          var msg = (json && json.message) || res.statusText || t('js.networkError', null, 'Something went wrong');
          if (res.status === 429) msg = (json && json.message) || t('js.rateLimited', null, msg);
          throw new ApiError(msg, res.status, json && json.errors);
        });
      },
      function (err) {
        if (err && err.name === 'AbortError') throw err;
        throw new ApiError(t('js.networkError', null, 'Network error — please check your connection'), 0);
      },
    );
  }

  // ─── Form helpers ────────────────────────────────────────────────────────
  function clearErrors(form) {
    form.querySelectorAll('[data-error-for]').forEach(function (el) {
      el.textContent = '';
      el.classList.add('hidden');
    });
    form.querySelectorAll('[aria-invalid="true"]').forEach(function (el) {
      el.removeAttribute('aria-invalid');
    });
    var box = form.querySelector('[data-form-error]');
    if (box) {
      box.textContent = '';
      box.classList.add('hidden');
    }
  }

  /** Render `{ field: message }` errors inline; unmatched messages go to [data-form-error]. */
  function showErrors(form, errors, message) {
    clearErrors(form);
    var unmatched = [];
    var firstInvalid = null;
    if (errors && typeof errors === 'object') {
      Object.keys(errors).forEach(function (field) {
        var msg = Array.isArray(errors[field]) ? errors[field][0] : errors[field];
        var slot = form.querySelector('[data-error-for="' + field + '"]');
        var input = form.querySelector('[name="' + field + '"]');
        if (slot) {
          slot.textContent = msg;
          slot.classList.remove('hidden');
        } else {
          unmatched.push(msg);
        }
        if (input) {
          input.setAttribute('aria-invalid', 'true');
          if (!firstInvalid) firstInvalid = input;
        }
      });
    }
    var box = form.querySelector('[data-form-error]');
    var summary = unmatched.length ? unmatched.join(' · ') : message;
    if (box && summary) {
      box.textContent = summary;
      box.classList.remove('hidden');
    } else if (!box && summary) {
      toast(summary, 'error');
    }
    if (firstInvalid && typeof firstInvalid.focus === 'function' && firstInvalid.type !== 'hidden') {
      firstInvalid.focus({ preventScroll: false });
    } else if (box && summary) {
      box.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  var SPINNER = '<svg class="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="3" opacity=".25"/><path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>';

  /** Toggle a button's loading state (keeps its width, announces busy state). */
  function setLoading(button, loading, label) {
    if (!button) return;
    if (loading) {
      if (!button.hasAttribute('data-original-html')) button.setAttribute('data-original-html', button.innerHTML);
      button.style.minWidth = button.offsetWidth + 'px';
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
      button.innerHTML = SPINNER + '<span>' + escapeHtml(label || button.getAttribute('data-loading-label') || t('common.loading', null, '…')) + '</span>';
    } else {
      button.disabled = false;
      button.removeAttribute('aria-busy');
      if (button.hasAttribute('data-original-html')) {
        button.innerHTML = button.getAttribute('data-original-html');
        button.removeAttribute('data-original-html');
      }
      button.style.minWidth = '';
    }
  }

  /** Same-origin relative paths only (prevents open redirects). */
  function safePath(path, fallback) {
    if (typeof path === 'string' && path.charAt(0) === '/' && path.charAt(1) !== '/' && path.charAt(1) !== '\\') return path;
    return fallback;
  }

  /** FormData without empty file inputs (an empty part would be rejected by the upload filter). */
  function cleanFormData(form) {
    var fd = new FormData(form);
    var out = new FormData();
    fd.forEach(function (value, key) {
      if (key === '_csrf') return;
      if (typeof File !== 'undefined' && value instanceof File && !value.name && value.size === 0) return;
      out.append(key, value);
    });
    return out;
  }

  function formToObject(form) {
    var obj = {};
    new FormData(form).forEach(function (value, key) {
      if (key === '_csrf' || (typeof File !== 'undefined' && value instanceof File)) return;
      if (Object.prototype.hasOwnProperty.call(obj, key)) {
        obj[key] = [].concat(obj[key], value);
      } else {
        obj[key] = value;
      }
    });
    return obj;
  }

  // ─── Generic AJAX forms ([data-ajax-form]) ───────────────────────────────
  function initAjaxForms() {
    document.querySelectorAll('form[data-ajax-form]').forEach(function (form) {
      form.addEventListener('submit', function (event) {
        event.preventDefault();
        if (form.getAttribute('aria-busy') === 'true') return;

        // Client-side checks first: confirm-password match, then native constraints.
        clearErrors(form);
        var pw = form.querySelector('[name="password"]');
        var confirmPw = form.querySelector('[name="confirmPassword"]');
        if (pw && confirmPw && confirmPw.value && pw.value !== confirmPw.value) {
          showErrors(form, { confirmPassword: t('js.passwordMismatch', null, 'Passwords do not match') });
          return;
        }
        var invalid = Array.prototype.filter.call(form.elements, function (el) {
          return el.willValidate && !el.checkValidity();
        });
        if (invalid.length) {
          var errs = {};
          invalid.forEach(function (el) {
            if (el.name) errs[el.name] = el.validationMessage;
          });
          showErrors(form, errs);
          return;
        }

        var submit = form.querySelector('[data-submit]') || form.querySelector('[type="submit"]');
        var method = (form.getAttribute('data-method') || form.getAttribute('method') || 'POST').toUpperCase();
        var body = form.hasAttribute('data-json') ? formToObject(form) : cleanFormData(form);

        form.setAttribute('aria-busy', 'true');
        setLoading(submit, true);

        api(form.getAttribute('action'), { method: method, body: body })
          .then(function (res) {
            var message = (submit && submit.getAttribute('data-success-message')) || (res && res.message);
            var redirect = form.getAttribute('data-redirect');
            if (form.hasAttribute('data-auth-form')) {
              var role = res && res.data && res.data.user && res.data.user.role;
              var target = safePath(redirect, role === 'ADMIN' ? '/admin' : '/dashboard');
              toastNextPage(message, 'success');
              window.location.assign(target);
              return;
            }
            if (redirect) {
              toastNextPage(message, 'success');
              window.location.assign(safePath(redirect, '/'));
              return;
            }
            if (form.hasAttribute('data-reload')) {
              toastNextPage(message, 'success');
              window.location.reload();
              return;
            }
            toast(message, 'success');
            form.removeAttribute('aria-busy');
            setLoading(submit, false);
            form.dispatchEvent(new CustomEvent('cpr:success', { detail: res }));
          })
          .catch(function (err) {
            form.removeAttribute('aria-busy');
            setLoading(submit, false);
            showErrors(form, err.errors, err.message);
          });
      });
    });
  }

  // ─── Theme ───────────────────────────────────────────────────────────────
  function initTheme() {
    var buttons = document.querySelectorAll('[data-theme-toggle]');
    function sync() {
      var dark = document.documentElement.classList.contains('dark');
      buttons.forEach(function (b) {
        b.setAttribute('aria-pressed', dark ? 'true' : 'false');
      });
    }
    buttons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var dark = document.documentElement.classList.toggle('dark');
        try {
          localStorage.setItem('theme', dark ? 'dark' : 'light');
        } catch (e) {
          /* private mode */
        }
        sync();
        document.dispatchEvent(new CustomEvent('cpr:theme', { detail: { dark: dark } }));
      });
    });
    sync();
  }

  // ─── Dropdowns ([data-dropdown]) ─────────────────────────────────────────
  function initDropdowns() {
    document.querySelectorAll('[data-dropdown]').forEach(function (root) {
      var button = root.querySelector('[data-dropdown-button]');
      var menu = root.querySelector('[data-dropdown-menu]');
      if (!button || !menu) return;
      var items = function () {
        return Array.prototype.slice.call(menu.querySelectorAll('a[href], button:not([disabled])'));
      };
      function open() {
        menu.classList.remove('hidden');
        button.setAttribute('aria-expanded', 'true');
      }
      function close(focusButton) {
        menu.classList.add('hidden');
        button.setAttribute('aria-expanded', 'false');
        if (focusButton) button.focus();
      }
      button.setAttribute('aria-haspopup', 'menu');
      button.setAttribute('aria-expanded', 'false');
      button.addEventListener('click', function (e) {
        e.stopPropagation();
        if (menu.classList.contains('hidden')) open();
        else close(false);
      });
      button.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          open();
          var list = items();
          if (list[0]) list[0].focus();
        }
      });
      menu.addEventListener('keydown', function (e) {
        var list = items();
        var idx = list.indexOf(document.activeElement);
        if (e.key === 'Escape') {
          close(true);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          (list[idx + 1] || list[0]).focus();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          (list[idx - 1] || list[list.length - 1]).focus();
        } else if (e.key === 'Tab') {
          close(false);
        }
      });
      document.addEventListener('click', function (e) {
        if (!root.contains(e.target)) close(false);
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !menu.classList.contains('hidden')) close(true);
      });
    });
  }

  // ─── Mobile menu & sidebar ───────────────────────────────────────────────
  function initMobileMenu() {
    var btn = document.querySelector('[data-mobile-menu-button]');
    var menu = document.getElementById('mobile-menu');
    if (!btn || !menu) return;
    btn.addEventListener('click', function () {
      var hidden = menu.classList.toggle('hidden');
      btn.setAttribute('aria-expanded', hidden ? 'false' : 'true');
    });
  }

  function initSidebar() {
    var sidebar = document.querySelector('[data-sidebar]') || document.getElementById('sidebar');
    if (!sidebar) return;
    var overlay = document.querySelector('[data-sidebar-overlay]');
    var openers = document.querySelectorAll('[data-sidebar-open]');
    var closers = document.querySelectorAll('[data-sidebar-close]');
    var lastFocus = null;

    function isOpen() {
      return !sidebar.classList.contains('-translate-x-full');
    }
    function open() {
      lastFocus = document.activeElement;
      sidebar.classList.remove('-translate-x-full');
      if (overlay) overlay.classList.remove('hidden');
      openers.forEach(function (b) {
        b.setAttribute('aria-expanded', 'true');
      });
      document.body.classList.add('overflow-hidden', 'lg:overflow-auto');
      var first = sidebar.querySelector('a[href], button');
      if (first) first.focus();
    }
    function close() {
      sidebar.classList.add('-translate-x-full');
      if (overlay) overlay.classList.add('hidden');
      openers.forEach(function (b) {
        b.setAttribute('aria-expanded', 'false');
      });
      document.body.classList.remove('overflow-hidden', 'lg:overflow-auto');
      if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
    }
    openers.forEach(function (b) {
      b.addEventListener('click', function () {
        if (isOpen() && window.innerWidth < 1024) close();
        else open();
      });
    });
    closers.forEach(function (b) {
      b.addEventListener('click', close);
    });
    if (overlay) overlay.addEventListener('click', close);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && window.innerWidth < 1024 && isOpen()) close();
    });
    // Reset the mobile state when resizing up to desktop.
    window.addEventListener('resize', function () {
      if (window.innerWidth >= 1024 && overlay && !overlay.classList.contains('hidden')) {
        overlay.classList.add('hidden');
        sidebar.classList.add('-translate-x-full');
        document.body.classList.remove('overflow-hidden', 'lg:overflow-auto');
      }
    });
  }

  // ─── Flash messages ──────────────────────────────────────────────────────
  function initFlash() {
    document.querySelectorAll('[data-flash]').forEach(function (el) {
      var closeBtn = el.querySelector('[data-flash-close]');
      function remove() {
        el.style.transition = 'opacity .2s';
        el.style.opacity = '0';
        setTimeout(function () {
          var container = el.parentNode;
          if (container) container.removeChild(el);
          if (container && container.hasAttribute('data-flash-container') && !container.children.length) {
            container.parentNode.removeChild(container);
          }
        }, 200);
      }
      if (closeBtn) closeBtn.addEventListener('click', remove);
      // Success/info messages fade out on their own; errors and warnings stay.
      if (el.getAttribute('role') === 'status') setTimeout(remove, 8000);
    });
  }

  // ─── Animated counters ([data-count-to]) ─────────────────────────────────
  function initCounters() {
    var els = document.querySelectorAll('[data-count-to]');
    if (!els.length) return;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function run(el) {
      var target = Number(el.getAttribute('data-count-to')) || 0;
      var loc = el.getAttribute('data-locale') || locale;
      if (reduce || target === 0) {
        el.textContent = target.toLocaleString(loc);
        return;
      }
      var start = null;
      var duration = Math.min(1600, 600 + target * 4);
      function frame(ts) {
        if (start === null) start = ts;
        var p = Math.min(1, (ts - start) / duration);
        var eased = 1 - Math.pow(1 - p, 3);
        el.textContent = Math.round(target * eased).toLocaleString(loc);
        if (p < 1) requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    }
    if (!('IntersectionObserver' in window)) {
      els.forEach(run);
      return;
    }
    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            io.unobserve(entry.target);
            run(entry.target);
          }
        });
      },
      { threshold: 0.4 },
    );
    els.forEach(function (el) {
      io.observe(el);
    });
  }

  // ─── Logout forms ────────────────────────────────────────────────────────
  function initLogout() {
    document.querySelectorAll('form[data-logout-form]').forEach(function (form) {
      form.addEventListener('submit', function () {
        var btn = form.querySelector('button');
        if (btn) btn.disabled = true;
        try {
          sessionStorage.removeItem('cpr:toast');
        } catch (e) {
          /* ignore */
        }
      });
    });
  }

  // ─── Password helpers ────────────────────────────────────────────────────
  function initPasswordTools() {
    document.querySelectorAll('[data-toggle-password]').forEach(function (btn) {
      var input = document.getElementById(btn.getAttribute('data-toggle-password'));
      if (!input) return;
      btn.setAttribute('aria-pressed', 'false');
      btn.addEventListener('click', function () {
        var show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        btn.setAttribute('aria-pressed', show ? 'true' : 'false');
        input.focus();
      });
    });

    document.querySelectorAll('[data-fill-demo]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var form = document.querySelector('form[data-auth-form]');
        if (!form) return;
        var email = form.querySelector('[name="email"]');
        var password = form.querySelector('[name="password"]');
        if (email) email.value = btn.getAttribute('data-email') || '';
        if (password) password.value = btn.getAttribute('data-password') || '';
        var submit = form.querySelector('[data-submit]');
        if (submit) submit.focus();
      });
    });

    document.querySelectorAll('[data-strength]').forEach(function (input) {
      var container = input.closest('div').parentNode;
      var bars = container ? container.querySelectorAll('[data-strength-bar]') : [];
      if (!bars.length) return;
      var colours = ['bg-red-500', 'bg-amber-500', 'bg-blue-500', 'bg-emerald-500'];
      var neutral = ['bg-slate-200', 'dark:bg-slate-800'];
      input.addEventListener('input', function () {
        var v = input.value;
        var score = 0;
        if (v.length >= 8) score++;
        if (/[a-z]/.test(v) && /[A-Z]/.test(v)) score++;
        if (/\d/.test(v)) score++;
        if (/[^A-Za-z0-9]/.test(v) || v.length >= 12) score++;
        if (!v) score = 0;
        bars.forEach(function (bar, i) {
          colours.forEach(function (c) {
            bar.classList.remove(c);
          });
          if (i < score) {
            neutral.forEach(function (c) {
              bar.classList.remove(c);
            });
            bar.classList.add(colours[score - 1]);
          } else {
            neutral.forEach(function (c) {
              bar.classList.add(c);
            });
          }
        });
      });
    });
  }

  // ─── Avatar preview ──────────────────────────────────────────────────────
  function initAvatarPreview() {
    var input = document.querySelector('[data-avatar-input]');
    if (!input) return;
    input.addEventListener('change', function () {
      var file = input.files && input.files[0];
      var preview = document.querySelector('img[data-avatar-preview]');
      var initial = document.querySelector('[data-avatar-initial]');
      var errorSlot = document.querySelector('[data-error-for="avatar"]');
      if (errorSlot) {
        errorSlot.textContent = '';
        errorSlot.classList.add('hidden');
      }
      if (!file) return;
      if (['image/jpeg', 'image/png', 'image/webp'].indexOf(file.type) === -1 || file.size > 2 * 1024 * 1024) {
        if (errorSlot) {
          errorSlot.textContent = t('js.avatarInvalid', null, 'Choose a JPG, PNG or WEBP image up to 2MB');
          errorSlot.classList.remove('hidden');
        }
        input.value = '';
        return;
      }
      if (preview) {
        if (preview.src && preview.src.indexOf('blob:') === 0) URL.revokeObjectURL(preview.src);
        preview.src = URL.createObjectURL(file);
        preview.classList.remove('hidden');
      }
      if (initial) initial.classList.add('hidden');
    });
  }

  // ─── Copy-to-clipboard ([data-copy]) ─────────────────────────────────────
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        if (document.execCommand('copy')) resolve();
        else reject(new Error('copy failed'));
      } catch (e) {
        reject(e);
      } finally {
        document.body.removeChild(ta);
      }
    });
  }

  function initCopy() {
    document.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-copy]') : null;
      if (!btn) return;
      copyText(btn.getAttribute('data-copy') || '').then(
        function () {
          toast(t('js.copied', null, 'Copied'), 'success', 2500);
        },
        function () {
          toast(t('js.copyFailed', null, 'Could not copy'), 'error');
        },
      );
    });
  }

  // ─── Admin status form: show the rejection field only for REJECTED ───────
  function initStatusSelects() {
    document.querySelectorAll('[data-status-select]').forEach(function (select) {
      var form = select.form;
      var field = form && form.querySelector('[data-rejection-field]');
      if (!field) return;
      var initial = select.value;
      function sync() {
        var show = select.value === 'REJECTED' && initial !== 'REJECTED';
        field.classList.toggle('hidden', !show);
        var ta = field.querySelector('textarea');
        if (ta) ta.required = show;
      }
      select.addEventListener('change', sync);
      sync();
    });
  }

  // ─── Boot ────────────────────────────────────────────────────────────────
  window.CPR = {
    lang: lang,
    locale: locale,
    t: t,
    fmtNum: fmtNum,
    fmtDate: fmtDate,
    timeAgo: timeAgo,
    escape: escapeHtml,
    toast: toast,
    toastNextPage: toastNextPage,
    api: api,
    ApiError: ApiError,
    csrfToken: csrfToken,
    clearErrors: clearErrors,
    showErrors: showErrors,
    setLoading: setLoading,
    safePath: safePath,
    copyText: copyText,
  };

  function boot() {
    initTheme();
    initDropdowns();
    initMobileMenu();
    initSidebar();
    initFlash();
    initCounters();
    initLogout();
    initAjaxForms();
    initPasswordTools();
    initAvatarPreview();
    initCopy();
    initStatusSelects();
    flushQueuedToast();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
