/**
 * Admin overview charts (Chart.js 4), rendered side by side:
 *  • #chart-month  — complaints reported vs resolved over the last 12 months (area line)
 *  • #chart-status — current status breakdown (doughnut with the total in the middle)
 * Data comes from the JSON block #chart-data rendered by admin/dashboard.ejs.
 * Colours follow the design tokens and charts are re-themed when dark mode toggles.
 */
(function () {
  'use strict';

  if (typeof Chart === 'undefined' || !window.CPR) return;
  var CPR = window.CPR;
  var data = CPR.readJson('chart-data');
  var charts = [];

  /** Resolve an HSL-triplet CSS variable (e.g. --primary) to a usable colour string. */
  function token(name, alpha) {
    var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v ? 'hsl(' + v + (alpha != null ? ' / ' + alpha : '') + ')' : '#2563eb';
  }

  function theme() {
    return {
      text: token('--text-muted'),
      grid: token('--border', 0.8),
      surface: token('--surface'),
      primary: token('--primary'),
      success: token('--success'),
    };
  }

  function fmt(value) {
    return CPR.fmtNum(value);
  }

  var tooltip = {
    padding: 10,
    cornerRadius: 10,
    boxPadding: 4,
    usePointStyle: true,
    callbacks: {
      label: function (ctx) {
        var label = ctx.dataset.label || ctx.label || '';
        var value = ctx.parsed && typeof ctx.parsed === 'object' ? ctx.parsed.y : ctx.parsed;
        return ' ' + (label ? label + ': ' : '') + fmt(value);
      },
    },
  };

  /** Vertical gradient fill for the area chart. */
  function gradient(ctx, area, color) {
    var g = ctx.createLinearGradient(0, area.top, 0, area.bottom);
    g.addColorStop(0, color.replace(')', ' / 0.28)'));
    g.addColorStop(1, color.replace(')', ' / 0)'));
    return g;
  }

  function build() {
    var th = theme();
    Chart.defaults.color = th.text;
    Chart.defaults.borderColor = th.grid;
    Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
    Chart.defaults.plugins.legend.labels.usePointStyle = true;
    Chart.defaults.plugins.legend.labels.boxHeight = 8;
    if (CPR.reduceMotion) Chart.defaults.animation = false;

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
                borderColor: th.primary,
                backgroundColor: function (c) {
                  return c.chart.chartArea ? gradient(c.chart.ctx, c.chart.chartArea, th.primary) : 'transparent';
                },
                fill: true,
                tension: 0.4,
                borderWidth: 2.5,
                pointRadius: 0,
                pointHoverRadius: 5,
                pointBackgroundColor: th.primary,
              },
              {
                label: (data.labels && data.labels.resolved) || 'Resolved',
                data: data.resolved || [],
                borderColor: th.success,
                backgroundColor: function (c) {
                  return c.chart.chartArea ? gradient(c.chart.ctx, c.chart.chartArea, th.success) : 'transparent';
                },
                fill: true,
                tension: 0.4,
                borderWidth: 2.5,
                pointRadius: 0,
                pointHoverRadius: 5,
                pointBackgroundColor: th.success,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            scales: {
              y: { beginAtZero: true, border: { display: false }, ticks: { precision: 0, callback: fmt, padding: 8 }, grid: { color: th.grid } },
              x: { border: { display: false }, grid: { display: false }, ticks: { maxRotation: 0, autoSkipPadding: 12 } },
            },
            plugins: { tooltip: tooltip, legend: { position: 'bottom', align: 'start' } },
          },
        }),
      );
    }

    var status = document.getElementById('chart-status');
    if (status) {
      var values = data.statusValues || [];
      var total = values.reduce(function (a, b) { return a + (b || 0); }, 0);
      // Draw the total in the doughnut hole.
      var centerText = {
        id: 'centerText',
        afterDraw: function (chart) {
          var meta = chart.getDatasetMeta(0);
          if (!meta || !meta.data || !meta.data[0]) return;
          var x = meta.data[0].x;
          var y = meta.data[0].y;
          var ctx = chart.ctx;
          ctx.save();
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = token('--text');
          ctx.font = '700 26px ' + Chart.defaults.font.family;
          ctx.fillText(fmt(total), x, y - 8);
          ctx.fillStyle = th.text;
          ctx.font = '500 12px ' + Chart.defaults.font.family;
          ctx.fillText((data.labels && data.labels.total) || '', x, y + 14);
          ctx.restore();
        },
      };
      charts.push(
        new Chart(status, {
          type: 'doughnut',
          data: {
            labels: data.statusLabels || [],
            datasets: [
              {
                data: total ? values : [],
                backgroundColor: data.statusColors || [],
                borderColor: th.surface,
                borderWidth: 3,
                hoverOffset: 6,
                borderRadius: 4,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '70%',
            plugins: { legend: { position: 'bottom' }, tooltip: tooltip },
          },
          plugins: [centerText],
        }),
      );
    }
  }

  build();

  // Rebuild with new colours when the theme changes (after the 300ms colour transition).
  document.addEventListener('cpr:theme', function () {
    setTimeout(function () {
      charts.forEach(function (c) { c.destroy(); });
      charts = [];
      build();
    }, 50);
  });
})();
