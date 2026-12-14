/* cosmos.js - the "deep space" background (Joe, 2026-12-14: "like in the space, or how we imagine universe").
   Our own canvas drawing, no libraries, nothing sent anywhere.
   - Dark pages (homepage): one fixed starfield behind the whole page; dark sections are see-through (page CSS, html.cosmic).
   - Light pages (city pages, travel, seat maps): stars inside the navy bands (.top, section.cta, [data-cosmos]).
   Stars sit at 3 depths and drift slower than the page when scrolling (depth), twinkle, nebula clouds, rare shooting stars.
   Reduced motion: a still sky. */
(function () {
  if (window.jcCosmos) return; window.jcCosmos = true;
  var D = document, H = D.documentElement;
  var REDUCED = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var cv0 = D.createElement('canvas'); if (!cv0.getContext) return;

  // dark body = page mode
  var pageMode = (function () {
    var m = (getComputedStyle(D.body).backgroundColor || '').match(/\d+/g);
    if (D.querySelector('link[href*="space.css"]')) return true;   // pages turned dark by space.css
    return !!m && (+m[0] + +m[1] + +m[2]) < 160 && (m[3] === undefined || +m[3] > 0);
  })();

  var css = D.createElement('style');
  css.textContent =
    'html.cosmic{background:#0b1726}html.cosmic body{background:transparent}' +
    '#cosmos{position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:-1;pointer-events:none;display:block}' +
    '.cz-host{position:relative;isolation:isolate}' +
    '.cz{position:absolute;left:0;top:0;width:100%;height:100%;z-index:-1;pointer-events:none;display:block}';
  D.head.appendChild(css);

  var PAL = [[255, 255, 255], [214, 228, 255], [190, 210, 255], [255, 236, 200], [236, 199, 122]];
  var NEB = [[124, 92, 255], [40, 196, 220], [212, 168, 83], [190, 80, 200], [70, 120, 255]];
  var W = 0, Hh = 0, dpr = 1, stars = [], blobs = [], shots = [], nextShot = 0, last = 0, mx = 0, my = 0, tmx = 0, tmy = 0;
  var mobile = false, sprites = [];

  function sprite(rgb) {
    var c = D.createElement('canvas'); c.width = c.height = 32; var x = c.getContext('2d');
    var g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(' + rgb + ',1)'); g.addColorStop(0.18, 'rgba(' + rgb + ',.55)'); g.addColorStop(1, 'rgba(' + rgb + ',0)');
    x.fillStyle = g; x.fillRect(0, 0, 32, 32);
    x.fillStyle = 'rgba(' + rgb + ',.35)'; x.fillRect(15.5, 2, 1, 28); x.fillRect(2, 15.5, 28, 1);
    return c;
  }

  function build() {
    W = innerWidth; Hh = innerHeight; mobile = Math.min(W, Hh) < 600;
    if (!sprites.length) for (var s = 0; s < PAL.length; s++) sprites.push(sprite(PAL[s].join(',')));
    dpr = Math.min(1.5, window.devicePixelRatio || 1);
    var n = Math.round(W * Hh / (mobile ? 1500 : 1150)); n = Math.min(n, 1700);
    stars = [];
    for (var i = 0; i < n; i++) {
      var layer = Math.random(); layer = layer < 0.6 ? 0 : layer < 0.9 ? 1 : 2;
      var col = Math.random(); col = col < 0.55 ? 0 : col < 0.75 ? 1 : col < 0.88 ? 2 : col < 0.96 ? 3 : 4;
      // about a third of the stars crowd into a Milky Way band across the sky
      var sx0 = Math.random() * W, sy0 = Math.random() * Hh;
      if (Math.random() < 0.34) { var g1 = (Math.random() + Math.random() + Math.random() - 1.5) * 0.11 * Hh; sy0 = BAND0 * Hh - (sx0 - W / 2) * BANDK + g1; sy0 = ((sy0 % Hh) + Hh) % Hh; }
      stars.push({
        x: sx0, y: sy0, l: layer, c: col,
        s: layer === 0 ? 0.6 + Math.random() * 0.5 : layer === 1 ? 0.9 + Math.random() * 0.6 : 1.3 + Math.random() * 0.8,
        a: layer === 0 ? 0.45 + Math.random() * 0.4 : 0.7 + Math.random() * 0.3,
        p: Math.random() * 6.283, f: 0.0006 + Math.random() * 0.0022,
        b: Math.random() < (mobile ? 0.03 : 0.045)
      });
    }
    stars.sort(function (a, b) { return a.c - b.c; });
    plant();
  }
  function plant() {
    // nebula clouds along the page (they drift at 40% of the scroll speed)
    blobs = [];
    var span = pageMode ? Math.max(Hh, (H.scrollHeight || Hh) * 0.4 + Hh) : Hh;
    var step = mobile ? 520 : 640;
    for (var y = -100, k = 0; y < span; y += step * (0.75 + Math.random() * 0.5), k++) {
      blobs.push({ x: (k % 2 ? 0.72 : 0.22) * W + (Math.random() - 0.5) * W * 0.3, y: y, r: (mobile ? 260 : 420) * (0.7 + Math.random() * 0.6),
                   c: NEB[k % NEB.length], a: 0.1 + Math.random() * 0.08 });
    }
  }

  var BAND0 = 0.5, BANDK = 0.32;   // Milky Way: centre height (share of the screen) and slope
  var SPD = [0.025, 0.07, 0.15];   // how fast each depth follows the scroll (the page itself = 1)
  var PAR = [5, 12, 26];           // mouse parallax in px per depth

  // draws the sky for the screen area [top, top+h) of width W into ctx (whose 0,0 = that area's top-left)
  function paint(ctx, top, h, t, sc) {
    var still = REDUCED;
    // nebula
    ctx.globalCompositeOperation = 'lighter';
    // Milky Way glow (moves with the far stars)
    var byc = BAND0 * Hh - (still ? 0 : sc * SPD[0]) + my * PAR[0];
    byc = ((byc % Hh) + Hh) % Hh;
    for (var by0 = byc + Math.floor((top - Hh * 0.5 - byc) / Hh) * Hh; by0 < top + h + Hh * 0.5; by0 += Hh) {
      ctx.save(); ctx.translate(W / 2 + mx * PAR[0], by0 - top); ctx.rotate(-Math.atan(BANDK)); ctx.scale(1, 0.16);
      var mg = ctx.createRadialGradient(0, 0, 0, 0, 0, W * 0.75);
      mg.addColorStop(0, 'rgba(200,215,255,.10)'); mg.addColorStop(0.5, 'rgba(160,140,255,.05)'); mg.addColorStop(1, 'rgba(120,120,255,0)');
      ctx.fillStyle = mg; ctx.fillRect(-W * 0.8, -W * 0.8, W * 1.6, W * 1.6); ctx.restore();
    }
    for (var i = 0; i < blobs.length; i++) {
      var b = blobs[i], by = (pageMode ? b.y - sc * 0.4 : b.y) - top;
      if (by + b.r < 0 || by - b.r > h) continue;
      var bx = b.x + mx * 8;
      var g = ctx.createRadialGradient(bx, by, 0, bx, by, b.r);
      var a = b.a * (still ? 1 : 0.85 + 0.15 * Math.sin(t * 0.0003 + i));
      g.addColorStop(0, 'rgba(' + b.c + ',' + a + ')'); g.addColorStop(0.45, 'rgba(' + b.c + ',' + (a * 0.45) + ')'); g.addColorStop(1, 'rgba(' + b.c + ',0)');
      ctx.fillStyle = g; ctx.fillRect(bx - b.r, by - b.r, b.r * 2, b.r * 2);
    }
    ctx.globalCompositeOperation = 'source-over';
    // stars
    var cur = -1;
    for (var j = 0; j < stars.length; j++) {
      var st = stars[j];
      var sy = st.y - (still ? 0 : sc * SPD[st.l]) + my * PAR[st.l];
      sy = ((sy % Hh) + Hh) % Hh;
      var sx = st.x + mx * PAR[st.l];
      // the field repeats every screen height; draw every copy that lands in this area
      for (var yy = sy + Math.floor((top - 16 - sy) / Hh) * Hh; yy < top + h + 4; yy += Hh) {
        var ly = yy - top; if (ly < -16) continue;
        var tw = still ? 1 : 0.6 + 0.4 * Math.sin(t * st.f + st.p);
        ctx.globalAlpha = st.a * tw;
        if (st.b) { var z = 9 + st.s * 6; ctx.drawImage(sprites[st.c], sx - z / 2, ly - z / 2, z, z); cur = -1; }
        else { if (cur !== st.c) { ctx.fillStyle = 'rgb(' + PAL[st.c] + ')'; cur = st.c; } ctx.fillRect(sx, ly, st.s, st.s); }
      }
    }
    ctx.globalAlpha = 1;
    // shooting stars (screen coordinates)
    for (var q = 0; q < shots.length; q++) {
      var o = shots[q], life = (t - o.t0) / o.d; if (life < 0 || life > 1) continue;
      var hx = o.x + o.vx * life, hy = o.y + o.vy * life - top, len = 120 * Math.sin(life * 3.1416);
      var tx = hx - o.vx / Math.hypot(o.vx, o.vy) * len, ty = hy - o.vy / Math.hypot(o.vx, o.vy) * len;
      var lg = ctx.createLinearGradient(hx, hy, tx, ty);
      lg.addColorStop(0, 'rgba(255,250,235,' + (0.9 * Math.sin(life * 3.1416)) + ')'); lg.addColorStop(1, 'rgba(255,250,235,0)');
      ctx.strokeStyle = lg; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(tx, ty); ctx.stroke();
    }
  }

  // ---------- page mode: one fixed canvas ----------
  var targets = [];   // {el, cv, ctx, vis}
  var hero = D.querySelector('.hero');
  if (pageMode) {
    H.classList.add('cosmic');
    var cv = cv0; cv.id = 'cosmos'; cv.setAttribute('aria-hidden', 'true');
    D.body.insertBefore(cv, D.body.firstChild);
    targets.push({ el: null, cv: cv, ctx: cv.getContext('2d'), vis: true });
  } else {
    var els = D.querySelectorAll('[data-cosmos], .top, section.cta');
    for (var e = 0; e < els.length; e++) {
      var el = els[e]; el.classList.add('cz-host');
      var c = e ? D.createElement('canvas') : cv0; c.className = 'cz'; c.setAttribute('aria-hidden', 'true');
      el.insertBefore(c, el.firstChild);
      targets.push({ el: el, cv: c, ctx: c.getContext('2d'), vis: false });
    }
    if (!targets.length) return;
    H.classList.add('cosmic-b');
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (x) { for (var i = 0; i < targets.length; i++) if (targets[i].el === x.target) targets[i].vis = x.isIntersecting; });
        kick();
      });
      targets.forEach(function (x) { io.observe(x.el); });
    } else targets.forEach(function (x) { x.vis = true; });
  }

  function fit(tg) {
    var w = tg.el ? tg.el.clientWidth : innerWidth, h = tg.el ? tg.el.clientHeight : innerHeight;
    var pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (tg.cv.width !== pw || tg.cv.height !== ph) { tg.cv.width = pw; tg.cv.height = ph; }
    return h;
  }

  var raf = 0;
  function draw(t) {
    var sc = window.scrollY || H.scrollTop || 0;
    mx += (tmx - mx) * 0.06; my += (tmy - my) * 0.06;
    if (!REDUCED && t > nextShot) {
      nextShot = t + 2600 + Math.random() * 6500;
      var ang = 0.35 + Math.random() * 0.5, dir = Math.random() < 0.5 ? 1 : -1, sp = 520 + Math.random() * 380;
      var area = null;
      if (!pageMode) { var v = targets.filter(function (x) { return x.vis; }); if (v.length) area = v[Math.floor(Math.random() * v.length)].el.getBoundingClientRect(); }
      var top0 = area ? Math.max(0, area.top) : 0, h0 = area ? Math.min(innerHeight, area.bottom) - top0 : innerHeight * 0.6;
      if (h0 > 40) shots = [{ t0: t, d: 950 + Math.random() * 500, x: W * (0.15 + Math.random() * 0.7), y: top0 + Math.random() * h0 * 0.6,
                              vx: dir * Math.cos(ang) * sp, vy: Math.sin(ang) * sp }];
    }
    for (var i = 0; i < targets.length; i++) {
      var tg = targets[i]; if (!tg.vis) continue;
      var h = fit(tg), top = tg.el ? tg.el.getBoundingClientRect().top : 0;
      if (!tg.el && hero) { var r = hero.getBoundingClientRect(); if (r.top <= 0 && r.bottom > innerHeight * 1.25) continue; }   // hidden behind the hero photo
      var ctx = tg.ctx; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, h);
      if (tg.el) { var vt = Math.max(top, 0), vb = Math.min(top + h, innerHeight); if (vb <= vt) continue; }
      paint(ctx, top, h, t, sc);
    }
  }
  function loop(t) {
    raf = 0;
    if (D.hidden || window.jcCosmosPause) return;   // a full-screen view (VR seats, voice) covers the page
    if (REDUCED || t - last >= (mobile ? 50 : 33)) { last = t; draw(t); }
    if (!REDUCED) raf = requestAnimationFrame(loop);
  }
  function kick() { if (!raf) raf = requestAnimationFrame(loop); }

  build();
  // phones resize while scrolling (address bar): only a width change re-plants the stars
  addEventListener('resize', function () { if (innerWidth !== W) build(); else if (innerHeight > Hh) Hh = innerHeight; kick(); }, { passive: true });
  addEventListener('scroll', kick, { passive: true });
  D.addEventListener('visibilitychange', kick);
  if (!REDUCED && window.matchMedia && matchMedia('(pointer:fine)').matches) {
    addEventListener('pointermove', function (e) { tmx = e.clientX / W - 0.5; tmy = e.clientY / Hh - 0.5; }, { passive: true });
  }
  // the page grows as images load: re-plant the nebula once things settle
  addEventListener('load', function () { plant(); kick(); });
  nextShot = (window.performance ? performance.now() : 0) + 1800;
  window.jcCosmos = { kick: kick };
  kick();
})();
