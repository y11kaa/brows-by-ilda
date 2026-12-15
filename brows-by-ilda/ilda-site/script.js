/* ==========================================================================
   brows by ilda — script.js
   vanilla js: header, hero video, shades, bag drawer, booking drawer,
   accordions, lookbook strip, newsletter, scroll reveal.
   ========================================================================== */
(() => {
  'use strict';

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const eur = n => '€' + (Number.isInteger(n) ? n : n.toFixed(2));
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const play = v => { const p = v.play(); if (p) p.catch(() => {}); };

  /* ------------------------------------------------------------------
     data — edit these to update the site
     ------------------------------------------------------------------ */
  const PRODUCT = { name: 'the brow pen', price: 24 };          // placeholder price
  const FREE_SHIPPING_FROM = 50;                                // placeholder threshold
  const SHADES = [
    { id: 'ash', name: 'soft ash', color: '#8a7d72' },
    { id: 'brown', name: 'warm brown', color: '#5a4232' },
    { id: 'espresso', name: 'deep espresso', color: '#2b211b' },
  ];
  // the studio's real price list
  const MENU = [
    { group: 'brows', items: [
      { id: 'shape', name: 'brow shaping', price: 10 },
      { id: 'shape-tint', name: 'brow shaping & tinting', price: 15 },
      { id: 'lamination', name: 'brow lamination', price: 25 },
      { id: 'combo', name: 'brow combo', note: 'shaping, tinting & lamination', price: 30 },
    ] },
    { group: 'lashes', items: [
      { id: 'lash-lift', name: 'lash lift', price: 20 },
      { id: 'lam-lash', name: 'brow lamination & lash lift', price: 40 },
    ] },
    { group: 'face', items: [
      { id: 'face-wax', name: 'face waxing', price: 10 },
    ] },
  ];
  const SERVICES = MENU.flatMap(g => g.items);
  const LOOKBOOK = [
    { src: 'media/real-a.jpg', w: 1100, h: 954, note: 'after, then before', alt: 'The same brow side by side: shaped on the left, before treatment on the right' },
    { src: 'media/real-b.jpg', w: 1100, h: 1092, note: 'before, then after', alt: 'Both brows before treatment above and after treatment below' },
  ];

  /* ------------------------------------------------------------------
     header: glass state once past the hero
     ------------------------------------------------------------------ */
  const header = $('#header');
  const onScroll = () => header.classList.toggle('is-solid', scrollY > innerHeight * 0.8);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ------------------------------------------------------------------
     scroll reveal
     ------------------------------------------------------------------ */
  const revealObserver = new IntersectionObserver(entries => {
    entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('is-in'); revealObserver.unobserve(e.target); } });
  }, { threshold: 0.12 });
  $$('.reveal').forEach(el => revealObserver.observe(el));

  /* ------------------------------------------------------------------
     hero video: wide or tall source, pause / play text toggle
     ------------------------------------------------------------------ */
  const heroVideo = $('#heroVideo');
  const heroToggle = $('#heroToggle');
  const tallScreen = matchMedia('(max-aspect-ratio: 4/5)');
  let userPaused = reduceMotion;

  function setHeroSource() {
    const tall = tallScreen.matches;
    const src = tall ? 'media/hero-tall.mp4' : 'media/hero-wide.mp4';
    if (heroVideo.getAttribute('src') === src) return;
    heroVideo.poster = tall ? 'media/poster-tall.jpg' : 'media/poster-wide.jpg';
    heroVideo.src = src;
    heroVideo.load();
    if (!userPaused) play(heroVideo); else heroVideo.pause();
  }
  const syncToggle = () => { heroToggle.textContent = heroVideo.paused ? 'play' : 'pause'; };
  heroVideo.addEventListener('playing', () => { heroVideo.classList.add('is-ready'); syncToggle(); });
  heroVideo.addEventListener('loadeddata', () => heroVideo.classList.add('is-ready'));
  heroVideo.addEventListener('pause', syncToggle);
  heroToggle.addEventListener('click', () => {
    if (heroVideo.paused) { userPaused = false; play(heroVideo); } else { userPaused = true; heroVideo.pause(); }
  });
  tallScreen.addEventListener('change', setHeroSource);
  if (reduceMotion) heroVideo.removeAttribute('autoplay');
  setHeroSource();
  syncToggle();
  // pause when scrolled away, resume when back (unless the visitor paused it)
  new IntersectionObserver(([e]) => { if (!userPaused) e.isIntersecting ? play(heroVideo) : heroVideo.pause(); }, { threshold: 0.15 }).observe(heroVideo);

  /* worn video: plays like a gif — always on, looping, silent */
  const wornVideo = $('#wornVideo');
  wornVideo.muted = true;
  play(wornVideo);
  wornVideo.addEventListener('pause', () => { if (!document.hidden) play(wornVideo); });

  /* ------------------------------------------------------------------
     shades: swatches + label
     ------------------------------------------------------------------ */
  let shade = SHADES[1];

  const swatches = $('#swatches');
  swatches.insertAdjacentHTML('afterbegin', SHADES.map(s =>
    `<button class="swatch" type="button" data-shade="${s.id}" style="background:${s.color}" aria-label="${s.name}" aria-pressed="false"></button>`).join(''));

  function setShade(next) {
    shade = next;
    $$('.swatch', swatches).forEach(b => b.setAttribute('aria-pressed', b.dataset.shade === next.id));
    const label = $('#shadeLabel');
    label.style.opacity = 0;
    setTimeout(() => { label.textContent = next.name; label.style.opacity = 1; }, 180);
  }
  swatches.addEventListener('click', e => {
    const b = e.target.closest('.swatch');
    if (b) setShade(SHADES.find(s => s.id === b.dataset.shade));
  });
  setShade(shade);

  /* ------------------------------------------------------------------
     accordions: max-height transition to the panel's real height
     ------------------------------------------------------------------ */
  $$('.accordion__head').forEach(head => head.addEventListener('click', () => {
    const open = head.getAttribute('aria-expanded') === 'true';
    const panel = head.nextElementSibling;
    head.setAttribute('aria-expanded', !open);
    panel.style.maxHeight = open ? '0px' : panel.scrollHeight + 'px';
  }));

  /* ------------------------------------------------------------------
     drawers (bag + booking)
     ------------------------------------------------------------------ */
  const scrim = $('#scrim');
  let openDrawer = null, lastFocus = null;
  function showDrawer(id) {
    hideDrawer();
    lastFocus = document.activeElement;
    openDrawer = $('#' + id);
    openDrawer.classList.add('is-open');
    openDrawer.setAttribute('aria-hidden', 'false');
    scrim.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    setTimeout(() => openDrawer && $('.drawer__close', openDrawer).focus(), 350);
  }
  function hideDrawer() {
    if (!openDrawer) return;
    openDrawer.classList.remove('is-open');
    openDrawer.setAttribute('aria-hidden', 'true');
    scrim.classList.remove('is-open');
    document.body.style.overflow = '';
    openDrawer = null;
    if (lastFocus) lastFocus.focus({ preventScroll: true });
  }
  scrim.addEventListener('click', hideDrawer);
  $$('[data-close]').forEach(b => b.addEventListener('click', hideDrawer));
  addEventListener('keydown', e => { if (e.key === 'Escape') hideDrawer(); });

  /* ------------------------------------------------------------------
     bag
     ------------------------------------------------------------------ */
  let bag = [];
  try { bag = JSON.parse(localStorage.getItem('bbi-bag') || '[]').filter(i => SHADES.some(s => s.id === i.shade)); } catch (e) { bag = []; }
  const saveBag = () => { try { localStorage.setItem('bbi-bag', JSON.stringify(bag)); } catch (e) {} };

  function renderBag() {
    const count = bag.reduce((n, i) => n + i.qty, 0);
    const subtotal = count * PRODUCT.price;
    $('#bagCount').textContent = count;
    $('#subtotal').textContent = eur(subtotal);
    $('#checkoutNote').textContent = '';

    const left = FREE_SHIPPING_FROM - subtotal;
    $('#shipText').textContent = left > 0 ? `${eur(left)} away from free shipping` : 'free shipping included';
    $('#shipBar').style.width = Math.min(100, subtotal / FREE_SHIPPING_FROM * 100) + '%';

    $('#bagBody').innerHTML = bag.length ? bag.map(i => {
      const s = SHADES.find(x => x.id === i.shade);
      return `<div class="line">
        <div class="line__thumb"><i style="--dot:${s.color}"></i></div>
        <div><div>${PRODUCT.name}</div><div class="muted">${s.name}</div>
          <div class="qty"><button type="button" data-step="-1" data-shade="${s.id}" aria-label="Remove one">−</button><span>${i.qty}</span><button type="button" data-step="1" data-shade="${s.id}" aria-label="Add one">+</button></div>
        </div>
        <span>${eur(PRODUCT.price * i.qty)}</span>
      </div>`;
    }).join('') : '<p class="empty">your bag is empty.</p>';
  }
  $('#bagBody').addEventListener('click', e => {
    const b = e.target.closest('[data-step]'); if (!b) return;
    const item = bag.find(i => i.shade === b.dataset.shade);
    item.qty += Number(b.dataset.step);
    if (item.qty < 1) bag = bag.filter(i => i !== item);
    saveBag(); renderBag();
  });
  $('#addToBag').addEventListener('click', () => {
    const item = bag.find(i => i.shade === shade.id);
    item ? item.qty++ : bag.push({ shade: shade.id, qty: 1 });
    saveBag(); renderBag();
    const c = $('#bagTrigger'); c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump');
    showDrawer('bagDrawer');
  });
  $('#bagTrigger').addEventListener('click', () => showDrawer('bagDrawer'));
  $('#checkout').addEventListener('click', () => {
    $('#checkoutNote').textContent = bag.length ? 'checkout is not connected yet.' : 'your bag is empty.';
  });
  renderBag();

  /* ------------------------------------------------------------------
     studio menu
     ------------------------------------------------------------------ */
  $('#menu').innerHTML = MENU.map(g =>
    `<div class="menu__group">${g.group}</div>` + g.items.map(s =>
      `<div class="menu__row"><span>${s.name}${s.note ? `<small>${s.note}</small>` : ''}</span><span class="menu__price">${eur(s.price)}</span><button class="text-btn" type="button" data-reserve="${s.id}">reserve <span>→</span></button></div>`
    ).join('')
  ).join('');

  /* ------------------------------------------------------------------
     booking drawer: service → day → time → details → calm confirmation
     ------------------------------------------------------------------ */
  const TIMES = ['10:00', '11:00', '12:30', '14:00', '15:30', '17:00'];
  let booking = {};

  function nextDays(n) { // skip sundays
    const days = [], d = new Date(); d.setHours(12, 0, 0, 0);
    for (let i = 1; days.length < n; i++) { const x = new Date(d); x.setDate(d.getDate() + i); if (x.getDay() !== 0) days.push(x); }
    return days;
  }
  // demo only: mark a few slots as taken so the picker feels real
  const isTaken = (day, i) => (day.getDate() + i * 3) % 5 === 0;

  function renderBooking() {
    const days = nextDays(8);
    const day = booking.day ? days.find(d => d.toDateString() === booking.day) : null;
    $('#bookBody').innerHTML = `
      <span class="label">treatment</span>
      <div class="chips">${SERVICES.map(s => `<button type="button" class="chip" data-service="${s.id}" aria-pressed="${booking.service === s.id}">${s.name} · ${eur(s.price)}</button>`).join('')}</div>
      <span class="label">day</span>
      <div class="chips">${days.map(d => `<button type="button" class="chip chip--day" data-day="${d.toDateString()}" aria-pressed="${booking.day === d.toDateString()}">${d.toLocaleDateString('en', { weekday: 'short' }).toLowerCase()}<small>${d.getDate()} ${d.toLocaleDateString('en', { month: 'short' }).toLowerCase()}</small></button>`).join('')}</div>
      <span class="label">time</span>
      <div class="chips">${day ? TIMES.map((t, i) => `<button type="button" class="chip" data-time="${t}" aria-pressed="${booking.time === t}" ${isTaken(day, i) ? 'disabled' : ''}>${t}</button>`).join('') : '<span class="muted">choose a day first</span>'}</div>
      <label for="bkName">name</label><input id="bkName" autocomplete="name" value="${esc(booking.name || '')}">
      <label for="bkContact">email or phone</label><input id="bkContact" value="${esc(booking.contact || '')}">
      <label for="bkNote">anything to add</label><textarea id="bkNote" rows="2">${esc(booking.note || '')}</textarea>
      <p class="form__error" id="bkError" aria-live="polite"></p>
      <button class="pill" type="button" id="bkSend" style="width:100%;min-height:54px">request this time</button>
      <p class="muted" style="margin-top:12px">demo availability — times are confirmed by ilda.</p>`;
  }
  // keep typed text when the form re-renders
  const keepFields = () => {
    const n = $('#bkName'), c = $('#bkContact'), t = $('#bkNote');
    if (n) { booking.name = n.value; booking.contact = c.value; booking.note = t.value; }
  };
  const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  $('#bookBody').addEventListener('click', e => {
    const chip = e.target.closest('.chip');
    if (chip && !chip.disabled) {
      keepFields();
      if (chip.dataset.service) booking.service = chip.dataset.service;
      if (chip.dataset.day) { booking.day = chip.dataset.day; booking.time = null; }
      if (chip.dataset.time) booking.time = chip.dataset.time;
      renderBooking();
      return;
    }
    if (e.target.id !== 'bkSend') return;
    keepFields();
    const err = $('#bkError');
    if (!booking.service) return (err.textContent = 'choose a treatment.');
    if (!booking.day || !booking.time) return (err.textContent = 'choose a day and time.');
    if (!booking.name.trim()) return (err.textContent = 'add your name.');
    if (booking.contact.trim().length < 5) return (err.textContent = 'add an email or phone number.');
    const s = SERVICES.find(x => x.id === booking.service);
    const when = new Date(booking.day).toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' }).toLowerCase();
    $('#bookBody').innerHTML = `<div class="confirm"><h3>thank you, ${esc(booking.name.trim().toLowerCase())}.</h3>
      <p class="muted">${s.name}, ${when} at ${booking.time}.<br>ilda will be in touch to confirm.</p>
      <p class="muted" style="margin-top:16px">demo — requests are not sent yet.</p></div>`;
  });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-reserve]');
    if (!b) return;
    booking = { service: b.dataset.reserve };
    renderBooking();
    showDrawer('bookDrawer');
  });

  /* ------------------------------------------------------------------
     lookbook strip: buttons, arrow keys, mouse drag
     ------------------------------------------------------------------ */
  const strip = $('#strip');
  strip.innerHTML = LOOKBOOK.map((item, i) =>
    `<figure><img src="${item.src}" width="${item.w}" height="${item.h}" alt="${item.alt}" loading="lazy" draggable="false"><figcaption><b>0${i + 1}</b>— ${item.note}</figcaption></figure>`).join('');
  const step = dir => {
    const figs = $$('figure', strip), x = strip.scrollLeft;
    const target = dir > 0 ? figs.find(f => f.offsetLeft - strip.offsetLeft > x + 10) : [...figs].reverse().find(f => f.offsetLeft - strip.offsetLeft < x - 10);
    strip.scrollTo({ left: target ? target.offsetLeft - strip.offsetLeft - parseFloat(getComputedStyle(strip).paddingLeft) : (dir > 0 ? strip.scrollWidth : 0), behavior: reduceMotion ? 'auto' : 'smooth' });
  };
  $('#stripPrev').addEventListener('click', () => step(-1));
  $('#stripNext').addEventListener('click', () => step(1));
  strip.addEventListener('keydown', e => { if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); });
  let drag = null;
  strip.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') { drag = { x: e.clientX, left: strip.scrollLeft }; strip.classList.add('is-dragging'); } });
  addEventListener('pointermove', e => { if (drag) strip.scrollLeft = drag.left - (e.clientX - drag.x); });
  addEventListener('pointerup', () => { if (drag) { drag = null; strip.classList.remove('is-dragging'); } });

  /* ------------------------------------------------------------------
     newsletter
     ------------------------------------------------------------------ */
  $('#newsletter').addEventListener('submit', e => {
    e.preventDefault();
    const input = $('#email'), ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.value.trim());
    $('#newsletterMsg').textContent = ok ? 'thank you. you\'re on the list.' : 'that address doesn\'t look right.';
    if (ok) input.value = '';
  });
})();
