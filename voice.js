/* Joe Cooper Travel: voice assistant (Joe 2026-12-14: "can we build voice assistant and make it more futuristic on the website?",
   then "ok, do the free one, we agreed no more spendings").
   FREE version: the browser listens (Web Speech API, SpeechRecognition) and talks (speechSynthesis). The answers come from the existing
   website chat (worker POST /chat, same daily cap of 300 answers), so it adds no new cost and no new account.
   It shares the text chat's conversation (sessionStorage "jc_aichat"), so voice and typing continue each other, also across pages.
   Entry points: any element with [data-voice]; pages without the text chat get a floating mic button.
   It always says it is an AI assistant; only TEXT reaches our server (no recordings).
   Events (worker /e, anonymous counts): voice_open, voice_talk, voice_typed, voice_msg, voice_lead, voice_link, voice_unsupported, voice_mic_off. */
(function () {
  if (window.jcVoice) return;
  var API = 'https://joecooper-leads.sales-41f.workers.dev/chat';
  var EV = 'https://joecooper-leads.sales-41f.workers.dev/e';
  var KEY = 'jc_aichat';
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var TTS = ('speechSynthesis' in window) ? window.speechSynthesis : null;
  var IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var REDUCED = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var GREET = "Hi! I'm Joe's AI assistant. Tell me where and when you'd like to fly, and Joe will send you 2 or 3 business class options.";
  var GREET_BACK = "Welcome back. How can I help with your trip?";
  var CITIES = [['london', 'London', /london|heathrow|gatwick/i], ['paris', 'Paris', /paris/i], ['rome', 'Rome', /\brome\b|roma\b/i],
    ['amsterdam', 'Amsterdam', /amsterdam/i], ['athens', 'Athens', /athens/i], ['barcelona', 'Barcelona', /barcelona/i], ['dubai', 'Dubai', /dubai/i],
    ['dublin', 'Dublin', /dublin/i], ['frankfurt', 'Frankfurt', /frankfurt/i], ['india', 'India', /india|delhi|mumbai|bangalore|bengaluru|hyderabad|chennai/i],
    ['istanbul', 'Istanbul', /istanbul/i], ['lisbon', 'Lisbon', /lisbon/i], ['madrid', 'Madrid', /madrid/i], ['milan', 'Milan', /milan/i],
    ['tel-aviv', 'Tel Aviv', /tel aviv|israel/i], ['tokyo', 'Tokyo', /tokyo|japan/i], ['zurich', 'Zurich', /zurich|switzerland/i], ['sydney', 'Sydney', /sydney|australia/i]];
  // Joe 2026-12-15: no promos in the AI voice (the "deals" chip is gone)
  var CHIPS = ['Business class to London in March', 'Best seats for two to Tokyo', 'Speak to Joe'];
  var TEL = 'tel:+16305665249';
  // Joe 2026-12-15: "when clients ask can I speak to joe, start a call to my line right away, or if they ask how to call joe,
  // or any interpretation that leads to calling me". Clear phrases dial at once, here in the page; the AI (tool call_joe) catches the rest.
  function wantsCall(t) {
    t = String(t || '').toLowerCase().replace(/[’`]/g, "'");
    if (/\d[\d\s().-]{6,}\d/.test(t)) return false;                     // they are giving their own number
    if (/\bmy\s+(phone|number|cell|mobile|e-?mail)\b/.test(t)) return false; // "where do I type my phone"
    return /\b(speak|talk|chat)\s+(to|with)\s+(joe|jo|joey|joel|him|someone|somebody|anyone|a\s+(real\s+|live\s+)?(person|human|agent))\b/.test(t) ||
      /\b(call|phone|ring|dial|reach|contact)\s+(joe|jo|joey|joel|him)\b/.test(t) ||
      /\b(how|where)\s+(do|can|could|should|would)\s+i\s+(call|phone|ring)\b/.test(t) ||
      /\b(joe's|joes|your|his)\s+(phone|number|telephone|cell|mobile)\b/.test(t) ||
      /\b(real|live)\s+(person|human|agent)\b/.test(t) ||
      /^\s*(call|phone|ring)( (now|please))?\s*[.!]?\s*$/.test(t);
  }
  window.jcWantsCall = wantsCall;

  // ---------- anonymous counts ----------
  var once = {};
  function ev() {
    var list = [];
    for (var i = 0; i < arguments.length; i++) { var e = arguments[i]; if (e === 'voice_msg' || !once[e]) { once[e] = 1; list.push(e); } }
    if (!list.length) return;
    try { navigator.sendBeacon(EV, JSON.stringify({ ev: list })); } catch (x) {}
  }

  // ---------- shared conversation with the text chat ----------
  function load() { try { var s = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (s && Array.isArray(s.history) && Array.isArray(s.shown)) return s; } catch (x) {} return { history: [], shown: [] }; }
  function save(s) { try { sessionStorage.setItem(KEY, JSON.stringify(s)); } catch (x) {} }

  // ---------- styles ----------
  var css = '' +
    '.jv-fab{position:fixed;right:24px;bottom:24px;z-index:60;width:64px;height:64px;border-radius:50%;border:0;cursor:pointer;color:#0b1726;' +
      'background:radial-gradient(circle at 35% 30%,#fff3d6,#d4a853 45%,#8a6420);display:flex;align-items:center;justify-content:center;animation:jvPulse 2.6s infinite}' +
    '.jv-fab svg{width:28px;height:28px}' +
    '.jv-fab .jv-lbl{position:absolute;right:76px;white-space:nowrap;background:#0b1726;color:#fff;font:500 13px Inter,system-ui,sans-serif;padding:8px 12px;border-radius:10px;' +
      'box-shadow:0 8px 24px rgba(0,0,0,.3);opacity:0;transform:translateX(6px);transition:.25s;pointer-events:none}' +
    '.jv-fab:hover .jv-lbl,.jv-fab.hint .jv-lbl{opacity:1;transform:none}' +
    // the voice orb look (gold core, cyan edge), so it is not mixed up with the gold chat bubble
    '.jv-fab{background:radial-gradient(circle at 35% 30%,#fff6de,#ecc77a 40%,#1fb5c9 100%)}' +
    '.jv-fab.home{right:45px;bottom:216px}' +
    'body.modal-open .jv-fab{display:none}' +
    '.jv-fab{transition:opacity .3s,transform .3s}.jv-fab.off{opacity:0;transform:scale(.6);pointer-events:none}' +
    '@keyframes jvPulse{0%{box-shadow:0 0 0 0 rgba(212,168,83,.55),0 12px 30px rgba(0,0,0,.35)}70%{box-shadow:0 0 0 18px rgba(212,168,83,0),0 12px 30px rgba(0,0,0,.35)}100%{box-shadow:0 0 0 0 rgba(212,168,83,0),0 12px 30px rgba(0,0,0,.35)}}' +
    '.jv{position:fixed;inset:0;z-index:2147482000;display:none;flex-direction:column;align-items:center;color:#e9eef5;font-family:Inter,system-ui,sans-serif;' +
      'background:radial-gradient(ellipse at 50% 38%,#122a52 0%,#08142a 45%,#02060d 100%);overflow:hidden}' +
    '.jv.open{display:flex}' +
    '.jv canvas{position:absolute;inset:0;width:100%;height:100%}' +
    '.jv-top{position:relative;width:100%;display:flex;align-items:center;justify-content:space-between;padding:18px 22px}' +
    '.jv-brand{font:600 12px Oswald,Inter,sans-serif;letter-spacing:.3em;text-transform:uppercase;color:#d4a853}' +
    '.jv-brand small{display:block;font:400 11.5px Inter,system-ui,sans-serif;letter-spacing:.02em;text-transform:none;color:#8fa0b6;margin-top:5px}' +
    '.jv-x{width:44px;height:44px;border-radius:50%;border:1px solid rgba(212,168,83,.4);background:rgba(255,255,255,.05);color:#fff;font-size:24px;line-height:1;cursor:pointer}' +
    '.jv-mid{position:relative;flex:1;width:100%;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;padding:0 20px;min-height:0}' +
    '.jv-state{font:600 12px Oswald,Inter,sans-serif;letter-spacing:.34em;text-transform:uppercase;color:#7ff0f4;margin-bottom:12px;text-shadow:0 0 14px rgba(92,225,230,.7)}' +
    '.jv-you{font:400 15px Inter,system-ui,sans-serif;color:#9fb0c4;text-align:center;max-width:720px;min-height:1.4em;margin-bottom:8px}' +
    '.jv-cap{max-width:760px;text-align:center;font:400 clamp(19px,2.6vw,27px)/1.42 "Cormorant Garamond",Georgia,serif;color:#fff;min-height:2.9em;max-height:34vh;overflow-y:auto;white-space:pre-line;text-shadow:0 2px 16px rgba(3,8,18,.85)}' +
    '.jv-links{display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-top:14px;min-height:8px}' +
    '.jv-links a{font:500 14px Inter,system-ui,sans-serif;color:#0b1726;background:linear-gradient(135deg,#ecc77a,#d4a853);padding:8px 15px;border-radius:20px;text-decoration:none}' +
    '.jv-links .jv-br{flex-basis:100%;height:0}' +
    '.jv-links a.jv-call{display:inline-flex;align-items:center;gap:9px;background:#22c55e;color:#fff;font-weight:600;font-size:15px;padding:11px 20px;border-radius:999px;box-shadow:0 0 0 0 rgba(34,197,94,.5);animation:jvCall 2.6s ease-out infinite}' +
    '.jv-links a.jv-call svg{width:18px;height:18px;flex:none}' +
    '@keyframes jvCall{0%{box-shadow:0 0 0 0 rgba(34,197,94,.5)}70%{box-shadow:0 0 0 14px rgba(34,197,94,0)}100%{box-shadow:0 0 0 0 rgba(34,197,94,0)}}' +
    '.jv-bot{position:relative;width:100%;display:flex;flex-direction:column;align-items:center;gap:14px;padding:18px 20px calc(20px + env(safe-area-inset-bottom))}' +
    '.jv-chips{display:flex;gap:8px;flex-wrap:wrap;justify-content:center;max-width:780px}' +
    '.jv-chips button{font:500 13.5px Inter,system-ui,sans-serif;color:#e9eef5;background:rgba(255,255,255,.06);border:1px solid rgba(92,225,230,.4);border-radius:20px;padding:8px 14px;cursor:pointer}' +
    '.jv-chips button:hover{border-color:#d4a853}' +
    '.jv-row{display:flex;align-items:center;gap:18px}' +
    '.jv-mic{width:78px;height:78px;border-radius:50%;border:0;cursor:pointer;color:#0b1726;background:radial-gradient(circle at 35% 30%,#fff3d6,#d4a853 50%,#8a6420);' +
      'box-shadow:0 0 34px rgba(212,168,83,.55);display:flex;align-items:center;justify-content:center;transition:background .3s,box-shadow .3s}' +
    '.jv-mic svg{width:32px;height:32px}' +
    '.jv.listening .jv-mic{background:radial-gradient(circle at 35% 30%,#effeff,#5ce1e6 50%,#1b7f88);box-shadow:0 0 46px rgba(92,225,230,.85)}' +
    '.jv-mic:disabled{opacity:.55;cursor:default}' +
    '.jv-sm{width:44px;height:44px;border-radius:50%;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.05);color:#cfd8e3;cursor:pointer;display:flex;align-items:center;justify-content:center}' +
    '.jv-sm svg{width:20px;height:20px}' +
    '.jv-sm.off{color:#6b7a8f}' +
    '.jv-type{display:none;width:min(580px,100%);gap:8px}' +
    '.jv-type.on{display:flex}' +
    '.jv-type input{flex:1;min-width:0;font:15px Inter,system-ui,sans-serif;padding:12px 14px;border-radius:12px;border:1px solid rgba(212,168,83,.45);background:rgba(255,255,255,.07);color:#fff;outline:none}' +
    '.jv-type input:focus{border-color:#7ff0f4}' +
    '.jv-type button{font:600 14px Inter,system-ui,sans-serif;border:0;border-radius:12px;padding:0 18px;background:#d4a853;color:#0b1726;cursor:pointer}' +
    '.jv-note{font-size:11.5px;line-height:1.45;color:#7f8ea3;text-align:center;max-width:600px}' +
    '.jv-note a{color:#9fb0c4}' +
    '@media(max-width:600px){.jv-fab{right:16px;bottom:calc(16px + env(safe-area-inset-bottom));width:56px;height:56px}.jv-fab .jv-lbl{display:none}' +
      '.jv-fab.home{right:16px;bottom:calc(140px + env(safe-area-inset-bottom));width:48px;height:48px}.jv-fab.home svg{width:22px;height:22px}' +
      '.jv-fab.home.hint .jv-lbl{display:block;right:58px}' +
    '}@media(max-width:600px){.jv-mic{width:70px;height:70px}.jv-top{padding:14px 16px}.jv-chips button{font-size:13px;padding:7px 12px}}' +
    '@media(prefers-reduced-motion:reduce){.jv-fab,.jv-links a.jv-call{animation:none}}' +
    'body.jv-lock{overflow:hidden}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  var MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2.5" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3.5"/></svg>';
  var SPK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path class="w" d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
  var KBD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/></svg>';
  var PHONE = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.6a1 1 0 0 1-.25 1z"/></svg>';

  // ---------- overlay ----------
  var root = document.createElement('div');
  root.className = 'jv'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', "Talk to Joe Cooper's AI assistant");
  root.innerHTML = '<canvas aria-hidden="true"></canvas>' +
    '<div class="jv-top"><div class="jv-brand">Joe Cooper Travel<small>AI assistant &middot; Joe personally handles every booking</small></div>' +
    '<button class="jv-x" type="button" aria-label="Close">&times;</button></div>' +
    '<div class="jv-mid"><div class="jv-state" aria-live="polite"></div><div class="jv-you"></div><div class="jv-cap" aria-live="polite"></div><div class="jv-links"></div></div>' +
    '<div class="jv-bot"><div class="jv-chips"></div>' +
    '<div class="jv-row"><button class="jv-sm jv-spk" type="button" aria-label="Turn voice replies off" aria-pressed="true">' + SPK + '</button>' +
    '<button class="jv-mic" type="button" aria-label="Talk">' + MIC + '</button>' +
    '<button class="jv-sm jv-kbd" type="button" aria-label="Type instead">' + KBD + '</button></div>' +
    '<form class="jv-type"><input type="text" maxlength="800" placeholder="Type your message" aria-label="Your message" autocomplete="off"><button type="submit">Send</button></form>' +
    '<p class="jv-note">You’re talking to an AI assistant. Your browser turns your voice into text; we only receive the text and never keep recordings. ' +
    'Please don’t say card or passport details. Prefer a person? Call Joe at <a href="tel:+16305665249">(630) 566-5249</a>.</p></div>';
  var q = function (s) { return root.querySelector(s); };
  var cv = q('canvas'), ctx = cv.getContext('2d'), elState = q('.jv-state'), elYou = q('.jv-you'), elCap = q('.jv-cap'), elLinks = q('.jv-links');
  var elChips = q('.jv-chips'), btnMic = q('.jv-mic'), btnSpk = q('.jv-spk'), btnKbd = q('.jv-kbd'), form = q('.jv-type'), inp = form.querySelector('input');

  var isOpen = false, mode = 'idle', busy = false, voiceOn = true, micOk = false, micBlocked = false, rec = null, lastFocus = null;
  var energy = 0.15, target = 0.15, raf = 0, speakTok = 0;

  function label(m) {
    return { idle: SR && !micBlocked ? 'Tap the mic and speak' : 'Type your message below', listening: 'Listening', thinking: 'Thinking', speaking: 'Speaking' }[m];
  }
  function setMode(m) {
    mode = m; root.classList.toggle('listening', m === 'listening');
    elState.textContent = label(m);
    btnMic.setAttribute('aria-label', m === 'listening' ? 'Stop listening' : 'Talk');
    btnMic.disabled = m === 'thinking';
  }
  function showType(on, ph) { form.classList.toggle('on', on); if (ph) inp.placeholder = ph; if (on && !SR) setTimeout(function () { inp.focus(); }, 60); }
  function chips(on) {
    elChips.innerHTML = '';
    if (!on) return;
    CHIPS.forEach(function (c) { var b = document.createElement('button'); b.type = 'button'; b.textContent = c; b.onclick = function () { ask(c, 'chip'); }; elChips.appendChild(b); });
  }
  function links(text) {
    elLinks.innerHTML = '';
    var out = [], seat = /seat|suite|bed|cabin|plane|aircraft|aisle|window|door/i.test(text);
    CITIES.forEach(function (c) { if (out.length < 2 && c[2].test(text)) out.push(c); });
    function add(href, t) { var a = document.createElement('a'); a.href = href; a.textContent = t; a.onclick = function () { ev('voice_link'); }; elLinks.appendChild(a); }
    out.forEach(function (c) { add('/business-class-to-' + c[0] + '.html', 'Business class to ' + c[1] + ' →'); });
    if (seat) add(out.length ? '/aircraft.html?to=' + out[0][0].replace('-', '') : '/aircraft.html', out.length ? 'Seat maps to ' + out[0][1] + ' →' : 'Seat maps →');
    // Joe 2026-12-14: the options, "and below the call button" - every answer ends with a call button on its own line
    var br = document.createElement('i'); br.className = 'jv-br'; elLinks.appendChild(br);
    var call = document.createElement('a'); call.className = 'jv-call'; call.href = 'tel:+16305665249';
    call.innerHTML = PHONE + '<span>Call Joe to book &middot; (630) 566-5249</span>';
    call.onclick = function () { ev('voice_call'); }; elLinks.appendChild(call);
  }
  // dial Joe now; browsers that block it without a fresh tap still get the big call button
  function callJoe() {
    ev('voice_call_joe');
    try { if (rec) rec.abort(); } catch (x) {}
    try { window.location.href = TEL; } catch (x) {}
    elCap.textContent = 'Calling Joe now…';
    elLinks.innerHTML = '';
    var a = document.createElement('a'); a.className = 'jv-call'; a.href = TEL;
    a.innerHTML = PHONE + '<span>Tap to call Joe &middot; (630) 566-5249</span>';
    a.onclick = function () { ev('voice_call'); }; elLinks.appendChild(a);
    speak('Calling Joe now.', function () { setMode('idle'); });
    if (!voiceOn || !TTS) setMode('idle');
  }

  // ---------- speaking (browser voices, free) ----------
  var voices = [];
  function loadVoices() { try { voices = TTS ? TTS.getVoices() : []; } catch (x) { voices = []; } }
  if (TTS) { loadVoices(); try { TTS.addEventListener('voiceschanged', loadVoices); } catch (x) { TTS.onvoiceschanged = loadVoices; } }
  function lang() { return (navigator.language || 'en-US'); }
  function pickVoice() {
    var L = lang().toLowerCase(), base = L.split('-')[0];
    var norm = function (v) { return (v.lang || '').toLowerCase().replace('_', '-'); };
    var same = voices.filter(function (v) { return norm(v).indexOf(base) === 0; });
    if (!same.length) return null;
    var pref = [/natural/i, /neural/i, /google us english/i, /google uk english female/i, /samantha/i, /aria|jenny|ava\b|allison/i, /premium|enhanced/i, /google/i];
    for (var i = 0; i < pref.length; i++) {
      var exact = same.filter(function (v) { return pref[i].test(v.name) && norm(v) === L; })[0], any = same.filter(function (v) { return pref[i].test(v.name); })[0];
      if (exact || any) return exact || any;
    }
    return same.filter(function (v) { return norm(v) === L; })[0] || same[0];
  }
  function forSpeech(t) {
    return String(t)
      .replace(/https?:\/\/\S+/g, '')
      .replace(/[*_#`>|]/g, '')
      .replace(/\(?(\d{3})\)?[\s.-]*(\d{3})[\s.-]*(\d{4})/g, function (m, a, b, c) { return a.split('').join(' ') + ', ' + b.split('').join(' ') + ', ' + c.split('').join(' '); })
      .replace(/&/g, ' and ').replace(/\s+/g, ' ').trim();
  }
  function stopSpeaking() { speakTok++; try { if (TTS) TTS.cancel(); } catch (x) {} }
  function speak(text, done) {
    if (!voiceOn || !TTS) { if (done) done(); return; }
    stopSpeaking();
    var tok = speakTok, parts = forSpeech(text).match(/[^.!?]+[.!?]*\s*/g) || [forSpeech(text)], i = 0, v = pickVoice();
    setMode('speaking');
    function next() {
      if (tok !== speakTok || !isOpen) return;
      if (i >= parts.length) { if (done) done(); return; }
      var part = parts[i++].trim(); if (!part) { next(); return; }
      var u = new SpeechSynthesisUtterance(part), fired = false;
      var go = function () { if (fired) return; fired = true; clearTimeout(guard); next(); };
      if (v) { u.voice = v; u.lang = v.lang; } else u.lang = lang();
      u.rate = 1.03; u.pitch = 1;
      u.onboundary = function () { target = Math.min(1, target + 0.35); };
      u.onend = go; u.onerror = go;
      var guard = setTimeout(go, 2500 + part.length * 95);   // some browsers never fire onend
      try { TTS.speak(u); } catch (x) { go(); }
    }
    next();
  }

  // ---------- listening (browser speech recognition, free) ----------
  function listen() {
    if (!SR || micBlocked) { setMode('idle'); showType(true); return; }
    if (busy) return;
    stopSpeaking();
    try { if (rec) rec.abort(); } catch (x) {}
    var r = new SR(), fin = '', interim = '';
    rec = r; r.lang = lang(); r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
    r.onstart = function () { micOk = true; setMode('listening'); elYou.textContent = ''; };
    r.onresult = function (e) {
      interim = '';
      for (var k = e.resultIndex; k < e.results.length; k++) { var res = e.results[k]; if (res.isFinal) fin += res[0].transcript; else interim += res[0].transcript; }
      elYou.textContent = (fin + ' ' + interim).trim(); target = Math.min(1, target + 0.45);
    };
    r.onerror = function (e) {
      var err = e && e.error;
      if ((err === 'not-allowed' || err === 'service-not-allowed') && !micOk) {
        micBlocked = true; ev('voice_mic_off'); elCap.textContent = 'The microphone is off for this site. Allow it in your browser settings, or just type below.'; showType(true);
      } else if (err === 'network' || err === 'audio-capture' || err === 'language-not-supported') {
        micBlocked = true; ev('voice_mic_off'); elCap.textContent = 'Voice isn’t available in this browser right now. You can type your message below.'; showType(true);
      }
    };
    r.onend = function () {
      if (rec === r) rec = null;
      var said = (fin || interim).trim();
      if (said && isOpen) ask(said, 'voice'); else if (mode === 'listening') setMode('idle');
    };
    try { r.start(); } catch (x) { setMode('idle'); }
  }
  function stopListening() { try { if (rec) rec.stop(); } catch (x) {} }

  // ---------- asking the website chat ----------
  function ask(text, via) {
    text = String(text || '').trim().slice(0, 800);
    if (!text || busy) return;
    chips(false); stopSpeaking(); try { if (rec) rec.abort(); } catch (x) {}
    elYou.textContent = '“' + text + '”'; elCap.textContent = ''; elLinks.innerHTML = '';
    ev('voice_msg', via === 'voice' ? 'voice_talk' : 'voice_typed');
    var s = load(); s.shown.push({ text: text, who: 'me' });
    if (wantsCall(text)) {                                                 // "can I speak to Joe?": dial now, no AI round trip
      s.shown.push({ text: 'Calling Joe now… (630) 566-5249', who: 'bot', call: 1 }); save(s);
      try { window.dispatchEvent(new Event('jc-chat-updated')); } catch (x) {}
      callJoe(); return;
    }
    save(s); busy = true; setMode('thinking');
    var reply = 'Sorry, something went wrong. Please call Joe at (630) 566-5249.', dial = false;
    fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: text, history: s.history, website: '' }) })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (j && j.reply) reply = j.reply; if (j && Array.isArray(j.history)) s.history = j.history; if (j && j.lead) ev('voice_lead'); if (j && j.call) dial = true; })
      .catch(function () {})
      .then(function () {
        busy = false;
        s.shown.push(dial ? { text: reply + ' (630) 566-5249', who: 'bot', call: 1 } : { text: reply, who: 'bot' }); save(s);
        try { window.dispatchEvent(new Event('jc-chat-updated')); } catch (x) {}
        if (!isOpen) return;
        if (dial) { callJoe(); return; }
        elCap.textContent = reply; links(text + ' ' + reply);
        if (/e-?mail|phone|number/i.test(reply)) showType(true, 'You can also type your email and phone here');
        speak(reply, function () {
          if (!isOpen) return;
          // hands-free: listen again once the answer is spoken (needs a working mic; iPhones need a tap first)
          if (voiceOn && SR && micOk && !micBlocked) listen(); else setMode('idle');
        });
        if (!voiceOn || !TTS) setMode('idle');
      });
  }

  // ---------- the orb (canvas, our own drawing) ----------
  var dots = [];
  for (var d = 0; d < (REDUCED ? 30 : 90); d++) dots.push({ a: Math.random() * 6.283, r: 1.35 + Math.random() * 1.15, s: (0.15 + Math.random() * 0.5) * (Math.random() < 0.5 ? -1 : 1), z: 0.6 + Math.random() * 1.6 });
  // deep space around the orb: stars fly out from the centre (faster while thinking), nebula, a rare shooting star
  var warp = [];
  for (var wi = 0; wi < (REDUCED ? 140 : 260); wi++) warp.push({ a: Math.random() * 6.283, z: Math.random(), s: 0.4 + Math.random() * 1.1, c: Math.random() < 0.12 ? 1 : Math.random() < 0.2 ? 2 : 0 });
  var WARPC = ['255,255,255', '236,199,122', '127,240,244'], shoot = null, nextShoot = 2500, warpSpeed = 0.00006;
  var dpr = 1, orbCy = null, orbR = null, orbCyT = 0, orbRT = 0, elTop = q('.jv-top');
  function size() { dpr = Math.min(2, window.devicePixelRatio || 1); cv.width = cv.clientWidth * dpr; cv.height = cv.clientHeight * dpr; }
  function frame(t) {
    raf = requestAnimationFrame(frame);
    if (document.hidden) return;
    var w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
    if (cv.width !== Math.round(w * dpr)) size();
    var c = ctx; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    var base = { idle: 0.16, listening: 0.32, thinking: 0.28, speaking: 0.42 }[mode];
    if (mode === 'speaking') target = Math.max(target, base + 0.25 * Math.abs(Math.sin(t * 0.011)) * Math.abs(Math.sin(t * 0.0047)));
    target += (base - target) * 0.04; energy += (target - energy) * 0.12;
    // Joe 2026-12-15 ("the text overlaps animation, not good"): the orb sits in the free space between the top bar and the
    // text, and gets smaller when an answer is long, so the text never covers it.
    if (!frame.lay || t - frame.lay > 200) {
      frame.lay = t;
      var topB = elTop.getBoundingClientRect().bottom, textT = elState.getBoundingClientRect().top;
      var room = Math.max(70, textT - topB - 10), Rmax = Math.min(w, h) * (w < 600 ? 0.2 : 0.16);
      orbCyT = topB + room / 2; orbRT = Math.max(20, Math.min(Rmax, room * 0.3));
    }
    if (orbCy === null) { orbCy = orbCyT; orbR = orbRT; }
    orbCy += (orbCyT - orbCy) * 0.08; orbR += (orbRT - orbR) * 0.08;
    var k = REDUCED ? 0.35 : 1, cx = w / 2, cy = orbCy, R = orbR;
    var cyan = mode === 'listening' ? 1 : mode === 'thinking' ? 0.5 + 0.5 * Math.sin(t * 0.003) : 0.25;
    // nebula (two slow clouds)
    c.save(); c.globalCompositeOperation = 'lighter';
    var nb = [[0.22, 0.25, '124,92,255', 0.13], [0.8, 0.7, '40,196,220', 0.09], [0.65, 0.12, '212,168,83', 0.06]];
    for (var ni = 0; ni < nb.length; ni++) {
      var nx = w * nb[ni][0] + Math.sin(t * 0.00007 * k + ni) * 40, ny = h * nb[ni][1] + Math.cos(t * 0.00005 * k + ni) * 30, nr = Math.max(w, h) * 0.45;
      var ng = c.createRadialGradient(nx, ny, 0, nx, ny, nr);
      ng.addColorStop(0, 'rgba(' + nb[ni][2] + ',' + nb[ni][3] + ')'); ng.addColorStop(1, 'rgba(' + nb[ni][2] + ',0)');
      c.fillStyle = ng; c.fillRect(nx - nr, ny - nr, nr * 2, nr * 2);
    }
    c.restore();
    // warp stars: z grows from 0 (at the orb) to 1 (screen edge); speed follows the mode
    var wantSpeed = REDUCED ? 0 : { idle: 0.00005, listening: 0.00008, thinking: 0.00042, speaking: 0.0001 }[mode];
    warpSpeed += (wantSpeed - warpSpeed) * 0.05;
    var reach = Math.hypot(w, h) * 0.6, dtw = Math.min(50, t - (frame.lt || t)); frame.lt = t;
    for (var si = 0; si < warp.length; si++) {
      var st = warp[si], z0 = st.z;
      st.z += warpSpeed * dtw * (0.4 + st.z * 2.2);
      if (st.z > 1) { st.z = Math.random() * 0.15; st.a = Math.random() * 6.283; z0 = st.z; }
      var e1 = st.z * st.z, e0 = z0 * z0, ca = Math.cos(st.a), sa = Math.sin(st.a);
      var x1 = cx + ca * (R * 0.6 + e1 * reach), y1 = cy + sa * (R * 0.6 + e1 * reach);
      var al = Math.min(1, st.z * 2.2) * (0.35 + 0.5 * st.s / 1.5);
      c.globalAlpha = al; c.fillStyle = c.strokeStyle = 'rgb(' + WARPC[st.c] + ')';
      if (warpSpeed > 0.00015) {   // streaks while thinking
        var tail = Math.max(e1 - e0, 0) * reach * 6;
        c.lineWidth = st.s; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x1 - ca * tail, y1 - sa * tail); c.stroke();
      } else c.fillRect(x1, y1, st.s * (0.6 + st.z), st.s * (0.6 + st.z));
    }
    c.globalAlpha = 1;
    // a shooting star now and then
    if (!REDUCED && t > nextShoot) { nextShoot = t + 4000 + Math.random() * 7000; shoot = { t0: t, x: w * (0.1 + Math.random() * 0.5), y: h * Math.random() * 0.35, vx: 420 + Math.random() * 300, vy: 160 + Math.random() * 160 }; }
    if (shoot) {
      var lf = (t - shoot.t0) / 1100;
      if (lf > 1) shoot = null; else {
        var hx = shoot.x + shoot.vx * lf, hy2 = shoot.y + shoot.vy * lf, fade = Math.sin(lf * 3.1416), vl = Math.hypot(shoot.vx, shoot.vy);
        var sg = c.createLinearGradient(hx, hy2, hx - shoot.vx / vl * 140, hy2 - shoot.vy / vl * 140);
        sg.addColorStop(0, 'rgba(255,250,235,' + (0.9 * fade) + ')'); sg.addColorStop(1, 'rgba(255,250,235,0)');
        c.strokeStyle = sg; c.lineWidth = 1.6; c.beginPath(); c.moveTo(hx, hy2); c.lineTo(hx - shoot.vx / vl * 140 * fade, hy2 - shoot.vy / vl * 140 * fade); c.stroke();
      }
    }
    // glow
    var g = c.createRadialGradient(cx, cy, R * 0.1, cx, cy, R * (2.4 + energy));
    g.addColorStop(0, 'rgba(' + Math.round(212 - 120 * cyan) + ',' + Math.round(168 + 57 * cyan) + ',' + Math.round(83 + 147 * cyan) + ',' + (0.32 + energy * 0.25) + ')');
    g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    // core
    var core = c.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.05, cx, cy, R * (1 + energy * 0.15));
    core.addColorStop(0, 'rgba(255,246,222,.95)'); core.addColorStop(0.35, 'rgba(236,199,122,.55)'); core.addColorStop(0.75, 'rgba(22,48,90,.35)'); core.addColorStop(1, 'rgba(11,23,38,0)');
    c.fillStyle = core; c.beginPath(); c.arc(cx, cy, R * (1 + energy * 0.15), 0, 6.283); c.fill();
    // living rings
    c.save(); c.globalCompositeOperation = 'lighter';
    for (var ring = 0; ring < 6; ring++) {
      var useCyan = ring % 2 ? cyan : cyan * 0.4;
      c.strokeStyle = 'rgba(' + Math.round(236 - 144 * useCyan) + ',' + Math.round(199 + 26 * useCyan) + ',' + Math.round(122 + 108 * useCyan) + ',' + (0.55 - ring * 0.06) + ')';
      c.lineWidth = 1.3; c.beginPath();
      for (var p = 0; p <= 140; p++) {
        var a = p / 140 * 6.283, sp = t * 0.0012 * k * (ring + 1);
        var rr = R * (1.02 + ring * 0.055) + R * energy * (0.09 * Math.sin(a * 3 + sp) + 0.05 * Math.sin(a * 5 - sp * 1.6) + 0.03 * Math.sin(a * 9 + sp * 2.3));
        var x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr * 0.98;
        if (p) c.lineTo(x, y); else c.moveTo(x, y);
      }
      c.stroke();
    }
    // thinking: scanning arcs
    if (mode === 'thinking') {
      c.strokeStyle = 'rgba(127,240,244,.8)'; c.lineWidth = 2.2;
      for (var s2 = 0; s2 < 3; s2++) { var a0 = t * 0.004 * k + s2 * 2.094; c.beginPath(); c.arc(cx, cy, R * 1.5, a0, a0 + 0.7); c.stroke(); }
    }
    // orbiting particles
    for (var n = 0; n < dots.length; n++) {
      var o = dots[n], aa = o.a + t * 0.0003 * o.s * k * (1 + energy), rad = R * o.r * (1 + energy * 0.2);
      c.fillStyle = n % 3 ? 'rgba(236,199,122,' + (0.35 + 0.3 * Math.sin(t * 0.002 + n)) + ')' : 'rgba(127,240,244,' + (0.3 + 0.3 * cyan) + ')';
      c.beginPath(); c.arc(cx + Math.cos(aa) * rad, cy + Math.sin(aa) * rad * 0.55, o.z, 0, 6.283); c.fill();
    }
    c.restore();
  }

  // ---------- open / close ----------
  function open() {
    if (isOpen) return;
    if (!root.parentNode) document.body.appendChild(root);
    isOpen = true; lastFocus = document.activeElement;
    root.classList.add('open'); document.body.classList.add('jv-lock'); window.jcCosmosPause = true;
    size(); if (!raf) raf = requestAnimationFrame(frame);
    ev('voice_open'); if (!SR) ev('voice_unsupported');
    var s = load(), back = s.shown.length > 0;
    elYou.textContent = ''; elLinks.innerHTML = '';
    elCap.textContent = back ? GREET_BACK : GREET;
    chips(!back);
    showType(!SR || micBlocked, SR ? 'Type your message' : 'Voice isn’t supported in this browser. Type your message');
    btnMic.focus();
    // The greeting is spoken right away (inside the tap, which also unlocks speech on iPhones). Then it listens, except on
    // iPhones/iPads, where the first listening needs its own tap on the mic.
    speak(elCap.textContent, function () { if (isOpen && SR && !IOS && !micBlocked) listen(); else setMode('idle'); });
    if (!voiceOn || !TTS) { setMode('idle'); if (SR && !IOS) listen(); }
  }
  function close() {
    if (!isOpen) return;
    isOpen = false; stopSpeaking(); try { if (rec) rec.abort(); } catch (x) {} rec = null;
    root.classList.remove('open'); document.body.classList.remove('jv-lock'); window.jcCosmosPause = false; if (window.jcCosmos && window.jcCosmos.kick) window.jcCosmos.kick();
    cancelAnimationFrame(raf); raf = 0; setMode('idle');
    try { window.dispatchEvent(new Event('jc-chat-updated')); } catch (x) {}
    if (lastFocus && lastFocus.focus) try { lastFocus.focus(); } catch (x) {}
  }
  q('.jv-x').addEventListener('click', close);
  root.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  btnMic.addEventListener('click', function () {
    if (mode === 'listening') { stopListening(); return; }
    if (mode === 'speaking') stopSpeaking();
    if (!SR || micBlocked) { showType(true); inp.focus(); return; }
    listen();
  });
  btnSpk.addEventListener('click', function () {
    voiceOn = !voiceOn; btnSpk.classList.toggle('off', !voiceOn); btnSpk.setAttribute('aria-pressed', String(voiceOn));
    btnSpk.setAttribute('aria-label', voiceOn ? 'Turn voice replies off' : 'Turn voice replies on');
    if (!voiceOn) { stopSpeaking(); if (mode === 'speaking') setMode('idle'); }
  });
  btnKbd.addEventListener('click', function () { var on = !form.classList.contains('on'); showType(on); if (on) { stopListening(); inp.focus(); } });
  form.addEventListener('submit', function (e) { e.preventDefault(); var v = inp.value; inp.value = ''; ask(v, 'typed'); });
  window.addEventListener('resize', function () { if (isOpen) size(); });
  setMode('idle');

  // ---------- entry points ----------
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-voice]') : null;
    if (t) { e.preventDefault(); open(); }
  });
  function addFab() {
    if (document.querySelector('.jv-fab')) return;
    // the home page (Joe 2026-12-14: "put the voice assistant on 1st page"): the mic sits above the chat bubble and the call button
    var home = !!document.querySelector('.aic-btn');
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'jv-fab' + (home ? ' home' : ''); b.setAttribute('data-voice', ''); b.setAttribute('aria-label', 'Talk to my AI assistant');
    b.innerHTML = MIC + '<span class="jv-lbl">Talk to my AI assistant</span>';
    document.body.appendChild(b);
    // phones: while the big hero voice button is on screen the floating one hides (less clutter over the hero buttons)
    var pill = home && document.querySelector('.v-pill');
    if (pill && 'IntersectionObserver' in window && window.matchMedia) {
      var small = matchMedia('(max-width:600px)');
      new IntersectionObserver(function (es) { b.classList.toggle('off', small.matches && es[0].isIntersecting); }).observe(pill);
    }
    setTimeout(function () { b.classList.add('hint'); setTimeout(function () { b.classList.remove('hint'); }, home ? 5500 : 6000); }, home ? 3500 : 9000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addFab); else addFab();
  window.jcVoice = { open: open, close: close };
})();
