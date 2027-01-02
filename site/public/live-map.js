// A small map for the person who is coming. It only draws: our app or website asks for the places and hands them over, so this page knows nothing about the booking.
(function () {
  var $ = function (id) { return document.getElementById(id); }, map = $('map'), tiles = $('tiles'), pins = { home: $('home'), who: $('who') }, at = {}, T = 256, LEAST = 4, MOST = 18;
  var z = 15, cx = 0, cy = 0, own = false, have = {}, drawn = false; // cx, cy: the middle, in pixels of the whole world at this zoom
  function px(p, zoom) { var s = T * Math.pow(2, zoom), l = Math.max(-0.9999, Math.min(0.9999, Math.sin(p.latitude * Math.PI / 180))); return { x: (p.longitude + 180) / 360 * s, y: (0.5 - Math.log((1 + l) / (1 - l)) / (4 * Math.PI)) * s }; }
  function fit() {
    var list = [at.home, at.who].filter(Boolean), w = map.clientWidth, h = map.clientHeight;
    if (!list.length || !w) return;
    for (z = list.length > 1 ? 17 : 15; z > LEAST; z--) { var a = px(list[0], z), b = px(list[list.length - 1], z); if (Math.abs(a.x - b.x) < w - 110 && Math.abs(a.y - b.y) < h - 110) break; }
    var p = px(list[0], z), q = px(list[list.length - 1], z); cx = (p.x + q.x) / 2; cy = (p.y + q.y) / 2;
  }
  function draw() {
    var w = map.clientWidth, h = map.clientHeight, left = Math.round(cx - w / 2), top = Math.round(cy - h / 2), n = Math.pow(2, z), now = {};
    if (!at.home && !at.who) return;
    for (var x = Math.floor(left / T); x * T < left + w; x++) for (var y = Math.floor(top / T); y * T < top + h; y++) {
      if (y < 0 || y >= n) continue;
      var key = z + '/' + ((x % n) + n) % n + '/' + y, img = have[key];
      if (!img) { img = have[key] = new Image(); img.alt = ''; img.referrerPolicy = 'strict-origin'; img.src = 'https://tile.openstreetmap.org/' + key + '.png'; tiles.appendChild(img); }
      img.style.transform = 'translate(' + (x * T - left) + 'px,' + (y * T - top) + 'px)'; now[key] = 1;
    }
    Object.keys(have).forEach(function (k) { if (!now[k]) { have[k].remove(); delete have[k]; } });
    ['home', 'who'].forEach(function (k) { pins[k].hidden = !at[k]; if (at[k]) { var p = px(at[k], z); pins[k].style.transform = 'translate(' + (p.x - left) + 'px,' + (p.y - top) + 'px)'; } });
    $('both').hidden = !own;
  }
  function glide(on) { map.classList.toggle('move', on); }
  window.show = function (d) {
    if (!d) return;
    at = { home: d.home || null, who: d.here || null };
    var before = z + ':' + Math.round(cx) + ':' + Math.round(cy);
    if (!own) fit();
    // The pin glides along the road. When the map itself moved, everything jumps together.
    glide(drawn && before === z + ':' + Math.round(cx) + ':' + Math.round(cy)); draw(); drawn = true;
  };
  function zoom(by, x, y) { var to = Math.max(LEAST, Math.min(MOST, z + by)), k = Math.pow(2, to - z), w = map.clientWidth / 2, h = map.clientHeight / 2; if (to === z) return; x = x == null ? w : x; y = y == null ? h : y; cx = (cx + x - w) * k - (x - w); cy = (cy + y - h) * k - (y - h); z = to; own = true; glide(false); draw(); }
  $('in').onclick = function () { zoom(1); }; $('out').onclick = function () { zoom(-1); }; $('both').onclick = function () { own = false; fit(); glide(false); draw(); };
  var down = {}, gap = 0;
  function apart() { var k = Object.keys(down); return k.length < 2 ? 0 : Math.hypot(down[k[0]].x - down[k[1]].x, down[k[0]].y - down[k[1]].y); }
  map.addEventListener('pointerdown', function (e) { map.setPointerCapture(e.pointerId); down[e.pointerId] = { x: e.clientX, y: e.clientY }; gap = apart(); });
  map.addEventListener('pointermove', function (e) {
    var p = down[e.pointerId]; if (!p) return;
    var one = Object.keys(down).length === 1, dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (one) { if (dx || dy) { cx -= dx; cy -= dy; own = true; glide(false); draw(); } return; }
    var g = apart(), k = Object.keys(down), mx = (down[k[0]].x + down[k[1]].x) / 2, my = (down[k[0]].y + down[k[1]].y) / 2;
    if (gap && g > gap * 1.5) { zoom(1, mx, my); gap = g; } else if (gap && g < gap / 1.5) { zoom(-1, mx, my); gap = g; }
  });
  ['pointerup', 'pointercancel'].forEach(function (n) { map.addEventListener(n, function (e) { delete down[e.pointerId]; gap = apart(); }); });
  window.addEventListener('resize', function () { if (!own) fit(); glide(false); draw(); });
  window.addEventListener('message', function (e) { if (e.origin === location.origin && e.data && e.data.map) window.show(e.data.map); });
  if (window.parent !== window) window.parent.postMessage({ mapReady: true }, location.origin);
})();
