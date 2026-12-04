/**
 * Admin overview charts (Chart.js 4):
 *  • #chart-month    — complaints reported vs resolved per month (line)
 *  • #chart-category — complaints per category (doughnut)
 *  • #chart-status   — complaints per status (bar)
 * Data comes from the JSON block #chart-data rendered by admin/dashboard.ejs.
 * Charts are re-themed when dark mode is toggled.
 */
(function () {
  'use strict';

  var dataEl = document.getElementById('chart-data');
  if (!dataEl || typeof Chart === 'undefined') return;

  var data;
  try {
    data = JSON.parse(dataEl.textContent || '{}');
  } catch (e) {
    return;
  }

  var PALETTE = ['#2563eb', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#64748b'];
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var charts = [];

  function theme() {
    var dark = document.documentElement.classList.contains('dark');
    return {
      text: dark ? '#cbd5e1' : '#334155',
      grid: dark ? 'rgba(148, 163, 184, 0.15)' : 'rgba(148, 163, 184, 0.3)',
      border: dark ? '#0f172a' : '#ffffff',
    };
  }

  function applyDefaults() {
    var th = theme();
    Chart.defaults.color = th.text;
    Chart.defaults.borderColor = th.grid;
    Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
    Chart.defaults.plugins.legend.labels.usePointStyle = true;
    Chart.defaults.animation = reduceMotion ? false : Chart.defaults.animation;
  }

  function fmt(value) {
    return window.CPR ? window.CPR.fmtNum(value) : String(value);
  }

  var tooltipNumber = {
    callbacks: {
      label: function (ctx) {
        var label = ctx.dataset.label || ctx.label || '';
        var value = ctx.parsed && typeof ctx.parsed === 'object' ? ctx.parsed.y : ctx.parsed;
        return (label ? label + ': ' : '') + fmt(value);
      },
    },
  };

  function build() {
    applyDefaults();
    var th = theme();

    var month = document.getElementById('chart-month');
    if (month) {
      charts.push(
        new Chart(month, {
          type: 'line',
          data: {
            labels: data.months || [],
            datasets: [
              {
                label: (data.labels && data.labels.reported) || 'Reported',
                data: data.reported || [],
                borderColor: '#2563eb',
                backgroundColor: 'rgba(37, 99, 235, 0.12)',
                fill: true,
                tension: 0.35,
                pointRadius: 3,
              },
              {
                label: (data.labels && data.labels.resolved) || 'Resolved',
                data: data.resolved || [],
                borderColor: '#10b981',
                backgroundColor: 'rgba(16, 185, 129, 0.1)',
                fill: true,
                tension: 0.35,
                pointRadius: 3,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            scales: {
              y: { beginAtZero: true, ticks: { precision: 0, callback: fmt }, grid: { color: th.grid } },
              x: { grid: { display: false } },
            },
            plugins: { tooltip: tooltipNumber, legend: { position: 'bottom' } },
          },
        }),
      );
    }

    var category = document.getElementById('chart-category');
    if (category) {
      var catValues = data.categoryValues || [];
      var catTotal = catValues.reduce(function (a, b) { return a + (b || 0); }, 0);
      charts.push(
        new Chart(category, {
          type: 'doughnut',
          data: {
            labels: data.categoryLabels || [],
            datasets: [{ data: catTotal ? catValues : [], backgroundColor: PALETTE, borderColor: th.border, borderWidth: 2 }],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '62%',
            plugins: { legend: { position: 'bottom' }, tooltip: tooltipNumber },
          },
        }),
      );
    }

    var status = document.getElementById('chart-status');
    if (status) {
      charts.push(
        new Chart(status, {
          type: 'bar',
          data: {
            labels: data.statusLabels || [],
            datasets: [
              {
                data: data.statusValues || [],
                backgroundColor: data.statusColors || PALETTE,
                borderRadius: 8,
                maxBarThickness: 48,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
              y: { beginAtZero: true, ticks: { precision: 0, callback: fmt }, grid: { color: th.grid } },
              x: { grid: { display: false } },
            },
            plugins: { legend: { display: false }, tooltip: tooltipNumber },
          },
        }),
      );
    }
  }

  build();

  // Rebuild with new colours when the theme changes.
  document.addEventListener('cpr:theme', function () {
    charts.forEach(function (c) { c.destroy(); });
    charts = [];
    build();
  });
})();
