/**
 * Report / edit complaint form (/complaints/new, /complaints/:id/edit).
 *  • Drag-and-drop photo with preview and client-side type/size checks
 *  • Browser geolocation, click/drag map pin, place search (Nominatim via our proxy)
 *  • Reverse geocoding fills the address field automatically
 *  • Multipart submit with the CSRF header, inline validation errors
 */
(function () {
  'use strict';

  var form = document.getElementById('report-form');
  if (!form || !window.CPR) return;

  var CPR = window.CPR;
  var MAX_BYTES = 5 * 1024 * 1024;
  var ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];
  var DHAKA = [23.8103, 90.4125];
  var editing = form.getAttribute('data-editing') === '1';

  var latInput = form.querySelector('[name="latitude"]');
  var lngInput = form.querySelector('[name="longitude"]');
  var addressInput = document.getElementById('address');
  var coordsEl = form.querySelector('[data-coords]');
  var submitBtn = form.querySelector('[data-submit]');

  function fieldError(name, message) {
    var slot = form.querySelector('[data-error-for="' + name + '"]');
    if (!slot) return;
    slot.textContent = message || '';
    slot.classList.toggle('hidden', !message);
  }

  // ─── Character counter ───────────────────────────────────────────────────
  form.querySelectorAll('[data-char-count]').forEach(function (counter) {
    var field = form.querySelector('[name="' + counter.getAttribute('data-char-count') + '"]');
    if (!field) return;
    var max = Number(field.getAttribute('maxlength')) || 3000;
    function update() {
      counter.textContent = CPR.fmtNum(field.value.length) + ' / ' + CPR.fmtNum(max);
      counter.classList.toggle('text-danger-600', field.value.length > max * 0.95);
    }
    field.addEventListener('input', update);
    update();
  });

  // ─── Photo drop zone ─────────────────────────────────────────────────────
  var dropzone = form.querySelector('[data-dropzone]');
  var fileInput = document.getElementById('image');
  var emptyState = form.querySelector('[data-dropzone-empty]');
  var previewWrap = form.querySelector('[data-dropzone-preview]');
  var previewImg = form.querySelector('[data-preview-img]');
  var previewMeta = form.querySelector('[data-preview-meta]');
  var removeBtn = form.querySelector('[data-remove-photo]');
  var currentPhoto = form.querySelector('[data-current-photo]');
  var selectedFile = null;

  function formatBytes(bytes) {
    if (bytes < 1024 * 1024) return CPR.fmtNum(Math.round(bytes / 1024)) + ' KB';
    return (bytes / 1024 / 1024).toFixed(1) + ' MB';
  }

  function clearPhoto() {
    selectedFile = null;
    if (fileInput) fileInput.value = '';
    if (previewImg && previewImg.src.indexOf('blob:') === 0) URL.revokeObjectURL(previewImg.src);
    if (previewImg) previewImg.removeAttribute('src');
    if (previewWrap) previewWrap.classList.add('hidden');
    if (emptyState) emptyState.classList.remove('hidden');
    if (removeBtn) removeBtn.classList.add('hidden');
    if (currentPhoto) currentPhoto.classList.remove('opacity-40');
  }

  function acceptFile(file) {
    fieldError('image', '');
    if (!file) return;
    if (ALLOWED.indexOf(file.type) === -1) {
      fieldError('image', CPR.t('js.fileType'));
      clearPhoto();
      return;
    }
    if (file.size > MAX_BYTES) {
      fieldError('image', CPR.t('js.fileTooLarge'));
      clearPhoto();
      return;
    }
    selectedFile = file;
    if (previewImg) {
      if (previewImg.src.indexOf('blob:') === 0) URL.revokeObjectURL(previewImg.src);
      previewImg.src = URL.createObjectURL(file);
      previewImg.alt = file.name;
    }
    if (previewMeta) previewMeta.textContent = file.name + ' · ' + formatBytes(file.size);
    if (previewWrap) previewWrap.classList.remove('hidden');
    if (emptyState) emptyState.classList.add('hidden');
    if (removeBtn) removeBtn.classList.remove('hidden');
    // A new photo replaces the current one when editing.
    if (currentPhoto) currentPhoto.classList.add('opacity-40');
  }

  if (fileInput) {
    fileInput.addEventListener('change', function () {
      acceptFile(fileInput.files && fileInput.files[0]);
    });
  }
  if (dropzone) {
    ['dragenter', 'dragover'].forEach(function (type) {
      dropzone.addEventListener(type, function (e) {
        e.preventDefault();
        dropzone.classList.add('is-dragover');
      });
    });
    ['dragleave', 'dragend', 'drop'].forEach(function (type) {
      dropzone.addEventListener(type, function (e) {
        e.preventDefault();
        dropzone.classList.remove('is-dragover');
      });
    });
    dropzone.addEventListener('drop', function (e) {
      var file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!file) return;
      // Mirror the dropped file into the input when the browser allows it.
      try {
        var dt = new DataTransfer();
        dt.items.add(file);
        fileInput.files = dt.files;
      } catch (err) {
        /* older browsers: we still keep `selectedFile` */
      }
      acceptFile(file);
    });
    // Keyboard users: Enter / Space on the focused input opens the picker natively.
  }
  if (removeBtn) removeBtn.addEventListener('click', clearPhoto);

  // ─── Map & location ──────────────────────────────────────────────────────
  var mapEl = document.getElementById('report-map');
  var map = null;
  var marker = null;
  var addressTouched = editing && addressInput && addressInput.value.trim() !== '';
  var reverseController = null;

  if (addressInput) {
    addressInput.addEventListener('input', function () {
      addressTouched = addressInput.value.trim() !== '';
    });
  }

  function reverseGeocode(lat, lng) {
    if (!addressInput || addressTouched) return;
    if (reverseController) reverseController.abort();
    reverseController = typeof AbortController !== 'undefined' ? new AbortController() : null;
    addressInput.setAttribute('aria-busy', 'true');
    CPR.api('/api/geocode/reverse?lat=' + lat.toFixed(6) + '&lng=' + lng.toFixed(6), {
      signal: reverseController ? reverseController.signal : undefined,
    })
      .then(function (res) {
        if (!addressTouched && res.data && res.data.address) addressInput.value = res.data.address;
      })
      .catch(function () {
        /* address stays editable by hand */
      })
      .then(function () {
        addressInput.removeAttribute('aria-busy');
      });
  }

  function setLocation(lat, lng, opts) {
    opts = opts || {};
    lat = Math.round(lat * 1e6) / 1e6;
    lng = Math.round(lng * 1e6) / 1e6;
    latInput.value = String(lat);
    lngInput.value = String(lng);
    if (coordsEl) coordsEl.textContent = lat.toFixed(5) + ', ' + lng.toFixed(5);
    fieldError('latitude', '');
    if (map) {
      if (!marker) {
        marker = L.marker([lat, lng], { draggable: true, autoPan: true, keyboard: true, title: CPR.t('detail.location') }).addTo(map);
        marker.on('dragend', function () {
          var p = marker.getLatLng();
          setLocation(p.lat, p.lng, { geocode: true });
        });
      } else {
        marker.setLatLng([lat, lng]);
      }
      if (opts.fly) map.setView([lat, lng], Math.max(map.getZoom(), 16));
    }
    if (opts.address && addressInput && !addressTouched) addressInput.value = opts.address;
    else if (opts.geocode) reverseGeocode(lat, lng);
  }

  if (mapEl && typeof L !== 'undefined') {
    var startLat = parseFloat(mapEl.getAttribute('data-lat'));
    var startLng = parseFloat(mapEl.getAttribute('data-lng'));
    var hasStart = isFinite(startLat) && isFinite(startLng);
    map = L.map(mapEl, { scrollWheelZoom: true }).setView(hasStart ? [startLat, startLng] : DHAKA, hasStart ? 16 : 12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    if (hasStart) setLocation(startLat, startLng);
    map.on('click', function (e) {
      setLocation(e.latlng.lat, e.latlng.lng, { geocode: true });
    });
    // Leaflet miscalculates its size when the container was laid out late.
    setTimeout(function () {
      map.invalidateSize();
    }, 200);
  }

  // Geolocation button
  var detectBtn = form.querySelector('[data-detect-location]');
  if (detectBtn) {
    var detectLabel = detectBtn.querySelector('[data-detect-label]');
    var idleText = detectBtn.getAttribute('data-label') || (detectLabel && detectLabel.textContent);
    var busyText = detectBtn.getAttribute('data-loading-label') || idleText;
    function busy(on) {
      detectBtn.disabled = on;
      detectBtn.setAttribute('aria-busy', on ? 'true' : 'false');
      if (detectLabel) detectLabel.textContent = on ? busyText : idleText;
    }
    detectBtn.addEventListener('click', function () {
      if (!('geolocation' in navigator)) {
        CPR.toast(CPR.t('js.geoUnsupported'), 'warning');
        return;
      }
      busy(true);
      navigator.geolocation.getCurrentPosition(
        function (pos) {
          busy(false);
          setLocation(pos.coords.latitude, pos.coords.longitude, { fly: true, geocode: true });
          CPR.toast(CPR.t('js.geoFound'), 'success', 2500);
        },
        function (err) {
          busy(false);
          CPR.toast(err && err.code === 1 ? CPR.t('js.geoDenied') : CPR.t('js.geoUnavailable'), 'warning');
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
      );
    });
  }

  // ─── Place search (combobox) ─────────────────────────────────────────────
  var searchInput = document.getElementById('place-search');
  var resultsList = document.getElementById('place-results');
  if (searchInput && resultsList) {
    var searchTimer = null;
    var searchController = null;
    var options = [];
    var active = -1;

    function closeList() {
      resultsList.classList.add('hidden');
      resultsList.innerHTML = '';
      searchInput.setAttribute('aria-expanded', 'false');
      searchInput.removeAttribute('aria-activedescendant');
      options = [];
      active = -1;
    }

    function highlight(index) {
      var items = resultsList.querySelectorAll('[role="option"]');
      items.forEach(function (li, i) {
        var on = i === index;
        li.setAttribute('aria-selected', on ? 'true' : 'false');
        li.classList.toggle('bg-primary-50', on);
        li.classList.toggle('dark:bg-primary-500/10', on);
        if (on) {
          searchInput.setAttribute('aria-activedescendant', li.id);
          li.scrollIntoView({ block: 'nearest' });
        }
      });
      active = index;
    }

    function choose(index) {
      var place = options[index];
      if (!place) return;
      searchInput.value = place.label;
      addressTouched = false;
      setLocation(place.lat, place.lng, { fly: true, address: place.label });
      closeList();
    }

    function render(results) {
      options = results;
      if (!results.length) {
        resultsList.innerHTML = '<li class="px-4 py-2 text-slate-500 dark:text-slate-400">' + CPR.escape(CPR.t('js.noPlace')) + '</li>';
      } else {
        resultsList.innerHTML = results
          .map(function (r, i) {
            return (
              '<li id="place-opt-' + i + '" role="option" aria-selected="false" data-index="' + i + '" class="cursor-pointer px-4 py-2 hover:bg-slate-50 dark:hover:bg-slate-800">' +
              CPR.escape(r.label) +
              '</li>'
            );
          })
          .join('');
      }
      resultsList.classList.remove('hidden');
      searchInput.setAttribute('aria-expanded', 'true');
      active = -1;
    }

    searchInput.addEventListener('input', function () {
      clearTimeout(searchTimer);
      var q = searchInput.value.trim();
      if (q.length < 2) {
        closeList();
        return;
      }
      searchTimer = setTimeout(function () {
        if (searchController) searchController.abort();
        searchController = typeof AbortController !== 'undefined' ? new AbortController() : null;
        CPR.api('/api/geocode/search?q=' + encodeURIComponent(q), { signal: searchController ? searchController.signal : undefined })
          .then(function (res) {
            render((res.data && res.data.results) || []);
          })
          .catch(function (err) {
            if (err && err.name === 'AbortError') return;
            closeList();
            CPR.toast(err.message, 'error');
          });
      }, 400); // Nominatim usage policy: keep the request rate low
    });

    searchInput.addEventListener('keydown', function (e) {
      if (resultsList.classList.contains('hidden') || !options.length) {
        if (e.key === 'Enter') e.preventDefault(); // never submit the whole form from the search box
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        highlight(active + 1 >= options.length ? 0 : active + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        highlight(active - 1 < 0 ? options.length - 1 : active - 1);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        choose(active >= 0 ? active : 0);
      } else if (e.key === 'Escape') {
        closeList();
      }
    });

    resultsList.addEventListener('mousedown', function (e) {
      var li = e.target.closest('[role="option"]');
      if (!li) return;
      e.preventDefault(); // keep focus in the input
      choose(Number(li.getAttribute('data-index')));
    });

    searchInput.addEventListener('blur', function () {
      setTimeout(closeList, 150);
    });
  }

  // ─── Submit ──────────────────────────────────────────────────────────────
  function clientValidate() {
    var errors = {};
    var title = form.querySelector('[name="title"]').value.trim();
    var description = form.querySelector('[name="description"]').value.trim();
    var category = form.querySelector('[name="category"]:checked');
    if (title.length < 5) errors.title = CPR.t('val.minLength', { min: 5 });
    if (!category) errors.category = CPR.t('val.required');
    if (description.length < 15) errors.description = CPR.t('val.minLength', { min: 15 });
    if (!latInput.value || !lngInput.value) errors.latitude = CPR.t('js.locationRequired');
    return errors;
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (form.getAttribute('aria-busy') === 'true') return;
    CPR.clearErrors(form);

    var errors = clientValidate();
    if (Object.keys(errors).length) {
      CPR.showErrors(form, errors);
      if (errors.latitude && !errors.title && !errors.description && !errors.category && mapEl) {
        mapEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }

    var fd = new FormData();
    ['title', 'description', 'address', 'latitude', 'longitude'].forEach(function (name) {
      var field = form.querySelector('[name="' + name + '"]');
      if (field) fd.append(name, field.value.trim());
    });
    fd.append('category', form.querySelector('[name="category"]:checked').value);
    if (selectedFile) fd.append('image', selectedFile, selectedFile.name);

    form.setAttribute('aria-busy', 'true');
    CPR.setLoading(submitBtn, true);

    CPR.api(form.getAttribute('data-endpoint'), { method: form.getAttribute('data-method') || 'POST', body: fd })
      .then(function (res) {
        var complaint = res.data && res.data.complaint;
        var id = complaint && complaint.id;
        if (editing) {
          CPR.toastNextPage(res.message || CPR.t('js.saved'), 'success');
          window.location.assign('/complaint/' + encodeURIComponent(id));
        } else {
          // The detail page shows a success banner with the tracking ID.
          window.location.assign('/complaint/' + encodeURIComponent(id) + '?created=1');
        }
      })
      .catch(function (err) {
        form.removeAttribute('aria-busy');
        CPR.setLoading(submitBtn, false);
        CPR.showErrors(form, err.errors, err.message);
      });
  });
})();
