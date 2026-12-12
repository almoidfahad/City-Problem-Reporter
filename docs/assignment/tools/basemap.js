/* Appended to leaflet.js during offline screenshot capture: draws OSM road data
   (Dhaka) on canvas tiles because the sandbox cannot reach tile.openstreetmap.org. */
(function () {
  var ROADS = window.__CPR_ROADS__ || [];
  // Precompute bounding boxes (normalised mercator * 1e7).
  var boxes = ROADS.map(function (r) {
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (var i = 1; i < r.length; i += 2) {
      if (r[i] < x0) x0 = r[i]; if (r[i] > x1) x1 = r[i];
      if (r[i + 1] < y0) y0 = r[i + 1]; if (r[i + 1] > y1) y1 = r[i + 1];
    }
    return [x0, y0, x1, y1];
  });
  // OSM-carto inspired palette: [fill, casing]
  var STYLE = [['#f9b29c', '#c84e2f'], ['#fcd6a4', '#a06b00'], ['#f7fabf', '#707d05'], ['#ffffff', '#bbb4a8'], ['#ffffff', '#cfc8bc']];
  function widths(z, c) {
    var base = { 11: 0.5, 12: 0.7, 13: 1.2, 14: 2.2, 15: 4, 16: 6.5, 17: 10, 18: 14, 19: 18 }[z] || (z < 11 ? 0.4 : 18);
    var mult = [2.6, 2.3, 2, 1.6, 1][c];
    if (c === 4 && z < 13) return 0.45;
    return base * mult;
  }
  var RoadTiles = L.GridLayer.extend({
    createTile: function (coords) {
      var size = this.getTileSize();
      var dpr = window.devicePixelRatio || 1;
      var canvas = document.createElement('canvas');
      canvas.width = size.x * dpr; canvas.height = size.y * dpr;
      var ctx = canvas.getContext('2d');
      ctx.scale(dpr, dpr);
      ctx.fillStyle = '#f2efe9';
      ctx.fillRect(0, 0, size.x, size.y);
      var z = coords.z, scale = size.x * Math.pow(2, z) / 1e7;
      var ox = coords.x * size.x, oy = coords.y * size.y, pad = 30 / scale;
      var tx0 = ox / scale - pad, ty0 = oy / scale - pad, tx1 = (ox + size.x) / scale + pad, ty1 = (oy + size.y) / scale + pad;
      var visible = [];
      for (var i = 0; i < ROADS.length; i++) {
        var b = boxes[i];
        if (b[2] < tx0 || b[0] > tx1 || b[3] < ty0 || b[1] > ty1) continue;
        if (z < 12 && ROADS[i][0] === 4) continue;
        visible.push(ROADS[i]);
      }
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      function path(r) {
        ctx.beginPath();
        for (var k = 1; k < r.length; k += 2) {
          var px = r[k] * scale - ox, py = r[k + 1] * scale - oy;
          if (k === 1) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
      }
      // casings (minor first), then fills (minor first) so major roads sit on top
      for (var pass = 0; pass < 2; pass++) {
        for (var c = 4; c >= 0; c--) {
          var w = widths(z, c);
          if (pass === 0 && w < 1.2) continue;
          ctx.strokeStyle = STYLE[c][pass === 0 ? 1 : 0];
          ctx.lineWidth = pass === 0 ? w + Math.max(1, w * 0.25) : w;
          if (pass === 1 && w < 1.2) ctx.strokeStyle = c === 4 ? '#d9d2c5' : STYLE[c][1];
          for (var j = 0; j < visible.length; j++) {
            if (visible[j][0] !== c) continue;
            path(visible[j]); ctx.stroke();
          }
        }
      }
      return canvas;
    },
  });
  L.tileLayer = function (url, options) { return new RoadTiles(options); };
  // Keep references to maps so the capture script can frame the view.
  var origMap = L.map;
  L.map = function () { var m = origMap.apply(this, arguments); (window.__maps = window.__maps || []).push(m); return m; };
})();
