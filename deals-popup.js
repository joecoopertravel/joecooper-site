/* Exit pop-up: fare deals sign-up (Joe 2026-12-10: "make it as a popup sign up before leaving").
   - Shows only when the visitor is about to leave: the mouse heads for the tabs/address bar (computers),
     or a fast scroll back up after reading part of the page (phones).
   - At most once a week per browser; never again after a sign-up (here or in the home page deals box);
     never on top of the request window, and never in the first seconds of a visit.
   - A sign-up goes to sales@ (Web3Forms, subject "Deals signup ...", so the watcher keeps it in deal-subscribers.csv)
     and to Joe's Telegram (worker, kind fare_alert), with the consent text, like the home page box. */
(function () {
  var DONE = 'jcDealsJoined', SEEN = 'jcExitSeen', WEEK = 7 * 864e5;
  var W3KEY = '11c0cf65-a965-4383-a2c8-1908f6f634d3', WORKER = 'https://joecooper-leads.sales-41f.workers.dev';
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  var test = /[?&]exitpop=1/.test(location.search); // preview: ?exitpop=1 shows it right away
  // 2026-12-13 (Microsoft/Google ad landing-page rules): never for visitors who came from a paid ad. The ad tags
  // (utm_medium=cpc, msclkid, gclid) are remembered for the visit, so later pages skip it too.
  var AD = 'jcAdVisit';
  try { if (/[?&](utm_medium=cpc|msclkid=|gclid=)/i.test(location.search)) sessionStorage.setItem(AD, '1'); } catch (e) {}
  try { if (!test && sessionStorage.getItem(AD)) return; } catch (e) {}
  if (!test && (get(DONE) || Date.now() - (+get(SEEN) || 0) < WEEK)) return;

  var page = location.pathname.replace(/^\/|\.html$/g, '') || 'home';
  function beacon(ev) { try { navigator.sendBeacon(WORKER + '/e', JSON.stringify({ ev: ev })); } catch (e) {} }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  var IMG = 'https://images.unsplash.com/photo-{ID}?fit=crop&auto=format&q=80&w=300&h=300';
  var pics = [['1773665230277-3304cfcf0c48', 'London'], ['1698742324562-1c2ed86eb1f6', 'Tokyo'], ['1512453979798-5ea266f8880c', 'Dubai']];

  var css = '' +
    '.xp{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(5,12,22,.72);opacity:0;transition:opacity .25s}' +
    '.xp.open{opacity:1}.xp[hidden]{display:none}' +
    '.xp-box{position:relative;width:100%;max-width:460px;max-height:calc(100vh - 32px);overflow:auto;background:#0b1726;color:#fff;border:1px solid rgba(212,168,83,.55);border-radius:14px;box-shadow:0 24px 70px rgba(0,0,0,.55);text-align:center;font-family:Inter,system-ui,sans-serif;line-height:1.55;transform:translateY(14px);transition:transform .25s}' +
    '.xp.open .xp-box{transform:none}' +
    '.xp-pics{display:grid;grid-template-columns:repeat(3,1fr);height:128px}' +
    '.xp-pics figure{position:relative;margin:0;overflow:hidden}' +
    '.xp-pics img{width:100%;height:100%;object-fit:cover;display:block}' +
    '.xp-pics figcaption{position:absolute;left:0;right:0;bottom:0;padding:16px 4px 6px;font:600 11px Oswald,sans-serif;letter-spacing:.16em;text-transform:uppercase;background:linear-gradient(transparent,rgba(5,12,22,.85))}' +
    '.xp-in{padding:22px 26px 20px}' +
    '.xp-eye{margin:0 0 6px;font:600 12px Inter,sans-serif;letter-spacing:.26em;text-transform:uppercase;color:#ecc77a}' +
    '.xp h2{margin:0 0 10px;font:500 32px/1.1 "Cormorant Garamond",Georgia,serif;color:#fff}' +
    '.xp h2 em{color:#d4a853;font-style:italic}' +
    '.xp-lead{margin:0 0 16px;color:#c9d3df;font-size:15px}' +
    '.xp-lead b,.xp-yes b{color:#ecc77a;letter-spacing:.06em}' +
    '.xp form{display:flex;gap:8px;flex-wrap:wrap}' +
    '.xp input[type=email]{flex:1 1 200px;min-width:0;padding:14px 14px;border-radius:6px;border:1px solid rgba(212,168,83,.55);background:#fff;color:#18202c;font:16px Inter,sans-serif}' +
    '.xp-go{flex:1 1 140px;padding:14px 16px;border:0;border-radius:6px;background:#d4a853;color:#0b1726;font:600 15px Oswald,sans-serif;letter-spacing:.14em;text-transform:uppercase;cursor:pointer}' +
    '.xp-go:hover{background:#ecc77a}.xp-go:disabled{opacity:.7;cursor:wait}' +
    '.xp-hp{position:absolute;left:-9999px;width:1px;height:1px;opacity:0}' +
    '.xp-msg{min-height:20px;margin:8px 0 0;font-size:14px;color:#ffb4a8}' +
    '.xp-fine{margin:2px 0 0;font-size:12px;color:#8d97a4}' +
    '.xp-no{margin-top:12px;background:none;border:0;color:#9fb0c4;font:14px Inter,sans-serif;text-decoration:underline;cursor:pointer}' +
    '.xp-x{position:absolute;top:8px;right:8px;width:36px;height:36px;border-radius:50%;border:0;background:rgba(5,12,22,.6);color:#fff;font-size:22px;line-height:36px;cursor:pointer;z-index:1}' +
    '.xp-yes{margin:4px 0 14px;font:500 24px/1.25 "Cormorant Garamond",Georgia,serif;color:#fff}' +
    '.xp-cta{display:inline-block;padding:14px 26px;border-radius:6px;background:#d4a853;color:#0b1726;text-decoration:none;font:600 15px Oswald,sans-serif;letter-spacing:.14em;text-transform:uppercase}' +
    '@media(max-width:420px){.xp-pics{height:96px}.xp-in{padding:18px 18px 16px}.xp h2{font-size:27px}}';

  var box, form, msg, lastFocus, shown = false, start = Date.now();

  function build() {
    var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    box = document.createElement('div');
    box.className = 'xp'; box.hidden = true;
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'xpT');
    box.innerHTML =
      '<div class="xp-box">' +
        '<button type="button" class="xp-x" data-xp-close aria-label="Close">&times;</button>' +
        '<div class="xp-pics">' + pics.map(function (p) { return '<figure><img src="' + IMG.replace('{ID}', p[0]) + '" alt="' + p[1] + '" loading="lazy"><figcaption>' + p[1] + '</figcaption></figure>'; }).join('') + '</div>' +
        '<div class="xp-in">' +
          '<p class="xp-eye">Before you go</p>' +
          '<h2 id="xpT">Business class deals, <em>by email</em></h2>' +
          '<p class="xp-lead">The best business class and premium economy fares I find, sent to you personally. Plus your coupon <b>JOE2027</b>: $500 off business class, $100 off premium economy, on trips from or to the US.</p>' +
          '<form novalidate>' +
            '<label class="xp-hp" aria-hidden="true">Leave empty<input type="text" name="website" tabindex="-1" autocomplete="off"></label>' +
            '<input type="email" name="email" placeholder="Your email" autocomplete="email" aria-label="Your email" required>' +
            '<button type="submit" class="xp-go">Get fare deals</button>' +
          '</form>' +
          '<p class="xp-msg" role="alert"></p>' +
          '<p class="xp-fine">By giving your email you agree to receive occasional fare deals and offers from Joe Cooper Travel. Unsubscribe any time with one reply. <a href="/privacy.html" target="_blank" rel="noopener">Privacy</a></p>' +
          '<button type="button" class="xp-no" data-xp-close>No thanks</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(box);
    form = box.querySelector('form'); msg = box.querySelector('.xp-msg');
    box.addEventListener('click', function (e) { if (e.target === box || (e.target.closest && e.target.closest('[data-xp-close]'))) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !box.hidden) close(); });
    form.addEventListener('submit', submit);
  }

  function busy() {
    // Never on top of the request window, the Black Friday pop-up or a request that was just sent.
    var q = document.getElementById('quoteModal'); if (q && !q.hidden) return true;
    var b = document.getElementById('bfPop'); if (b && !b.hidden) return true;
    return !!document.querySelector('#quoteModal .sent');
  }

  function show() {
    if (shown || busy()) return;
    shown = true;
    if (!box) build();
    lastFocus = document.activeElement;
    box.hidden = false;
    requestAnimationFrame(function () { requestAnimationFrame(function () { box.classList.add('open'); }); });
    if (!test) set(SEEN, String(Date.now()));
    beacon(['exit_shown', 'exit_shown_' + page.replace(/[^a-z0-9_]/g, '_').slice(0, 25)]);
    setTimeout(function () { var i = form && form.email; if (i) i.focus({ preventScroll: true }); }, 250);
  }

  function close() {
    box.classList.remove('open');
    setTimeout(function () { box.hidden = true; }, 260);
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }

  function submit(e) {
    e.preventDefault();
    msg.textContent = '';
    var email = form.email.value.trim(), hp = form.website.value || '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { msg.textContent = email ? 'Please check your email address.' : 'Please type your email address.'; form.email.focus(); return; }
    var btn = form.querySelector('.xp-go');
    btn.disabled = true; btn.textContent = 'Saving…';
    var d = new Date();
    var ref = 'FA-' + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
    var fields = { kind: 'fare_alert', step: 'email', reference: ref, email: email, source: 'Exit pop-up (' + page + ')', consent: 'Yes: agreed to occasional fare deals and offers by email' };
    fetch('https://api.web3forms.com/submit', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(Object.assign({ access_key: W3KEY, subject: 'Deals signup ' + ref + ' · ' + email, from_name: 'joecooper.travel', replyto: email, botcheck: hp }, fields))
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.success) throw new Error('web3forms');
      fetch(WORKER + '/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ website: hp }, fields)), keepalive: true }).catch(function () {});
      beacon(['alert_sent', 'exit_sent', 'exit_sent_' + page.replace(/[^a-z0-9_]/g, '_').slice(0, 25)]);
      if (!test) set(DONE, '1');
      try { window.uetq = window.uetq || []; window.uetq.push('event', 'signup', { event_category: 'deals', event_label: 'exit_popup' }); } catch (x) {}
      var c = document.querySelector('a[data-cta]'), cityQ = (c && c.getAttribute('href')) || '/?quote=1';
      box.querySelector('.xp-in').innerHTML =
        '<p class="xp-eye">You&rsquo;re in</p>' +
        '<p class="xp-yes">&#9989; Thank you! Your coupon <b>JOE2027</b> is ready to use.</p>' +
        '<p class="xp-lead">Have a trip in mind already? Send it now and I&rsquo;ll reply with 2&ndash;3 options, coupon included.</p>' +
        '<a class="xp-cta" href="' + cityQ + '">Get my options</a>' +
        '<br><button type="button" class="xp-no" data-xp-close>Close</button>';
    }).catch(function () {
      msg.textContent = 'Something went wrong. Please email sales@joecooper.travel or try again.';
      btn.disabled = false; btn.textContent = 'Get fare deals';
    });
  }

  // Computers: the mouse leaves the page through the top edge (toward the tabs, the address bar or the close button).
  document.addEventListener('mouseout', function (e) {
    if (!e.relatedTarget && e.clientY <= 0 && Date.now() - start > 8000) show();
  });
  // Phones and tablets (no mouse): a fast scroll back up after reading at least a third of the page, 20+ seconds in.
  if (window.matchMedia && matchMedia('(hover: none)').matches) {
    var maxRead = 0, baseY = window.scrollY, baseT = Date.now();
    window.addEventListener('scroll', function () {
      var y = window.scrollY, t = Date.now(), h = document.documentElement.scrollHeight - window.innerHeight;
      if (h > 0) maxRead = Math.max(maxRead, y / h);
      if (baseY - y > 300 && t - baseT < 600 && maxRead > 0.33 && t - start > 20000) show();
      if (y > baseY || t - baseT > 600) { baseY = y; baseT = t; }
    }, { passive: true });
  }
  if (test) setTimeout(show, 600);
})();
