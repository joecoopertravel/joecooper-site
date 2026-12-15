/* Joe Cooper Travel - 3D globe behind the quote form (Joe 2026-12-15: "the request quote make it as an interactive earth
   globe, 1 whole page, when entering departure airport globe rotates to the origin and when the destination, globe rotates
   to the destination" + "make the globe with 3D design").
   - three.js (same CDN build as the VR seat view) and the earth images load only when the form opens.
   - Earth images: three-globe example set (NASA Blue Marble based), served by jsDelivr.
   - Airport positions: /airports-geo.js (OurAirports, public domain), names: /airports.js (the form's autocomplete).
   - window.jcGlobe.open(from, to) / .set('from'|'to', text) / .close() are called by the quote form in index.html.
   - Drag to spin. Nothing is sent anywhere: the globe only reads what the visitor types. */
(function () {
  'use strict';
  var D = document, W = window;
  var THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';
  var IMG = 'https://cdn.jsdelivr.net/npm/three-globe@2.45.7/example/img/';
  var REDUCED = W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var PHONE = function () { return W.innerWidth <= 900; };
  var REGIONS = {
    'europe': [50, 10], 'india': [22, 79], 'asia': [30, 100], 'africa': [5, 20], 'middle east': [27, 45], 'caribbean': [18, -70],
    'south america': [-15, -60], 'latin america': [-10, -60], 'australia': [-25, 134], 'usa': [39, -98], 'us': [39, -98],
    'united states': [39, -98], 'america': [39, -98], 'any us city': [39, -98], 'canada': [56, -100], 'mexico': [23, -102],
    'japan': [36, 138], 'hawaii': [20.8, -156.3], 'greece': [39, 22], 'italy': [42.5, 12.5], 'france': [46.5, 2.5], 'spain': [40, -3.7],
    'uk': [53, -1.5], 'england': [52.5, -1.5], 'ireland': [53.3, -8], 'germany': [51, 10], 'thailand': [15, 101], 'china': [35, 104]
  };

  var THREE = null, loading = null, built = false, failed = false, isOpen = false, raf = 0;
  var stage, canvas, renderer, scene, camera, globe, earthMat, atmo, stars, pins = {}, arc = null, comet = null, hud, labels = {};
  var rot = { x: 0.35, y: 0 }, anim = null, queue = [], drag = null, lastUser = 0, camZ = 4.3, camZTo = 4.3;
  var pts = { from: null, to: null };
  var dockPx = 0, offY = 0, datesTx = '', planeEl = null, dealEl = null, landed = false;

  function d2r(d) { return d * Math.PI / 180; }
  function loadScript(src, id) {
    return new Promise(function (ok) {
      if (D.getElementById(id)) { ok(); return; }
      var s = D.createElement('script'); s.src = src; s.id = id; s.async = true; s.onload = ok; s.onerror = ok; D.head.appendChild(s);
    });
  }
  function track(e) { try { if (typeof W.track === 'function') W.track(e); } catch (x) {} }

  // ---------- text -> place ----------
  function resolve(text) {
    text = String(text || '').trim();
    if (!text) return null;
    var G = W.AIRPORT_GEO || {}, low = text.toLowerCase().replace(/[.]/g, '');
    if (REGIONS[low]) return { code: '', city: text, ll: REGIONS[low] };
    var m = text.match(/\(([A-Za-z]{3})\)\s*$/) || text.match(/^([A-Za-z]{3})$/), code = m ? m[1].toUpperCase() : '';
    var city = text.replace(/\s*\([A-Za-z]{3}\)\s*$/, '').replace(/,\s*all airports$/i, '').trim();
    if (code && G[code]) return { code: code, city: city, ll: G[code] };
    var search = W.jcAirportSearch;
    if (typeof search !== 'function') return null;
    var res = search(code || city) || [];
    var a = code ? (res.filter(function (r) { return r.code === code; })[0] || res[0]) : res[0];
    if (!a) return null;
    var c = a.kind === 'metro' ? a.codes[0] : a.code;
    return G[c] ? { code: a.code, city: a.city, ll: G[c] } : null;
  }

  // ---------- geometry helpers ----------
  // Same mapping as three.js SphereGeometry with an equirectangular image.
  function vec(lat, lon, r) {
    var phi = d2r(lon + 180), th = d2r(90 - lat);
    return new THREE.Vector3(-r * Math.cos(phi) * Math.sin(th), r * Math.cos(th), r * Math.sin(phi) * Math.sin(th));
  }
  function facing(ll) { return { x: d2r(ll[0]), y: -d2r(ll[1] + 90) }; }   // globe rotation that brings [lat, lon] to the front
  function wrap(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }
  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function glowTex(rgb) {
    var c = D.createElement('canvas'); c.width = c.height = 64;
    var g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(' + rgb + ',.9)'); gr.addColorStop(1, 'rgba(' + rgb + ',0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  // ---------- scene ----------
  function build() {
    stage = D.createElement('div'); stage.className = 'sg-stage'; stage.setAttribute('aria-hidden', 'true');
    canvas = D.createElement('canvas'); stage.appendChild(canvas);
    hud = D.createElement('div'); hud.className = 'sg-hud'; stage.appendChild(hud);
    ['from', 'to'].forEach(function (k) { var l = D.createElement('div'); l.className = 'sg-pin sg-' + k; stage.appendChild(l); labels[k] = l; });
    var credit = D.createElement('div'); credit.className = 'sg-credit'; credit.textContent = 'Earth imagery: NASA'; stage.appendChild(credit);
    // the plane that flies the route, and the deal message when it lands (Joe 2026-12-15: "once the plane lands - a message up to 40% off")
    planeEl = D.createElement('div'); planeEl.className = 'sg-plane';
    planeEl.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/></svg>';
    stage.appendChild(planeEl);
    dealEl = D.createElement('div'); dealEl.className = 'sg-deal';
    dealEl.innerHTML = '<small>&#10024; Landed!</small><b>Up to 40% off</b><span>business &amp; first class</span>';
    stage.appendChild(dealEl);
    var modal = D.getElementById('simpleModal'); modal.insertBefore(stage, modal.firstChild);

    try { renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }); }
    catch (e) { failed = true; stage.remove(); return; }
    renderer.setPixelRatio(Math.min(W.devicePixelRatio || 1, PHONE() ? 1.75 : 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(40, 1, 0.1, 400);
    camZ = camZTo = PHONE() ? 3.7 : 4.3; camera.position.set(0, 0, camZ);

    // lights stay with the camera, so the globe is always lit from the front-left (3D shading + a soft night side)
    scene.add(new THREE.AmbientLight(0x9fb4d8, 0.55));
    var sun = new THREE.DirectionalLight(0xffffff, 2.6); sun.position.set(-4, 2.2, 3.2); scene.add(sun);
    var rim = new THREE.DirectionalLight(0x7ff0f4, 0.6); rim.position.set(4, -1, -2); scene.add(rim);

    globe = new THREE.Group(); scene.add(globe);
    var seg = PHONE() ? 72 : 112;
    earthMat = new THREE.MeshPhongMaterial({ color: 0x1b3a63, specular: 0x222f40, shininess: 14 });
    globe.add(new THREE.Mesh(new THREE.SphereGeometry(1, seg, seg * 2 / 3 | 0), earthMat));
    var tl = new THREE.TextureLoader(); tl.setCrossOrigin('anonymous');
    tl.load(IMG + 'earth-day.jpg', function (t) {
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      earthMat.map = t; earthMat.color.set(0xffffff); earthMat.needsUpdate = true; stage.classList.add('sg-ready');
    }, undefined, function () { stage.classList.add('sg-ready'); });
    if (!PHONE()) tl.load(IMG + 'earth-topology.png', function (t) { earthMat.bumpMap = t; earthMat.bumpScale = 2.2; earthMat.needsUpdate = true; });

    // thin gold latitude / longitude lines: the "futuristic" layer
    var gm = new THREE.LineBasicMaterial({ color: 0xd4a853, transparent: true, opacity: 0.16 });
    for (var la = -60; la <= 60; la += 30) {
      var ring = []; for (var lo = -180; lo <= 180; lo += 4) ring.push(vec(la, lo, 1.003));
      globe.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(ring), gm));
    }
    for (var lo2 = -180; lo2 < 180; lo2 += 30) {
      var mer = []; for (var la2 = -88; la2 <= 88; la2 += 4) mer.push(vec(la2, lo2, 1.003));
      globe.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(mer), gm));
    }
    addAirportDots();

    // atmosphere: a glowing halo around the earth
    atmo = new THREE.Mesh(new THREE.SphereGeometry(1.16, 64, 48), new THREE.ShaderMaterial({
      side: THREE.BackSide, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
      vertexShader: 'varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'varying vec3 vN; void main(){ float i = pow(max(0.0, 0.6 - dot(vN, vec3(0.0,0.0,1.0))), 4.0); gl_FragColor = vec4(0.36,0.74,1.0,1.0) * i * 1.5; }'
    }));
    scene.add(atmo);
    // inner rim light on the earth itself, so the edge glows like in space photos
    var rimMesh = new THREE.Mesh(new THREE.SphereGeometry(1.004, 64, 48), new THREE.ShaderMaterial({
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
      vertexShader: 'varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'varying vec3 vN; void main(){ float i = pow(1.0 - max(0.0, dot(vN, vec3(0.0,0.0,1.0))), 3.0); gl_FragColor = vec4(0.45,0.85,1.0,1.0) * i * 0.5; }'
    }));
    scene.add(rimMesh);

    // stars
    var n = PHONE() ? 900 : 1800, sp = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) {
      var v = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize().multiplyScalar(60 + Math.random() * 80);
      sp[i * 3] = v.x; sp[i * 3 + 1] = v.y; sp[i * 3 + 2] = v.z;
    }
    var sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.35, sizeAttenuation: true, transparent: true, opacity: 0.85, depthWrite: false }));
    scene.add(stars);

    pins.from = makePin(0xecc77a, '236,199,122');
    pins.to = makePin(0x7ff0f4, '127,240,244');
    comet = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex('255,236,190'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    comet.scale.set(0.09, 0.09, 1); comet.visible = false; globe.add(comet);

    // drag to spin
    canvas.addEventListener('pointerdown', function (e) {
      drag = { x: e.clientX, y: e.clientY, rx: rot.x, ry: rot.y, id: e.pointerId, moved: false }; lastUser = performance.now();
    });
    W.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      if (!drag.moved) { drag.moved = true; anim = null; queue = []; try { canvas.setPointerCapture(e.pointerId); } catch (x) {} }
      rot.y = drag.ry + dx * 0.006; rot.x = Math.max(-1.25, Math.min(1.25, drag.rx + dy * 0.006)); lastUser = performance.now();
    });
    W.addEventListener('pointerup', function () { if (drag && drag.moved) track('globe_drag'); drag = null; });
    W.addEventListener('pointercancel', function () { drag = null; });
    W.addEventListener('resize', size);
    built = true;
  }

  function addAirportDots() {
    var A = W.AIRPORTS, G = W.AIRPORT_GEO; if (!A || !G) return false;
    var list = [];
    for (var i = 0; i < A.length; i++) if (A[i][4] >= 2 && G[A[i][0]]) list.push(G[A[i][0]]);
    var p = new Float32Array(list.length * 3);
    list.forEach(function (ll, j) { var v = vec(ll[0], ll[1], 1.004); p[j * 3] = v.x; p[j * 3 + 1] = v.y; p[j * 3 + 2] = v.z; });
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    globe.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0x9ff6ff, size: 0.012, sizeAttenuation: true, transparent: true, opacity: 0.75, depthWrite: false })));
    return true;
  }

  function makePin(hex, rgb) {
    var g = new THREE.Group(); g.visible = false;
    var dot = new THREE.Mesh(new THREE.SphereGeometry(0.016, 16, 12), new THREE.MeshBasicMaterial({ color: hex }));
    var beam = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.16, 8), new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
    beam.position.y = 0.08;
    var ring = new THREE.Mesh(new THREE.RingGeometry(0.03, 0.038, 40), new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.9, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.002;
    var glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(rgb), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    glow.scale.set(0.12, 0.12, 1); glow.position.y = 0.16;
    g.add(dot); g.add(beam); g.add(ring); g.add(glow); g.userData.ring = ring;
    globe.add(g);
    return g;
  }
  function placePin(pin, ll) {
    var n = vec(ll[0], ll[1], 1);
    pin.position.copy(n);
    pin.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n.clone().normalize());
    pin.visible = true;
  }

  // great-circle arc, lifted above the surface; drawn progressively while the globe turns to the destination
  function makeArc(a, b) {
    if (arc) { globe.remove(arc); arc.geometry.dispose(); arc = null; }
    var va = vec(a[0], a[1], 1).normalize(), vb = vec(b[0], b[1], 1).normalize();
    var ang = va.angleTo(vb), h = 0.05 + 0.32 * (ang / Math.PI), P = [];
    for (var i = 0; i <= 96; i++) {
      var t = i / 96, s = Math.sin(ang);
      var v = s < 1e-6 ? va.clone() : va.clone().multiplyScalar(Math.sin((1 - t) * ang) / s).add(vb.clone().multiplyScalar(Math.sin(t * ang) / s));
      P.push(v.normalize().multiplyScalar(1 + h * Math.sin(Math.PI * t) + 0.004));
    }
    var curve = new THREE.CatmullRomCurve3(P);
    var geo = new THREE.TubeGeometry(curve, 160, 0.0055, 8, false);
    arc = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xf3d58f, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
    arc.userData = { curve: curve, total: geo.index.count, per: 8 * 6, segs: 160 };
    geo.setDrawRange(0, 0);
    globe.add(arc);
    return ang;
  }
  function arcProgress(p) {
    if (!arc) return;
    var u = arc.userData, n = Math.round(u.segs * Math.max(0, Math.min(1, p)));
    arc.geometry.setDrawRange(0, n * u.per);
  }

  // ---------- motion ----------
  function flyTo(ll, opts) {
    opts = opts || {};
    var f = facing(ll), from = { x: rot.x, y: rot.y };
    var dy = wrap(f.y - rot.y), dx = f.x - rot.x;
    var dist = Math.sqrt(dx * dx + dy * dy);
    return { from: from, to: { x: from.x + dx, y: from.y + dy }, dur: REDUCED ? 1 : Math.max(900, Math.min(2600, 700 + dist * 900)), t0: 0,
             arc: !!opts.arc, zoom: opts.zoom, done: opts.done };
  }
  function run(step) { if (anim) queue.push(step); else { anim = step; anim.t0 = performance.now(); } }

  function size() {
    if (!renderer) return;
    var w = stage.clientWidth || W.innerWidth, h = stage.clientHeight || W.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // computers: the globe sits on the right, the form on the left
    if (!PHONE()) camera.setViewOffset(w, h, -w * 0.2, 0, w, h); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }

  var tmp = null;
  function label(k, now) {
    var el = labels[k], pin = pins[k], p = pts[k];
    if (!p || !pin.visible) { el.style.opacity = 0; return; }
    if (!tmp) tmp = new THREE.Vector3();
    pin.getWorldPosition(tmp);
    var facingCam = tmp.clone().normalize().dot(camera.position.clone().normalize());
    tmp.project(camera);
    var w = stage.clientWidth, h = stage.clientHeight;
    el.style.transform = 'translate(' + ((tmp.x + 1) / 2 * w).toFixed(1) + 'px,' + ((1 - tmp.y) / 2 * h).toFixed(1) + 'px)';
    el.style.opacity = facingCam > 0.15 ? 1 : 0;
  }

  function loop(now) {
    if (!isOpen) { raf = 0; return; }
    raf = requestAnimationFrame(loop);
    var flying = -1;
    if (anim) {
      var t = Math.min(1, (now - anim.t0) / anim.dur), e = ease(t);
      rot.x = anim.from.x + (anim.to.x - anim.from.x) * e;
      rot.y = anim.from.y + (anim.to.y - anim.from.y) * e;
      if (anim.arc) { arcProgress(e); flying = e; }
      if (t >= 1) {
        var done = anim.done; anim = null;
        if (done) done();
        if (queue.length) { anim = queue.shift(); anim.t0 = now; }
      }
    } else if (!drag && !REDUCED && !pts.from && !pts.to && now - lastUser > 2500) {
      rot.y += 0.0016;                                               // slow idle spin until a city is chosen
    }
    globe.rotation.set(rot.x, rot.y, 0, 'XYZ');
    // camera: computers keep the globe on the right; with the calendar open (dock) the globe moves up and gets smaller
    var sw = stage.clientWidth, sh = stage.clientHeight, zT = camZTo, offYT = 0;
    if (dockPx > 0 && !PHONE()) {
      // the globe's lower part may sit behind the glass calendar; the destination (front centre) stays above it
      var free = Math.max(220, sh - dockPx - 10), dia = Math.min(free * 1.2, sh * 0.75);
      zT = Math.max(camZTo * 0.9, 2 / (0.7279 * dia / sh)); offYT = sh / 2 - Math.max(free * 0.5 + 6, dia * 0.5 + 14);
    }
    offY += (offYT - offY) * 0.07;
    camZ += (zT - camZ) * 0.05; camera.position.z = camZ;
    if (!PHONE()) { camera.setViewOffset(sw, sh, -sw * 0.2, offY, sw, sh); camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    globe.updateMatrixWorld(true);
    var pulse = (now % 1600) / 1600;
    ['from', 'to'].forEach(function (k) {
      var r = pins[k].userData.ring; r.scale.setScalar(1 + pulse * 1.6); r.material.opacity = 0.9 * (1 - pulse);
    });
    plane(flying);
    stars.rotation.y += 0.00008;
    label('from', now); label('to', now); deal();
    renderer.render(scene, camera);
  }

  // screen position of a point on the globe (local coordinates); null when it is on the far side
  function screenOf(local) {
    var p = globe.localToWorld(local.clone());
    var vis = p.clone().normalize().dot(camera.position.clone().normalize());
    p.project(camera);
    return { x: (p.x + 1) / 2 * stage.clientWidth, y: (1 - p.y) / 2 * stage.clientHeight, vis: vis };
  }
  function plane(e) {
    if (e < 0 || !arc) { planeEl.style.opacity = 0; return; }
    var c = arc.userData.curve, a = screenOf(c.getPointAt(Math.min(e, 0.995))), b = screenOf(c.getPointAt(Math.min(e + 0.01, 1)));
    var ang = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI + 90;      // the icon points up
    planeEl.style.transform = 'translate(' + a.x.toFixed(1) + 'px,' + a.y.toFixed(1) + 'px) rotate(' + ang.toFixed(1) + 'deg)';
    planeEl.style.opacity = a.vis > -0.05 ? 1 : 0;
  }
  function deal() {
    if (!landed || !pts.to) { dealEl.classList.remove('on'); return; }
    var s = screenOf(pins.to.position);
    dealEl.style.transform = 'translate(' + s.x.toFixed(1) + 'px,' + s.y.toFixed(1) + 'px)';
    dealEl.classList.toggle('on', s.vis > 0.15);
  }
  function land() {
    landed = true; if (arc) arc.userData.ready = true;
    track('globe_landed');
    try { D.dispatchEvent(new Event('jc-globe-landed')); } catch (x) {}
  }

  function miles(a, b) {
    var va = vec(a[0], a[1], 1).normalize(), vb = vec(b[0], b[1], 1).normalize();
    return Math.round(va.angleTo(vb) * 3958.8);
  }
  function setHud() {
    var f = pts.from, t = pts.to;
    if (f && t) hud.innerHTML = '<b>' + esc(f.code || f.city) + '</b><i>✈</i><b>' + esc(t.code || t.city) + '</b><span>' + miles(f.ll, t.ll).toLocaleString('en-US') + ' miles</span>' + (datesTx ? '<span class="sg-dt">' + esc(datesTx) + '</span>' : '');
    else if (f) hud.innerHTML = '<span>From</span><b>' + esc(f.city || f.code) + '</b>';
    else if (t) hud.innerHTML = '<span>To</span><b>' + esc(t.city || t.code) + '</b>';
    else hud.innerHTML = '<span>Drag the globe · type your cities</span>';
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function setLabel(k) {
    var p = pts[k];
    labels[k].innerHTML = p ? '<b>' + esc(p.code || '') + '</b>' + esc(p.city || '') : '';
  }

  // Show the route: origin first, then the flight to the destination with the arc drawing along.
  function show(k) {
    if (!built || failed) return;
    var f = pts.from, t = pts.to;
    anim = null; queue = []; landed = false;
    if (arc) { globe.remove(arc); arc = null; } comet.visible = false;
    pins.from.visible = !!f; pins.to.visible = !!t;
    if (f) placePin(pins.from, f.ll);
    if (t) placePin(pins.to, t.ll);
    setLabel('from'); setLabel('to'); setHud();
    if (f && t) {
      var ang = makeArc(f.ll, t.ll);
      camZTo = PHONE() ? 3.3 + ang * 0.45 : 3.6 + ang * 0.55;
      if (k === 'from') run(flyTo(f.ll));
      run(flyTo(t.ll, { arc: true, done: land }));
    } else if (f || t) {
      camZTo = PHONE() ? 3.15 : 3.4;
      run(flyTo((f || t).ll));
    } else camZTo = PHONE() ? 3.7 : 4.3;
  }

  function set(k, text) {
    var p = resolve(text);
    var old = pts[k];
    if (!p && !String(text || '').trim()) { pts[k] = null; show(k); return; }
    if (!p) return;
    if (old && old.ll[0] === p.ll[0] && old.ll[1] === p.ll[1]) return;
    pts[k] = p; show(k); track('globe_' + k);
  }

  function ensure() {
    if (W.jcLoadAirports) { try { W.jcLoadAirports(); } catch (e) {} }
    var geo = loadScript('/airports-geo.js', 'airportsGeoJs');
    if (!loading) loading = import(THREE_URL).then(function (m) { THREE = m; });
    return Promise.all([geo, loading]);
  }

  var pending = { from: '', to: '' };
  D.addEventListener('airports-ready', function () {
    if (built && !failed) addAirportDots();
    if (isOpen) { if (pending.from) set('from', pending.from); if (pending.to) set('to', pending.to); }
  });

  W.jcGlobe = {
    open: function (from, to) {
      isOpen = true; W.jcCosmosPause = true;
      pending.from = from || ''; pending.to = to || '';
      ensure().then(function () {
        if (!isOpen) return;
        if (!built && !failed) build();
        if (failed) return;
        size();
        pts.from = null; pts.to = null;
        if (from) pts.from = resolve(from);
        if (to) pts.to = resolve(to);
        landed = false;
        if (!pts.from && !pts.to) { pins.from.visible = pins.to.visible = false; if (arc) { globe.remove(arc); arc = null; } comet.visible = false; setLabel('from'); setLabel('to'); setHud(); camZTo = PHONE() ? 3.7 : 4.3; }
        else show(pts.from ? 'from' : 'to');
        if (!raf) raf = requestAnimationFrame(loop);
      }).catch(function () { failed = true; });
    },
    set: function (k, text) { pending[k] = text || ''; if (built) set(k, text); },
    close: function () { isOpen = false; W.jcCosmosPause = false; if (W.jcCosmos && W.jcCosmos.kick) W.jcCosmos.kick(); },
    // the calendar card takes px at the bottom of the screen (computers): the globe moves up and gets smaller
    dock: function (px) { dockPx = px || 0; if (stage) stage.classList.toggle('sg-dock', dockPx > 0); },
    dates: function (tx) { datesTx = tx || ''; if (built && !failed) setHud(); },
    // 3-letter airport / city code for a typed place ('' for a region or unknown): the live price after Send uses it
    code: function (text) { var r = resolve(text); return r && r.code ? r.code : ''; },
    preload: function () { ensure(); }
  };
  // The form may already be open (a ?quote=1 link or #book opened it before this file loaded).
  var sm = D.getElementById('simpleModal');
  if (sm && !sm.hidden) { var sf = D.getElementById('sFrom'), st = D.getElementById('sTo'); W.jcGlobe.open(sf ? sf.value : '', st ? st.value : ''); }
})();
