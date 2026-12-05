/**
 * City Problem Reporter — shared client runtime (loaded on every page).
 *
 * Exposes a small global `CPR` namespace used by the page scripts:
 *   CPR.t(key, vars)              translate using the dictionary embedded in #i18n-data
 *   CPR.icon(name, cls)           inline Lucide SVG from the registry embedded in #icon-data
 *   CPR.api(url, options)         fetch wrapper (CSRF header, JSON/FormData, standard errors)
 *   CPR.upload(url, options)      XHR variant of api() that reports upload progress
 *   CPR.toast(msg, type, ms)      stacked toast notifications (top-right, auto-dismiss)
 *   CPR.confirm(options)          accessible confirmation modal → Promise<boolean>
 *   CPR.showErrors / clearErrors / validateField / validateForm / setLoading   form helpers
 *   CPR.reveal(root)              register freshly rendered [data-reveal] elements
 *   CPR.pjax(url, region)         fetch a page and swap a [data-pjax-region] in place
 *   CPR.escape(str)               HTML escaping for client-rendered markup
 *
 * It also wires up every generic behaviour declared with data-* attributes:
 * sticky navbar, drawers (focus trap + ESC), dropdowns, notifications, theme
 * toggle, scroll reveal, ripple, counters, AJAX forms with blur validation,
 * password tools, avatar preview, timeline, copy buttons and PJAX pagination.
 *
 * All motion lives in CSS (app.css); this file only toggles classes/attributes.
 */
(function () {
  'use strict';

  var docEl = document.documentElement;
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function readJson(id) {
    var el = document.getElementById(id);
    if (!el) return {};
    try {
      return JSON.parse(el.textContent || '{}') || {};
    } catch (e) {
      return {};
    }
  }

  // ─── i18n + formatting ──────────────────────────────────────────────────
  var dict = readJson('i18n-data');
  var lang = docEl.getAttribute('lang') || 'bn';
  var locale = lang === 'bn' ? 'bn-BD' : 'en-GB';

  function fmtNum(n) {
    try {
      return Number(n || 0).toLocaleString(locale);
    } catch (e) {
      return String(n);
    }
  }

  /** Translate a key with {placeholder} interpolation; falls back to `fallback` or the key. */
  function t(key, vars, fallback) {
    var template = Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : fallback != null ? fallback : key;
    if (!vars) return template;
    return String(template).replace(/\{(\w+)\}/g, function (m, name) {
      if (vars[name] === undefined || vars[name] === null) return m;
      return typeof vars[name] === 'number' ? fmtNum(vars[name]) : String(vars[name]);
    });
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
    var diff = Math.max(0, (Date.now() - new Date(value).getTime()) / 1000);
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

  // ─── Icons (same Lucide registry as the server-side icon() helper) ──────
  var ICONS = readJson('icon-data');
  function icon(name, cls, strokeWidth) {
    return (
      '<svg class="' + escapeHtml(cls || 'h-5 w-5') + '" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' +
      (strokeWidth || 2) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (ICONS[name] || '') + '</svg>'
    );
  }

  // ─── Focus helpers (drawers + modal) ────────────────────────────────────
  var FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  function focusables(root) {
    return Array.prototype.filter.call(root.querySelectorAll(FOCUSABLE), function (el) {
      return el.offsetWidth > 0 || el.offsetHeight > 0 || el === document.activeElement;
    });
  }
  /** Keep Tab / Shift+Tab inside `root`. Returns a function that removes the trap. */
  function trapFocus(root) {
    function onKey(e) {
      if (e.key !== 'Tab') return;
      var list = focusables(root);
      if (!list.length) {
        e.preventDefault();
        return;
      }
      var first = list[0];
      var last = list[list.length - 1];
      if (e.shiftKey && (document.activeElement === first || !root.contains(document.activeElement))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', onKey);
    return function () {
      document.removeEventListener('keydown', onKey);
    };
  }

  var scrollLocks = 0;
  function lockScroll(on) {
    scrollLocks = Math.max(0, scrollLocks + (on ? 1 : -1));
    document.body.classList.toggle('scroll-locked', scrollLocks > 0);
  }

  // ─── Toasts ──────────────────────────────────────────────────────────────
  var TOAST_STYLES = {
    success: { icon: 'circle-check', tone: 'text-green-600 dark:text-green-400', bar: 'bg-green-500' },
    error: { icon: 'circle-alert', tone: 'text-red-600 dark:text-red-400', bar: 'bg-red-500' },
    warning: { icon: 'triangle-alert', tone: 'text-amber-600 dark:text-amber-400', bar: 'bg-amber-500' },
    info: { icon: 'info', tone: 'text-blue-600 dark:text-blue-400', bar: 'bg-blue-500' },
  };

  function dismissToast(el) {
    if (!el || el.hasAttribute('data-leaving')) return;
    el.setAttribute('data-leaving', '');
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, reduceMotion ? 0 : 200);
  }

  /** Show a toast. type: success | error | warning | info. Default lifetime 4s (errors 6s). */
  function toast(message, type, timeoutMs) {
    var root = document.getElementById('toast-root');
    if (!root || !message) return;
    var style = TOAST_STYLES[type] || TOAST_STYLES.info;
    var ms = timeoutMs || (type === 'error' ? 6000 : 4000);
    var el = document.createElement('div');
    el.className =
      'toast pointer-events-auto relative flex w-full items-start gap-3 overflow-hidden rounded-xl border border-line bg-surface px-4 py-3.5 text-sm text-fg shadow-lg';
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.style.setProperty('--toast-ms', ms + 'ms');
    el.innerHTML =
      '<span class="mt-px shrink-0 ' + style.tone + '">' + icon(style.icon, 'h-5 w-5') + '</span>' +
      '<p class="flex-1 font-medium leading-snug"></p>' +
      '<button type="button" class="-m-1.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-soft hover:text-fg" aria-label="' +
      escapeHtml(t('common.close', null, 'Close')) + '">' + icon('x', 'h-4 w-4') + '</button>' +
      '<span class="toast-timer absolute inset-x-0 bottom-0 h-0.5 opacity-60 ' + style.bar + '" aria-hidden="true"></span>';
    el.querySelector('p').textContent = message;
    el.querySelector('button').addEventListener('click', function () {
      dismissToast(el);
    });
    root.appendChild(el);
    // Keep at most 4 toasts on screen (oldest leave first).
    var live = root.querySelectorAll('.toast:not([data-leaving])');
    for (var i = 0; i < live.length - 4; i++) dismissToast(live[i]);

    // Auto-dismiss; hovering pauses both the timer and the CSS countdown bar.
    var remaining = ms;
    var startedAt = Date.now();
    var timer = setTimeout(function () {
      dismissToast(el);
    }, remaining);
    el.addEventListener('mouseenter', function () {
      clearTimeout(timer);
      remaining -= Date.now() - startedAt;
    });
    el.addEventListener('mouseleave', function () {
      startedAt = Date.now();
      timer = setTimeout(function () {
        dismissToast(el);
      }, Math.max(800, remaining));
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
      if (data && data.message) setTimeout(function () { toast(data.message, data.type); }, 150);
    } catch (e) {
      /* ignore */
    }
  }

  // ─── Confirmation modal ──────────────────────────────────────────────────
  /**
   * Open a confirmation dialog. Resolves true when confirmed.
   * options: { title, message, confirmLabel, cancelLabel, tone: 'danger' | 'primary', icon }
   */
  function confirmDialog(options) {
    options = typeof options === 'string' ? { message: options } : options || {};
    var host = document.getElementById('modal-root') || document.body;
    var tone = options.tone || 'danger';
    var previouslyFocused = document.activeElement;
    var id = 'modal-' + Date.now();

    return new Promise(function (resolve) {
      var root = document.createElement('div');
      root.className = 'modal-root fixed inset-0 z-[100] flex items-end justify-center p-4 sm:items-center';
      root.innerHTML =
        '<div class="modal-backdrop absolute inset-0 bg-slate-950/50 backdrop-blur-sm" data-modal-dismiss></div>' +
        '<div class="modal-panel relative w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-lg" role="alertdialog" aria-modal="true" aria-labelledby="' + id + '-title" aria-describedby="' + id + '-desc">' +
        '<div class="flex items-start gap-4">' +
        '<span class="chip-icon h-11 w-11 ' + (tone === 'danger' ? 'bg-red-100 text-red-600 dark:bg-red-500/15 dark:text-red-300' : 'bg-primary/10 text-primary') + '">' +
        icon(options.icon || (tone === 'danger' ? 'triangle-alert' : 'info'), 'h-5 w-5') + '</span>' +
        '<div class="min-w-0 flex-1"><h2 id="' + id + '-title" class="text-lg font-semibold"></h2><p id="' + id + '-desc" class="mt-1.5 text-sm text-muted"></p></div></div>' +
        '<div class="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">' +
        '<button type="button" class="btn btn-secondary" data-modal-cancel></button>' +
        '<button type="button" class="btn ' + (tone === 'danger' ? 'btn-danger' : 'btn-primary') + '" data-modal-confirm></button></div></div>';
      root.querySelector('h2').textContent = options.title || t('ui.confirmTitle', null, 'Are you sure?');
      root.querySelector('p').textContent = options.message || t('ui.cannotUndo', null, '');
      root.querySelector('[data-modal-cancel]').textContent = options.cancelLabel || t('common.cancel', null, 'Cancel');
      root.querySelector('[data-modal-confirm]').textContent = options.confirmLabel || t('common.confirm', null, 'Confirm');
      host.appendChild(root);
      lockScroll(true);
      var release = trapFocus(root);

      function close(result) {
        if (root.hasAttribute('data-leaving')) return;
        root.setAttribute('data-leaving', '');
        document.removeEventListener('keydown', onKey);
        release();
        setTimeout(function () {
          if (root.parentNode) root.parentNode.removeChild(root);
          lockScroll(false);
          if (previouslyFocused && typeof previouslyFocused.focus === 'function') previouslyFocused.focus();
        }, reduceMotion ? 0 : 150);
        resolve(result);
      }
      function onKey(e) {
        if (e.key === 'Escape') {
          e.stopPropagation();
          close(false);
        }
      }
      document.addEventListener('keydown', onKey);
      root.querySelector('[data-modal-dismiss]').addEventListener('click', function () { close(false); });
      root.querySelector('[data-modal-cancel]').addEventListener('click', function () { close(false); });
      root.querySelector('[data-modal-confirm]').addEventListener('click', function () { close(true); });
      // Focus the safe choice first for destructive actions.
      (tone === 'danger' ? root.querySelector('[data-modal-cancel]') : root.querySelector('[data-modal-confirm]')).focus();
    });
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

  function buildRequest(options) {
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
    return { method: method, headers: headers, body: body };
  }

  function toResult(status, ok, statusText, json) {
    if (ok && (!json || json.success !== false)) return json || { success: true, message: 'OK' };
    var msg = (json && json.message) || statusText || t('js.networkError', null, 'Something went wrong');
    if (status === 429) msg = (json && json.message) || t('js.rateLimited', null, msg);
    throw new ApiError(msg, status, json && json.errors);
  }

  /**
   * fetch() with sensible defaults. `body` may be a plain object (sent as JSON)
   * or FormData (sent as multipart). Resolves with the parsed `{ success, message, data }`.
   */
  function api(url, options) {
    var req = buildRequest(options);
    return fetch(url, {
      method: req.method,
      headers: req.headers,
      body: req.body,
      credentials: 'same-origin',
      signal: options && options.signal,
    }).then(
      function (res) {
        var type = res.headers.get('content-type') || '';
        var parse = type.indexOf('application/json') !== -1 ? res.json().catch(function () { return null; }) : res.text().then(function () { return null; });
        return parse.then(function (json) {
          return toResult(res.status, res.ok, res.statusText, json);
        });
      },
      function (err) {
        if (err && err.name === 'AbortError') throw err;
        throw new ApiError(t('js.networkError', null, 'Network error — please check your connection'), 0);
      },
    );
  }

  /** Same contract as api(), via XHR so `onProgress(percent)` can report upload progress. */
  function upload(url, options) {
    options = options || {};
    var req = buildRequest(options);
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open(req.method, url, true);
      xhr.withCredentials = true;
      Object.keys(req.headers).forEach(function (k) {
        xhr.setRequestHeader(k, req.headers[k]);
      });
      if (xhr.upload && typeof options.onProgress === 'function') {
        xhr.upload.addEventListener('progress', function (e) {
          if (e.lengthComputable) options.onProgress(Math.round((e.loaded / e.total) * 100));
        });
      }
      xhr.onload = function () {
        var json;
        try {
          json = JSON.parse(xhr.responseText);
        } catch (e) {
          json = null; // non-JSON body (proxy error page, etc.)
        }
        try {
          resolve(toResult(xhr.status, xhr.status >= 200 && xhr.status < 300, xhr.statusText, json));
        } catch (err) {
          reject(err);
        }
      };
      xhr.onerror = function () {
        reject(new ApiError(t('js.networkError', null, 'Network error — please check your connection'), 0));
      };
      xhr.send(req.body || null);
    });
  }

  // ─── Form validation helpers ─────────────────────────────────────────────
  function fieldSlot(form, name) {
    return name ? form.querySelector('[data-error-for="' + name + '"]') : null;
  }

  function setFieldError(form, input, message) {
    var slot = fieldSlot(form, input.name);
    if (message) {
      input.setAttribute('aria-invalid', 'true');
      input.removeAttribute('data-valid');
      if (slot) {
        slot.innerHTML = icon('circle-alert', 'mt-0.5 h-4 w-4 shrink-0') + '<span></span>';
        slot.querySelector('span').textContent = message;
        slot.classList.remove('hidden');
      }
    } else {
      input.removeAttribute('aria-invalid');
      if (slot) {
        slot.textContent = '';
        slot.classList.add('hidden');
      }
    }
  }

  /** Localised message for a native constraint failure. */
  function messageFor(input) {
    var v = input.validity;
    if (!v) return input.validationMessage;
    if (v.valueMissing) return t('val.required', null, input.validationMessage);
    if (v.typeMismatch && input.type === 'email') return t('val.email', null, input.validationMessage);
    if (v.tooShort) return t('val.minLength', { min: input.minLength }, input.validationMessage);
    if (v.tooLong) return t('val.maxLength', { max: input.maxLength }, input.validationMessage);
    // data-pattern-message holds either a client i18n key or an already translated sentence.
    if (v.patternMismatch && input.getAttribute('data-pattern-message')) return t(input.getAttribute('data-pattern-message'), null, input.getAttribute('data-pattern-message'));
    return input.validationMessage;
  }

  /**
   * Validate one control (native constraints + data-match="otherField").
   * Shows the inline error or the green "valid" state. Returns true when valid.
   */
  function validateField(input) {
    if (!input || !input.form || !input.name || input.type === 'hidden' || input.type === 'file' || input.disabled) return true;
    var form = input.form;
    var message = '';
    // minlength is not enforced natively for untouched/programmatic values — check explicitly.
    if (input.willValidate && !input.checkValidity()) message = messageFor(input);
    else if (input.minLength > 0 && input.value && input.value.trim().length < input.minLength) message = t('val.minLength', { min: input.minLength });
    var matchName = input.getAttribute('data-match');
    if (!message && matchName && input.value) {
      var other = form.querySelector('[name="' + matchName + '"]');
      if (other && other.value !== input.value) message = t('val.passwordMismatch', null, t('js.passwordMismatch', null, 'Passwords do not match'));
    }
    setFieldError(form, input, message);
    var showValid = !message && input.value && input.type !== 'radio' && input.type !== 'checkbox' && input.tagName !== 'SELECT' && input.type !== 'search';
    if (showValid) input.setAttribute('data-valid', 'true');
    else input.removeAttribute('data-valid');
    return !message;
  }

  /** Validate every named control; focuses the first invalid one. Returns true when valid. */
  function validateForm(form) {
    var firstInvalid = null;
    var seenRadio = {};
    Array.prototype.forEach.call(form.elements, function (el) {
      if (!el.name || el.type === 'hidden' || el.type === 'submit' || el.type === 'button') return;
      if (el.type === 'radio') {
        if (seenRadio[el.name]) return;
        seenRadio[el.name] = true;
      }
      if (!validateField(el) && !firstInvalid) firstInvalid = el;
    });
    if (firstInvalid) {
      var target = firstInvalid.type === 'radio' ? firstInvalid.closest('fieldset') || firstInvalid : firstInvalid;
      if (target.scrollIntoView) target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
      if (firstInvalid.type !== 'radio') firstInvalid.focus({ preventScroll: true });
    }
    return !firstInvalid;
  }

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

  /** Render `{ field: message }` errors inline; unmatched messages go to [data-form-error] (or a toast). */
  function showErrors(form, errors, message) {
    clearErrors(form);
    var unmatched = [];
    var firstInvalid = null;
    if (errors && typeof errors === 'object') {
      Object.keys(errors).forEach(function (field) {
        var msg = Array.isArray(errors[field]) ? errors[field][0] : errors[field];
        var input = form.querySelector('[name="' + field + '"]');
        if (input) {
          setFieldError(form, input, msg);
          if (!fieldSlot(form, field)) unmatched.push(msg);
          if (!firstInvalid) firstInvalid = input;
        } else if (fieldSlot(form, field)) {
          var slot = fieldSlot(form, field);
          slot.textContent = msg;
          slot.classList.remove('hidden');
        } else {
          unmatched.push(msg);
        }
      });
    }
    var box = form.querySelector('[data-form-error]');
    var summary = unmatched.length ? unmatched.join(' · ') : message;
    if (box && summary) {
      box.innerHTML = '<span class="flex items-start gap-2">' + icon('circle-alert', 'mt-0.5 h-4 w-4 shrink-0') + '<span></span></span>';
      box.querySelector('span span').textContent = summary;
      box.classList.remove('hidden');
    }
    // Every failed action also gets a toast so the result is never missed.
    if (summary) toast(summary, 'error');
    if (firstInvalid && typeof firstInvalid.focus === 'function' && firstInvalid.type !== 'hidden') {
      firstInvalid.focus({ preventScroll: false });
    } else if (box && summary) {
      box.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
    }
  }

  var SPINNER =
    '<svg class="btn-spinner" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="3" opacity=".25"/><path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>';

  /** Toggle a button's loading state: spinner replaces the content, width is preserved. */
  function setLoading(button, loading, label) {
    if (!button) return;
    if (loading) {
      if (!button.hasAttribute('data-original-html')) button.setAttribute('data-original-html', button.innerHTML);
      button.style.minWidth = button.offsetWidth + 'px';
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
      var text = label || button.getAttribute('data-loading-label');
      button.innerHTML = SPINNER + (text ? '<span>' + escapeHtml(text) + '</span>' : '<span class="sr-only">' + escapeHtml(t('common.loading', null, 'Loading')) + '</span>');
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
      if (Object.prototype.hasOwnProperty.call(obj, key)) obj[key] = [].concat(obj[key], value);
      else obj[key] = value;
    });
    return obj;
  }

  // ─── Validate-on-blur for every novalidate form ──────────────────────────
  function initBlurValidation() {
    document.addEventListener(
      'blur',
      function (e) {
        var el = e.target;
        if (!el || !el.form || !el.form.hasAttribute('novalidate') || el.form.getAttribute('role') === 'search') return;
        if (el.form.hasAttribute('data-auto-submit') || el.form.hasAttribute('data-list-filters')) return;
        if (!/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
        // Skip pristine empty optional fields so tabbing through a form stays quiet.
        if (!el.value && !el.required) return;
        el.setAttribute('data-touched', '');
        validateField(el);
        // Re-check a dependent confirmation field when its source changes.
        if (el.name) {
          var dependent = el.form.querySelector('[data-match="' + el.name + '"]');
          if (dependent && dependent.value) validateField(dependent);
        }
      },
      true,
    );
    // After the first blur, keep feedback live while the user fixes the value.
    document.addEventListener('input', function (e) {
      var el = e.target;
      if (el && el.form && el.hasAttribute('data-touched')) validateField(el);
    });
    document.addEventListener('change', function (e) {
      var el = e.target;
      if (el && el.form && el.type === 'radio' && el.form.hasAttribute('novalidate')) validateField(el);
    });
  }

  // ─── Generic AJAX forms ([data-ajax-form]) ───────────────────────────────
  function initAjaxForms() {
    document.querySelectorAll('form[data-ajax-form]').forEach(function (form) {
      form.addEventListener('submit', function (event) {
        event.preventDefault();
        if (form.getAttribute('aria-busy') === 'true') return;

        clearErrors(form);
        if (!validateForm(form)) {
          toast(t('ui.fixErrors', null, t('val.required')), 'error');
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
              toastNextPage(message, 'success');
              window.location.assign(safePath(redirect, role === 'ADMIN' ? '/admin' : '/dashboard'));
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

  // ─── Plain (non-AJAX) forms with [data-validate]: check before navigating ─
  function initValidatedForms() {
    document.querySelectorAll('form[data-validate]').forEach(function (form) {
      form.addEventListener('submit', function (event) {
        if (!validateForm(form)) {
          event.preventDefault();
          toast(t('ui.fixErrors'), 'error');
          return;
        }
        setLoading(form.querySelector('[type="submit"]'), true);
      });
    });
    // Restore buttons when the page is shown again from the back/forward cache.
    window.addEventListener('pageshow', function (e) {
      if (!e.persisted) return;
      document.querySelectorAll('form[data-validate] [aria-busy="true"]').forEach(function (b) {
        setLoading(b, false);
      });
    });
  }

  // ─── Theme (sun ↔ moon, smooth colour transition, persisted) ─────────────
  function initTheme() {
    var buttons = document.querySelectorAll('[data-theme-toggle]');
    var transitionTimer = null;
    function sync() {
      var dark = docEl.classList.contains('dark');
      buttons.forEach(function (b) {
        b.setAttribute('aria-pressed', dark ? 'true' : 'false');
      });
      var meta = document.querySelectorAll('meta[name="theme-color"]');
      meta.forEach(function (m) {
        m.setAttribute('content', dark ? '#0b1120' : '#ffffff');
      });
    }
    buttons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!reduceMotion) {
          docEl.classList.add('theme-transition');
          clearTimeout(transitionTimer);
          transitionTimer = setTimeout(function () {
            docEl.classList.remove('theme-transition');
          }, 320);
        }
        var dark = docEl.classList.toggle('dark');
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

  // ─── Navbar: shrink + shadow after 50px of scroll ────────────────────────
  function initNavbar() {
    var bars = document.querySelectorAll('[data-navbar]');
    if (!bars.length) return;
    var ticking = false;
    function update() {
      ticking = false;
      var scrolled = window.scrollY > 50;
      bars.forEach(function (bar) {
        bar.classList.toggle('is-scrolled', scrolled);
      });
    }
    window.addEventListener(
      'scroll',
      function () {
        if (!ticking) {
          ticking = true;
          requestAnimationFrame(update);
        }
      },
      { passive: true },
    );
    update();
  }

  // ─── Drawers (mobile nav + dashboard sidebar) ────────────────────────────
  function initDrawers() {
    var state = {};

    function isDesktopStatic(panel) {
      return panel.hasAttribute('data-drawer-desktop-static') && window.matchMedia('(min-width: 1024px)').matches;
    }

    function setOpen(id, open, opts) {
      var panel = document.getElementById(id);
      if (!panel) return;
      var overlay = document.querySelector('[data-drawer-overlay="' + id + '"]');
      var openers = document.querySelectorAll('[data-drawer-open="' + id + '"]');
      var current = state[id] || {};
      if (open === Boolean(current.open)) return;
      if (open && isDesktopStatic(panel)) return;

      if (open) {
        current = { open: true, returnFocus: document.activeElement };
        panel.setAttribute('data-open', '');
        if (overlay) overlay.setAttribute('data-open', '');
        if (panel.getAttribute('role') === 'dialog' || panel.hasAttribute('data-drawer-desktop-static')) panel.setAttribute('aria-modal', 'true');
        current.release = trapFocus(panel);
        lockScroll(true);
        setTimeout(function () {
          var target = panel.querySelector('[data-drawer-close]') || focusables(panel)[0];
          if (target) target.focus();
        }, 60);
      } else {
        panel.removeAttribute('data-open');
        if (overlay) overlay.removeAttribute('data-open');
        if (panel.hasAttribute('data-drawer-desktop-static')) panel.removeAttribute('aria-modal');
        if (current.release) current.release();
        lockScroll(false);
        if (!(opts && opts.silent) && current.returnFocus && typeof current.returnFocus.focus === 'function') current.returnFocus.focus();
        current = { open: false };
      }
      state[id] = current;
      openers.forEach(function (b) {
        b.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    }

    document.addEventListener('click', function (e) {
      var opener = e.target.closest('[data-drawer-open]');
      if (opener) {
        var id = opener.getAttribute('data-drawer-open');
        setOpen(id, !(state[id] && state[id].open));
        return;
      }
      var overlay = e.target.closest('[data-drawer-overlay]');
      if (overlay) {
        setOpen(overlay.getAttribute('data-drawer-overlay'), false);
        return;
      }
      var closer = e.target.closest('[data-drawer-close]');
      if (closer) {
        var panel = closer.closest('[data-drawer-panel]');
        if (panel) setOpen(panel.id, false);
        return;
      }
      // Following a link inside an open drawer closes it (keeps back/forward clean).
      var link = e.target.closest('[data-drawer-panel] a[href]');
      if (link) {
        var p = link.closest('[data-drawer-panel]');
        if (p && state[p.id] && state[p.id].open) setOpen(p.id, false, { silent: true });
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      Object.keys(state).forEach(function (id) {
        if (state[id].open) setOpen(id, false);
      });
    });

    // Reset when resizing up past the breakpoint where the drawer is not used.
    window.addEventListener('resize', function () {
      Object.keys(state).forEach(function (id) {
        if (!state[id].open) return;
        var panel = document.getElementById(id);
        if (!panel) return;
        if (isDesktopStatic(panel) || window.getComputedStyle(panel).display === 'none') setOpen(id, false, { silent: true });
      });
    });
  }

  // ─── Dropdowns ([data-dropdown]) ─────────────────────────────────────────
  var dropdowns = [];
  function closeAllDropdowns(except) {
    dropdowns.forEach(function (d) {
      if (d !== except) d.close(false);
    });
  }

  function initDropdowns() {
    document.querySelectorAll('[data-dropdown]').forEach(function (root) {
      var button = root.querySelector('[data-dropdown-button]');
      var menu = root.querySelector('[data-dropdown-menu]');
      if (!button || !menu) return;
      function items() {
        return Array.prototype.slice.call(menu.querySelectorAll('a[href], button:not([disabled])'));
      }
      var api_ = {
        open: function () {
          closeAllDropdowns(api_);
          menu.classList.remove('hidden');
          button.setAttribute('aria-expanded', 'true');
          root.dispatchEvent(new CustomEvent('cpr:dropdown-open'));
        },
        close: function (focusButton) {
          if (menu.classList.contains('hidden')) return;
          menu.classList.add('hidden');
          button.setAttribute('aria-expanded', 'false');
          if (focusButton) button.focus();
        },
        isOpen: function () {
          return !menu.classList.contains('hidden');
        },
      };
      dropdowns.push(api_);
      button.setAttribute('aria-haspopup', 'true');
      button.setAttribute('aria-expanded', 'false');
      button.addEventListener('click', function (e) {
        e.stopPropagation();
        if (api_.isOpen()) api_.close(false);
        else api_.open();
      });
      button.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          api_.open();
          var list = items();
          if (list[0]) list[0].focus();
        }
      });
      menu.addEventListener('keydown', function (e) {
        var list = items();
        var idx = list.indexOf(document.activeElement);
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          (list[idx + 1] || list[0]).focus();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          (list[idx - 1] || list[list.length - 1]).focus();
        } else if (e.key === 'Escape') {
          e.stopPropagation();
          api_.close(true);
        } else if (e.key === 'Tab') {
          api_.close(false);
        }
      });
      document.addEventListener('click', function (e) {
        if (!root.contains(e.target)) api_.close(false);
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && api_.isOpen()) api_.close(true);
      });
    });
  }

  // ─── Notifications bell (dashboard top bar) ──────────────────────────────
  function initNotifications() {
    var root = document.querySelector('[data-notifications]');
    if (!root) return;
    var list = root.querySelector('[data-notif-list]');
    var dot = root.querySelector('[data-notif-dot]');
    var summary = root.querySelector('[data-notif-summary]');
    var kind = root.getAttribute('data-kind');
    var base = root.getAttribute('data-detail-base') || '/complaint/';
    var SEEN_KEY = 'cpr:notif-seen:' + kind;
    var meta = readJson('ui-meta');
    var STATUS_ICON = { PENDING: 'clock', IN_PROGRESS: 'wrench', RESOLVED: 'circle-check', REJECTED: 'circle-x' };
    var STATUS_TONE = {
      PENDING: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
      IN_PROGRESS: 'bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300',
      RESOLVED: 'bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-300',
      REJECTED: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300',
    };
    if (meta.statusStyles) {
      Object.keys(meta.statusStyles).forEach(function (k) {
        if (meta.statusStyles[k].icon) STATUS_ICON[k] = meta.statusStyles[k].icon;
      });
    }
    var seen = 0;
    try {
      seen = Number(localStorage.getItem(SEEN_KEY)) || 0;
    } catch (e) {
      seen = 0;
    }

    function render(items, total) {
      list.removeAttribute('aria-busy');
      if (!items.length) {
        list.innerHTML =
          '<li class="flex flex-col items-center gap-2 px-4 py-8 text-center text-sm text-muted">' +
          '<span class="chip-icon h-10 w-10 bg-soft text-muted">' + icon('inbox', 'h-5 w-5') + '</span>' + escapeHtml(t('notif.empty')) + '</li>';
        if (summary) summary.textContent = '';
        return;
      }
      if (summary) summary.textContent = kind === 'admin' ? t('notif.pending', { count: total }) : '';
      list.innerHTML = items
        .map(function (c) {
          var stamp = new Date(c.updated_at || c.created_at).getTime();
          var fresh = stamp > seen;
          var line = kind === 'admin' ? timeAgo(c.created_at) : t('notif.updated', { status: t('status.' + c.status) }) + ' · ' + timeAgo(c.updated_at || c.created_at);
          return (
            '<li><a href="' + escapeHtml(base + c.id) + '" class="flex gap-3 px-4 py-3 transition-colors hover:bg-soft" role="menuitem">' +
            '<span class="chip-icon h-9 w-9 ' + (STATUS_TONE[c.status] || STATUS_TONE.PENDING) + '">' + icon(STATUS_ICON[c.status] || 'clock', 'h-4 w-4') + '</span>' +
            '<span class="min-w-0 flex-1"><span class="flex items-center gap-2"><span class="truncate text-sm font-medium">' + escapeHtml(c.title) + '</span>' +
            (fresh ? '<span class="shrink-0 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold uppercase leading-none text-white">' + escapeHtml(t('notif.new')) + '</span>' : '') +
            '</span><span class="block truncate text-xs text-muted">' + escapeHtml(line) + '</span></span></a></li>'
          );
        })
        .join('');
    }

    function load() {
      api(root.getAttribute('data-endpoint'))
        .then(function (res) {
          var data = (res && res.data) || {};
          var items = data.items || [];
          var total = (data.pagination && data.pagination.total) || items.length;
          render(items, total);
          var hasFresh = items.some(function (c) {
            return new Date(c.updated_at || c.created_at).getTime() > seen;
          });
          if (dot) dot.hidden = !(kind === 'admin' ? total > 0 && hasFresh : hasFresh);
        })
        .catch(function () {
          list.removeAttribute('aria-busy');
          list.innerHTML = '<li class="px-4 py-6 text-center text-sm text-muted">' + escapeHtml(t('js.networkError')) + '</li>';
        });
    }

    root.addEventListener('cpr:dropdown-open', function () {
      try {
        localStorage.setItem(SEEN_KEY, String(Date.now()));
      } catch (e) {
        /* ignore */
      }
      if (dot) dot.hidden = true;
    });
    load();
  }

  // ─── Scroll reveal (fade + slide-up, staggered 50ms) ─────────────────────
  var revealObserver = null;
  function revealNow(el) {
    el.classList.add('is-visible');
  }
  function reveal(scope) {
    var root = scope || document;
    var els = Array.prototype.slice.call(root.querySelectorAll('[data-reveal]:not(.is-visible)'));
    if (root !== document && root.hasAttribute && root.hasAttribute('data-reveal') && !root.classList.contains('is-visible')) els.unshift(root);
    if (!els.length) return;
    // Siblings inside a [data-stagger] container get an index-based 50ms delay.
    els.forEach(function (el) {
      var group = el.parentElement && el.parentElement.closest('[data-stagger]');
      if (group && !el.style.getPropertyValue('--reveal-delay')) {
        var siblings = Array.prototype.filter.call(group.querySelectorAll('[data-reveal]'), function (s) {
          return s.parentElement.closest('[data-stagger]') === group;
        });
        el.style.setProperty('--reveal-delay', Math.min(siblings.indexOf(el), 10) * 50 + 'ms');
      }
    });
    if (reduceMotion || !('IntersectionObserver' in window)) {
      els.forEach(revealNow);
      return;
    }
    if (!revealObserver) {
      revealObserver = new IntersectionObserver(
        function (entries) {
          // Reveal what is on screen, plus anything already scrolled past (fast jumps / anchor links).
          var batch = entries
            .filter(function (e) { return e.isIntersecting || e.boundingClientRect.bottom < 0; })
            .map(function (e) { return e.target; });
          batch.forEach(function (el, i) {
            // Elements entering together (outside stagger groups) cascade by 50ms too.
            if (!el.style.getPropertyValue('--reveal-delay')) el.style.setProperty('--reveal-delay', Math.min(i, 8) * 50 + 'ms');
            revealObserver.unobserve(el);
            revealNow(el);
          });
        },
        { threshold: 0.08, rootMargin: '0px 0px -40px 0px' },
      );
    }
    els.forEach(function (el) {
      revealObserver.observe(el);
    });
  }

  // ─── Ripple on buttons ───────────────────────────────────────────────────
  function initRipple() {
    if (reduceMotion) return;
    document.addEventListener('pointerdown', function (e) {
      var btn = e.target.closest('.btn');
      if (!btn || btn.disabled || btn.getAttribute('aria-disabled') === 'true' || e.button !== 0) return;
      var rect = btn.getBoundingClientRect();
      var size = Math.max(rect.width, rect.height);
      var dot = document.createElement('span');
      dot.className = 'ripple';
      dot.style.width = dot.style.height = size + 'px';
      dot.style.left = e.clientX - rect.left - size / 2 + 'px';
      dot.style.top = e.clientY - rect.top - size / 2 + 'px';
      btn.appendChild(dot);
      setTimeout(function () {
        if (dot.parentNode) dot.parentNode.removeChild(dot);
      }, 550);
    });
  }

  // ─── Flash messages ──────────────────────────────────────────────────────
  function initFlash() {
    document.querySelectorAll('[data-flash]').forEach(function (el) {
      var closeBtn = el.querySelector('[data-flash-close]');
      function remove() {
        el.style.transition = 'opacity .2s ease, transform .2s ease';
        el.style.opacity = '0';
        el.style.transform = 'translateY(-4px)';
        setTimeout(function () {
          var container = el.parentNode;
          if (container) container.removeChild(el);
          if (container && container.hasAttribute('data-flash-container') && !container.children.length && container.parentNode) {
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
  function initCounters(scope) {
    var els = (scope || document).querySelectorAll('[data-count-to]:not([data-counted])');
    if (!els.length) return;
    function run(el) {
      el.setAttribute('data-counted', '');
      var target = Number(el.getAttribute('data-count-to')) || 0;
      var suffix = el.getAttribute('data-count-suffix') || '';
      if (reduceMotion || target === 0) {
        el.textContent = fmtNum(target) + suffix;
        return;
      }
      var start = null;
      var duration = Math.min(1600, 700 + target * 4);
      function frame(ts) {
        if (start === null) start = ts;
        var p = Math.min(1, (ts - start) / duration);
        var eased = 1 - Math.pow(1 - p, 3);
        el.textContent = fmtNum(Math.round(target * eased)) + suffix;
        if (p < 1) requestAnimationFrame(frame);
      }
      el.textContent = fmtNum(0) + suffix;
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

  // ─── Timeline: grow the progress line once visible ───────────────────────
  function layoutTimeline(tl) {
    var dots = tl.querySelectorAll('.timeline-dot');
    var bar = tl.querySelector('.timeline-progress');
    if (!bar || dots.length < 2) {
      if (bar) bar.style.setProperty('--tl-h', '0px');
      return;
    }
    var first = dots[0].getBoundingClientRect();
    var last = dots[dots.length - 1].getBoundingClientRect();
    bar.style.setProperty('--tl-h', Math.max(0, last.top + last.height / 2 - (first.top + first.height / 2)) + 'px');
  }
  function initTimelines(scope) {
    var list = (scope || document).querySelectorAll('[data-timeline]');
    if (!list.length) return;
    list.forEach(layoutTimeline);
    if (reduceMotion || !('IntersectionObserver' in window)) {
      list.forEach(function (tl) { tl.classList.add('is-visible'); });
    } else {
      var io = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              io.unobserve(entry.target);
              layoutTimeline(entry.target);
              entry.target.classList.add('is-visible');
            }
          });
        },
        { threshold: 0.2 },
      );
      list.forEach(function (tl) { io.observe(tl); });
    }
    var resizeTimer = null;
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        document.querySelectorAll('[data-timeline]').forEach(layoutTimeline);
      }, 150);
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
          Object.keys(localStorage).forEach(function (k) {
            if (k.indexOf('cpr:notif-seen') === 0) localStorage.removeItem(k);
          });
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
      btn.addEventListener('click', function () {
        var show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        btn.setAttribute('aria-pressed', show ? 'true' : 'false');
        var label = btn.getAttribute(show ? 'data-label-hide' : 'data-label-show');
        if (label) btn.setAttribute('aria-label', label);
        input.focus();
        // Keep the caret at the end after the type switch.
        try {
          var len = input.value.length;
          input.setSelectionRange(len, len);
        } catch (e) {
          /* some input types do not support selection */
        }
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
        [email, password].forEach(function (el) {
          if (el) validateField(el);
        });
        toast(t('ui.demoFilled', null, btn.textContent.trim()), 'info', 2500);
        var submit = form.querySelector('[data-submit]');
        if (submit) submit.focus();
      });
    });

    document.querySelectorAll('[data-strength]').forEach(function (input) {
      var scope = input.form || document;
      var bars = scope.querySelectorAll('[data-strength-bar]');
      if (!bars.length) return;
      var colours = ['bg-red-500', 'bg-amber-500', 'bg-blue-500', 'bg-green-500'];
      var neutral = ['bg-slate-200', 'dark:bg-slate-800'];
      var label = scope.querySelector('[data-strength-label]');
      var names = ['', 'ui.strength.weak', 'ui.strength.fair', 'ui.strength.good', 'ui.strength.strong'];
      input.addEventListener('input', function () {
        var v = input.value;
        var score = 0;
        if (v.length >= 8) score++;
        if (/[a-z]/.test(v) && /[A-Z]/.test(v)) score++;
        if (/\d/.test(v)) score++;
        if (/[^A-Za-z0-9]/.test(v) || v.length >= 12) score++;
        if (!v) score = 0;
        bars.forEach(function (bar, i) {
          colours.forEach(function (c) { bar.classList.remove(c); });
          neutral.forEach(function (c) { bar.classList.toggle(c, i >= score); });
          if (i < score) bar.classList.add(colours[score - 1]);
        });
        if (label) label.textContent = score ? t(names[score], null, '') : '';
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
      var wrap = document.querySelector('[data-avatar-preview-wrap]');
      var errorSlot = document.querySelector('[data-error-for="avatar"]');
      if (errorSlot) {
        errorSlot.textContent = '';
        errorSlot.classList.add('hidden');
      }
      if (!file) return;
      if (['image/jpeg', 'image/png', 'image/webp'].indexOf(file.type) === -1 || file.size > 2 * 1024 * 1024) {
        var msg = t('js.avatarInvalid', null, 'Choose a JPG, PNG or WEBP image up to 2MB');
        if (errorSlot) {
          errorSlot.textContent = msg;
          errorSlot.classList.remove('hidden');
        }
        toast(msg, 'error');
        input.value = '';
        return;
      }
      if (preview) {
        if (preview.src && preview.src.indexOf('blob:') === 0) URL.revokeObjectURL(preview.src);
        preview.src = URL.createObjectURL(file);
        preview.classList.remove('hidden');
      }
      if (initial) initial.classList.add('hidden');
      if (wrap && !reduceMotion) {
        wrap.classList.remove('animate-scale-in');
        void wrap.offsetWidth;
        wrap.classList.add('animate-scale-in');
      }
      var remove = input.form && input.form.querySelector('[name="removeAvatar"]');
      if (remove) remove.checked = false;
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
      var btn = e.target.closest('[data-copy]');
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

  // ─── Click-to-toast links (e.g. CSV export) ──────────────────────────────
  function initClickToasts() {
    document.addEventListener('click', function (e) {
      var el = e.target.closest('[data-toast-on-click]');
      if (el) toast(el.getAttribute('data-toast-on-click'), 'info');
    });
  }

  // ─── Admin status control: rejection reason only when switching to REJECTED ──
  function initStatusSelects() {
    var forms = [];
    document.querySelectorAll('[data-status-select]').forEach(function (el) {
      if (el.form && forms.indexOf(el.form) === -1) forms.push(el.form);
    });
    forms.forEach(function (form) {
      var field = form.querySelector('[data-rejection-field]');
      if (!field) return;
      function current() {
        var checked = form.querySelector('[data-status-select]:checked');
        if (checked) return checked.value;
        var select = form.querySelector('select[data-status-select]');
        return select ? select.value : '';
      }
      var initial = current();
      function sync() {
        var show = current() === 'REJECTED' && initial !== 'REJECTED';
        var wasHidden = field.classList.contains('hidden');
        field.classList.toggle('hidden', !show);
        if (show && wasHidden && !reduceMotion) field.classList.add('animate-slide-up');
        var ta = field.querySelector('textarea');
        if (ta) ta.required = show;
      }
      form.addEventListener('change', function (e) {
        if (e.target.hasAttribute('data-status-select')) sync();
      });
      sync();
    });
  }

  // ─── PJAX: fetch-based pagination / filters for server-rendered regions ──
  var pjaxController = null;

  function scrollToRegion(region) {
    var nav = document.querySelector('[data-navbar]');
    var offset = (nav ? nav.getBoundingClientRect().height : 64) + 16;
    var top = region.getBoundingClientRect().top + window.scrollY - offset;
    if (window.scrollY > top) window.scrollTo({ top: Math.max(0, top), behavior: reduceMotion ? 'auto' : 'smooth' });
  }

  /** Fetch `url`, swap the matching [data-pjax-region] (by id) and update history. */
  function pjax(url, region, opts) {
    opts = opts || {};
    region = region || document.querySelector('[data-pjax-region]');
    if (!region || !region.id) {
      window.location.assign(url);
      return Promise.resolve();
    }
    if (pjaxController) pjaxController.abort();
    pjaxController = typeof AbortController !== 'undefined' ? new AbortController() : null;
    region.classList.add('is-refreshing');
    region.setAttribute('aria-busy', 'true');
    if (opts.scroll !== false) scrollToRegion(region);
    return fetch(url, { credentials: 'same-origin', headers: { Accept: 'text/html', 'X-Requested-With': 'pjax' }, signal: pjaxController ? pjaxController.signal : undefined })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.text();
      })
      .then(function (html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var fresh = doc.getElementById(region.id);
        if (!fresh) throw new Error('region missing');
        region.innerHTML = fresh.innerHTML;
        region.classList.remove('is-refreshing');
        region.removeAttribute('aria-busy');
        if (opts.push !== false) history.pushState({ pjax: region.id }, '', url);
        reveal(region);
        initCounters(region);
        initTimelines(region);
        document.dispatchEvent(new CustomEvent('cpr:pjax', { detail: { region: region, url: url } }));
      })
      .catch(function (err) {
        if (err && err.name === 'AbortError') return;
        region.classList.remove('is-refreshing');
        region.removeAttribute('aria-busy');
        window.location.assign(url);
      });
  }

  function initPjax() {
    if (!document.querySelector('[data-pjax-region]') || !window.fetch || !window.DOMParser) return;
    if (!history.state) history.replaceState({ pjax: true }, '', window.location.href);

    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var link = e.target.closest('[data-pjax-region] [data-pagination] a[href], [data-pjax-region] a[data-pjax], [data-pjax-region] th a[href]');
      if (!link || link.target === '_blank') return;
      var href = link.getAttribute('href');
      if (!href || href.charAt(0) === '#') return;
      var region = link.closest('[data-pjax-region]');
      // Sort headers live outside some regions' cards but inside the region — same page only.
      var target = new URL(link.href, window.location.href);
      if (target.origin !== window.location.origin || target.pathname !== window.location.pathname) return;
      e.preventDefault();
      pjax(target.pathname + target.search, region);
    });

    // GET filter forms that drive a region: auto-submit on change, debounced search.
    document.querySelectorAll('form[data-auto-submit]').forEach(function (form) {
      var region = document.querySelector('[data-pjax-region]');
      var debounce = null;
      function go() {
        var params = new URLSearchParams();
        new FormData(form).forEach(function (value, key) {
          if (value !== '' && value != null) params.append(key, value);
        });
        params.delete('page');
        var action = form.getAttribute('action') || window.location.pathname;
        var qs = params.toString();
        pjax(action + (qs ? '?' + qs : ''), region, { scroll: false });
      }
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        clearTimeout(debounce);
        go();
      });
      form.addEventListener('change', function (e) {
        if (e.target.matches('select, input[type="date"]')) go();
      });
      form.addEventListener('input', function (e) {
        if (e.target.type !== 'search') return;
        clearTimeout(debounce);
        debounce = setTimeout(go, 400);
      });
    });

    window.addEventListener('popstate', function () {
      var region = document.querySelector('[data-pjax-region]');
      if (region) pjax(window.location.pathname + window.location.search, region, { push: false, scroll: false });
    });
  }

  // ─── Leaflet helpers (shared by the report, detail and public maps) ─────
  /**
   * Custom animated marker: teardrop pin in `color`, optional pulse ring
   * (`live`) and drop-with-bounce entrance (`drop`). Requires Leaflet.
   */
  function markerIcon(color, opts) {
    opts = opts || {};
    var cls = 'cpr-marker' + (opts.live && !reduceMotion ? ' is-live' : '') + (opts.drop && !reduceMotion ? ' is-new' : '');
    return L.divIcon({
      className: cls,
      html: '<div class="pin-wrap" style="--pin:' + escapeHtml(color || '#2563eb') + '"><span class="pulse"></span><span class="shadow-dot"></span><span class="pin"></span></div>',
      iconSize: [32, 40],
      iconAnchor: [16, 38],
      popupAnchor: [0, -36],
    });
  }

  /** Standard OSM tile layer + attribution. */
  function addTiles(map) {
    return L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
  }

  // ─── Boot ────────────────────────────────────────────────────────────────
  window.CPR = {
    lang: lang,
    locale: locale,
    reduceMotion: reduceMotion,
    t: t,
    fmtNum: fmtNum,
    fmtDate: fmtDate,
    timeAgo: timeAgo,
    escape: escapeHtml,
    icon: icon,
    toast: toast,
    toastNextPage: toastNextPage,
    confirm: confirmDialog,
    api: api,
    upload: upload,
    ApiError: ApiError,
    csrfToken: csrfToken,
    clearErrors: clearErrors,
    showErrors: showErrors,
    validateField: validateField,
    validateForm: validateForm,
    setLoading: setLoading,
    safePath: safePath,
    copyText: copyText,
    reveal: reveal,
    pjax: pjax,
    trapFocus: trapFocus,
    lockScroll: lockScroll,
    readJson: readJson,
    timeline: initTimelines,
    markerIcon: markerIcon,
    addTiles: addTiles,
  };

  function boot() {
    initTheme();
    initNavbar();
    initDrawers();
    initDropdowns();
    initNotifications();
    initFlash();
    initRipple();
    reveal();
    initCounters();
    initTimelines();
    initLogout();
    initBlurValidation();
    initAjaxForms();
    initValidatedForms();
    initPasswordTools();
    initAvatarPreview();
    initCopy();
    initClickToasts();
    initStatusSelects();
    initPjax();
    flushQueuedToast();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
