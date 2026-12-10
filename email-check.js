/* Email typo check (Joe 2026-12-10: "if the client adds a wrong email ... do both").
   Every email box on the page: "john@gmial.com" -> "Did you mean john@gmail.com?" with "Yes, fix it" / "No, it's correct".
   Shown when the visitor leaves the box, and again before sending: the request waits until they answer, then goes on by itself.
   Works for forms added later too (the exit pop-up), because it listens on the whole page. Login boxes are left alone.
   The same rules run in email\email-typo.ps1 before any automatic email is sent. Keep the two lists in step. */
(function () {
  var KNOWN = ('gmail.com yahoo.com hotmail.com outlook.com aol.com icloud.com live.com msn.com me.com mac.com comcast.net att.net ' +
    'verizon.net sbcglobal.net bellsouth.net cox.net charter.net earthlink.net optonline.net ymail.com rocketmail.com mail.com email.com ' +
    'gmx.com gmx.net protonmail.com proton.me pm.me googlemail.com yahoo.co.uk hotmail.co.uk btinternet.com juno.com netzero.net ' +
    'frontier.com roadrunner.com rr.com windstream.net centurylink.net zoho.com fastmail.com hey.com yandex.com mail.ru yahoo.ca hotmail.ca ' +
    'yahoo.fr hotmail.fr orange.fr web.de libero.it yahoo.it hotmail.it outlook.fr live.co.uk outlook.co.uk qq.com 163.com rediffmail.com ' +
    'yahoo.co.in yahoo.com.au bigpond.com shaw.ca rogers.com sympatico.ca telus.net sky.com virginmedia.com aim.com duck.com ' +
    'hotmail.de hotmail.es outlook.de outlook.es outlook.it live.de live.fr live.it live.ca yahoo.de yahoo.es yahoo.gr hotmail.gr ' +
    'wahoo.com aon.com').split(' ');
  // Big providers: a name 1-2 letters off with the right ending is almost always a typo (gmial.com, hotmial.com, yaho.com).
  var BIG = ['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com', 'comcast.net', 'verizon.net', 'sbcglobal.net',
    'bellsouth.net', 'earthlink.net', 'protonmail.com', 'googlemail.com', 'rocketmail.com', 'aol.com'];
  // Providers that only exist with one ending: gmail.co, gmail.cm, icloud.con, att.ne -> the real one.
  var ONE = ['gmail.com', 'icloud.com', 'comcast.net', 'verizon.net', 'sbcglobal.net', 'bellsouth.net', 'att.net', 'cox.net', 'msn.com',
    'me.com', 'mac.com', 'ymail.com', 'rocketmail.com', 'earthlink.net', 'charter.net', 'optonline.net'];
  var BADTLD = { con: 'com', cmo: 'com', ocm: 'com', vom: 'com', xom: 'com', cpm: 'com', comm: 'com', coom: 'com', copm: 'com', cim: 'com',
    clm: 'com', cm: 'com', om: 'com', co: 'com', nte: 'net', ner: 'net', nett: 'net', ent: 'net', ogr: 'org', orgg: 'org' };

  function dist(a, b) { // Damerau-Levenshtein (swapped letters count as one mistake)
    var d = [], i, j;
    for (i = 0; i <= a.length; i++) { d[i] = [i]; }
    for (j = 0; j <= b.length; j++) { d[0][j] = j; }
    for (i = 1; i <= a.length; i++) for (j = 1; j <= b.length; j++) {
      var c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[a.length][b.length];
  }
  function split(dom) { var k = dom.indexOf('.'); return [dom.slice(0, k), dom.slice(k + 1)]; }

  // Returns the corrected domain, or null when the domain looks fine.
  function fixDomain(dom) {
    if (!dom || KNOWN.indexOf(dom) >= 0 || dom.indexOf('.') < 1) return null;
    var p = split(dom), name = p[0], tld = p[1];
    // (att.com, cox.com, verizon.com are real company addresses, so a real ending is never "fixed")
    for (var i = 0; i < ONE.length; i++) {
      var o = split(ONE[i]);
      if (name === o[0] && tld !== o[1] && (BADTLD[tld] || (dist(tld, o[1]) <= 1 && ['com', 'net', 'org'].indexOf(tld) < 0))) return ONE[i];
    }
    var best = null, bd = 9;
    for (i = 0; i < BIG.length; i++) {
      var b = split(BIG[i]); if (tld !== b[1] && BADTLD[tld] !== b[1]) continue;
      var dd = dist(name, b[0]), lim = b[0].length >= 6 ? 2 : 1;
      if (dd === 0) return BIG[i]; // right name, broken ending: hotmail.co, yahoo.cm
      if (dd <= lim && dd < bd) { best = BIG[i]; bd = dd; }
    }
    if (best) return best;
    var last = dom.slice(dom.lastIndexOf('.') + 1);
    if ({ con: 1, cmo: 1, ocm: 1, vom: 1, xom: 1, cpm: 1, comm: 1, coom: 1, copm: 1, cim: 1, clm: 1, nte: 1, ner: 1, nett: 1, ogr: 1, orgg: 1 }[last]) {
      return dom.slice(0, dom.lastIndexOf('.') + 1) + BADTLD[last];
    }
    return null;
  }
  function suggest(email) {
    email = (email || '').trim(); var at = email.lastIndexOf('@'); if (at < 1) return null;
    var fix = fixDomain(email.slice(at + 1).toLowerCase().replace(/\.+$/, ''));
    return fix ? email.slice(0, at + 1) + fix : null;
  }
  window.jcEmailSuggest = suggest; // for testing

  var css = '.ec-hint{flex-basis:100%;width:100%;box-sizing:border-box;margin:6px 0 2px;padding:8px 10px;border:1px solid #d4a853;border-radius:6px;' +
    'background:#fff7e0;color:#4a3a14;font:14px/1.45 Inter,Arial,sans-serif;text-align:left}' +
    '.ec-hint b{color:#0b1726;word-break:break-all}.ec-hint button{margin:6px 8px 0 0;padding:6px 12px;border-radius:5px;cursor:pointer;font:600 13px Inter,Arial,sans-serif}' +
    '.ec-hint .ec-yes{background:#d4a853;border:1px solid #d4a853;color:#0b1726}.ec-hint .ec-no{background:transparent;border:1px solid #b9a77a;color:#4a3a14}';
  var st = document.createElement('style'); st.textContent = css; (document.head || document.documentElement).appendChild(st);

  function boxes(form) { return [].slice.call(form.querySelectorAll('input[type=email]')).filter(function (i) { return i.autocomplete !== 'username'; }); }
  function hintOf(input) { var h = input._ecHint; return h && h.isConnected ? h : null; }
  function clear(input) { var h = hintOf(input); if (h) h.remove(); input._ecHint = null; }
  function needsAnswer(input) { var s = suggest(input.value); return s && input.dataset.ecOk !== input.value.trim() ? s : null; }

  function show(input, s, thenSubmit) {
    clear(input);
    var h = document.createElement('div'); h.className = 'ec-hint'; h.setAttribute('role', 'alert');
    h.innerHTML = 'Did you mean <b></b>?<br><button type="button" class="ec-yes">Yes, fix it</button><button type="button" class="ec-no">No, it&rsquo;s correct</button>';
    h.querySelector('b').textContent = s;
    // Under the box; in a one-line row (email + button side by side) under the whole row, so the box keeps its width.
    var anchor = input.closest('label') || input, p = anchor.parentNode;
    while (p && p.nodeType === 1 && p !== document.body) {
      var cs = getComputedStyle(p);
      if (cs.display.indexOf('flex') < 0 || cs.flexDirection.indexOf('row') !== 0 || cs.flexWrap !== 'nowrap') break;
      anchor = p; if (p === input.form) break; p = p.parentNode;
    }
    anchor.parentNode.insertBefore(h, anchor.nextSibling);
    input._ecHint = h;
    var go = function () { clear(input); if (thenSubmit && input.form) { var f = input.form; if (f.requestSubmit) f.requestSubmit(); else f.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true })); } };
    h.querySelector('.ec-yes').addEventListener('click', function () { input.value = s; input.dataset.ecOk = s; track('email_typo_fixed'); go(); });
    h.querySelector('.ec-no').addEventListener('click', function () { input.dataset.ecOk = input.value.trim(); track('email_typo_kept'); go(); });
    if (thenSubmit) h.querySelector('.ec-yes').focus({ preventScroll: true });
  }
  function track(ev) { try { navigator.sendBeacon('https://joecooper-leads.sales-41f.workers.dev/e', JSON.stringify({ ev: [ev] })); } catch (e) {} }

  // Leaving the box: a gentle hint, nothing blocked.
  document.addEventListener('focusout', function (e) {
    var i = e.target; if (!i || i.type !== 'email' || i.autocomplete === 'username') return;
    if (hintOf(i)) return; // a hint is already open (maybe the one waiting to send): keep it
    var s = needsAnswer(i); if (s) { show(i, s, false); track('email_typo_shown'); } else if (!suggest(i.value)) clear(i);
  }, true);
  // Typing again removes an old hint.
  document.addEventListener('input', function (e) { var i = e.target; if (i && i.type === 'email' && hintOf(i)) clear(i); }, true);
  // Sending: wait for an answer first (runs before the form's own handlers, which never see this submit).
  document.addEventListener('submit', function (e) {
    var f = e.target; if (!f || !f.querySelectorAll) return;
    var list = boxes(f);
    for (var k = 0; k < list.length; k++) {
      var s = needsAnswer(list[k]);
      if (s) { e.preventDefault(); e.stopImmediatePropagation(); show(list[k], s, true); track('email_typo_shown'); return; }
    }
  }, true);
})();
