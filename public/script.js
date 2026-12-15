/* ==========================================================================
   brows by ilda — script.js
   header, hero + worn video, shades, bag, booking, drawers,
   accordions, real-brows strip, newsletter, scroll reveal.
   ========================================================================== */
(() => {
  'use strict';

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const eur = n => '€' + (Number.isInteger(n) ? n : n.toFixed(2));
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const play = v => { const p = v.play(); if (p) p.catch(() => {}); };

  /* ------------------------------------------------------------------
     api: small fetch wrapper — json in, json out, readable errors
     ------------------------------------------------------------------ */
  // set in index.html <meta name="api-base">; empty means the backend serves this site itself
  const API_BASE = (document.querySelector('meta[name="api-base"]')?.content || '').replace(/\/$/, '');
  const OFFLINE = 'nuk u lidh dot. kontrolloni internetin dhe provoni përsëri.';
  async function api(path, { method = 'GET', body } = {}) {
    let res;
    try {
      res = await fetch(API_BASE + path, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : {},
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(15000),
      });
    } catch (e) { throw Object.assign(new Error(OFFLINE), { status: 0 }); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || 'diçka shkoi keq. provoni përsëri pas pak.'), { status: res.status, data });
    return data;
  }
  // visit requests go straight to supabase when it is configured in index.html
  const meta = n => (document.querySelector(`meta[name="${n}"]`)?.content || '').trim();
  const SUPABASE_URL = meta('supabase-url').replace(/\/$/, '');
  const SUPABASE_KEY = meta('supabase-anon-key');
  async function rpc(fn, args) {
    let res;
    try {
      res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
        method: 'POST',
        headers: { apikey: SUPABASE_KEY, ...(SUPABASE_KEY.startsWith('eyJ') ? { Authorization: `Bearer ${SUPABASE_KEY}` } : {}), 'Content-Type': 'application/json' },
        body: JSON.stringify(args),
        signal: AbortSignal.timeout(15000),
      });
    } catch (e) { throw Object.assign(new Error(OFFLINE), { status: 0 }); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      // our own checks raise P0001 / 23505 with an albanian message and the field name as hint
      const own = data && (data.code === 'P0001' || data.code === '23505');
      throw Object.assign(new Error(own ? data.message : 'diçka shkoi keq. provoni përsëri pas pak.'),
        { status: data.code === '23505' ? 409 : res.status, data: { field: own ? data.hint : undefined } });
    }
    return data;
  }
  const bookingsApi = {
    taken: day => SUPABASE_URL
      ? rpc('booking_taken', { p_day: day })
      : api(`/api/bookings/availability?day=${encodeURIComponent(day)}`),
    request: b => SUPABASE_URL
      ? rpc('request_booking', { p_service: b.service, p_day: b.day, p_time: b.time, p_name: b.name, p_contact: b.contact, p_note: b.note, p_website: b.website })
      : api('/api/bookings', { method: 'POST', body: b }),
  };

  /** puts a button into a quiet loading state; returns a function that restores it */
  function busy(btn, label) {
    const before = btn.innerHTML;
    btn.disabled = true; btn.setAttribute('aria-busy', 'true');
    btn.textContent = label;
    return () => { btn.disabled = false; btn.removeAttribute('aria-busy'); btn.innerHTML = before; };
  }

  /* ------------------------------------------------------------------
     data — edit these to update the site
     ------------------------------------------------------------------ */
  const PRODUCT = { name: 'lapsi i vetullave', price: 24 };
  const FREE_SHIPPING_FROM = 50;           // € — set to the studio's real threshold
  const SHADES = [
    { id: 'ash', name: 'soft ash', color: '#8a7d72' },
    { id: 'brown', name: 'warm brown', color: '#5a4232' },
    { id: 'espresso', name: 'deep espresso', color: '#2b211b' },
  ];
  const MENU = [
    { group: 'vetulla', items: [
      { id: 'shape', name: 'formësim vetullash', price: 10 },
      { id: 'shape-tint', name: 'formësim & ngjyrosje vetullash', price: 15 },
      { id: 'lamination', name: 'laminim vetullash', price: 25 },
      { id: 'combo', name: 'kombo vetullash', note: 'formësim, ngjyrosje & laminim', price: 30 },
    ] },
    { group: 'qerpikë', items: [
      { id: 'lash-lift', name: 'lifting qerpikësh', price: 20 },
      { id: 'lam-lash', name: 'laminim vetullash & lifting qerpikësh', price: 40 },
    ] },
    { group: 'fytyrë', items: [
      { id: 'face-wax', name: 'depilim fytyre me dyll', price: 10 },
    ] },
  ];
  const SERVICES = MENU.flatMap(g => g.items);
  const TIMES = ['10:00', '11:30', '13:00', '14:30', '16:00', '17:30'];   // keep in sync with src/catalog.js
  const REAL = [
    { src: 'media/real-a.jpg', w: 1100, h: 954, note: 'pas, pastaj para', alt: 'E njëjta vetull krah për krah: e formësuar majtas, para trajtimit djathtas' },
    { src: 'media/real-b.jpg', w: 1100, h: 1092, note: 'para, pastaj pas', alt: 'Të dyja vetullat para trajtimit lart dhe pas trajtimit poshtë' },
  ];

  /* ------------------------------------------------------------------
     header: soft gradient over the hero, frosted once past it
     ------------------------------------------------------------------ */
  const header = $('#header');
  const hero = $('#top');
  new IntersectionObserver(([e]) => header.classList.toggle('is-solid', !e.isIntersecting), {
    rootMargin: `-${parseInt(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 68}px 0px 0px 0px`,
    threshold: 0,
  }).observe(hero);

  /* ------------------------------------------------------------------
     scroll reveal
     ------------------------------------------------------------------ */
  const revealObserver = new IntersectionObserver(entries => {
    entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('is-in'); revealObserver.unobserve(e.target); } });
  }, { threshold: 0.12 });
  $$('.reveal').forEach(el => revealObserver.observe(el));

  /* ------------------------------------------------------------------
     hero video: wide or tall source, pause / play toggle
     ------------------------------------------------------------------ */
  const heroVideo = $('#heroVideo');
  const heroToggle = $('#heroToggle');
  const tallScreen = matchMedia('(max-aspect-ratio: 4/5)');
  let heroPausedByUser = reduceMotion;

  function setHeroSource() {
    const tall = tallScreen.matches;
    const src = tall ? 'media/hero-tall.mp4' : 'media/hero-wide.mp4';
    if (heroVideo.getAttribute('src') === src) return;
    heroVideo.poster = tall ? 'media/poster-tall.jpg' : 'media/poster-wide.jpg';
    heroVideo.src = src;
    heroVideo.load();
    heroPausedByUser ? heroVideo.pause() : play(heroVideo);
  }
  const syncHeroToggle = () => {
    heroToggle.textContent = heroVideo.paused ? 'luaj' : 'ndalo';
    heroToggle.setAttribute('aria-pressed', String(heroVideo.paused));
  };
  heroVideo.addEventListener('loadeddata', () => heroVideo.classList.add('is-ready'));
  heroVideo.addEventListener('playing', () => { heroVideo.classList.add('is-ready'); syncHeroToggle(); });
  heroVideo.addEventListener('pause', syncHeroToggle);
  heroToggle.addEventListener('click', () => {
    if (heroVideo.paused) { heroPausedByUser = false; play(heroVideo); }
    else { heroPausedByUser = true; heroVideo.pause(); }
  });
  if (reduceMotion) heroVideo.removeAttribute('autoplay');
  tallScreen.addEventListener('change', setHeroSource);
  setHeroSource();
  syncHeroToggle();

  /* play a video only while it's on screen (and never under reduced motion) */
  function playWhileVisible(video, isAllowed = () => true) {
    if (reduceMotion) { video.removeAttribute('autoplay'); video.pause(); return; }
    new IntersectionObserver(([e]) => {
      if (e.isIntersecting && isAllowed()) play(video); else video.pause();
    }, { threshold: 0.15 }).observe(video);
  }
  playWhileVisible(heroVideo, () => !heroPausedByUser);
  playWhileVisible($('#wornVideo'));   // loops like a gif while visible

  /* ------------------------------------------------------------------
     shades: radio-style swatches + live preview on the product frame
     ------------------------------------------------------------------ */
  const swatches = $('#swatches');
  const shadeLabel = $('#shadeLabel');
  const shadeChip = $('#shadeChip');
  let shade = SHADES[1];

  swatches.insertAdjacentHTML('afterbegin', SHADES.map(s =>
    `<button class="swatch" type="button" role="radio" data-shade="${s.id}" style="background:${s.color}" aria-label="${s.name}" aria-checked="false" tabindex="-1"></button>`).join(''));
  const swatchBtns = $$('.swatch', swatches);

  function setShade(next, { focus = false } = {}) {
    shade = next;
    swatchBtns.forEach(b => {
      const on = b.dataset.shade === next.id;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    });
    document.documentElement.style.setProperty('--shade', next.color);
    shadeLabel.textContent = next.name;
    $('#addLabel').textContent = `shto në shportë — ${next.name}`;
    // small, tactile cue on the frame
    shadeChip.classList.remove('is-changing'); void shadeChip.offsetWidth; shadeChip.classList.add('is-changing');
    $('span', shadeChip).textContent = next.name;
    setTimeout(() => shadeChip.classList.remove('is-changing'), 600);
  }
  swatches.addEventListener('click', e => {
    const b = e.target.closest('.swatch');
    if (b) setShade(SHADES.find(s => s.id === b.dataset.shade));
  });
  // arrow keys move between swatches, as in a radio group
  swatches.addEventListener('keydown', e => {
    const dir = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!dir) return;
    e.preventDefault();
    const i = SHADES.indexOf(shade);
    setShade(SHADES[(i + dir + SHADES.length) % SHADES.length], { focus: true });
  });
  setShade(shade);

  /* ------------------------------------------------------------------
     accordions: max-height to the panel's real height
     ------------------------------------------------------------------ */
  $$('.accordion__head').forEach(head => head.addEventListener('click', () => {
    const open = head.getAttribute('aria-expanded') === 'true';
    const panel = document.getElementById(head.getAttribute('aria-controls'));
    head.setAttribute('aria-expanded', String(!open));
    panel.style.maxHeight = open ? '0px' : panel.scrollHeight + 'px';
  }));

  /* ------------------------------------------------------------------
     drawers: focus management, tab trap, escape, scroll lock
     ------------------------------------------------------------------ */
  const scrim = $('#scrim');
  const main = $('#main'), footer = $('#footer');
  let openDrawer = null, returnFocus = null, closeTimer = null;
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function setBackgroundInert(on) {
    [header, main, footer].forEach(el => { el.inert = on; on ? el.setAttribute('aria-hidden', 'true') : el.removeAttribute('aria-hidden'); });
  }

  function showDrawer(drawer, focusTarget) {
    if (openDrawer === drawer) return;
    if (openDrawer) hideDrawer({ restoreFocus: false, immediate: true });
    clearTimeout(closeTimer);
    returnFocus = returnFocus || document.activeElement;
    openDrawer = drawer;
    drawer.hidden = false; scrim.hidden = false;
    document.body.style.overflow = 'hidden';
    setBackgroundInert(true);
    requestAnimationFrame(() => requestAnimationFrame(() => { drawer.classList.add('is-open'); scrim.classList.add('is-open'); }));
    (focusTarget || $('.drawer__close', drawer)).focus({ preventScroll: true });
  }

  function hideDrawer({ restoreFocus = true, immediate = false } = {}) {
    if (!openDrawer) return;
    const drawer = openDrawer;
    openDrawer = null;
    drawer.classList.remove('is-open'); scrim.classList.remove('is-open');
    document.body.style.overflow = '';          // always restored
    setBackgroundInert(false);
    const finish = () => { if (openDrawer !== drawer) drawer.hidden = true; if (!openDrawer) scrim.hidden = true; };
    if (immediate || reduceMotion) finish(); else closeTimer = setTimeout(finish, 800);
    if (restoreFocus && returnFocus && document.contains(returnFocus)) returnFocus.focus({ preventScroll: true });
    if (restoreFocus) returnFocus = null;
  }

  scrim.addEventListener('click', () => hideDrawer());
  $$('[data-close]').forEach(b => b.addEventListener('click', () => hideDrawer()));
  document.addEventListener('keydown', e => {
    if (!openDrawer) return;
    if (e.key === 'Escape') { e.preventDefault(); hideDrawer(); return; }
    if (e.key !== 'Tab') return;
    const items = $$(FOCUSABLE, openDrawer).filter(el => el.offsetParent !== null);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  /* ------------------------------------------------------------------
     bag (persisted in localStorage)
     ------------------------------------------------------------------ */
  const bagDrawer = $('#bagDrawer');
  const STORE = 'bbi-bag';
  let bag = [];
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || '[]');
    bag = Array.isArray(saved) ? saved.filter(i => SHADES.some(s => s.id === i.shade) && Number.isInteger(i.qty) && i.qty > 0) : [];
  } catch (e) { bag = []; }
  const saveBag = () => { try { localStorage.setItem(STORE, JSON.stringify(bag)); } catch (e) { /* storage unavailable */ } };

  function renderBag() {
    const count = bag.reduce((n, i) => n + i.qty, 0);
    const subtotal = count * PRODUCT.price;
    $('#bagCount').textContent = count;
    $('#subtotal').textContent = eur(subtotal);
    $('#checkoutNote').textContent = '';
    $('#checkout').disabled = !count;

    const left = Math.max(0, FREE_SHIPPING_FROM - subtotal);
    const pct = Math.min(100, Math.round(subtotal / FREE_SHIPPING_FROM * 100));
    $('#shipText').textContent = !count ? `transport falas mbi ${eur(FREE_SHIPPING_FROM)}`
      : left > 0 ? `edhe ${eur(left)} deri te transporti falas` : 'transporti falas është përfshirë';
    $('#shipBar').style.width = pct + '%';
    $('#shipBarWrap').setAttribute('aria-valuenow', pct);

    $('#bagBody').innerHTML = bag.length ? bag.map(i => {
      const s = SHADES.find(x => x.id === i.shade);
      return `<div class="line" data-line="${s.id}">
        <div class="line__thumb" aria-hidden="true"><i style="--dot:${s.color}"></i></div>
        <div>
          <div>${PRODUCT.name}</div>
          <div class="muted">${s.name}</div>
          <div class="line__meta">
            <div class="qty" role="group" aria-label="Sasia, ${s.name}">
              <button type="button" data-step="-1" data-shade="${s.id}" aria-label="Një më pak">−</button>
              <output aria-live="polite">${i.qty}</output>
              <button type="button" data-step="1" data-shade="${s.id}" aria-label="Një më shumë" ${i.qty >= 9 ? 'disabled' : ''}>+</button>
            </div>
            <button class="line__remove" type="button" data-remove="${s.id}">hiq</button>
          </div>
        </div>
        <span>${eur(PRODUCT.price * i.qty)}</span>
      </div>`;
    }).join('') : '<p class="empty">shporta jote është bosh.</p>';
  }

  function updateLine(shadeId, change) {
    const item = bag.find(i => i.shade === shadeId);
    if (!item) return;
    item.qty = change === 'remove' ? 0 : Math.min(9, item.qty + change);
    if (item.qty < 1) bag = bag.filter(i => i !== item);
    saveBag();
    renderBag();
    // keep focus inside the bag after re-render
    const sameBtn = $(`[data-shade="${shadeId}"][data-step="${change}"]`, bagDrawer);
    (sameBtn && !sameBtn.disabled ? sameBtn : $('.drawer__close', bagDrawer)).focus({ preventScroll: true });
  }
  $('#bagBody').addEventListener('click', e => {
    const step = e.target.closest('[data-step]');
    const remove = e.target.closest('[data-remove]');
    if (step) updateLine(step.dataset.shade, Number(step.dataset.step));
    if (remove) updateLine(remove.dataset.remove, 'remove');
  });

  $('#addToBag').addEventListener('click', e => {
    const item = bag.find(i => i.shade === shade.id);
    if (item) item.qty = Math.min(9, item.qty + 1); else bag.push({ shade: shade.id, qty: 1 });
    saveBag(); renderBag();
    const t = $('#bagTrigger'); t.classList.remove('bump'); void t.offsetWidth; t.classList.add('bump');
    returnFocus = e.currentTarget;
    showDrawer(bagDrawer);
  });
  $('#bagTrigger').addEventListener('click', e => { returnFocus = e.currentTarget; showDrawer(bagDrawer); });
  $('#footerBag').addEventListener('click', e => { returnFocus = e.currentTarget; showDrawer(bagDrawer); });
  $('#checkout').addEventListener('click', async e => {
    const note = $('#checkoutNote');
    if (!bag.length) { note.textContent = 'shporta jote është bosh.'; return; }
    const done = busy(e.currentTarget, 'duke hapur pagesën…');
    note.textContent = '';
    try {
      // only shades and quantities are sent — the server sets every price
      const { url } = await api('/api/checkout', { method: 'POST', body: { items: bag.map(i => ({ shade: i.shade, qty: i.qty })) } });
      window.location.assign(url);
    } catch (err) {
      done();
      note.textContent = err.message;
    }
  });

  // coming back from stripe
  const params = new URLSearchParams(location.search);
  if (params.has('checkout')) {
    const paid = params.get('checkout') === 'success';
    if (paid) { bag = []; saveBag(); }
    history.replaceState(null, '', location.pathname + location.hash);
    setTimeout(() => {
      renderBag();
      showDrawer(bagDrawer);
      $('#checkoutNote').textContent = paid
        ? 'faleminderit — porosia u krye. konfirmimi do t’ju vijë me email.'
        : 'pagesa u anulua. shporta juaj është ruajtur.';
    }, 400);
  }
  addEventListener('storage', e => { if (e.key === STORE) { try { bag = JSON.parse(e.newValue || '[]'); } catch (x) { bag = []; } renderBag(); } });
  renderBag();

  /* ------------------------------------------------------------------
     studio menu
     ------------------------------------------------------------------ */
  $('#menu').innerHTML = MENU.map(g =>
    `<div class="menu__group">${g.group}</div><div class="menu__list">` + g.items.map(s =>
      `<div class="menu__row"><span>${s.name}${s.note ? `<small>${s.note}</small>` : ''}</span><span class="menu__price">${eur(s.price)}</span><button class="text-btn" type="button" data-reserve="${s.id}" aria-label="Rezervo ${s.name}">rezervo <span aria-hidden="true">→</span></button></div>`
    ).join('') + '</div>'
  ).join('');

  /* ------------------------------------------------------------------
     booking: form built once, chips update in place
     ------------------------------------------------------------------ */
  const bookDrawer = $('#bookDrawer');
  const bookForm = $('#bookForm');
  const bookConfirm = $('#bookConfirm');
  const fields = { name: $('#bkName'), contact: $('#bkContact'), note: $('#bkNote') };
  const emptyBooking = () => ({ service: null, day: null, time: null, name: '', contact: '', note: '' });
  let booking = emptyBooking();

  function nextDays(n) {                      // the coming n days, sundays skipped
    const out = [], d = new Date(); d.setHours(12, 0, 0, 0);
    for (let i = 1; out.length < n; i++) { const x = new Date(d); x.setDate(d.getDate() + i); if (x.getDay() !== 0) out.push(x); }
    return out;
  }
  const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const fromIso = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
  // albanian names written out, so dates read the same in every browser
  const SQ_DAYS = ['e diel', 'e hënë', 'e martë', 'e mërkurë', 'e enjte', 'e premte', 'e shtunë'];
  const SQ_DAYS_SHORT = ['die', 'hën', 'mar', 'mër', 'enj', 'pre', 'sht'];
  const SQ_MONTHS = ['janar', 'shkurt', 'mars', 'prill', 'maj', 'qershor', 'korrik', 'gusht', 'shtator', 'tetor', 'nëntor', 'dhjetor'];
  const dayLabel = d => SQ_DAYS_SHORT[d.getDay()];
  const dateLabel = d => `${d.getDate()} ${SQ_MONTHS[d.getMonth()].slice(0, 3)}`;
  const longDate = d => `${SQ_DAYS[d.getDay()]}, ${d.getDate()} ${SQ_MONTHS[d.getMonth()]}`;

  // build chips once
  $('#serviceChips').innerHTML = SERVICES.map(s => `<button type="button" class="chip" data-service="${s.id}" aria-pressed="false">${s.name} · ${eur(s.price)}</button>`).join('');
  function buildDays() {
    $('#dayChips').innerHTML = nextDays(8).map(d => `<button type="button" class="chip chip--day" data-day="${isoDay(d)}" aria-pressed="false">${dayLabel(d)}<small>${dateLabel(d)}</small></button>`).join('');
  }
  $('#timeChips').innerHTML = TIMES.map(t => `<button type="button" class="chip" data-time="${t}" aria-pressed="false">${t}</button>`).join('');

  let taken = [];
  let availabilityRequest = 0;
  async function loadAvailability(day) {
    const ticket = ++availabilityRequest;
    taken = [];
    $$('[data-time]', bookForm).forEach(c => { c.disabled = true; });
    try {
      const data = await bookingsApi.taken(day);
      if (ticket !== availabilityRequest) return;      // a newer day was picked meanwhile
      taken = data.taken || [];
    } catch (err) {
      if (ticket === availabilityRequest) $('#bkError').textContent = err.message;
    }
    if (ticket !== availabilityRequest) return;
    if (taken.includes(booking.time)) booking.time = null;
    syncChips();
  }

  function syncChips() {
    $$('[data-service]', bookForm).forEach(c => c.setAttribute('aria-pressed', String(c.dataset.service === booking.service)));
    $$('[data-day]', bookForm).forEach(c => c.setAttribute('aria-pressed', String(c.dataset.day === booking.day)));
    $$('[data-time]', bookForm).forEach(c => {
      const isTaken = taken.includes(c.dataset.time);
      c.disabled = !booking.day || isTaken;
      c.setAttribute('aria-pressed', String(c.dataset.time === booking.time));
      c.setAttribute('aria-label', isTaken ? `${c.dataset.time}, e zënë` : c.dataset.time);
    });
  }

  bookForm.addEventListener('click', e => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    if (chip.dataset.service) booking.service = chip.dataset.service;
    if (chip.dataset.day && chip.dataset.day !== booking.day) { booking.day = chip.dataset.day; loadAvailability(booking.day); }
    if (chip.dataset.time) booking.time = chip.dataset.time;
    $('#bkError').textContent = '';
    syncChips();                               // inputs and focus stay untouched
  });
  Object.entries(fields).forEach(([key, el]) => el.addEventListener('input', () => {
    booking[key] = el.value;
    el.removeAttribute('aria-invalid');
  }));

  const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  bookForm.addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('#bkError');
    const name = (booking.name || '').trim();
    const contact = (booking.contact || '').trim();
    const fail = (msg, el) => { err.textContent = msg; if (el) { el.setAttribute('aria-invalid', 'true'); el.focus(); } };
    // quick checks here; the server checks everything again
    if (!booking.service) return fail('zgjidhni një trajtim.', $('[data-service]', bookForm));
    if (!booking.day) return fail('zgjidhni një ditë.', $('[data-day]', bookForm));
    if (!booking.time) return fail('zgjidhni një orë.', $('[data-time]:not(:disabled)', bookForm));
    if (!name) return fail('shkruani emrin tuaj.', fields.name);
    if (contact.length < 5) return fail('shkruani një email ose numër telefoni.', fields.contact);

    err.textContent = '';
    const done = busy($('#bkSend'), 'duke dërguar…');
    try {
      const saved = await bookingsApi.request({
        service: booking.service, day: booking.day, time: booking.time,
        name, contact, note: (booking.note || '').trim(), website: $('#bkWebsite').value,
      });
      done();
      const when = longDate(fromIso(saved.day || booking.day));
      const s = SERVICES.find(x => x.id === booking.service);
      bookConfirm.innerHTML = `<h3>faleminderit, ${esc(name.toLowerCase())}.</h3>
        <p class="muted">${esc(s.name)}, ${esc(when)}, ora ${esc(booking.time)}.<br>ilda do t’ju kontaktojë për të konfirmuar terminin.</p>
        <button class="text-btn" type="button" data-close-confirm>mbyll</button>`;
      bookForm.hidden = true;
      bookConfirm.hidden = false;
      bookConfirm.focus();
    } catch (ex) {
      done();
      if (ex.status === 409) {                   // someone took this exact slot a moment ago
        booking.time = null;
        await loadAvailability(booking.day);
        fail(ex.message, $('[data-time]:not(:disabled)', bookForm));
      } else if (ex.data?.field && fields[ex.data.field]) {
        fail(ex.message, fields[ex.data.field]);
      } else {
        fail(ex.message);
      }
    }
  });
  bookConfirm.addEventListener('click', e => { if (e.target.closest('[data-close-confirm]')) hideDrawer(); });

  function openBooking(serviceId, opener) {
    const keep = { name: booking.name, contact: booking.contact, note: booking.note };
    const sent = bookForm.hidden;            // a request was just sent
    booking = { ...emptyBooking(), ...(sent ? {} : keep), service: serviceId || null };
    if (sent) Object.values(fields).forEach(f => { f.value = ''; });
    bookForm.hidden = false; bookConfirm.hidden = true;
    $('#bkError').textContent = '';
    taken = [];
    buildDays();
    syncChips();
    returnFocus = opener;
    const firstChip = serviceId ? $(`[data-service="${serviceId}"]`, bookForm) : $('[data-service]', bookForm);
    showDrawer(bookDrawer, firstChip);
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-reserve]');
    if (b) openBooking(b.dataset.reserve, b);
  });

  /* ------------------------------------------------------------------
     real brows strip: buttons, arrow keys, mouse drag
     ------------------------------------------------------------------ */
  const strip = $('#strip');
  strip.innerHTML = REAL.map((item, i) =>
    `<figure><img src="${item.src}" width="${item.w}" height="${item.h}" alt="${item.alt}" loading="lazy" draggable="false"><figcaption><b>0${i + 1}</b>— ${item.note}</figcaption></figure>`).join('');
  const prevBtn = $('#stripPrev'), nextBtn = $('#stripNext');
  const syncArrows = () => {
    const max = strip.scrollWidth - strip.clientWidth;
    prevBtn.disabled = strip.scrollLeft <= 4;
    nextBtn.disabled = strip.scrollLeft >= max - 4;
    $('.lookbook__arrows').hidden = max <= 4;
  };
  const step = dir => {
    const figs = $$('figure', strip);
    const pad = parseFloat(getComputedStyle(strip).paddingLeft) || 0;
    const x = strip.scrollLeft;
    const target = dir > 0
      ? figs.find(f => f.offsetLeft - pad > x + 4)
      : [...figs].reverse().find(f => f.offsetLeft - pad < x - 4);
    strip.scrollTo({ left: target ? target.offsetLeft - pad : (dir > 0 ? strip.scrollWidth : 0), behavior: reduceMotion ? 'auto' : 'smooth' });
  };
  prevBtn.addEventListener('click', () => step(-1));
  nextBtn.addEventListener('click', () => step(1));
  strip.addEventListener('keydown', e => { if (e.key === 'ArrowRight') { e.preventDefault(); step(1); } if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); } });
  strip.addEventListener('scroll', syncArrows, { passive: true });
  new ResizeObserver(syncArrows).observe(strip);
  $$('img', strip).forEach(img => img.addEventListener('load', syncArrows));
  let drag = null;
  strip.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button === 0) { drag = { x: e.clientX, left: strip.scrollLeft }; strip.classList.add('is-dragging'); } });
  addEventListener('pointermove', e => { if (drag) strip.scrollLeft = drag.left - (e.clientX - drag.x); });
  addEventListener('pointerup', () => { if (drag) { drag = null; strip.classList.remove('is-dragging'); } });

  /* ------------------------------------------------------------------
     instagram: on phones open the account straight in the app,
     falling back to the web profile if the app isn't installed
     ------------------------------------------------------------------ */
  const ig = $('#igLink');
  if (ig && /android|iphone|ipad|ipod/i.test(navigator.userAgent)) {
    ig.addEventListener('click', e => {
      e.preventDefault();
      const web = ig.href;
      let left = false;
      const onHide = () => { left = true; };
      document.addEventListener('visibilitychange', onHide, { once: true });
      window.location.href = 'instagram://user?username=browsbyilda';
      setTimeout(() => {
        document.removeEventListener('visibilitychange', onHide);
        if (!left && !document.hidden) window.location.href = web;
      }, 900);
    });
  }

  /* ------------------------------------------------------------------
     newsletter
     ------------------------------------------------------------------ */
  $('#newsletter').addEventListener('submit', async e => {
    e.preventDefault();
    const input = $('#email'), msg = $('#newsletterMsg'), btn = $('button[type=submit]', e.currentTarget);
    const email = input.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      msg.textContent = 'kjo adresë nuk duket e saktë.';
      input.setAttribute('aria-invalid', 'true');
      return;
    }
    input.removeAttribute('aria-invalid');
    const done = busy(btn, '…');
    msg.textContent = '';
    try {
      const data = await api('/api/newsletter', { method: 'POST', body: { email, website: $('#nlWebsite').value } });
      msg.textContent = data.message || 'faleminderit — shënimi i radhës do t’ju gjejë.';
      input.value = '';
    } catch (err) {
      msg.textContent = err.message;
      if (err.status === 400) input.setAttribute('aria-invalid', 'true');
    } finally { done(); }
  });
})();
