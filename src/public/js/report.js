/**
 * Report / edit complaint form (/complaints/new, /complaints/:id/edit).
 *  • Anchor step nav (Details → Location → Photo → Submit) with scroll-spy + completion ticks
 *  • Validate on blur and submit (inline errors + toast)
 *  • Drag-and-drop photo: primary highlight on drag-over, instant thumbnail, upload progress, remove (X)
 *  • Live Leaflet map: click to pick (marker drops with a bounce), drag to adjust, GPS, place search
 *  • Reverse geocoding fills the address field automatically
 *  • Live preview card mirrors title / category / photo
 *  • The map card moves below the location fields on mobile and into the sticky column on desktop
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
  var meta = CPR.readJson('report-meta');
  var PIN_COLOR = meta.pendingColor || '#f59e0b';

  var latInput = form.querySelector('[name="latitude"]');
  var lngInput = form.querySelector('[name="longitude"]');
  var addressInput = document.getElementById('address');
  var titleInput = document.getElementById('title');
  var descInput = document.getElementById('description');
  var coordsEl = form.querySelector('[data-coords]');
  var coordsEmpty = form.querySelector('[data-coords-empty]');
  var submitBtn = form.querySelector('[data-submit]');

  function fieldError(name, message) {
    var slot = form.querySelector('[data-error-for="' + name + '"]');
    if (!slot) return;
    slot.textContent = message || '';
    slot.classList.toggle('hidden', !message);
  }

  // ─── Responsive map placement (desktop column ↔ under the location fields) ──
  var mapCard = form.querySelector('[data-map-card]');
  var desktopSlot = form.querySelector('[data-map-slot="desktop"]');
  var mobileSlot = form.querySelector('[data-map-slot="mobile"]');
  var desktopQuery = window.matchMedia('(min-width: 1024px)');
  var map = null;

  function placeMap() {
    if (!mapCard || !desktopSlot || !mobileSlot) return;
    var target = desktopQuery.matches ? desktopSlot : mobileSlot;
    if (mapCard.parentNode !== target) {
      target.appendChild(mapCard);
      if (map) setTimeout(function () { map.invalidateSize(); }, 50);
    }
  }
  placeMap();
  if (desktopQuery.addEventListener) desktopQuery.addEventListener('change', placeMap);
  else if (desktopQuery.addListener) desktopQuery.addListener(placeMap);

  // ─── Character counter ───────────────────────────────────────────────────
  form.querySelectorAll('[data-char-count]').forEach(function (counter) {
    var field = form.querySelector('[name="' + counter.getAttribute('data-char-count') + '"]');
    if (!field) return;
    var max = Number(field.getAttribute('maxlength')) || 3000;
    function update() {
      counter.textContent = CPR.fmtNum(field.value.length) + ' / ' + CPR.fmtNum(max);
      counter.classList.toggle('text-danger', field.value.length > max * 0.95);
    }
    field.addEventListener('input', update);
    update();
  });

  // ─── Live preview card ───────────────────────────────────────────────────
  var liveTitle = form.querySelector('[data-live-title]');
  var liveMeta = form.querySelector('[data-live-meta]');
  var liveIcon = form.querySelector('[data-live-icon]');
  var liveThumb = form.querySelector('[data-live-thumb]');
  var categoryIcons = meta.categoryIcons || {};
  var categoryTones = meta.categoryTones || {};

  function selectedCategory() {
    var c = form.querySelector('[name="category"]:checked');
    return c ? c.value : '';
  }

  function updatePreview() {
    if (liveTitle) liveTitle.textContent = (titleInput && titleInput.value.trim()) || liveTitle.getAttribute('data-empty') || '';
    var cat = selectedCategory();
    var parts = [];
    if (cat) parts.push(CPR.t('category.' + cat));
    if (addressInput && addressInput.value.trim()) parts.push(addressInput.value.trim());
    if (liveMeta) liveMeta.textContent = parts.join(' · ') || '—';
    if (liveIcon && cat) {
      liveIcon.className = 'chip-icon h-12 w-12 ' + (categoryTones[cat] || 'bg-soft text-muted');
      liveIcon.innerHTML = CPR.icon(categoryIcons[cat] || 'map-pin', 'h-5 w-5');
    }
  }

  // ─── Step navigation: scroll-spy + completion state + checklist ──────────
  var stepLinks = Array.prototype.slice.call(form.parentNode.querySelectorAll('[data-step-link]'));
  var steps = Array.prototype.slice.call(form.querySelectorAll('[data-step]'));
  var selectedFile = null;

  function stepDone() {
    return {
      'step-details': Boolean(titleInput && titleInput.value.trim().length >= 5 && selectedCategory() && descInput && descInput.value.trim().length >= 15),
      'step-location': Boolean(latInput.value && lngInput.value),
      'step-photo': Boolean(selectedFile || form.querySelector('[data-current-photo]')),
    };
  }

  function updateProgress() {
    var done = stepDone();
    stepLinks.forEach(function (link) {
      link.classList.toggle('is-done', Boolean(done[link.getAttribute('data-step-link')]));
    });
    var map_ = { details: done['step-details'], location: done['step-location'], photo: done['step-photo'] };
    form.querySelectorAll('[data-check]').forEach(function (row) {
      var ok = Boolean(map_[row.getAttribute('data-check')]);
      var dot = row.querySelector('[data-check-icon]');
      row.classList.toggle('border-green-300', ok);
      row.classList.toggle('dark:border-green-500/40', ok);
      if (dot) {
        dot.classList.toggle('bg-green-500', ok);
        dot.classList.toggle('border-green-500', ok);
        dot.classList.toggle('text-white', ok);
        dot.classList.toggle('text-transparent', !ok);
      }
    });
    updatePreview();
  }

  form.addEventListener('input', updateProgress);
  form.addEventListener('change', updateProgress);

  if (steps.length && 'IntersectionObserver' in window) {
    var visible = {};
    var spy = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          visible[entry.target.id] = entry.isIntersecting ? entry.intersectionRatio : 0;
        });
        var best = null;
        steps.forEach(function (s) {
          if (visible[s.id] > 0 && best === null) best = s.id;
        });
        if (!best) return;
        stepLinks.forEach(function (link) {
          if (link.getAttribute('data-step-link') === best) link.setAttribute('aria-current', 'step');
          else link.removeAttribute('aria-current');
        });
      },
      { rootMargin: '-35% 0px -55% 0px', threshold: [0, 0.01] },
    );
    steps.forEach(function (s) { spy.observe(s); });
  }
  stepLinks.forEach(function (link) {
    link.addEventListener('click', function (e) {
      var target = document.getElementById(link.getAttribute('data-step-link'));
      if (!target) return;
      e.preventDefault();
      target.scrollIntoView({ behavior: CPR.reduceMotion ? 'auto' : 'smooth', block: 'start' });
      var focusable = target.querySelector('input:not([type="hidden"]):not(.sr-only), textarea, button');
      if (focusable) setTimeout(function () { focusable.focus({ preventScroll: true }); }, CPR.reduceMotion ? 0 : 400);
      history.replaceState(null, '', '#' + target.id);
    });
  });

  // ─── Photo drop zone ─────────────────────────────────────────────────────
  var dropzone = form.querySelector('[data-dropzone]');
  var fileInput = document.getElementById('image');
  var dropText = form.querySelector('[data-dropzone-text]');
  var dropTextIdle = dropText ? dropText.textContent : '';
  var previewWrap = form.querySelector('[data-dropzone-preview]');
  var previewImg = form.querySelector('[data-preview-img]');
  var previewName = form.querySelector('[data-preview-name]');
  var previewMeta = form.querySelector('[data-preview-meta]');
  var progress = form.querySelector('[data-upload-progress]');
  var progressBar = form.querySelector('[data-upload-bar]');
  var removeBtn = form.querySelector('[data-remove-photo]');
  var currentPhoto = form.querySelector('[data-current-photo]');

  function formatBytes(bytes) {
    if (bytes < 1024 * 1024) return CPR.fmtNum(Math.round(bytes / 1024)) + ' KB';
    return CPR.fmtNum(Math.round((bytes / 1024 / 1024) * 10) / 10) + ' MB';
  }

  function setProgress(pct, label) {
    if (!progress || !progressBar) return;
    progressBar.style.width = pct + '%';
    progress.setAttribute('aria-valuenow', String(pct));
    if (label && previewMeta) previewMeta.textContent = label;
  }

  function clearPhoto() {
    selectedFile = null;
    if (fileInput) fileInput.value = '';
    if (previewImg && previewImg.src.indexOf('blob:') === 0) URL.revokeObjectURL(previewImg.src);
    if (previewImg) previewImg.removeAttribute('src');
    if (previewWrap) {
      previewWrap.classList.add('hidden');
      previewWrap.classList.remove('flex');
    }
    if (currentPhoto) currentPhoto.classList.remove('opacity-40');
    if (liveThumb) {
      liveThumb.classList.add('hidden');
      liveThumb.removeAttribute('src');
    }
    if (liveIcon) liveIcon.classList.remove('hidden');
    setProgress(0);
    updateProgress();
  }

  function acceptFile(file) {
    fieldError('image', '');
    if (!file) return;
    if (ALLOWED.indexOf(file.type) === -1) {
      fieldError('image', CPR.t('js.fileType'));
      CPR.toast(CPR.t('js.fileType'), 'error');
      clearPhoto();
      return;
    }
    if (file.size > MAX_BYTES) {
      fieldError('image', CPR.t('js.fileTooLarge'));
      CPR.toast(CPR.t('js.fileTooLarge'), 'error');
      clearPhoto();
      return;
    }
    selectedFile = file;
    var url = URL.createObjectURL(file);
    if (previewImg) {
      if (previewImg.src.indexOf('blob:') === 0) URL.revokeObjectURL(previewImg.src);
      previewImg.src = url;
      previewImg.alt = file.name;
    }
    if (previewName) previewName.textContent = file.name;
    if (previewMeta) previewMeta.textContent = formatBytes(file.size) + ' · ' + CPR.t('ui.photoReady');
    if (previewWrap) {
      previewWrap.classList.remove('hidden');
      previewWrap.classList.add('flex');
    }
    if (liveThumb) {
      liveThumb.src = url;
      liveThumb.classList.remove('hidden');
    }
    if (liveIcon) liveIcon.classList.add('hidden');
    setProgress(0);
    // A new photo replaces the current one when editing.
    if (currentPhoto) currentPhoto.classList.add('opacity-40');
    updateProgress();
  }

  if (fileInput) {
    fileInput.addEventListener('change', function () {
      acceptFile(fileInput.files && fileInput.files[0]);
    });
  }
  if (dropzone) {
    var depth = 0;
    function dragState(on) {
      dropzone.classList.toggle('is-dragover', on);
      if (dropText) dropText.textContent = on ? CPR.t('ui.dropHere') : dropTextIdle;
    }
    dropzone.addEventListener('dragenter', function (e) {
      e.preventDefault();
      depth++;
      dragState(true);
    });
    dropzone.addEventListener('dragover', function (e) {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    });
    dropzone.addEventListener('dragleave', function (e) {
      e.preventDefault();
      depth = Math.max(0, depth - 1);
      if (!depth) dragState(false);
    });
    dropzone.addEventListener('drop', function (e) {
      e.preventDefault();
      depth = 0;
      dragState(false);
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
    // Dropping outside the zone must not navigate away from the form.
    ['dragover', 'drop'].forEach(function (type) {
      window.addEventListener(type, function (e) {
        if (!dropzone.contains(e.target)) e.preventDefault();
      });
    });
  }
  if (removeBtn) removeBtn.addEventListener('click', clearPhoto);

  // ─── Map & location ──────────────────────────────────────────────────────
  var mapEl = document.getElementById('report-map');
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
        if (!addressTouched && res.data && res.data.address) {
          addressInput.value = res.data.address;
          updateProgress();
        }
      })
      .catch(function () {
        /* address stays editable by hand */
      })
      .then(function () {
        addressInput.removeAttribute('aria-busy');
      });
  }

  function placeMarker(lat, lng, drop) {
    if (!map) return;
    if (marker) map.removeLayer(marker);
    marker = L.marker([lat, lng], {
      draggable: true,
      autoPan: true,
      keyboard: true,
      title: CPR.t('detail.location'),
      icon: CPR.markerIcon(PIN_COLOR, { live: true, drop: drop }),
    }).addTo(map);
    marker.on('dragend', function () {
      var p = marker.getLatLng();
      setLocation(p.lat, p.lng, { geocode: true, quiet: true });
    });
  }

  function setLocation(lat, lng, opts) {
    opts = opts || {};
    lat = Math.round(lat * 1e6) / 1e6;
    lng = Math.round(lng * 1e6) / 1e6;
    latInput.value = String(lat);
    lngInput.value = String(lng);
    if (coordsEl) coordsEl.textContent = lat.toFixed(5) + ', ' + lng.toFixed(5);
    if (coordsEmpty) coordsEmpty.hidden = true;
    fieldError('latitude', '');
    if (map) {
      if (!marker || opts.drop) placeMarker(lat, lng, opts.drop !== false);
      else marker.setLatLng([lat, lng]);
      if (opts.fly) map.flyTo([lat, lng], Math.max(map.getZoom(), 16), { duration: CPR.reduceMotion ? 0 : 0.6 });
    }
    if (opts.address && addressInput && !addressTouched) addressInput.value = opts.address;
    else if (opts.geocode) reverseGeocode(lat, lng);
    if (opts.announce) CPR.toast(CPR.t('ui.pinDropped'), 'success', 2000);
    updateProgress();
  }

  if (mapEl && typeof L !== 'undefined') {
    var startLat = parseFloat(mapEl.getAttribute('data-lat'));
    var startLng = parseFloat(mapEl.getAttribute('data-lng'));
    var hasStart = isFinite(startLat) && isFinite(startLng);
    map = L.map(mapEl, { scrollWheelZoom: false }).setView(hasStart ? [startLat, startLng] : DHAKA, hasStart ? 16 : 12);
    CPR.addTiles(map);
    // Scroll-zoom only after the user interacts with the map (avoids scroll traps).
    map.once('focus click', function () { map.scrollWheelZoom.enable(); });
    if (hasStart) setLocation(startLat, startLng, { drop: false });
    map.on('click', function (e) {
      setLocation(e.latlng.lat, e.latlng.lng, { geocode: true, drop: true, announce: !marker });
    });
    // Leaflet miscalculates its size when the container was laid out late.
    setTimeout(function () { map.invalidateSize(); }, 200);
  }

  // Geolocation button
  var detectBtn = form.querySelector('[data-detect-location]');
  if (detectBtn) {
    var detectLabel = detectBtn.querySelector('[data-detect-label]');
    var idleText = detectBtn.getAttribute('data-label') || (detectLabel && detectLabel.textContent);
    var busyText = detectBtn.getAttribute('data-loading-label') || idleText;
    var busy = function (on) {
      detectBtn.disabled = on;
      detectBtn.setAttribute('aria-busy', on ? 'true' : 'false');
      if (detectLabel) detectLabel.textContent = on ? busyText : idleText;
    };
    detectBtn.addEventListener('click', function () {
      if (!('geolocation' in navigator)) {
        CPR.toast(CPR.t('js.geoUnsupported'), 'warning');
        return;
      }
      busy(true);
      navigator.geolocation.getCurrentPosition(
        function (pos) {
          busy(false);
          setLocation(pos.coords.latitude, pos.coords.longitude, { fly: true, geocode: true, drop: true });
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

    var closeList = function () {
      resultsList.classList.add('hidden');
      resultsList.innerHTML = '';
      searchInput.setAttribute('aria-expanded', 'false');
      searchInput.removeAttribute('aria-activedescendant');
      options = [];
      active = -1;
    };

    var highlight = function (index) {
      resultsList.querySelectorAll('[role="option"]').forEach(function (li, i) {
        var on = i === index;
        li.setAttribute('aria-selected', on ? 'true' : 'false');
        li.classList.toggle('bg-primary/10', on);
        if (on) {
          searchInput.setAttribute('aria-activedescendant', li.id);
          li.scrollIntoView({ block: 'nearest' });
        }
      });
      active = index;
    };

    var choose = function (index) {
      var place = options[index];
      if (!place) return;
      searchInput.value = place.label;
      addressTouched = false;
      setLocation(place.lat, place.lng, { fly: true, address: place.label, drop: true });
      closeList();
    };

    var render = function (results) {
      options = results;
      if (!results.length) {
        resultsList.innerHTML = '<li class="flex items-center gap-2 px-4 py-3 text-muted">' + CPR.icon('search', 'h-4 w-4') + CPR.escape(CPR.t('js.noPlace')) + '</li>';
      } else {
        resultsList.innerHTML = results
          .map(function (r, i) {
            return (
              '<li id="place-opt-' + i + '" role="option" aria-selected="false" data-index="' + i + '" class="flex min-h-[44px] cursor-pointer items-start gap-2 px-4 py-2.5 transition-colors hover:bg-soft">' +
              '<span class="mt-0.5 shrink-0 text-muted">' + CPR.icon('map-pin', 'h-4 w-4') + '</span><span class="line-clamp-2">' + CPR.escape(r.label) + '</span></li>'
            );
          })
          .join('');
      }
      resultsList.classList.remove('hidden');
      searchInput.setAttribute('aria-expanded', 'true');
      active = -1;
    };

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
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (form.getAttribute('aria-busy') === 'true') return;
    CPR.clearErrors(form);

    // Native constraints (title ≥5, description ≥15, category required) via the shared validator.
    var fieldsOk = CPR.validateForm(form);
    var locationOk = Boolean(latInput.value && lngInput.value);
    if (!locationOk) fieldError('latitude', CPR.t('js.locationRequired'));
    if (!fieldsOk || !locationOk) {
      CPR.toast(!fieldsOk ? CPR.t('ui.fixErrors') : CPR.t('js.locationRequired'), 'error');
      if (fieldsOk && !locationOk) {
        var loc = document.getElementById('step-location');
        if (loc) loc.scrollIntoView({ behavior: CPR.reduceMotion ? 'auto' : 'smooth', block: 'start' });
      }
      return;
    }

    var fd = new FormData();
    ['title', 'description', 'address', 'latitude', 'longitude'].forEach(function (name) {
      var field = form.querySelector('[name="' + name + '"]');
      if (field) fd.append(name, field.value.trim());
    });
    fd.append('category', selectedCategory());
    if (selectedFile) fd.append('image', selectedFile, selectedFile.name);

    form.setAttribute('aria-busy', 'true');
    CPR.setLoading(submitBtn, true);

    CPR.upload(form.getAttribute('data-endpoint'), {
      method: form.getAttribute('data-method') || 'POST',
      body: fd,
      onProgress: selectedFile
        ? function (pct) {
            setProgress(pct, CPR.t('ui.uploading', { percent: pct }));
          }
        : null,
    })
      .then(function (res) {
        if (selectedFile) setProgress(100, CPR.t('ui.photoReady'));
        var complaint = res.data && res.data.complaint;
        var id = complaint && complaint.id;
        if (editing) {
          CPR.toastNextPage(res.message || CPR.t('js.saved'), 'success');
          window.location.assign('/complaint/' + encodeURIComponent(id));
        } else {
          // The detail page shows a success banner with the tracking ID.
          CPR.toastNextPage(CPR.t('js.submitted'), 'success');
          window.location.assign('/complaint/' + encodeURIComponent(id) + '?created=1');
        }
      })
      .catch(function (err) {
        form.removeAttribute('aria-busy');
        CPR.setLoading(submitBtn, false);
        setProgress(0, selectedFile ? formatBytes(selectedFile.size) : '');
        CPR.showErrors(form, err.errors, err.message);
      });
  });

  updateProgress();
})();
