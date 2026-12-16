/* vr.js - "VR seat view" on the seat maps page (Joe, 2026-12-14: "add a button for Virtual reality check -
   like see the seats as if you are on the aircraft").
   A 3D cabin built from the card's own seat map (layout, rows, doors), and you sit in the seat you tapped.
   - Look around: drag (or arrow keys), pinch / mouse wheel to zoom, or "Move phone to look" (gyroscope).
   - Tap a seat in the 3D cabin to sit there; Prev / Next seat; Stand up = view from the aisle.
   - "Enter VR": headsets with WebXR (Meta Quest browser, Apple Vision Pro...). "VR box": split screen for phone headsets.
   Uses three.js (free, open source, MIT license), loaded from jsDelivr only when someone opens the view.
   It is an illustration of the typical layout, not a photo: the page says so.
   Joe, 2026-12-16 ("in the VR I must feel exactly as on the airplane"): when the card shows a REAL seat map (data-cfg on the
   map on screen, made by make-aircraft.ps1 from seatmaps\*.json), the cabin is built from it in metres: the same seat numbers,
   rows, exits, galleys, washrooms and snack bar, the airline's cabin colors (window.JC_LOOKS), sky and clouds in the windows,
   engine sound and a dinner on the table. Our own 3D drawing from published facts: no airline images, logos or photos. */
(function () {
  'use strict';
  if (window.jcVR) return;
  const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';
  const EV = 'https://joecooper-leads.sales-41f.workers.dev/e';
  const D = document, REDUCED = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const TOUCH = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const sent = {};
  const ev = name => { if (sent[name]) return; sent[name] = 1; try { navigator.sendBeacon(EV, JSON.stringify({ ev: [name] })); } catch (e) {} };

  // seat fabric per airline (roughly the airline's cabin colors) and the mood-light color
  const ACCENT = { 'British Airways': 0x2f3d5c, 'Virgin Atlantic': 0x6e2442, 'American Airlines': 0x45566b, 'United Airlines': 0x1d355f,
    'Delta Air Lines': 0x5e1a27, 'Lufthansa': 0x1b2846, 'Air France': 0x1d2b52, 'KLM': 0x285a86, 'Qatar Airways': 0x55203a,
    'Emirates': 0x7d6a4c, 'Turkish Airlines': 0x5f2a24, 'Qantas': 0x7c1f25, 'ANA': 0x1d4675, 'Japan Airlines': 0x34353b };
  const MOOD = { 'Virgin Atlantic': 0xd77ce6, 'Qatar Airways': 0xb592ff, 'Delta Air Lines': 0x7fa6ff, 'United Airlines': 0x6fa0ff,
    'Emirates': 0xffcf8a, 'Turkish Airlines': 0xffb98a, 'Qantas': 0xffa0a0 };

  // ---------- styles + overlay ----------
  const css = D.createElement('style');
  css.textContent =
    '.vr{position:fixed;inset:0;z-index:2147481000;background:#02060d;display:none;color:#eef2f6;font-family:Inter,system-ui,sans-serif;touch-action:none;user-select:none;-webkit-user-select:none}' +
    '.vr.open{display:block}' +
    '.vr canvas{position:absolute;inset:0;width:100%;height:100%;display:block;cursor:grab;outline:none}' +
    '.vr canvas:active{cursor:grabbing}' +
    '.vr-top{position:absolute;left:0;right:0;top:0;display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding:14px 16px 30px;background:linear-gradient(180deg,rgba(2,6,13,.82),rgba(2,6,13,0));pointer-events:none}' +
    '.vr-top>*{pointer-events:auto}' +
    '.vr-t small{display:block;font:600 11px Oswald,Inter,sans-serif;letter-spacing:.18em;text-transform:uppercase;color:#ecc77a}' +
    '.vr-t b{display:block;font:500 25px/1.15 "Cormorant Garamond",Georgia,serif;color:#fff}' +
    '.vr-t span{display:block;font-size:14px;color:#c4d0de;margin-top:3px}' +
    '.vr-t .vr-seat{color:#7ff0f4;font-weight:600}' +
    '.vr-x{width:46px;height:46px;border-radius:50%;border:1px solid rgba(255,255,255,.28);background:rgba(11,23,38,.65);color:#fff;font-size:28px;line-height:1;cursor:pointer;flex:none}' +
    '.vr-bot{position:absolute;left:0;right:0;bottom:0;padding:26px 12px calc(12px + env(safe-area-inset-bottom));display:flex;flex-direction:column;align-items:center;gap:9px;background:linear-gradient(0deg,rgba(2,6,13,.86),rgba(2,6,13,0))}' +
    '.vr-row{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}' +
    '.vr-row button,.vr-row a{font:600 14px Inter,sans-serif;padding:10px 16px;border-radius:999px;border:1px solid rgba(127,240,244,.42);background:rgba(11,23,38,.66);color:#eef2f6;cursor:pointer;text-decoration:none;-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);transition:border-color .2s,box-shadow .2s}' +
    '.vr-row button:hover{border-color:#7ff0f4;box-shadow:0 0 16px rgba(127,240,244,.3)}' +
    '.vr-row button[aria-pressed=true]{background:#7ff0f4;color:#0b1726;border-color:#7ff0f4}' +
    '.vr-row .go{background:#d4a853;color:#0b1726;border-color:#d4a853}' +
    '.vr-row [hidden]{display:none}' +
    '.vr-note{font-size:11.5px;color:#93a3b6;text-align:center;max-width:680px;line-height:1.4;margin:0}' +
    '.vr-hint{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);padding:11px 20px;border-radius:999px;background:rgba(2,6,13,.62);border:1px solid rgba(127,240,244,.35);font-size:14.5px;pointer-events:none;transition:opacity .8s;white-space:nowrap}' +
    '.vr-hint.off{opacity:0}' +
    '.vr-load{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;background:radial-gradient(ellipse at 50% 45%,#122a52,#02060d 70%);font-size:15px;color:#c4d0de;transition:opacity .6s;text-align:center;padding:20px}' +
    '.vr-load.off{opacity:0;pointer-events:none}' +
    '.vr-load i{width:58px;height:58px;border-radius:50%;border:2px solid rgba(127,240,244,.2);border-top-color:#7ff0f4;border-right-color:#ecc77a;animation:vrSpin 1s linear infinite}' +
    '@keyframes vrSpin{to{transform:rotate(360deg)}}' +
    '.vr-cap{position:absolute;right:16px;top:98px;max-width:min(380px,calc(100% - 32px));padding:12px 16px;border-radius:14px;background:rgba(2,6,13,.74);border:1px solid rgba(236,199,122,.5);font-size:14px;line-height:1.45;color:#e9edf2;-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)}' +
    '.vr-cap b{display:block;font:600 11px Oswald,Inter,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:#ecc77a;margin-bottom:5px}' +
    '.vr-cap[hidden],.vr.box .vr-cap{display:none}' +
    '.vr-exitbox{display:none;position:absolute;top:8px;left:50%;transform:translateX(-50%);font:600 13px Inter,sans-serif;padding:8px 14px;border-radius:999px;border:1px solid rgba(255,255,255,.3);background:rgba(2,6,13,.55);color:#fff;cursor:pointer}' +
    '.vr.box .vr-top,.vr.box .vr-bot,.vr.box .vr-hint{display:none}.vr.box .vr-exitbox{display:block}' +
    '.vr.box::after{content:"";position:absolute;left:50%;top:0;bottom:0;width:2px;margin-left:-1px;background:#000;pointer-events:none}' +
    'body.vr-lock{overflow:hidden}' +
    '@media(max-width:600px){.vr-cap{top:112px;left:12px;right:12px;font-size:13px}.vr-t b{font-size:20px}.vr-t span{font-size:13px}.vr-row{gap:6px}.vr-row button,.vr-row a{padding:9px 12px;font-size:13px}.vr-note{font-size:11px}.vr-hint{font-size:13px;white-space:normal;text-align:center;width:80%}}' +
    '@media(prefers-reduced-motion:reduce){.vr-load i{animation:none}}';
  D.head.appendChild(css);

  const root = D.createElement('div');
  root.className = 'vr'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'VR seat view');
  root.innerHTML =
    '<canvas tabindex="0" aria-label="3D view of the cabin. Drag or use the arrow keys to look around."></canvas>' +
    '<div class="vr-top"><div class="vr-t"><small>VR seat view</small><b class="vr-air"></b><span><span class="vr-seat"></span> <span class="vr-facts"></span></span></div>' +
    '<button type="button" class="vr-x" aria-label="Close the VR seat view">&times;</button></div>' +
    '<div class="vr-hint">Drag to look around &middot; tap a seat to sit there</div>' +
    '<div class="vr-bot"><div class="vr-row">' +
      '<button type="button" class="vr-prev" aria-label="Previous seat">&lsaquo; Seat</button>' +
      '<button type="button" class="vr-stand" aria-pressed="false">Stand up</button>' +
      '<button type="button" class="vr-look">Look at window</button>' +
      '<button type="button" class="vr-meal" aria-pressed="false" hidden>Dinner</button>' +
      '<button type="button" class="vr-snd" aria-pressed="false" hidden>Engine sound</button>' +
      '<button type="button" class="vr-gyro" aria-pressed="false" hidden>Move phone to look</button>' +
      '<button type="button" class="vr-box" hidden>VR box</button>' +
      '<button type="button" class="vr-xr" hidden>Enter VR</button>' +
      '<button type="button" class="vr-next" aria-label="Next seat">Seat &rsaquo;</button>' +
    '</div><div class="vr-row"><a class="go" href="/?quote=1">Get options on this seat &rarr;</a></div>' +
    '<p class="vr-note">3D illustration of the typical layout, not a photo: real seats, colors and spacing differ by aircraft and change with refits. I check the seat map of your exact flight before you book.</p></div>' +
    '<div class="vr-cap" hidden></div>' +
    '<button type="button" class="vr-exitbox">Exit VR box</button>' +
    '<div class="vr-load"><i></i><span class="vr-lt">Boarding&hellip; building your cabin</span></div>';
  const $ = s => root.querySelector(s);
  const NOTE_STD = root.querySelector('.vr-note').textContent;
  const NOTE_REAL = '3D illustration drawn from the real seat map of this aircraft: the same seats, rows, exits, galleys and washrooms, in the airline’s cabin colors. Not a photo: details vary and airlines refit their planes. I check the seat map of your exact flight before you book.';
  const cv = $('canvas'), elAir = $('.vr-air'), elSeat = $('.vr-seat'), elFacts = $('.vr-facts'), elHint = $('.vr-hint'), elLoad = $('.vr-load');

  let THREE = null, loading = null;
  function loadThree() {
    if (!loading) loading = import(THREE_URL).then(m => (THREE = m));
    return loading;
  }

  // ---------- read the card: the seat map drawing is the source of truth ----------
  function readCard(card) {
    const dest = card.querySelector('.to a');
    const data = { card, airline: card.dataset.airline, product: card.querySelector('h3').textContent, layout: card.dataset.layout,
             aisle: card.dataset.aisle === '1', doors: card.dataset.door, dest: dest ? dest.textContent : '',
             facts: [...card.querySelectorAll('.facts li')].slice(1).map(li => li.textContent).join(' · ') };
    const LK = window.JC_LOOKS || {};   // the airline's look and meal, then this cabin's own (e.g. the older Club World)
    data.look = Object.assign({}, LK[data.airline] || {}, LK[data.airline + ' ' + data.product] || {});
    // a real seat map on screen: build that exact aircraft
    const rm = card.querySelector('.rm:not([hidden])');
    if (rm && rm.dataset.cfg) {
      try { data.real = JSON.parse(rm.dataset.cfg); data.mapEl = rm; data.acName = rm.dataset.name || ''; return data; } catch (e) { data.real = null; }
    }
    const svg = card.querySelector('.map svg');
    data.seats = [...svg.querySelectorAll('g.st')].map(g => {
      const r = g.querySelector('rect.s'), d = g.querySelector('rect.d'), x = +r.getAttribute('x'), w = +r.getAttribute('width');
      return { g, pos: g.dataset.pos, row: +g.dataset.row, col: +g.dataset.col, cx: x + w / 2, w,
               door: d ? (+d.getAttribute('x') > x ? 1 : -1) : 0, name: (g.getAttribute('aria-label') || 'Seat').split(',')[0] };
    });
    return data;
  }

  // ---------- scene ----------
  const PITCH = 1.95, SL = 1.72, NROWS = 7, RF = 2.95, FY = 1.0, SPAN = 5.0;
  let renderer, scene, camera, rig, stereo, info, seats3 = [], aisles = [], pickMeshes = [], cur = 0;
  let yaw = 0, pitch = -0.05, standing = false, anim = null, boxMode = false, gyroOn = false, ori = null, alpha0 = 0, lastT = 0;

  function texture(w, h, draw) {
    const c = D.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }
  function rr(x, cx, cy, w, h, r) { x.beginPath(); x.moveTo(cx + r, cy); x.arcTo(cx + w, cy, cx + w, cy + h, r); x.arcTo(cx + w, cy + h, cx, cy + h, r); x.arcTo(cx, cy + h, cx, cy, r); x.arcTo(cx, cy, cx + w, cy, r); x.closePath(); }
  function stars(x, w, h, n, maxY) { for (let i = 0; i < n; i++) { x.globalAlpha = 0.3 + Math.random() * 0.7; x.fillStyle = Math.random() < 0.15 ? '#ecc77a' : '#fff'; const s = Math.random() < 0.1 ? 2 : 1; x.fillRect(Math.random() * w, Math.random() * h * (maxY || 1), s, s); } x.globalAlpha = 1; }

  // the seat-back screen: the flight map
  function ifeTex(data) {
    return texture(512, 300, (x, w, h) => {
      const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#05122a'); g.addColorStop(1, '#0f2d5a'); x.fillStyle = g; x.fillRect(0, 0, w, h);
      stars(x, w, h, 70);
      x.strokeStyle = 'rgba(127,240,244,.12)'; for (let i = 0; i < w; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, h); x.stroke(); } for (let j = 0; j < h; j += 32) { x.beginPath(); x.moveTo(0, j); x.lineTo(w, j); x.stroke(); }
      x.setLineDash([8, 8]); x.strokeStyle = '#ecc77a'; x.lineWidth = 3; x.beginPath(); x.moveTo(70, 220); x.quadraticCurveTo(250, 40, 440, 150); x.stroke(); x.setLineDash([]);
      x.fillStyle = '#7ff0f4'; x.beginPath(); x.arc(70, 220, 7, 0, 7); x.fill(); x.beginPath(); x.arc(440, 150, 7, 0, 7); x.fill();
      x.save(); x.translate(255, 118); x.rotate(0.12); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(18, 0); x.lineTo(-10, -14); x.lineTo(-4, 0); x.lineTo(-10, 14); x.closePath(); x.fill(); x.restore();
      x.fillStyle = '#fff'; x.font = '600 26px Inter, Arial, sans-serif'; x.fillText(data.dest ? 'To ' + data.dest : data.airline, 22, 42);
      x.fillStyle = '#c4d0de'; x.font = '18px Inter, Arial, sans-serif'; x.fillText('Time to destination  6h 05m', 22, 70);
      x.fillStyle = '#ecc77a'; x.font = '600 15px Inter, Arial, sans-serif'; x.fillText('JOE COOPER TRAVEL', w - 190, h - 18);
    });
  }

  function build(data, startIdx) {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x02060d);
    scene.fog = new THREE.Fog(0x1a2131, 11, 30);
    const accent = ACCENT[data.airline] || 0x2f3d5c, mood = MOOD[data.airline] || 0x7ff0f4;

    // materials
    const M = {
      shell: new THREE.MeshStandardMaterial({ color: 0xe9e4da, roughness: 0.55, metalness: 0.04 }),
      shell2: new THREE.MeshStandardMaterial({ color: 0xd3ccbf, roughness: 0.7 }),
      trim: new THREE.MeshStandardMaterial({ color: 0x2a2e35, roughness: 0.38, metalness: 0.35 }),
      wood: new THREE.MeshStandardMaterial({ color: 0x6a543d, roughness: 0.45 }),
      cush: new THREE.MeshStandardMaterial({ color: accent, roughness: 0.92 }),
      pillow: new THREE.MeshStandardMaterial({ color: 0xf3efe7, roughness: 1 }),
      door: new THREE.MeshStandardMaterial({ color: 0xcdc6b8, roughness: 0.5, metalness: 0.1 }),
      glass: new THREE.MeshStandardMaterial({ color: 0xc6dbea, roughness: 0.15, transparent: true, opacity: 0.32 }),
      bin: new THREE.MeshStandardMaterial({ color: 0xf1eee7, roughness: 0.5, emissive: 0x4a4842 }),
      ceil: new THREE.MeshStandardMaterial({ color: 0xf3f0ea, roughness: 0.6, emissive: 0x8d8a83 }),
      glow: new THREE.MeshBasicMaterial({ color: mood }),
      lamp: new THREE.MeshBasicMaterial({ color: 0xffe2a8 }),
      light: new THREE.MeshBasicMaterial({ color: 0xfff4de })
    };
    M.screen = new THREE.MeshBasicMaterial({ map: ifeTex(data), toneMapped: false });
    const winTex = texture(128, 176, (x, w, h) => {
      rr(x, 0, 0, w, h, 54); x.fillStyle = '#ddd8ce'; x.fill();
      rr(x, 9, 9, w - 18, h - 18, 46); x.fillStyle = '#b9b2a6'; x.fill();
      rr(x, 17, 17, w - 34, h - 34, 40); x.save(); x.clip();
      const g = x.createLinearGradient(0, 17, 0, h - 17);
      g.addColorStop(0, '#081634'); g.addColorStop(0.42, '#24508f'); g.addColorStop(0.72, '#f0b46a'); g.addColorStop(0.8, '#ffe0a8'); g.addColorStop(1, '#6d7fa8');
      x.fillStyle = g; x.fillRect(0, 0, w, h); stars(x, w, h, 18, 0.35);
      x.fillStyle = 'rgba(255,255,255,.35)'; for (let i = 0; i < 4; i++) { x.beginPath(); x.ellipse(20 + i * 30, h * 0.86, 26, 7, 0, 0, 7); x.fill(); }
      x.restore();
    });
    M.win = new THREE.MeshBasicMaterial({ map: winTex, transparent: true, alphaTest: 0.5 });
    const carpet = texture(128, 128, (x, w, h) => {
      x.fillStyle = '#1c283c'; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) { x.fillStyle = 'rgba(255,255,255,' + (Math.random() * 0.05) + ')'; x.fillRect(Math.random() * w, Math.random() * h, 1, 1); }
      x.strokeStyle = 'rgba(212,168,83,.10)'; x.lineWidth = 2; x.beginPath(); x.moveTo(w / 2, 8); x.lineTo(w - 8, h / 2); x.lineTo(w / 2, h - 8); x.lineTo(8, h / 2); x.closePath(); x.stroke();
    });
    carpet.wrapS = carpet.wrapT = THREE.RepeatWrapping;

    // geometry is instanced: one draw call per material
    const BOX = new THREE.BoxGeometry(1, 1, 1), PLANE = new THREE.PlaneGeometry(1, 1);
    const buckets = {};
    const bucket = (name, geo, mat) => (buckets[name] = { geo, mat, list: [], ids: [] });
    ['shell', 'shell2', 'trim', 'wood', 'pillow', 'door', 'glass', 'bin', 'ceil', 'glow', 'lamp', 'light'].forEach(k => bucket(k, BOX, M[k]));
    bucket('cush', BOX, M.cush); bucket('seat', BOX, M.cush); bucket('back', BOX, M.cush);
    bucket('screen', PLANE, M.screen); bucket('win', PLANE, M.win);
    const P = new THREE.Object3D(), C = new THREE.Object3D(); P.add(C);
    const WORLD = { x: 0, z: 0, face: 0 };
    function put(name, base, lx, ly, lz, sx, sy, sz, rx, ry, id) {
      P.position.set(base.x, 0, base.z); P.rotation.set(0, base.face, 0);
      C.position.set(lx, ly, lz); C.rotation.set(rx || 0, ry || 0, 0, 'YXZ'); C.scale.set(sx, sy, sz);
      P.updateMatrixWorld(true); buckets[name].list.push(C.matrixWorld.clone()); buckets[name].ids.push(id === undefined ? -1 : id);
    }

    // seats: the drawing's 4 rows, then the pattern continues (rows 2-4 repeat, so doors on "some" stay on the first row)
    const minX = Math.min(...data.seats.map(s => s.cx - s.w / 2)), maxX = Math.max(...data.seats.map(s => s.cx + s.w / 2));
    const k = SPAN / (maxX - minX), mid = (minX + maxX) / 2;
    const row0 = data.seats.filter(s => s.row === 0).sort((a, b) => a.cx - b.cx);
    aisles = [];
    for (let i = 1; i < row0.length; i++) { const gap = (row0[i].cx - row0[i].w / 2) - (row0[i - 1].cx + row0[i - 1].w / 2); if (gap > 10) aisles.push(((row0[i].cx - row0[i].w / 2 + row0[i - 1].cx + row0[i - 1].w / 2) / 2 - mid) * k); }
    seats3 = [];
    for (let r = 0; r < NROWS; r++) {
      const tr = r < 4 ? r : 1 + ((r - 4) % 3);
      data.seats.filter(s => s.row === tr).sort((a, b) => a.col - b.col).forEach(s => {
        const x = (s.cx - mid) * k, W = s.w * k;
        const side = s.pos === 'win1' || s.pos === 'win2' || s.pos === 'ais2';
        const aisleW = side ? -Math.sign(x) : (Math.sign(x) || 1);           // world side of the aisle / console
        const face = !data.aisle && (s.pos === 'win2' || s.pos === 'mbI') ? Math.PI : 0;   // older Club World: pairs face each other
        seats3.push({ x, z: r * PITCH, W, face, pos: s.pos, row: r, col: s.col, aisleW, door: s.door, name: s.name, svg: r === s.row ? s.g : null });
      });
    }
    seats3.forEach((s, i) => {
      const fl = s.face ? -1 : 1, aS = s.aisleW * fl, W = s.W, cx = -aS * W * 0.07;
      const sh = s.door || data.doors === 'yes' ? 1.22 : 1.04, sw = Math.min(W * 0.6, 0.62);
      put('seat', s, cx, 0.44, 0.1, sw, 0.14, 0.7, 0, 0, i);                       // cushion
      put('trim', s, cx, 0.19, 0.12, sw * 0.8, 0.38, 0.6);                          // base
      put('back', s, cx, 0.86, 0.5, sw, 0.76, 0.12, 0.2, 0, i);                     // backrest, reclined a little
      put('pillow', s, cx, 1.16, 0.5, sw * 0.62, 0.2, 0.08, 0.2);                   // pillow
      put('cush', s, cx, 0.47, -SL / 2 + 0.38, sw * 0.82, 0.05, 0.5);               // ottoman pad
      put('shell2', s, cx, 0.22, -SL / 2 + 0.38, sw * 0.86, 0.44, 0.56);            // ottoman
      put('trim', s, aS * (W / 2 - W * 0.13), 0.33, 0.12, W * 0.22, 0.66, 0.8);     // console
      put('wood', s, aS * (W / 2 - W * 0.13), 0.67, 0.12, W * 0.24, 0.025, 0.84);   // console top
      put('lamp', s, aS * (W / 2 - 0.07), 0.76, 0.42, 0.03, 0.15, 0.03);            // reading lamp
      put('shell', s, 0, sh / 2, SL / 2, W, sh, 0.06);                              // back shell
      put('glow', s, 0, sh + 0.006, SL / 2, W * 0.96, 0.012, 0.07);                 // mood light on the shell
      const sideH = s.pos === 'pair' || s.pos === 'mbI' ? 0.78 : sh * 0.82;   // the wall between a couple is low (its divider slides up)
      put('shell', s, -aS * (W / 2 - 0.025), sideH / 2, 0.02, 0.05, sideH, SL * 0.94);   // side wall (window side / divider)
      put('shell', s, aS * (W / 2 - 0.025), sh / 2, SL / 2 - 0.32, 0.05, sh, 0.64); // aisle wall behind the seat
      put('shell', s, 0, 0.56, -SL / 2 + 0.03, W, 1.12, 0.06);                      // front panel
      const mw = Math.min(W * 0.62, 0.52);
      put('trim', s, cx, 0.9, -SL / 2 + 0.07, mw + 0.035, mw * 0.6 + 0.035, 0.025); // screen bezel
      put('screen', s, cx, 0.9, -SL / 2 + 0.084, mw, mw * 0.6, 1);                  // screen
      if (s.pos === 'pair' || s.pos === 'mbI' || (!data.aisle && s.pos === 'win2')) put('glass', s, -aS * (W / 2 + 0.02), 0.78 + 0.2, 0.05, 0.025, 0.4, SL * 0.8);   // privacy divider (glass)
      if (s.door) {
        const dS = s.door * fl;
        put('door', s, dS * (W / 2 + 0.035), 0.62, -0.28, 0.04, sh - 0.06, 0.72);
        put('glow', s, dS * (W / 2 + 0.035), sh - 0.02, -0.28, 0.045, 0.012, 0.72);
      }
    });

    // the cabin around the seats
    const zF = -SL / 2 - 0.65, zR = (NROWS - 1) * PITCH + SL / 2 + 1.9, len = zR - zF, zM = (zF + zR) / 2;
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(RF, RF, len, 72, 1, true), new THREE.MeshStandardMaterial({ color: 0xe8e4db, roughness: 0.75, side: THREE.BackSide }));
    wall.rotation.x = Math.PI / 2; wall.position.set(0, FY, zM); scene.add(wall);
    carpet.repeat.set(5, len / 1.1);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(6.2, len), new THREE.MeshStandardMaterial({ map: carpet, roughness: 1 }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, zM); scene.add(floor);
    put('ceil', WORLD, 0, 2.32, zM, 3.9, 0.06, len);
    put('light', WORLD, 0, 2.287, zM, 0.42, 0.01, len - 0.6);
    [-1, 1].forEach(sd => {
      put('glow', WORLD, sd * 1.93, 2.24, zM, 0.03, 0.025, len);                    // cove mood light
      for (let z = zF + 0.15; z < zR - 0.6; z += 1.6) {                               // overhead bins
        put('bin', WORLD, sd * 2.3, 1.98, z + 0.78, 0.8, 0.42, 1.54);
        put('trim', WORLD, sd * 1.905, 1.79, z + 0.78, 0.012, 0.03, 1.3);
      }
      for (let z = zF + 0.55; z < zR - 0.4; z += 0.98) put('win', WORLD, sd * 2.905, 1.2, z, 0.3, 0.42, 1, 0, -sd * Math.PI / 2);   // windows
    });
    aisles.forEach(ax => [-0.33, 0.33].forEach(o => put('glow', WORLD, ax + o, 0.006, zM, 0.018, 0.008, len - 0.4)));  // floor path lights
    // front wall: our own brand panel; back: a curtain
    const front = texture(1024, 512, (x, w, h) => {
      const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0d1d33'); g.addColorStop(1, '#060e1a'); x.fillStyle = g; x.fillRect(0, 0, w, h);
      stars(x, w, h, 240);
      x.textAlign = 'center'; x.fillStyle = '#ecc77a'; x.font = '600 92px Oswald, "Arial Narrow", Arial, sans-serif'; x.fillText('JOE COOPER', w / 2, 250);
      x.font = '500 34px Inter, Arial, sans-serif'; x.fillStyle = '#e9edf2'; x.fillText('T R A V E L', w / 2, 304);
      x.strokeStyle = 'rgba(212,168,83,.7)'; x.lineWidth = 2; x.beginPath(); x.moveTo(w / 2 - 170, 340); x.lineTo(w / 2 + 170, 340); x.stroke();
      x.font = '26px Inter, Arial, sans-serif'; x.fillStyle = '#aab7c7'; x.fillText('Business & first class', w / 2, 384);
    });
    const fw = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 3.2), new THREE.MeshStandardMaterial({ map: front, roughness: 0.6, emissive: 0xffffff, emissiveMap: front, emissiveIntensity: 0.35 }));
    fw.position.set(0, 1.25, zF); scene.add(fw);
    const back = texture(512, 256, (x, w, h) => {
      for (let i = 0; i < w; i += 16) { const g = x.createLinearGradient(i, 0, i + 16, 0); g.addColorStop(0, '#16233a'); g.addColorStop(0.5, '#233552'); g.addColorStop(1, '#16233a'); x.fillStyle = g; x.fillRect(i, 0, 16, h); }
    });
    const bw = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 3.2), new THREE.MeshStandardMaterial({ map: back, roughness: 0.9 }));
    bw.position.set(0, 1.25, zR); bw.rotation.y = Math.PI; scene.add(bw);

    // build the instanced meshes
    pickMeshes = [];
    Object.keys(buckets).forEach(n => {
      const b = buckets[n]; if (!b.list.length) return;
      const im = new THREE.InstancedMesh(b.geo, b.mat, b.list.length);
      b.list.forEach((m, i) => im.setMatrixAt(i, m)); im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere();
      im.userData.ids = b.ids; scene.add(im);
      if (n === 'seat' || n === 'back') pickMeshes.push(im);
    });

    // light
    scene.add(new THREE.HemisphereLight(0xfff7ea, 0x3a4256, 1.6));
    const sun = new THREE.DirectionalLight(0xfff1dc, 0.9); sun.position.set(2, 6, -3); scene.add(sun);
    const fill = new THREE.PointLight(0xfff0dc, 2.2, 9, 1.4); fill.position.set(0, 2.1, seats3[startIdx] ? seats3[startIdx].z : 2); scene.add(fill); scene.userData.fill = fill;

    camera = new THREE.PerspectiveCamera(68, 1, 0.05, 60);
    rig = new THREE.Group(); rig.add(camera); scene.add(rig);
    stereo = new THREE.StereoCamera(); stereo.aspect = 0.5; stereo.eyeSep = 0.064;
  }

  // ---------- real cabins: built from the aircraft's own seat map (metres) ----------
  const SEATNAME = { win1: 'window seat', win2: 'window seat', ais2: 'aisle seat', ctr1: 'center seat', pair: 'center pair seat', mbE: 'center aisle seat', mbI: 'center middle seat' };
  const Y3 = 0.6, SF = 0.72, SA = 0.46;   // suites: seat angle, reach to the screen side and to the aisle side (m)
  function zoneTex(kind, L) {
    return texture(256, 512, (x, w, h) => {
      x.fillStyle = { lav: '#dedbd5', closet: '#dcd9d3', galley: '#b7bcc2', kitchen: L.shellIn || '#3a3d44', stairs: '#2b3039' }[kind] || '#dcd9d3';
      x.fillRect(0, 0, w, h);
      x.strokeStyle = 'rgba(0,0,0,.2)'; x.lineWidth = 3; x.textAlign = 'center';
      if (kind === 'lav') {
        rr(x, 22, 30, w - 44, h - 50, 10); x.stroke();
        rr(x, w / 2 - 46, 62, 92, 40, 8); x.fillStyle = '#2a2e35'; x.fill();
        x.fillStyle = '#fff'; x.font = '700 26px Inter, Arial, sans-serif'; x.fillText('WC', w / 2 - 10, 92);
        x.fillStyle = '#3ecf6e'; x.beginPath(); x.arc(w / 2 + 26, 82, 6, 0, 7); x.fill();
        x.fillStyle = '#a9adb3'; rr(x, w - 62, h / 2 - 30, 14, 60, 6); x.fill();
      } else if (kind === 'closet') {
        rr(x, 22, 24, w - 44, h - 44, 8); x.stroke(); x.beginPath(); x.moveTo(w / 2, 24); x.lineTo(w / 2, h - 20); x.stroke();
        x.fillStyle = '#a9adb3'; rr(x, w / 2 - 22, h / 2 - 26, 8, 52, 4); x.fill(); rr(x, w / 2 + 14, h / 2 - 26, 8, 52, 4); x.fill();
      } else if (kind === 'galley') {
        const cw = (w - 32) / 2;
        for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) { rr(x, 20 + c * cw, 20 + r * 62, cw - 8, 54, 5); x.fillStyle = '#c9cdd2'; x.fill(); x.stroke(); x.fillStyle = '#6e737a'; x.fillRect(20 + c * cw + cw / 2 - 18, 20 + r * 62 + 42, 28, 4); }
        x.fillStyle = '#8d9298'; x.fillRect(0, 214, w, 10);
        for (let c = 0; c < 2; c++) { rr(x, 20 + c * cw, 240, cw - 8, h - 262, 6); x.fillStyle = '#c4c8cd'; x.fill(); x.stroke(); x.fillStyle = '#6e737a'; x.fillRect(32 + c * cw, 262, cw - 32, 5); x.fillStyle = '#c0392b'; x.fillRect(34 + c * cw, h - 42, 26, 10); }
      } else if (kind === 'kitchen') {
        x.fillStyle = '#ffe2a8'; x.fillRect(14, 66, w - 28, 4);
        x.fillStyle = '#e9e6df'; x.font = '600 24px Inter, Arial, sans-serif'; x.fillText(L.kitchen || 'Snack bar', w / 2, 50);
        x.fillStyle = 'rgba(255,255,255,.07)'; x.fillRect(14, 70, w - 28, 300);
        x.fillStyle = L.wood || '#6b4a30'; [150, 240, 330].forEach(y => x.fillRect(14, y, w - 28, 8));
        const cols = ['#c0392b', '#e67e22', '#7cb342', '#f1c40f', '#8e44ad', '#2c3e50', '#d35400'];
        for (let i = 0; i < 9; i++) { x.fillStyle = cols[i % 3]; x.beginPath(); x.arc(32 + i * 24, 138, 10, 0, 7); x.fill(); }
        for (let i = 0; i < 8; i++) { x.fillStyle = cols[(i + 3) % cols.length]; x.fillRect(26 + i * 26, 210, 20, 30); }
        for (let i = 0; i < 7; i++) { x.fillStyle = i % 2 ? '#d9e8f2' : '#9fc9a8'; x.fillRect(30 + i * 30, 272, 16, 58); x.fillStyle = '#e9e6df'; x.fillRect(33 + i * 30, 264, 10, 8); }
        x.fillStyle = L.wood || '#6b4a30'; x.fillRect(0, 380, w, 14);
        rr(x, 16, 404, w - 32, h - 420, 6); x.fillStyle = 'rgba(255,255,255,.06)'; x.fill();
      } else if (kind === 'stairs') {
        for (let i = 0; i < 12; i++) { x.fillStyle = i % 2 ? '#3a404b' : '#454c58'; x.fillRect(30, h - 30 - i * 36, w - 60, 32); }
        x.strokeStyle = '#a9adb3'; x.lineWidth = 6; [24, w - 24].forEach(px => { x.beginPath(); x.moveTo(px, h - 20); x.lineTo(px, 60); x.stroke(); });
        x.fillStyle = '#e9e6df'; x.font = '600 26px Inter, Arial, sans-serif'; x.fillText('Stairs', w / 2, 40);
      }
    });
  }

  // the outer shell finish (fine vertical ribs) and the quilted seat back (diamond stitching, or channels)
  const ribTex = c => texture(256, 256, (x, w, h) => {
    x.fillStyle = c; x.fillRect(0, 0, w, h);
    for (let i = 0; i < w; i += 6) { x.fillStyle = 'rgba(255,255,255,.18)'; x.fillRect(i, 0, 2, h); x.fillStyle = 'rgba(0,0,0,.08)'; x.fillRect(i + 3, 0, 1, h); }
  });
  const quiltTex = (c, kind) => texture(256, 256, (x, w, h) => {
    x.fillStyle = c; x.fillRect(0, 0, w, h);
    x.strokeStyle = 'rgba(255,255,255,.1)'; x.lineWidth = 3;
    if (kind === 'channel') { for (let y = 16; y < h; y += 32) { x.beginPath(); x.moveTo(0, y); x.lineTo(w, y); x.stroke(); } return; }
    for (let i = -h; i < w + h; i += 48) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + h, h); x.stroke(); x.beginPath(); x.moveTo(i, h); x.lineTo(i + h, 0); x.stroke(); }
    x.fillStyle = 'rgba(255,255,255,.4)';
    for (let yy = 0; yy <= h; yy += 48) for (let xx = 0; xx <= w; xx += 48) { x.beginPath(); x.arc(xx, yy, 2.2, 0, 7); x.fill(); x.beginPath(); x.arc(xx + 24, yy + 24, 2.2, 0, 7); x.fill(); }
  });

  function buildReal(data) {
    const cfg = data.real, L = data.look || {}, suite = cfg.style !== 'cw', upper = /-u$/.test(cfg.id);
    const RAD = cfg.W / 2 + 0.05, CY = 1.15, wallX = y => Math.sqrt(Math.max(0.01, RAD * RAD - (y - CY) * (y - CY)));
    const fr = cfg.first && cfg.first.length ? cfg.first[cfg.first.length - 1] : null;
    const zF = fr ? fr[0] + fr[1] : 0.05, zB = cfg.len, len = zB - zF, zM = (zF + zB) / 2;
    const exits = cfg.zones.filter(z => z.exit);
    const inExit = (z, m) => exits.some(e => z > e.z - m && z < e.z + e.len + m);
    scene = new THREE.Scene();
    const night = !!L.night;   // a night flight: stars in the windows, cabin lights low, the ambient lines carry the light
    scene.background = new THREE.Color(0x0b1220);
    scene.fog = night ? new THREE.Fog(0x0b1424, 12, 40) : new THREE.Fog(0xd9dcdf, 15, 48);
    const col = (k, d) => new THREE.Color(L[k] || d);
    const std = (c, r, m) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m || 0 });
    const M = {
      seat: std(col('seat', '#2f3d5c'), 0.9), shell: std(col('shell', '#e3e0da'), 0.45, 0.05), shellIn: std(col('shellIn', '#3a3d44'), 0.6),
      wood: std(col('wood', '#6a543d'), 0.42), trim: std(col('trim', '#a9adb3'), 0.32, 0.55), pillow: std(col('pillow', '#f3efe7'), 1),
      door: std(new THREE.Color('#c9ccd0'), 0.45, 0.1),
      bin: new THREE.MeshStandardMaterial({ color: 0xf1f0ec, roughness: 0.5, emissive: 0x3c3b38 }),
      ceil: new THREE.MeshStandardMaterial({ color: 0xf3f2ee, roughness: 0.6, emissive: 0x777672 }),
      glow: new THREE.MeshBasicMaterial({ color: col('mood', '#7ff0f4'), toneMapped: false }), lamp: new THREE.MeshBasicMaterial({ color: 0xffe2a8 }),
      light: new THREE.MeshBasicMaterial({ color: 0xfff6e8 }), screen: new THREE.MeshBasicMaterial({ map: ifeTex(data), toneMapped: false })
    };
    // windows: a frame with a hole, and the sky behind it (clouds drift past: see frame())
    M.frame = new THREE.MeshStandardMaterial({ roughness: 0.55, alphaTest: 0.5, map: texture(128, 184, (x, w, h) => {
      rr(x, 0, 0, w, h, 56); x.fillStyle = '#ebe9e4'; x.fill();
      rr(x, 9, 9, w - 18, h - 18, 48); x.fillStyle = '#d3d0c9'; x.fill();
      x.globalCompositeOperation = 'destination-out'; rr(x, 19, 19, w - 38, h - 38, 39); x.fill(); x.globalCompositeOperation = 'source-over';
    }) });
    const sky = night ? texture(1024, 256, (x, w, h) => {
      const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#02050d'); g.addColorStop(0.55, '#0a1838'); g.addColorStop(0.8, '#24407a'); g.addColorStop(0.9, '#d9a35c'); g.addColorStop(1, '#3a2a3a');
      x.fillStyle = g; x.fillRect(0, 0, w, h); stars(x, w, h, 420, 0.78);
    }) : texture(1024, 256, (x, w, h) => {
      const g = x.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#1d5bb5'); g.addColorStop(0.42, '#5f9fe3'); g.addColorStop(0.6, '#cfe3f6'); g.addColorStop(1, '#f4f7fa');
      x.fillStyle = g; x.fillRect(0, 0, w, h);
      const puff = (cx, cy, rx, ry, a) => [cx - w, cx, cx + w].forEach(px => {
        x.save(); x.translate(px, cy); x.scale(1, ry / rx);
        const gg = x.createRadialGradient(0, 0, 1, 0, 0, rx); gg.addColorStop(0, 'rgba(255,255,255,' + a + ')'); gg.addColorStop(0.6, 'rgba(248,251,255,' + (a * 0.7) + ')'); gg.addColorStop(1, 'rgba(255,255,255,0)');
        x.fillStyle = gg; x.beginPath(); x.arc(0, 0, rx, 0, 7); x.fill(); x.restore();
      });
      for (let i = 0; i < 150; i++) puff(Math.random() * w, h * (0.66 + Math.random() * 0.34), 18 + Math.random() * 46, 7 + Math.random() * 12, 0.75 + Math.random() * 0.25);
      for (let i = 0; i < 10; i++) puff(Math.random() * w, h * (0.1 + Math.random() * 0.25), 40 + Math.random() * 60, 3 + Math.random() * 3, 0.35);
    });
    sky.wrapS = THREE.RepeatWrapping; sky.repeat.set(0.14, 1);
    const sky2 = sky.clone(); sky2.needsUpdate = true;
    M.skyL = new THREE.MeshBasicMaterial({ map: sky, toneMapped: false }); M.skyR = new THREE.MeshBasicMaterial({ map: sky2, toneMapped: false });
    scene.userData.sky = [sky, sky2];
    // overhead bins: curved doors with a latch; underneath them the reading lights, air nozzles and the seatbelt sign
    const binDoor = new THREE.MeshStandardMaterial({ roughness: 0.4, emissive: 0xffffff, emissiveIntensity: night ? 0.05 : 0.16, map: texture(512, 160, (x, w, h) => {
      const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#e2e0db'); g.addColorStop(0.45, '#f8f7f4'); g.addColorStop(1, '#d6d3cd'); x.fillStyle = g; x.fillRect(0, 0, w, h);
      x.strokeStyle = 'rgba(0,0,0,.22)'; x.lineWidth = 4; x.strokeRect(2, 2, w - 4, h - 4);
      x.fillStyle = 'rgba(255,255,255,.55)'; x.fillRect(8, h * 0.3, w - 16, 2);
      rr(x, w / 2 - 50, h - 44, 100, 24, 12); x.fillStyle = '#50555d'; x.fill();
      rr(x, w / 2 - 42, h - 39, 84, 14, 7); x.fillStyle = '#9aa0a8'; x.fill();
    }) });
    binDoor.emissiveMap = binDoor.map;
    const psu = new THREE.MeshStandardMaterial({ roughness: 0.6, emissive: 0xffffff, emissiveIntensity: night ? 0.14 : 0.42, map: texture(256, 512, (x, w, h) => {
      x.fillStyle = '#e4e2dd'; x.fillRect(0, 0, w, h);
      x.strokeStyle = 'rgba(0,0,0,.16)'; x.lineWidth = 3; x.strokeRect(2, 2, w - 4, h - 4);
      rr(x, w / 2 - 52, 34, 104, h - 68, 14); x.fillStyle = '#cfccc6'; x.fill();
      const lamp = cy => { const gg = x.createRadialGradient(w / 2, cy, 2, w / 2, cy, 24); gg.addColorStop(0, '#fffbe6'); gg.addColorStop(0.5, '#ffe2a0'); gg.addColorStop(1, 'rgba(255,226,160,0)'); x.fillStyle = gg; x.beginPath(); x.arc(w / 2, cy, 24, 0, 7); x.fill(); x.strokeStyle = '#9a978f'; x.lineWidth = 2; x.beginPath(); x.arc(w / 2, cy, 13, 0, 7); x.stroke(); };
      const nozzle = (cx, cy) => { x.fillStyle = '#8e9299'; x.beginPath(); x.arc(cx, cy, 11, 0, 7); x.fill(); x.fillStyle = '#3d4148'; x.beginPath(); x.arc(cx, cy, 5, 0, 7); x.fill(); };
      lamp(108); lamp(h - 108); [190, h - 190].forEach(cy => { nozzle(w / 2 - 24, cy); nozzle(w / 2 + 24, cy); });
      rr(x, w / 2 - 40, h / 2 - 22, 80, 44, 8); x.fillStyle = '#2a2e35'; x.fill();
      x.strokeStyle = '#f4f1e6'; x.lineWidth = 3; x.strokeRect(w / 2 - 31, h / 2 - 6, 18, 12); x.beginPath(); x.moveTo(w / 2 - 37, h / 2); x.lineTo(w / 2 - 31, h / 2); x.moveTo(w / 2 - 13, h / 2); x.lineTo(w / 2 - 6, h / 2); x.stroke();   // seatbelt sign
      x.beginPath(); x.arc(w / 2 + 20, h / 2, 12, 0, 7); x.moveTo(w / 2 + 12, h / 2 - 8); x.lineTo(w / 2 + 28, h / 2 + 8); x.stroke();   // no smoking
    }) });
    psu.emissiveMap = psu.map;
    M.bin = [binDoor, binDoor, M.bin, psu, M.bin, M.bin];
    // the suite: quilted seat back, light-grey tops, ribbed silver-grey outside and charcoal inside the walls
    M.back = new THREE.MeshStandardMaterial({ map: quiltTex(L.seat || '#2f3d5c', L.quilt), roughness: 0.85 });
    M.top = std(col('top', '#a9adb3'), 0.35, 0.25);
    const outM = new THREE.MeshStandardMaterial({ map: ribTex(L.shellOut || L.shell || '#e3e0da'), roughness: 0.4, metalness: 0.12 });
    M.shellAP = [outM, M.shellIn, M.shellIn, M.shellIn, M.shellIn, M.shellIn];   // outside faces +x (aisle on the right)
    M.shellAN = [M.shellIn, outM, M.shellIn, M.shellIn, M.shellIn, M.shellIn];   // outside faces -x
    M.shellR = [M.shellIn, M.shellIn, M.shellIn, M.shellIn, outM, M.shellIn];    // outside faces the suite behind

    const BOX = new THREE.BoxGeometry(1, 1, 1), PLANE = new THREE.PlaneGeometry(1, 1);
    const buckets = {};
    const bucket = (name, geo, mat) => (buckets[name] = { geo, mat, list: [], ids: [] });
    ['shell', 'shellIn', 'trim', 'wood', 'pillow', 'door', 'bin', 'ceil', 'glow', 'lamp', 'light', 'top', 'shellAP', 'shellAN', 'shellR'].forEach(k => bucket(k, BOX, M[k]));
    bucket('cush', BOX, M.seat); bucket('seat', BOX, M.seat); bucket('back', BOX, M.back);
    ['screen', 'frame', 'skyL', 'skyR'].forEach(k => bucket(k, PLANE, M[k]));
    const P = new THREE.Object3D(), C = new THREE.Object3D(); P.add(C);
    const W0 = { x: 0, z: 0, face: 0 };
    function put(name, base, lx, ly, lz, sx, sy, sz, rx, ry, id) {
      P.position.set(base.x, 0, base.z); P.rotation.set(0, base.face, 0);
      C.position.set(lx, ly, lz); C.rotation.set(rx || 0, ry || 0, 0, 'YXZ'); C.scale.set(sx, sy, sz);
      P.updateMatrixWorld(true); buckets[name].list.push(C.matrixWorld.clone()); buckets[name].ids.push(id === undefined ? -1 : id);
    }

    // ----- the seats, where the seat map puts them -----
    const winX = wallX(1.12) - SF, pairX = SF + 0.01;
    seats3 = cfg.seats.map(([n, x, z, yw, pos, ds]) => {
      const sd = Math.sign(x) || 1, back = !suite && Math.abs(yw) > 1;
      let ox = x, oz = z, y3 = yw;
      if (suite) { y3 = Math.sign(yw) * Y3; oz = z + 0.1; if (pos === 'win1') ox = sd * winX; else if (pos === 'pair') ox = sd * pairX; }
      const word = suite && pos === 'win1' ? 'window suite' : suite && pos === 'pair' ? 'center pair suite' : SEATNAME[pos];
      return { real: true, n, rowN: parseInt(n, 10), letter: n.replace(/^\d+/, ''), x: ox, z: oz, zc: z, yaw: y3, pos, a: ds, sd, back,
               eyeY: 1.12, eyeZ: suite ? 0.24 : 0.26, name: 'Seat ' + n, label: 'Seat ' + n + ' · ' + word + (back ? ' · faces backward' : ''),
               svg: data.mapEl.querySelector('.st[data-seat="' + n + '"]') };
    }).sort((p, q) => p.rowN - q.rowN || p.x - q.x);
    if (suite && seats3.some(s => s.pos === 'pair') && seats3.some(s => s.pos === 'win1')) { const c = (winX - SA + pairX + SA) / 2; aisles = [-c, c]; }
    else aisles = cfg.aisles.slice();
    const pitch = suite ? 1.07 : 1.9;
    seats3.forEach((s, i) => {
      const B = { x: s.x, z: s.z, face: s.yaw }, O = { x: s.x, z: s.z, face: 0 }, a = s.a;
      const firstInCol = !seats3.some(t => t.letter === s.letter && Math.abs(t.zc - (s.zc - pitch)) < 0.3);
      if (suite) {
        // the seat, angled (herringbone): the window seats toward the window, the center pair toward each other
        // (design from our licensed Club Suite photo: charcoal inside, quilted seat, white headrest cover, walnut band, grey tops)
        put('shellIn', B, 0, 0.16, 0.06, 0.4, 0.32, 0.56);                    // seat base
        put('seat', B, 0, 0.41, 0.05, 0.44, 0.13, 0.62, 0, 0, i);             // cushion
        put('back', B, 0, 0.82, 0.4, 0.44, 0.74, 0.11, 0.18, 0, i);          // quilted backrest, reclined a little
        put('pillow', B, 0, 1.06, 0.443, 0.42, 0.27, 0.15, 0.18);          // white headrest cover
        put('cush', B, a * 0.26, 0.6, 0.05, 0.06, 0.07, 0.5);                // aisle-side armrest
        put('shellIn', B, a * 0.26, 0.29, 0.05, 0.06, 0.54, 0.5);
        put('trim', B, a * 0.292, 0.6, 0.05, 0.004, 0.02, 0.5);              // silver line on the armrest
        put('top', B, 0, 0.45, -0.62, 0.32, 0.08, 0.26);                     // ottoman: light-grey pad
        put('shellIn', B, 0, 0.2, -0.62, 0.3, 0.4, 0.24);
        put('glow', B, 0, 0.05, -0.495, 0.24, 0.025, 0.004);                 // blue light in the footwell
        put('shellIn', B, 0, 0.31, -0.86, 0.36, 0.62, 0.2);                  // console under the screen
        put('wood', B, 0, 0.5, -0.758, 0.36, 0.13, 0.006);                   // walnut band
        put('top', B, 0, 0.63, -0.86, 0.37, 0.02, 0.2);                      // grey table top
        put('trim', B, 0, 0.641, -0.758, 0.37, 0.006, 0.006);
        put('shellIn', B, 0, 1.08, -0.975, 0.42, 0.62, 0.03);                // the screen, on its silver frame
        put('trim', B, 0, 1.08, -0.958, 0.4, 0.252, 0.012);
        put('screen', B, 0, 1.08, -0.951, 0.37, 0.222, 1);
        // the wing between this seat's screen and the suite ahead: the side table of the seat ahead, then a privacy wall
        put('shellIn', B, a * 0.3, 0.34, -0.83, 0.1, 0.68, 0.74);
        put('top', B, a * 0.3, 0.69, -0.83, 0.11, 0.02, 0.74);
        put('wood', B, a * 0.352, 0.52, -0.83, 0.005, 0.12, 0.7);
        put('shellIn', B, a * 0.265, 0.95, -0.83, 0.03, 0.54, 0.74);
        put('trim', B, a * 0.265, 1.224, -0.83, 0.034, 0.01, 0.74);
        put('glow', B, a * 0.356, 0.67, -0.83, 0.006, 0.01, 0.7);
        // the suite walls: silver-grey ribbed outside, charcoal inside, silver edges; the door is open (slid back)
        put(a > 0 ? 'shellAP' : 'shellAN', O, a * SA, 0.6, 0.23, 0.04, 1.2, 0.66);
        put('trim', O, a * SA, 1.205, 0.23, 0.046, 0.012, 0.66);
        put('door', O, a * (SA - 0.035), 0.6, 0.2, 0.025, 1.12, 0.5);
        put('glow', O, a * (SA - 0.028), 1.16, 0.23, 0.006, 0.012, 0.62);     // ambient line inside the suite
        put('shellR', O, a * (SA - 0.02) / 2, 0.6, 0.57, SA + 0.02, 1.2, 0.03);
        put('trim', O, a * (SA - 0.02) / 2, 1.205, 0.57, SA + 0.02, 0.012, 0.036);
        put('trim', O, a * 0.3, 1.0, 0.553, 0.075, 0.075, 0.01);              // round reading light
        put('lamp', O, a * 0.3, 1.0, 0.547, 0.04, 0.04, 0.01);
        if (s.pos === 'pair' && s.sd < 0) put('shellIn', { x: 0, z: s.z, face: 0 }, 0, 0.52, 0.03, 0.03, 1.04, 1.06);   // divider between the pair
        if (firstInCol) put('shellR', O, a * (SA - 0.74) / 2, 0.75, -1.22, 1.2, 1.5, 0.1);   // bulkhead in front of the first row
      } else {
        // Club World style: seats face forward or backward, pairs side by side with a privacy screen
        put('trim', B, 0, 0.16, 0.1, 0.42, 0.32, 0.56);
        put('seat', B, 0, 0.42, 0.06, 0.5, 0.13, 0.6, 0, 0, i);
        put('back', B, 0, 0.83, 0.4, 0.5, 0.74, 0.11, 0.2, 0, i);
        put('pillow', B, 0, 1.07, 0.448, 0.48, 0.27, 0.15, 0.2);           // white headrest cover
        put('cush', B, 0.27, 0.58, 0.08, 0.05, 0.08, 0.5); put('cush', B, -0.27, 0.58, 0.08, 0.05, 0.08, 0.5);
        put('shell', B, 0, 0.62, 0.52, 0.6, 1.24, 0.05);                      // the tall shell around the head
        put('shell', B, 0.3, 0.62, 0.36, 0.03, 1.24, 0.34); put('shell', B, -0.3, 0.62, 0.36, 0.03, 1.24, 0.34);
        put('shellIn', B, 0, 0.19, -0.8, 0.4, 0.38, 0.38);                    // footstool
        put('cush', B, 0, 0.41, -0.8, 0.4, 0.06, 0.38);
        put('trim', B, 0.21, 0.62, -0.55, 0.02, 0.5, 0.02);                   // screen on its arm
        put('shellIn', B, 0.12, 0.92, -0.55, 0.3, 0.2, 0.02);
        put('screen', B, 0.12, 0.92, -0.538, 0.27, 0.16, 1);
        put('lamp', B, 0.27, 0.95, 0.4, 0.025, 0.12, 0.025);
        if (!s.back) {
          const t = seats3.find(u => u.back && Math.abs(u.x - s.x) < 0.75 && s.zc - u.zc > 0.6 && s.zc - u.zc < 1.1);
          if (t) put('shellIn', { x: (s.x + t.x) / 2, z: (s.z + t.z) / 2, face: 0 }, 0, 0.56, 0, 0.03, 1.12, s.z - t.z + 0.9);
        }
      }
    });

    // ----- galleys, washrooms, snack bar, closets, stairs: where the map has them -----
    const ext = s => suite ? [1.3, 0.62] : s.back ? [0.6, 1.04] : [1.04, 0.6];   // how far a seat reaches forward / back
    const span = s => suite ? [s.x + Math.min(-s.a * 0.74, s.a * SA), s.x + Math.max(-s.a * 0.74, s.a * SA)] : [s.x - 0.32, s.x + 0.32];
    const texCache = {}, sideM = M.shell, ZH = 2.15;
    cfg.zones.forEach(zn => {
      if (zn.exit) return;
      zn.items.forEach(([kind, x0, x1]) => {
        let zs = zn.z + 0.08, ze = zn.z + zn.len - 0.08;
        seats3.forEach(s => {
          const sp = span(s), e = ext(s); if (sp[1] < x0 || sp[0] > x1) return;
          if (s.z > zs) ze = Math.min(ze, s.z - e[0]); else zs = Math.max(zs, s.z + e[1]);
        });
        if (ze - zs < 0.25) return;
        if (!texCache[kind]) texCache[kind] = new THREE.MeshStandardMaterial({ map: zoneTex(kind, L), roughness: 0.55 });
        const h = kind === 'stairs' ? 2.3 : ZH;
        const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, h, ze - zs), [sideM, sideM, sideM, sideM, texCache[kind], texCache[kind]]);
        m.position.set((x0 + x1) / 2, h / 2, (zs + ze) / 2); scene.add(m);
      });
    });
    // exits: the doors, with EXIT signs over the aisles
    const doorM = new THREE.MeshStandardMaterial({ roughness: 0.5, map: texture(256, 512, (x, w, h) => {
      x.fillStyle = '#1b1e24'; x.fillRect(0, 0, w, 52); x.fillStyle = '#ff3b30'; x.font = '700 34px Inter, Arial, sans-serif'; x.textAlign = 'center'; x.fillText('EXIT', w / 2, 38);
      x.fillStyle = '#d6d4cf'; x.fillRect(0, 52, w, h - 52);
      rr(x, 16, 66, w - 32, h - 80, 26); x.fillStyle = '#e4e2dd'; x.fill(); x.strokeStyle = 'rgba(0,0,0,.25)'; x.lineWidth = 3; x.stroke();
      rr(x, w / 2 - 34, 150, 68, 92, 30); const g = x.createLinearGradient(0, 150, 0, 242); g.addColorStop(0, '#3f7fd6'); g.addColorStop(1, '#dbe9f6'); x.fillStyle = g; x.fill(); x.stroke();
      x.fillStyle = '#9da2a9'; rr(x, w / 2 - 50, 300, 100, 16, 8); x.fill();
      x.fillStyle = '#c8ccd1'; rr(x, 40, h - 120, w - 80, 70, 8); x.fill(); x.fillStyle = '#c0392b'; x.fillRect(48, h - 112, 60, 8);
    }) });
    const signM = new THREE.MeshBasicMaterial({ toneMapped: false, map: texture(256, 96, (x, w, h) => {
      x.fillStyle = '#111317'; x.fillRect(0, 0, w, h); x.fillStyle = '#ff3b30'; x.shadowColor = '#ff3b30'; x.shadowBlur = 12;
      x.font = '700 58px Inter, Arial, sans-serif'; x.textAlign = 'center'; x.fillText('EXIT', w / 2, 68);
    }) });
    const PL = new THREE.PlaneGeometry(1, 1), xd = wallX(0.05) - 0.06;
    exits.forEach(zn => {
      const zc = zn.z + zn.len / 2;
      [-1, 1].forEach(sd => { const m = new THREE.Mesh(PL, doorM); m.scale.set(1.0, 2.1, 1); m.position.set(sd * xd, 1.1, zc); m.rotation.y = -sd * Math.PI / 2; scene.add(m); });
      aisles.forEach(ax => [0, Math.PI].forEach(r => { const m = new THREE.Mesh(PL, signM); m.scale.set(0.34, 0.13, 1); m.position.set(ax, 2.28, zc + (r ? -0.004 : 0.004)); m.rotation.y = r; scene.add(m); }));
    });

    // ----- the cabin: fuselage, floor, ceiling, bins, windows -----
    const wallTex = texture(512, 256, (x, w, h) => {
      x.fillStyle = '#ecebe7'; x.fillRect(0, 0, w, h);
      x.fillStyle = 'rgba(0,0,0,.08)'; x.fillRect(0, 0, w, 3); x.fillStyle = 'rgba(255,255,255,.4)'; x.fillRect(0, 4, w, 2);   // panel joints
    });
    wallTex.wrapT = THREE.RepeatWrapping; wallTex.repeat.set(1, len / 1.06);
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(RAD, RAD, len, 96, 1, true), new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.7, side: THREE.BackSide }));
    wall.rotation.x = Math.PI / 2; wall.position.set(0, CY, zM); scene.add(wall);
    const carpet = texture(256, 256, (x, w, h) => {
      x.fillStyle = L.carpet || '#1c283c'; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 3000; i++) { x.fillStyle = 'rgba(255,255,255,' + (Math.random() * 0.05) + ')'; x.fillRect(Math.random() * w, Math.random() * h, 1, 1); }
      x.strokeStyle = 'rgba(255,255,255,.045)'; x.lineWidth = 2; for (let i = -h; i < w; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + h, h); x.stroke(); }
    });
    carpet.wrapS = carpet.wrapT = THREE.RepeatWrapping;
    const fw = 2 * wallX(0) + 0.2; carpet.repeat.set(fw / 1.2, len / 1.2);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(fw, len), new THREE.MeshStandardMaterial({ map: carpet, roughness: 1 }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, zM); scene.add(floor);
    // ----- the upper cabin: a curved, lit ceiling and the mood lighting lines (the airline's ambient color) -----
    const MOODC = L.mood || '#7ff0f4';
    const binIn = wallX(1.85) - 0.78, centerBins = !upper && seats3.some(s => Math.abs(s.x) < 1.0);
    const ceilTex = texture(512, 512, (x, w, h) => {
      x.fillStyle = '#eceae6'; x.fillRect(0, 0, w, h);
      x.globalAlpha = 0.75;
      [[0, 1], [w, -1]].forEach(([x0, d]) => { const g = x.createLinearGradient(x0, 0, x0 + d * w * 0.34, 0); g.addColorStop(0, MOODC); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(d > 0 ? 0 : w - w * 0.34, 0, w * 0.34, h); });
      x.globalAlpha = 1;
      x.fillStyle = 'rgba(0,0,0,.09)'; x.fillRect(0, 0, w, 3);                                                       // panel joints
      const g2 = x.createLinearGradient(w / 2 - 50, 0, w / 2 + 50, 0); g2.addColorStop(0, 'rgba(255,250,236,0)'); g2.addColorStop(0.5, 'rgba(255,251,240,1)'); g2.addColorStop(1, 'rgba(255,250,236,0)');
      x.fillStyle = g2; x.fillRect(w / 2 - 50, 0, 100, h);                                                            // soft light down the middle
      x.fillStyle = 'rgba(70,74,82,.3)'; [w * 0.33, w * 0.67].forEach(ux => { for (let i = 0; i < 4; i++) x.fillRect(ux - 26, h * 0.42 + i * 10, 52, 3); });   // air outlets
      [w * 0.22, w * 0.78].forEach(ux => [h * 0.2, h * 0.7].forEach(vy => { const gg = x.createRadialGradient(ux, vy, 1, ux, vy, 14); gg.addColorStop(0, '#fffbea'); gg.addColorStop(0.5, 'rgba(255,240,200,.7)'); gg.addColorStop(1, 'rgba(255,240,200,0)'); x.fillStyle = gg; x.beginPath(); x.arc(ux, vy, 14, 0, 7); x.fill(); }));   // downlights
    });
    ceilTex.wrapT = THREE.RepeatWrapping; ceilTex.repeat.set(1, len / 2.12);
    const hw = binIn - 0.03, rise = 0.3, archTop = 2.58, Rr = (hw * hw + rise * rise) / (2 * rise), th = Math.asin(Math.min(1, hw / Rr));
    const arch = new THREE.Mesh(new THREE.CylinderGeometry(Rr, Rr, len, 32, 1, true, Math.PI - th, 2 * th),
      new THREE.MeshStandardMaterial({ map: ceilTex, emissive: 0xffffff, emissiveMap: ceilTex, emissiveIntensity: night ? 0.12 : 0.55, roughness: 0.7, side: THREE.BackSide }));
    arch.rotation.x = Math.PI / 2; arch.position.set(0, archTop - Rr, zM); scene.add(arch);
    // soft washes of light from the lines: down the side wall under the bins, up the ceiling above the center bins
    const haloTex = up => texture(8, 256, (x, w, h) => { const g = x.createLinearGradient(0, up ? h : 0, 0, up ? 0 : h); g.addColorStop(0, '#ffffff'); g.addColorStop(0.12, '#a0a0a0'); g.addColorStop(0.45, '#2c2c2c'); g.addColorStop(1, '#000000'); x.fillStyle = g; x.fillRect(0, 0, w, h); });
    const haloM = up => new THREE.MeshBasicMaterial({ map: haloTex(up), color: new THREE.Color(MOODC), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    const hDown = haloM(false), hUp = haloM(true);
    const halo = (mt, x, y, h, op) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(len - 0.3, h), op === 1 ? mt : mt.clone()); if (op !== 1) m.material.opacity = op; m.position.set(x, y, zM); m.rotation.y = Math.PI / 2; scene.add(m); };
    [-1, 1].forEach(sd => {
      const xw = wallX(1.83) - 0.03;
      halo(hDown, sd * xw, 1.625, 0.41, 1);                                            // wash on the side wall, above the windows
      put('glow', W0, sd * (xw - 0.01), 1.835, zM, 0.03, 0.018, len - 0.2);           // the line under the bins, by the wall
      put('glow', W0, sd * (binIn - 0.005), 2.272, zM, 0.02, 0.022, len - 0.2);         // the cove line on top of the bins
      if (centerBins) { put('glow', W0, sd * 0.765, 2.338, zM, 0.02, 0.02, len - 0.2); halo(hUp, sd * 0.77, 2.43, 0.18, 0.8); }
    });
    [-1, 1].forEach(sd => {
      for (let z = zF + 0.1; z < zB - 0.6; z += 1.6) {
        const zc = z + 0.78; if (inExit(zc, 0.7)) continue;
        put('bin', W0, sd * (binIn + 0.4), 2.06, zc, 0.8, 0.44, 1.54);
        put('trim', W0, sd * binIn, 1.845, zc, 0.012, 0.03, 1.3);
        if (centerBins && sd < 0) { put('bin', W0, 0, 2.12, zc, 1.5, 0.42, 1.54); [-0.75, 0.75].forEach(cx => put('trim', W0, cx, 1.915, zc, 0.012, 0.03, 1.3)); }
      }
      put('glow', W0, sd * binIn, 1.83, zM, 0.03, 0.02, len - 0.2);
      if (centerBins) put('glow', W0, sd * 0.75, 1.9, zM, 0.03, 0.02, len - 0.2);
      const wx = wallX(1.2) - 0.02;
      for (let z = zF + 0.45; z < zB - 0.3; z += 0.53) {
        if (inExit(z, 0.12)) continue;
        put('frame', W0, sd * wx, 1.2, z, 0.27, 0.39, 1, 0, -sd * Math.PI / 2);
        put(sd < 0 ? 'skyL' : 'skyR', W0, sd * (wx + 0.008), 1.2, z, 0.2, 0.32, 1, 0, -sd * Math.PI / 2);
      }
    });
    aisles.forEach(ax => [-0.24, 0.24].forEach(o => put('glow', W0, ax + o, 0.006, zM, 0.016, 0.008, len - 0.4)));   // floor path lights
    // front and back walls: curtains over the aisles (First or the galley in front, the next cabin behind)
    const bulk = label => texture(1024, 512, (x, w, h) => {
      x.fillStyle = '#e4e2dd'; x.fillRect(0, 0, w, h);
      x.strokeStyle = 'rgba(0,0,0,.07)'; x.lineWidth = 2; for (let i = 1; i < 8; i++) { x.beginPath(); x.moveTo(i * w / 8, 0); x.lineTo(i * w / 8, h); x.stroke(); }
      const top = h * (1 - 2.12 / 2.6);
      aisles.forEach(ax => {
        const cx = (ax + RAD) / (2 * RAD) * w, cw = 0.66 / (2 * RAD) * w;
        for (let i = 0; i < cw; i += 8) { const g = x.createLinearGradient(cx - cw / 2 + i, 0, cx - cw / 2 + i + 8, 0); g.addColorStop(0, '#272b33'); g.addColorStop(0.5, '#454b57'); g.addColorStop(1, '#272b33'); x.fillStyle = g; x.fillRect(cx - cw / 2 + i, top, 8, h - top); }
        if (label) { x.fillStyle = '#2a2e35'; x.fillRect(cx - 50, top - 34, 100, 26); x.fillStyle = '#e9e6df'; x.font = '600 17px Inter, Arial, sans-serif'; x.textAlign = 'center'; x.fillText(label, cx, top - 15); }
      });
    });
    const fwall = new THREE.Mesh(new THREE.PlaneGeometry(2 * RAD, 2.6), new THREE.MeshStandardMaterial({ map: bulk(fr ? 'First' : ''), roughness: 0.7 }));
    fwall.position.set(0, 1.3, zF); scene.add(fwall);
    const bwall = new THREE.Mesh(new THREE.PlaneGeometry(2 * RAD, 2.6), new THREE.MeshStandardMaterial({ map: bulk(''), roughness: 0.7 }));
    bwall.position.set(0, 1.3, zB); bwall.rotation.y = Math.PI; scene.add(bwall);

    pickMeshes = [];
    Object.keys(buckets).forEach(n => {
      const b = buckets[n]; if (!b.list.length) return;
      const im = new THREE.InstancedMesh(b.geo, b.mat, b.list.length);
      b.list.forEach((m, i) => im.setMatrixAt(i, m)); im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere();
      im.userData.ids = b.ids; scene.add(im);
      if (n === 'seat' || n === 'back') pickMeshes.push(im);
    });
    scene.add(new THREE.HemisphereLight(0xfff8ee, 0x4a5262, night ? 0.45 : 1.55));
    const sun = new THREE.DirectionalLight(0xfff4e2, night ? 0.2 : 0.7); sun.position.set(-3, 6, -2); scene.add(sun);
    const fill = new THREE.PointLight(0xfff0dc, 2.0, 7, 1.4); fill.position.set(0, 2.0, zM); scene.add(fill); scene.userData.fill = fill;
    camera = new THREE.PerspectiveCamera(68, 1, 0.03, 60);
    rig = new THREE.Group(); rig.add(camera); scene.add(rig);
    stereo = new THREE.StereoCamera(); stereo.aspect = 0.5; stereo.eyeSep = 0.064;
  }

  // ---------- dinner on the table (our own simple 3D food: the menu text comes from the airline's published service) ----------
  let mealOn = false, mealG = null;
  // the table faces you: +z is your side, -z the far side. L.mealStyle: western (default) | japanese | mezze | tea;
  // L.dessert 'sundae'; L.mealExtra 'cheese' | 'house' (KLM's Delft Blue house). Food shapes are simple and our own.
  function makeMeal() {
    const g = new THREE.Group(), L = (info && info.look) || {}, st = L.mealStyle || 'western';
    const mat = (c, r, extra) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: r }, extra || {}));
    const m = (geo, mt, x, y, z, f) => { const o = new THREE.Mesh(geo, mt); o.position.set(x, y, z); if (f) f(o); g.add(o); return o; };
    const cyl = (rt, rb, h, seg, open) => new THREE.CylinderGeometry(rt, rb, h, seg || 32, 1, !!open);
    const box = (a, b, c) => new THREE.BoxGeometry(a, b, c), ball = (r, s) => new THREE.SphereGeometry(r, s || 16, s ? s / 2 : 10);
    const wood = mat(L.wood || '#6b4a30', 0.4), white = mat(0xf7f6f2, 0.35), silver = mat(0xd0d3d8, 0.25, { metalness: 0.9 }),
      glass = mat(0xdfeaf2, 0.05, { transparent: true, opacity: 0.28 }), T = 0.72, top = T + 0.017;
    const liquid = (c, o) => mat(c, 0.1, { transparent: true, opacity: o || 0.85 });
    m(box(0.56, 0.025, 0.4), wood, 0, T, 0);                                         // table
    m(box(0.52, 0.004, 0.36), mat(0xfbfaf7, 0.9), 0, T + 0.0145, 0);                  // tablecloth
    if (st !== 'japanese') m(box(0.09, 0.012, 0.12), mat(0x2e3b55, 0.9), -0.215, top + 0.006, 0.07);   // napkin
    const flute = (x, z) => {                                                       // sparkling wine
      m(cyl(0.03, 0.03, 0.003, 24), glass, x, top + 0.002, z); m(cyl(0.004, 0.004, 0.09, 8), glass, x, top + 0.047, z);
      m(cyl(0.026, 0.017, 0.15, 24, true), glass, x, top + 0.167, z); m(cyl(0.0235, 0.017, 0.11, 24), liquid(0xf1dc9a), x, top + 0.147, z);
    };
    const water = (x, z) => { m(cyl(0.032, 0.028, 0.1, 24, true), glass, x, top + 0.05, z); m(cyl(0.029, 0.027, 0.07, 24), liquid(0xe8f2f8, 0.35), x, top + 0.035, z); };
    const cutlery = () => { m(box(0.014, 0.003, 0.18), silver, -0.145, top + 0.002, 0.04); m(box(0.012, 0.003, 0.18), silver, 0.145, top + 0.002, 0.04); };
    const bread = () => { m(cyl(0.055, 0.05, 0.01), white, -0.19, top + 0.005, -0.1); m(ball(0.035), mat(0xc58b4c, 0.75), -0.19, top + 0.027, -0.1, o => o.scale.set(1.1, 0.72, 0.9)); };
    const bowl = (r, h, c, x, z, fill, y0) => { const y = (y0 || top) + h / 2; m(cyl(r, r * 0.7, h), mat(c, 0.35), x, y, z); if (fill) m(cyl(r * 0.86, r * 0.86, 0.002), mat(fill, 0.6), x, y + h / 2 + 0.0012, z); };

    if (st === 'japanese') {                                                        // lacquer tray: rice, miso soup, sashimi, grilled fish, pickles
      const ty = top + 0.012, tx = -0.04;
      m(box(0.4, 0.012, 0.3), mat(0x16100e, 0.22), tx, top + 0.006, -0.01);
      [[-1, 0], [1, 0]].forEach(([s]) => m(box(0.4, 0.016, 0.008), mat(0x5c1712, 0.3), tx, top + 0.01, -0.01 + s * 0.146));
      bowl(0.045, 0.04, 0xf0ebe0, tx - 0.1, 0.07, 0, ty); m(ball(0.04), mat(0xfbfaf4, 0.85), tx - 0.1, ty + 0.04, 0.07, o => o.scale.set(1, 0.42, 1));
      bowl(0.045, 0.045, 0x6e1414, tx + 0.07, 0.07, 0x9a6a3a, ty);
      m(box(0.11, 0.008, 0.11), mat(0xe8e3d8, 0.4), tx - 0.1, ty + 0.004, -0.08);
      m(box(0.05, 0.002, 0.04), mat(0x3d7a2a, 0.7), tx - 0.11, ty + 0.009, -0.08, o => { o.rotation.y = 0.4; });
      [[0xb3242c, -0.03], [0xf08a5d, 0], [0xf4efe8, 0.03]].forEach(([c, d]) => m(box(0.022, 0.012, 0.04), mat(c, 0.45), tx - 0.1 + d, ty + 0.014, -0.08 + d * 0.3, o => { o.rotation.y = 0.25; }));
      m(box(0.12, 0.008, 0.07), mat(0xdfe6ee, 0.35), tx + 0.06, ty + 0.004, -0.09);
      m(box(0.075, 0.016, 0.035), mat(0xc4874a, 0.55), tx + 0.06, ty + 0.016, -0.09);
      bowl(0.026, 0.014, 0x2c3e66, tx + 0.155, -0.01, 0xe8c13a, ty);
      m(box(0.012, 0.008, 0.026), white, tx - 0.1, ty + 0.004, 0.127);                // chopsticks on their rest
      [0.122, 0.132].forEach(z => m(cyl(0.0028, 0.0035, 0.2, 8), mat(0x6b3d22, 0.5), tx, ty + 0.01, z, o => { o.rotation.z = Math.PI / 2; }));
      m(cyl(0.028, 0.024, 0.06), mat(0xb9a98a, 0.6), 0.215, top + 0.03, -0.09);       // green tea
      m(cyl(0.025, 0.025, 0.002), mat(0x9cb04a, 0.4), 0.215, top + 0.057, -0.09);
      m(cyl(0.022, 0.015, 0.025), white, 0.215, top + 0.0125, 0.05);                   // sake cup
      m(cyl(0.02, 0.02, 0.002), liquid(0xf2efe0), 0.215, top + 0.022, 0.05);
      m(cyl(0.012, 0.012, 0.075, 16), mat(0xfbfbf8, 0.95), 0.215, top + 0.012, 0.13, o => { o.rotation.z = Math.PI / 2; });   // rolled hot towel
    } else if (st === 'mezze') {                                                    // mezze plate, bread, baklava, Turkish tea
      cutlery(); bread();
      m(box(0.25, 0.012, 0.17), white, -0.005, top + 0.006, 0.035);
      const py = top + 0.012;
      bowl(0.03, 0.022, 0xf4f2ec, -0.1, -0.01, 0xe3cf9e, py);                         // hummus
      bowl(0.03, 0.022, 0xf4f2ec, -0.025, -0.01, 0xb8361f, py);                        // ezme
      bowl(0.03, 0.022, 0xf4f2ec, 0.05, -0.01, 0xf2f1ea, py);                          // yogurt
      bowl(0.028, 0.018, 0x2c4a6e, -0.1, 0.073, 0, py);                                // olives
      for (let i = 0; i < 5; i++) m(ball(0.008), mat(i % 2 ? 0x2b2a1a : 0x6b7a2a, 0.4), -0.1 + Math.cos(i * 1.3) * 0.014, py + 0.02, 0.073 + Math.sin(i * 1.3) * 0.014);
      for (let i = 0; i < 3; i++) m(cyl(0.009, 0.009, 0.045, 12), mat(0x55652a, 0.6), -0.025, py + 0.009, 0.055 + i * 0.019, o => { o.rotation.z = Math.PI / 2; });   // vine leaves
      for (let i = 0; i < 3; i++) m(box(0.02, 0.018, 0.02), mat(0xf6f3ea, 0.7), 0.045 + (i % 2) * 0.024, py + 0.009, 0.06 + i * 0.012);   // white cheese
      m(cyl(0.05, 0.045, 0.008), white, 0.1, top + 0.004, -0.13);                      // baklava
      [[-0.02, 0], [0.012, -0.015], [0.012, 0.018]].forEach(([dx, dz]) => { m(box(0.026, 0.016, 0.026), mat(0xc98a2e, 0.5), 0.1 + dx, top + 0.016, -0.13 + dz, o => { o.rotation.y = 0.78; }); m(box(0.012, 0.003, 0.012), mat(0x6f9a3a, 0.6), 0.1 + dx, top + 0.025, -0.13 + dz, o => { o.rotation.y = 0.78; }); });
      m(cyl(0.034, 0.03, 0.005), mat(0xb3202a, 0.4), 0.215, top + 0.0025, -0.1);       // tulip tea glass on its saucer
      m(cyl(0.017, 0.021, 0.035, 24, true), glass, 0.215, top + 0.0225, -0.1); m(cyl(0.022, 0.017, 0.035, 24, true), glass, 0.215, top + 0.0575, -0.1);
      m(cyl(0.016, 0.02, 0.03, 24), liquid(0x8a2a12), 0.215, top + 0.02, -0.1); m(cyl(0.02, 0.016, 0.02, 24), liquid(0x8a2a12), 0.215, top + 0.045, -0.1);
      flute(0.215, 0.03);
    } else if (st === 'tea') {                                                      // afternoon tea: three tiers, scones, cream and jam, teapot
      const sx = -0.05, sz = -0.06;
      m(cyl(0.005, 0.005, 0.22, 12), silver, sx, top + 0.11, sz); m(new THREE.TorusGeometry(0.014, 0.003, 8, 24), silver, sx, top + 0.232, sz);
      [[0.11, 0.01], [0.09, 0.09], [0.07, 0.17]].forEach(([r, h]) => m(cyl(r, r * 0.92, 0.006, 40), white, sx, top + h, sz));
      for (let i = 0; i < 6; i++) {                                                 // finger sandwiches
        const a = i / 6 * Math.PI * 2, x = sx + Math.cos(a) * 0.07, z = sz + Math.sin(a) * 0.07;
        m(box(0.05, 0.02, 0.018), mat(0xf3ead6, 0.8), x, top + 0.023, z, o => { o.rotation.y = -a; });
        m(box(0.051, 0.004, 0.019), mat(i % 2 ? 0x8fb35a : 0xf0b6a0, 0.6), x, top + 0.023, z, o => { o.rotation.y = -a; });
      }
      for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + 0.5; m(cyl(0.022, 0.025, 0.026, 20), mat(0xd29a52, 0.75), sx + Math.cos(a) * 0.05, top + 0.106, sz + Math.sin(a) * 0.05); }   // scones
      [0xf2a7b8, 0x5a321e, 0xf4e6c8, 0x9bc4a8].forEach((c, i) => { const a = i / 4 * Math.PI * 2 + 0.3; m(cyl(0.015, 0.015, 0.02, 16), mat(c, 0.5), sx + Math.cos(a) * 0.04, top + 0.183, sz + Math.sin(a) * 0.04); });   // little cakes
      bowl(0.018, 0.02, 0xf7f6f2, 0.08, -0.13, 0xf6e9c4); bowl(0.018, 0.02, 0xf7f6f2, 0.08, -0.08, 0xa3172a);   // clotted cream, jam
      m(cyl(0.05, 0.045, 0.006), white, 0.12, top + 0.003, 0.08);                    // teacup and saucer
      m(cyl(0.035, 0.025, 0.04), white, 0.12, top + 0.026, 0.08); m(cyl(0.032, 0.032, 0.002), mat(0x8a4a1c, 0.3), 0.12, top + 0.043, 0.08);
      m(new THREE.TorusGeometry(0.012, 0.003, 8, 16), white, 0.159, top + 0.028, 0.08);
      m(ball(0.05, 32), white, 0.2, top + 0.045, -0.12, o => o.scale.set(1, 0.85, 1));   // teapot
      m(ball(0.01), white, 0.2, top + 0.092, -0.12); m(cyl(0.006, 0.01, 0.06, 12), white, 0.16, top + 0.06, -0.12, o => { o.rotation.z = 0.9; });
      m(box(0.012, 0.003, 0.15), silver, -0.205, top + 0.008, 0.07);                // tea knife on the napkin
      flute(0.215, 0.03);
    } else {                                                                        // western: starter done, main, bread, dessert
      cutlery(); bread();
      m(cyl(0.125, 0.105, 0.016, 48), white, 0, top + 0.008, 0.02);                  // main course
      m(cyl(0.075, 0.075, 0.004), mat(0x7a3b22, 0.5), -0.01, top + 0.018, 0.03);
      m(ball(0.05, 24), mat(0xa0643a, 0.55), -0.02, top + 0.03, 0.03, o => o.scale.set(1.2, 0.42, 0.8));
      for (let i = 0; i < 5; i++) m(cyl(0.007, 0.007, 0.085, 8), mat(0x3f7a2c, 0.7), 0.055 + i * 0.011, top + 0.022, -0.02 + (i % 2) * 0.01, o => { o.rotation.z = Math.PI / 2; o.rotation.y = 0.5; });
      m(ball(0.03), mat(0xe9d6a0, 0.8), 0.05, top + 0.026, 0.07, o => o.scale.set(1.3, 0.6, 1));
      if (L.dessert === 'sundae') {                                                 // ice cream sundae in a footed glass
        const dx = 0.1, dz = -0.13;
        m(cyl(0.028, 0.03, 0.004), glass, dx, top + 0.002, dz); m(cyl(0.006, 0.006, 0.035, 8), glass, dx, top + 0.02, dz);
        m(new THREE.SphereGeometry(0.048, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat(0xdfeaf2, 0.05, { transparent: true, opacity: 0.3, side: THREE.DoubleSide }), dx, top + 0.086, dz);
        m(ball(0.04, 24), mat(0xf6ecd2, 0.7), dx, top + 0.088, dz, o => o.scale.set(1, 0.9, 1));
        m(ball(0.041, 24), mat(0x4a2414, 0.25), dx, top + 0.115, dz, o => o.scale.set(1, 0.35, 1));
        m(new THREE.ConeGeometry(0.024, 0.035, 16), mat(0xfbfaf7, 0.8), dx, top + 0.135, dz);
        m(ball(0.01), mat(0xb3122a, 0.2), dx, top + 0.158, dz);
      } else {                                                                      // chocolate dessert in a ramekin
        m(cyl(0.045, 0.032, 0.035), white, 0.1, top + 0.0175, -0.13);
        m(ball(0.036), mat(0x4a2a1a, 0.5), 0.1, top + 0.036, -0.13, o => o.scale.set(1, 0.5, 1));
      }
      if (L.mealExtra === 'cheese') {                                               // cheese course on a small board
        m(box(0.1, 0.008, 0.06), mat(0x3a3936, 0.6), -0.035, top + 0.004, -0.15);
        m(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 12, 1, false, 0, 0.9), mat(0xf1d27a, 0.6), -0.07, top + 0.018, -0.165);
        m(box(0.025, 0.018, 0.02), mat(0xf3ecd8, 0.7), -0.03, top + 0.017, -0.15);
        m(box(0.022, 0.016, 0.022), mat(0xe2e0d4, 0.6), 0.0, top + 0.016, -0.145);
        for (let i = 0; i < 3; i++) m(ball(0.008), mat(0x4b2340, 0.3), -0.06 + i * 0.012, top + 0.016, -0.132);
      }
      if (L.mealExtra === 'house') {                                                // KLM's Delft Blue miniature house
        const tex = texture(64, 96, (x, w, h) => {
          x.fillStyle = '#f4f6fb'; x.fillRect(0, 0, w, h); x.strokeStyle = x.fillStyle = '#1d3f94'; x.lineWidth = 3;
          x.strokeRect(4, 4, w - 8, h - 8); x.fillRect(24, 62, 16, 30);
          [[12, 18], [38, 18], [12, 40], [38, 40]].forEach(([a, b]) => { x.strokeRect(a, b, 14, 14); x.beginPath(); x.moveTo(a + 7, b); x.lineTo(a + 7, b + 14); x.moveTo(a, b + 7); x.lineTo(a + 14, b + 7); x.stroke(); });
          for (let i = 0; i < 6; i++) { x.beginPath(); x.arc(8 + i * 10, 92, 3, 0, 7); x.fill(); }
        });
        const hx = -0.05, hz = -0.155, hm = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.25 }), r = 0.023;
        m(box(0.036, 0.06, 0.03), hm, hx, top + 0.03, hz);
        m(new THREE.CylinderGeometry(r, r, 0.03, 3), hm, hx, top + 0.06 + r * 0.5, hz, o => { o.rotation.x = -Math.PI / 2; o.scale.set(0.95, 1, 0.9); });
      }
      flute(0.215, 0.03); water(0.215, -0.1);
    }
    // the meal sits on the table in front of you (suites: a bit closer; generic seats: the eye sits further back)
    g.position.z = info && info.real ? (info.real.style !== 'cw' ? -0.36 : -0.42) : -0.26;
    return g;
  }
  function placeMeal(s) {
    if (!mealG || !s) return;
    if (s.real) { mealG.position.set(s.x, 0, s.z); mealG.rotation.set(0, s.yaw, 0); }
    else { mealG.position.set(s.x - s.aisleW * s.W * 0.07, 0, s.z); mealG.rotation.set(0, s.face || 0, 0); }
  }
  function setMeal(on) {
    mealOn = !!(on && info && info.look && info.look.meal && scene);
    $('.vr-meal').setAttribute('aria-pressed', String(mealOn));
    const cap = $('.vr-cap');
    if (!mealOn) { if (mealG) mealG.visible = false; cap.hidden = true; return; }
    if (!mealG) { mealG = new THREE.Group(); mealG.add(makeMeal()); scene.add(mealG); }
    if (standing) setStand(false, true);
    const s = seats3[cur]; placeMeal(s); mealG.visible = true;
    const L = info.look || {}, t = D.createElement('b'), p = D.createElement('span');
    t.textContent = (L.mealTitle || 'Dinner') + ' · ' + info.product;
    p.textContent = (L.meal || '') + ' (Illustration: menus change by route and season.)';
    cap.replaceChildren(t, p); cap.hidden = false;
    const v = seatView(s, false); let yb = v.yaw; while (yb - yaw > Math.PI) yb -= 2 * Math.PI; while (yaw - yb > Math.PI) yb += 2 * Math.PI;
    anim = { a: rig.position.clone(), b: v.p, ya: yaw, yb, pa: pitch, pb: -0.6, t0: performance.now(), d: REDUCED ? 1 : 900, lift: 0 };
    ev('aircraft_vr_meal');
  }

  // ---------- engine sound: soft cabin rumble made in the browser (no audio file) ----------
  let actx = null, snd = null;
  function setSound(on) {
    if (on && !snd) {
      try {
        if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
        if (actx.state === 'suspended') actx.resume();
        const sr = actx.sampleRate, n = sr * 6, buf = actx.createBuffer(2, n, sr);
        for (let ch = 0; ch < 2; ch++) {
          const d = buf.getChannelData(ch); let v = 0;
          for (let i = 0; i < n; i++) { v = (v + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = v * 3.5; }
          const e = d[n - 1] - d[0]; for (let i = 0; i < n; i++) d[i] -= e * i / (n - 1);   // loops without a click
        }
        const src = actx.createBufferSource(); src.buffer = buf; src.loop = true;
        const hp = actx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 28;
        const lp = actx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
        const g = actx.createGain(); g.gain.setValueAtTime(0, actx.currentTime); g.gain.linearRampToValueAtTime(0.55, actx.currentTime + 1.5);
        const o = actx.createOscillator(); o.frequency.value = 86; const og = actx.createGain(); og.gain.value = 0.025;
        src.connect(hp); hp.connect(lp); lp.connect(g); o.connect(og); og.connect(g); g.connect(actx.destination);
        src.start(); o.start(); snd = { src, o, g };
        ev('aircraft_vr_sound');
      } catch (e) { snd = null; }
    } else if (!on && snd) {
      const s = snd, t = actx.currentTime; snd = null;
      s.g.gain.cancelScheduledValues(t); s.g.gain.setValueAtTime(s.g.gain.value, t); s.g.gain.linearRampToValueAtTime(0, t + 0.35);
      setTimeout(() => { try { s.src.stop(); s.o.stop(); } catch (e) {} }, 450);
    }
    $('.vr-snd').setAttribute('aria-pressed', String(!!snd));
  }

  // ---------- where you are ----------
  function seatView(s, stand) {
    if (s.real) {
      if (stand) {
        const ax = aisles.length ? aisles.reduce((a, b) => (Math.abs(b - s.x) < Math.abs(a - s.x) ? b : a)) : s.x;
        return { p: new THREE.Vector3(ax, 1.64, s.z + 0.35), yaw: 0, pitch: -0.14 };
      }
      return { p: new THREE.Vector3(s.x + s.eyeZ * Math.sin(s.yaw), s.eyeY, s.z + s.eyeZ * Math.cos(s.yaw)), yaw: s.yaw, pitch: -0.1 };
    }
    const f = s.face ? -1 : 1;
    if (stand) {
      const ax = aisles.length ? aisles.reduce((a, b) => (Math.abs(b - s.x) < Math.abs(a - s.x) ? b : a)) : s.x + s.aisleW * (s.W / 2 + 0.35);
      return { p: new THREE.Vector3(ax, 1.64, s.z + 0.9), yaw: 0, pitch: -0.12 };
    }
    return { p: new THREE.Vector3(s.x - s.aisleW * s.W * 0.07, 1.12, s.z + 0.36 * f), yaw: s.face, pitch: -0.06 };
  }
  function goTo(i, opts) {
    cur = (i + seats3.length) % seats3.length;
    const s = seats3[cur], v = seatView(s, standing);
    const instant = REDUCED || (opts && opts.instant) || renderer.xr.isPresenting;
    if (instant) { rig.position.copy(v.p); yaw = v.yaw; pitch = v.pitch; anim = null; }
    else {
      let yb = v.yaw; while (yb - yaw > Math.PI) yb -= 2 * Math.PI; while (yaw - yb > Math.PI) yb += 2 * Math.PI;
      const dist = rig.position.distanceTo(v.p);
      const into = () => { anim = { a: rig.position.clone(), b: v.p, ya: yaw, yb, pa: pitch, pb: v.pitch, t0: performance.now(), d: (opts && opts.walk) ? 1200 : (opts && opts.d) || Math.min(1500, 500 + dist * 160), lift: (standing || (opts && opts.walk)) ? 0 : Math.min(0.6, dist * 0.15) }; };
      if (opts && opts.walk && !standing) {   // boarding: walk down the aisle first, then sit down
        const a = seatView(s, true);
        anim = { a: rig.position.clone(), b: a.p, ya: yaw, yb: 0, pa: pitch, pb: -0.1, t0: performance.now(), d: opts.walk, lift: 0, then: into };
      } else into();
    }
    if (scene.userData.fill) scene.userData.fill.position.z = s.z;
    elSeat.textContent = s.label || (s.name + ' · Row ' + (s.row + 1) + (s.face ? ' · faces backward' : ''));
    $('.vr-look').hidden = !(s.pos === 'win1' || s.pos === 'win2') || standing;
    if (s.real) {   // the request carries this exact seat (same words as the seat map's "I want seat" link)
      const g = $('.go');
      g.href = '/?quote=1&seat=' + encodeURIComponent(info.airline + ' ' + info.product + ', ' + info.acName + ', seat ' + s.n + ' (' + SEATNAME[s.pos] + ')');
      g.textContent = 'I want seat ' + s.n + ' →';
    }
    if (mealOn) placeMeal(s);
    // keep the page's seat map in step
    if (s.svg && !(opts && opts.quiet)) { try { s.svg.dispatchEvent(new MouseEvent('click', { bubbles: true })); } catch (e) {} }
  }

  // ---------- input ----------
  const ptrs = new Map(); let down = null, pinch0 = 0, fov0 = 68;
  cv.addEventListener('pointerdown', e => {
    cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) down = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 };
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); fov0 = camera.fov; }
    hideHint();
  });
  cv.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) return;
    const p = ptrs.get(e.pointerId), dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch0) setFov(fov0 * pinch0 / d); return; }
    if (down) down.moved += Math.abs(dx) + Math.abs(dy);
    const s = camera.fov / 68 * 0.0052;
    yaw += dx * s; if (!gyroOn) pitch = Math.max(-1.25, Math.min(1.25, pitch + dy * s));
    anim = null;
  });
  const up = e => {
    ptrs.delete(e.pointerId);
    if (down && ptrs.size === 0 && down.moved < 8 && performance.now() - down.t < 500) tap(e.clientX, e.clientY);
    if (ptrs.size === 0) down = null;
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', e => { ptrs.delete(e.pointerId); down = null; });
  cv.addEventListener('wheel', e => { e.preventDefault(); setFov(camera.fov * (1 + Math.sign(e.deltaY) * 0.08)); }, { passive: false });
  function setFov(f) { camera.fov = Math.max(35, Math.min(95, f)); camera.userData.fovSet = true; camera.updateProjectionMatrix(); }
  const ray = { r: null, v: null };
  function tap(x, y) {
    if (!ray.r) { ray.r = new THREE.Raycaster(); ray.v = new THREE.Vector2(); }
    const b = cv.getBoundingClientRect(); ray.v.set((x - b.left) / b.width * 2 - 1, -(y - b.top) / b.height * 2 + 1);
    ray.r.setFromCamera(ray.v, camera);
    const hit = ray.r.intersectObjects(pickMeshes, false)[0];
    if (hit && hit.instanceId !== undefined) { const id = hit.object.userData.ids[hit.instanceId]; if (id >= 0 && id !== cur) { if (standing) setStand(false, true); goTo(id); ev('aircraft_vr_seat'); } }
  }
  root.addEventListener('keydown', e => {
    if (!root.classList.contains('open')) return;
    if (e.key === 'Escape') { e.preventDefault(); if (boxMode) setBox(false); else close(); return; }
    if (e.target.tagName === 'BUTTON' || e.target.tagName === 'A') return;
    const st = 0.12;
    if (e.key === 'ArrowLeft') yaw += st; else if (e.key === 'ArrowRight') yaw -= st;
    else if (e.key === 'ArrowUp') pitch = Math.min(1.25, pitch + st); else if (e.key === 'ArrowDown') pitch = Math.max(-1.25, pitch - st);
    else if (e.key === 'n' || e.key === 'PageDown') goTo(cur + 1); else if (e.key === 'p' || e.key === 'PageUp') goTo(cur - 1);
    else return;
    e.preventDefault(); anim = null; hideHint();
  });
  function hideHint() { elHint.classList.add('off'); }

  // gyroscope ("move phone to look")
  const DEG = Math.PI / 180;
  function onOri(e) { if (e.alpha === null) return; if (!ori) alpha0 = e.alpha * DEG; ori = e; }
  async function setGyro(on) {
    if (on && window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function') {
      try { if (await DeviceOrientationEvent.requestPermission() !== 'granted') on = false; } catch (e) { on = false; }
    }
    gyroOn = on; ori = null;
    $('.vr-gyro').setAttribute('aria-pressed', String(on));
    if (on) { addEventListener('deviceorientation', onOri); ev('aircraft_vr_gyro'); } else removeEventListener('deviceorientation', onOri);
    return on;
  }
  let gq = null;
  function gyroQuat() {
    if (!gq) gq = { z: new THREE.Vector3(0, 0, 1), y: new THREE.Vector3(0, 1, 0), e: new THREE.Euler(), q0: new THREE.Quaternion(), q1: new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), qy: new THREE.Quaternion(), q: new THREE.Quaternion() };
    const o = ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * DEG;
    gq.e.set(ori.beta * DEG, ori.alpha * DEG, -ori.gamma * DEG, 'YXZ');
    gq.q.setFromEuler(gq.e).multiply(gq.q1).multiply(gq.q0.setFromAxisAngle(gq.z, -o));
    // turn so the direction the phone pointed at the start = the seat's forward (and drags still turn you)
    gq.qy.setFromAxisAngle(gq.y, yaw - alpha0); gq.q.premultiply(gq.qy);
    return gq.q;
  }

  // phone VR box: side-by-side picture, look by moving the phone
  async function setBox(on) {
    boxMode = on; root.classList.toggle('box', on);
    if (on) {
      ev('aircraft_vr_box');
      try { if (root.requestFullscreen) await root.requestFullscreen(); else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen(); } catch (e) {}
      try { await screen.orientation.lock('landscape'); } catch (e) {}
      await setGyro(true);
    } else {
      try { if (D.fullscreenElement) await D.exitFullscreen(); } catch (e) {}
      try { screen.orientation.unlock(); } catch (e) {}
    }
    resize();
  }

  // real headsets (WebXR)
  async function enterXR() {
    try {
      const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] });
      renderer.xr.setReferenceSpaceType('local');
      await renderer.xr.setSession(session);
      ev('aircraft_vr_xr');
      session.addEventListener('select', () => goTo(cur + 1));
      session.addEventListener('end', () => { rig.rotation.set(0, 0, 0); goTo(cur, { instant: true, quiet: true }); });
      goTo(cur, { instant: true, quiet: true });
    } catch (e) { $('.vr-xr').hidden = true; }
  }

  function setStand(on, quiet) {
    standing = on; $('.vr-stand').setAttribute('aria-pressed', String(on)); $('.vr-stand').textContent = on ? 'Sit down' : 'Stand up';
    if (!quiet) goTo(cur, { quiet: true });
  }

  $('.vr-x').addEventListener('click', () => close());
  $('.vr-prev').addEventListener('click', () => goTo(cur - 1));
  $('.vr-next').addEventListener('click', () => goTo(cur + 1));
  $('.vr-stand').addEventListener('click', () => setStand(!standing));
  $('.vr-look').addEventListener('click', () => {
    const s = seats3[cur], toWin = Math.sign(s.x) || 1;
    let target = toWin > 0 ? -Math.PI / 2 : Math.PI / 2; while (target - yaw > Math.PI) target -= 2 * Math.PI; while (yaw - target > Math.PI) target += 2 * Math.PI;
    anim = { a: rig.position.clone(), b: rig.position.clone(), ya: yaw, yb: target, pa: pitch, pb: -0.02, t0: performance.now(), d: REDUCED ? 1 : 900, lift: 0 };
  });
  $('.vr-gyro').addEventListener('click', () => setGyro(!gyroOn));
  $('.vr-box').addEventListener('click', () => setBox(true));
  $('.vr-exitbox').addEventListener('click', () => setBox(false));
  $('.vr-xr').addEventListener('click', enterXR);
  $('.vr-meal').addEventListener('click', () => setMeal(!mealOn));
  $('.vr-snd').addEventListener('click', () => setSound(!snd));
  $('.go').addEventListener('click', () => ev('aircraft_vr_go'));

  // ---------- render loop ----------
  const size = { w: 0, h: 0 };
  function resize() {
    if (!renderer) return;
    const w = innerWidth, h = innerHeight; size.w = w; size.h = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; if (!camera.userData.fovSet) camera.fov = w < h ? 82 : 68; camera.updateProjectionMatrix();
  }
  function frame(t) {
    if (anim) {
      const k = Math.min(1, (t - anim.t0) / anim.d), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      rig.position.lerpVectors(anim.a, anim.b, e); rig.position.y += Math.sin(e * Math.PI) * anim.lift;
      yaw = anim.ya + (anim.yb - anim.ya) * e; pitch = anim.pa + (anim.pb - anim.pa) * e;
      if (k >= 1) { const n = anim.then; anim = null; if (n) n(); }
    }
    const sk = scene.userData.sky;
    if (sk && !REDUCED) { const dt = Math.min(0.1, Math.max(0, (t - lastT) / 1000)); sk[0].offset.x += dt * 0.006; sk[1].offset.x -= dt * 0.006; }   // clouds drift past
    if (renderer.xr.isPresenting) { rig.rotation.set(0, yaw, 0); }
    else if (gyroOn && ori) { rig.rotation.set(0, 0, 0); camera.quaternion.copy(gyroQuat()); }
    else { rig.rotation.set(0, 0, 0); camera.rotation.set(pitch, yaw, 0, 'YXZ'); }
    if (boxMode && !renderer.xr.isPresenting) {
      scene.updateMatrixWorld(); camera.updateMatrixWorld(); stereo.update(camera);
      const w = size.w, h = size.h;
      renderer.setScissorTest(true);
      renderer.setScissor(0, 0, w / 2, h); renderer.setViewport(0, 0, w / 2, h); renderer.render(scene, stereo.cameraL);
      renderer.setScissor(w / 2, 0, w / 2, h); renderer.setViewport(w / 2, 0, w / 2, h); renderer.render(scene, stereo.cameraR);
      renderer.setScissorTest(false); renderer.setViewport(0, 0, w, h);
    } else renderer.render(scene, camera);
    lastT = t;
  }

  // ---------- open / close ----------
  let opener = null, openCard = null;
  async function open(card, btn) {
    opener = btn; openCard = card;
    const data = readCard(card); info = data;
    elAir.textContent = data.airline + ' · ' + data.product + (data.acName ? ' · ' + data.acName : ''); elFacts.textContent = data.facts ? '· ' + data.facts : '';
    $('.vr-note').textContent = data.real ? NOTE_REAL : NOTE_STD;
    $('.go').href = '/?quote=1'; $('.go').textContent = 'Get options on this seat →';
    $('.vr-meal').hidden = !(data.look && data.look.meal);
    $('.vr-meal').textContent = (data.look && data.look.mealTitle) || 'Dinner';
    $('.vr-snd').hidden = !(window.AudioContext || window.webkitAudioContext);
    $('.vr-cap').hidden = true;
    elSeat.textContent = ''; elLoad.classList.remove('off'); elHint.classList.remove('off');
    $('.vr-lt').textContent = 'Boarding… building your cabin';
    if (!root.parentNode) D.body.appendChild(root);
    root.classList.add('open'); D.body.classList.add('vr-lock'); window.jcCosmosPause = true;
    cv.focus();
    ev('aircraft_vr'); ev('aircraft_vr_' + card.id.replace(/[^a-z0-9]+/g, '_').slice(0, 26));
    try { await loadThree(); }
    catch (e) { $('.vr-lt').textContent = 'The 3D view could not load. Check your connection and try again, or ask me for the seat map of your flight.'; return; }
    if (!root.classList.contains('open') || openCard !== card) return;
    if (!renderer) try {
      renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: (window.devicePixelRatio || 1) < 2, powerPreference: 'high-performance' });
    } catch (e) { $('.vr-lt').textContent = 'This browser cannot show 3D. Try Chrome, Safari or Edge, or ask me for the seat map of your flight.'; return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    renderer.xr.enabled = true;
    // start in the seat that was tapped on the map, else a window seat in the second row
    const mapRoot = data.mapEl || card;
    const on = mapRoot.querySelector('.st.on') || mapRoot.querySelector('.st.hl');
    mealOn = false; mealG = null;
    if (data.real) buildReal(data); else build(data, 0);
    let start = seats3.findIndex(s => on && s.svg === on);
    if (start < 0 && data.real) {
      const rows = [...new Set(seats3.map(s => s.rowN))].sort((p, q) => p - q), r2 = rows[Math.min(1, rows.length - 1)];
      start = seats3.findIndex(s => s.rowN === r2 && /^win/.test(s.pos));
    }
    if (start < 0) start = seats3.findIndex(s => s.row === 1 && (s.pos === 'win1' || s.pos === 'win2'));
    if (start < 0) start = 0;
    resize();
    // boarding: you walk in from the back of the cabin and sit down
    const v0 = seatView(seats3[start], true);
    rig.position.set(v0.p.x, 1.66, data.real ? Math.min(data.real.len - 0.8, seats3[start].z + 6) : (NROWS - 1) * PITCH + SL / 2 + 1.2); yaw = 0; pitch = -0.08;
    standing = false; $('.vr-stand').setAttribute('aria-pressed', 'false'); $('.vr-stand').textContent = 'Stand up';
    goTo(start, { walk: 2300, quiet: true });
    renderer.setAnimationLoop(frame);
    setTimeout(() => elLoad.classList.add('off'), 150);
    setTimeout(hideHint, 6000);
    $('.vr-gyro').hidden = !(TOUCH && 'DeviceOrientationEvent' in window);
    $('.vr-box').hidden = !(TOUCH && 'DeviceOrientationEvent' in window);
    $('.vr-xr').hidden = true;
    if (navigator.xr && navigator.xr.isSessionSupported) navigator.xr.isSessionSupported('immersive-vr').then(ok => { $('.vr-xr').hidden = !ok; if (ok) $('.vr-box').hidden = true; }).catch(() => {});
  }
  function close() {
    if (boxMode) setBox(false);
    if (gyroOn) setGyro(false);
    setSound(false); setMeal(false); mealG = null;
    try { const s = renderer && renderer.xr.getSession(); if (s) s.end(); } catch (e) {}
    root.classList.remove('open'); D.body.classList.remove('vr-lock'); window.jcCosmosPause = false;
    if (window.jcCosmos && window.jcCosmos.kick) window.jcCosmos.kick();
    if (renderer) {
      renderer.setAnimationLoop(null);
      scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach(m => { if (m.map) m.map.dispose(); if (m.emissiveMap) m.emissiveMap.dispose(); m.dispose(); }); });
      renderer.renderLists.dispose(); scene = null;   // the renderer stays for the next cabin
    }
    openCard = null; anim = null;
    if (opener) try { opener.focus(); } catch (e) {}
  }
  addEventListener('resize', () => { if (root.classList.contains('open')) resize(); });
  D.addEventListener('fullscreenchange', () => { if (boxMode && !D.fullscreenElement) { boxMode = false; root.classList.remove('box'); resize(); } });

  D.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-vr]'); if (!b) return;
    const card = b.closest('.cab'); if (!card) return;
    e.preventDefault(); open(card, b);
  });
  // warm the cache when someone looks at the button, so it opens faster
  D.addEventListener('pointerover', e => { if (e.target.closest && e.target.closest('[data-vr]')) loadThree().catch(() => {}); }, { passive: true });

  window.jcVR = { open, close };
})();
