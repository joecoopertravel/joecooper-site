/* vr.js - "VR seat view" on the seat maps page (Joe, 2026-12-14: "add a button for Virtual reality check -
   like see the seats as if you are on the aircraft").
   A 3D cabin built from the card's own seat map (layout, rows, doors), and you sit in the seat you tapped.
   - Look around: drag (or arrow keys), pinch / mouse wheel to zoom, or "Move phone to look" (gyroscope).
   - Tap a seat in the 3D cabin to sit there; Prev / Next seat; Stand up = view from the aisle.
   - "Enter VR": headsets with WebXR (Meta Quest browser, Apple Vision Pro...). "VR box": split screen for phone headsets.
   Uses three.js (free, open source, MIT license), loaded from jsDelivr only when someone opens the view.
   It is an illustration of the typical layout, not a photo: the page says so. */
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
    '.vr-exitbox{display:none;position:absolute;top:8px;left:50%;transform:translateX(-50%);font:600 13px Inter,sans-serif;padding:8px 14px;border-radius:999px;border:1px solid rgba(255,255,255,.3);background:rgba(2,6,13,.55);color:#fff;cursor:pointer}' +
    '.vr.box .vr-top,.vr.box .vr-bot,.vr.box .vr-hint{display:none}.vr.box .vr-exitbox{display:block}' +
    '.vr.box::after{content:"";position:absolute;left:50%;top:0;bottom:0;width:2px;margin-left:-1px;background:#000;pointer-events:none}' +
    'body.vr-lock{overflow:hidden}' +
    '@media(max-width:600px){.vr-t b{font-size:20px}.vr-t span{font-size:13px}.vr-row{gap:6px}.vr-row button,.vr-row a{padding:9px 12px;font-size:13px}.vr-note{font-size:11px}.vr-hint{font-size:13px;white-space:normal;text-align:center;width:80%}}' +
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
      '<button type="button" class="vr-gyro" aria-pressed="false" hidden>Move phone to look</button>' +
      '<button type="button" class="vr-box" hidden>VR box</button>' +
      '<button type="button" class="vr-xr" hidden>Enter VR</button>' +
      '<button type="button" class="vr-next" aria-label="Next seat">Seat &rsaquo;</button>' +
    '</div><div class="vr-row"><a class="go" href="/?quote=1">Get options on this seat &rarr;</a></div>' +
    '<p class="vr-note">3D illustration of the typical layout, not a photo: real seats, colors and spacing differ by aircraft and change with refits. I check the seat map of your exact flight before you book.</p></div>' +
    '<button type="button" class="vr-exitbox">Exit VR box</button>' +
    '<div class="vr-load"><i></i><span class="vr-lt">Boarding&hellip; building your cabin</span></div>';
  const $ = s => root.querySelector(s);
  const cv = $('canvas'), elAir = $('.vr-air'), elSeat = $('.vr-seat'), elFacts = $('.vr-facts'), elHint = $('.vr-hint'), elLoad = $('.vr-load');

  let THREE = null, loading = null;
  function loadThree() {
    if (!loading) loading = import(THREE_URL).then(m => (THREE = m));
    return loading;
  }

  // ---------- read the card: the seat map drawing is the source of truth ----------
  function readCard(card) {
    const svg = card.querySelector('.map svg');
    const seats = [...svg.querySelectorAll('g.st')].map(g => {
      const r = g.querySelector('rect.s'), d = g.querySelector('rect.d'), x = +r.getAttribute('x'), w = +r.getAttribute('width');
      return { g, pos: g.dataset.pos, row: +g.dataset.row, col: +g.dataset.col, cx: x + w / 2, w,
               door: d ? (+d.getAttribute('x') > x ? 1 : -1) : 0, name: (g.getAttribute('aria-label') || 'Seat').split(',')[0] };
    });
    const dest = card.querySelector('.to a');
    return { card, seats, airline: card.dataset.airline, product: card.querySelector('h3').textContent, layout: card.dataset.layout,
             aisle: card.dataset.aisle === '1', doors: card.dataset.door, dest: dest ? dest.textContent : '',
             facts: [...card.querySelectorAll('.facts li')].slice(1).map(li => li.textContent).join(' · ') };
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
    const screenTex = texture(512, 300, (x, w, h) => {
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
    M.screen = new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false });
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

  // ---------- where you are ----------
  function seatView(s, stand) {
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
    elSeat.textContent = s.name + ' · Row ' + (s.row + 1) + (s.face ? ' · faces backward' : '');
    $('.vr-look').hidden = !(s.pos === 'win1' || s.pos === 'win2') || standing;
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
    elAir.textContent = data.airline + ' · ' + data.product; elFacts.textContent = data.facts ? '· ' + data.facts : '';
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
    const on = card.querySelector('.st.on') || card.querySelector('.st.hl');
    build(data, 0);
    let start = seats3.findIndex(s => on && s.svg === on);
    if (start < 0) start = seats3.findIndex(s => s.row === 1 && (s.pos === 'win1' || s.pos === 'win2'));
    if (start < 0) start = 0;
    resize();
    // boarding: you walk in from the back of the cabin and sit down
    const v0 = seatView(seats3[start], true);
    rig.position.set(v0.p.x, 1.66, (NROWS - 1) * PITCH + SL / 2 + 1.2); yaw = 0; pitch = -0.08;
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
    try { const s = renderer && renderer.xr.getSession(); if (s) s.end(); } catch (e) {}
    root.classList.remove('open'); D.body.classList.remove('vr-lock'); window.jcCosmosPause = false;
    if (window.jcCosmos && window.jcCosmos.kick) window.jcCosmos.kick();
    if (renderer) {
      renderer.setAnimationLoop(null);
      scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { const m = o.material; if (m.map) m.map.dispose(); if (m.emissiveMap) m.emissiveMap.dispose(); m.dispose(); } });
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
