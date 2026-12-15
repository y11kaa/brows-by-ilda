// brows by ilda — studio panel.
// Signing in exchanges the password for a random session token; only the token is kept on the phone.
// Every action is checked again by the database, so nothing here can be bypassed from the browser.
(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const meta = n => document.querySelector(`meta[name="${n}"]`).content;
  const API = meta('supabase-url'), KEY = meta('supabase-anon-key');
  const STORE = 'bbi-studio-session';

  const SERVICES = {
    'shape': 'formësim vetullash', 'shape-tint': 'formësim & ngjyrosje vetullash', 'lamination': 'laminim vetullash',
    'combo': 'kombo vetullash', 'lash-lift': 'lifting qerpikësh', 'lam-lash': 'laminim vetullash & lifting qerpikësh', 'face-wax': 'depilim fytyre me dyll',
  };
  const DAYS = ['e diel', 'e hënë', 'e martë', 'e mërkurë', 'e enjte', 'e premte', 'e shtunë'];
  const MONTHS = ['janar', 'shkurt', 'mars', 'prill', 'maj', 'qershor', 'korrik', 'gusht', 'shtator', 'tetor', 'nëntor', 'dhjetor'];
  const fromIso = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
  const longDate = s => { const d = fromIso(s); return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`; };
  const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- session token (never the password) ----------
  const store = {
    get() { try { return localStorage.getItem(STORE) || sessionStorage.getItem(STORE) || ''; } catch (e) { return ''; } },
    set(token, remember) {
      try { localStorage.removeItem(STORE); sessionStorage.removeItem(STORE); (remember ? localStorage : sessionStorage).setItem(STORE, token); } catch (e) {}
    },
    clear() { try { localStorage.removeItem(STORE); sessionStorage.removeItem(STORE); } catch (e) {} },
  };
  let token = store.get();
  let bookings = [], tab = 'pending', timer = null;

  async function rpc(fn, args) {
    let res;
    try {
      res = await fetch(`${API}/rest/v1/rpc/${fn}`, {
        method: 'POST', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
        headers: { apikey: KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify(args), signal: AbortSignal.timeout(15000),
      });
    } catch (e) { throw new Error('nuk u lidh dot. kontrollo internetin.'); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((data.code === 'P0001' || data.code === '23505') ? data.message : 'diçka shkoi keq. provo përsëri.');
    if (data && data.error) throw Object.assign(new Error(data.error), { auth: data.auth === false, setup: !!data.setup });
    return data;
  }

  function toast(text) {
    const t = $('#toast'); t.textContent = text; t.classList.add('on');
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2600);
  }
  function busy(btn, label) {
    const before = btn.textContent; btn.disabled = true; btn.textContent = label;
    return () => { btn.disabled = false; btn.textContent = before; };
  }

  // ---------- screens ----------
  function show(id) {
    ['login', 'setup', 'app'].forEach(s => { $('#' + s).hidden = s !== id; });
    $('#logout').hidden = id !== 'app';
    clearInterval(timer);
    if (id === 'app') timer = setInterval(() => load(true), 60000);
    // wipe typed secrets whenever the screen changes
    document.querySelectorAll('input[type=password], #code').forEach(i => { i.value = ''; });
  }
  function signedOut(message) {
    token = ''; store.clear(); bookings = []; $('#list').innerHTML = '';
    show('login');
    if (message) $('#loginMsg').textContent = message;
  }

  // ---------- messages to clients ----------
  function waNumber(contact) {
    const d = contact.replace(/\D/g, '');
    if (contact.trim().startsWith('+')) return d;
    if (d.startsWith('00')) return d.slice(2);
    if (d.startsWith('0')) return '383' + d.slice(1);
    return d;
  }
  const isMail = c => c.includes('@');
  const contactLink = b => isMail(b.contact)
    ? `<a href="mailto:${esc(encodeURIComponent(b.contact).replace(/%40/, '@'))}">${esc(b.contact)}</a>`
    : `<a href="tel:${esc(b.contact.replace(/[^\d+]/g, ''))}">${esc(b.contact)}</a>`;
  const confirmMessage = b => `Përshëndetje ${b.name}, termini juaj për ${SERVICES[b.service] || b.service} më ${longDate(b.day)} në ora ${b.time} është konfirmuar. Shihemi te Irma Berisha MUA, Rruga Bekim Berisha, Prizren. — Ilda, brows by ilda`;
  const declineMessage = b => `Përshëndetje ${b.name}, faleminderit për kërkesën. Fatkeqësisht ${longDate(b.day)} në ora ${b.time} nuk jam e lirë. A ju përshtatet një orë tjetër? — Ilda, brows by ilda`;
  const messageLink = (b, text) => isMail(b.contact)
    ? `mailto:${encodeURIComponent(b.contact)}?subject=${encodeURIComponent('termini juaj — brows by ilda')}&body=${encodeURIComponent(text)}`
    : `https://wa.me/${waNumber(b.contact)}?text=${encodeURIComponent(text)}`;

  // ---------- list ----------
  function render() {
    const today = todayIso();
    const upcoming = bookings.filter(b => b.day >= today);
    const groups = {
      pending: upcoming.filter(b => b.status === 'pending'),
      confirmed: upcoming.filter(b => b.status === 'confirmed'),
      past: bookings.filter(b => b.day < today || b.status === 'declined' || b.status === 'cancelled').reverse(),
    };
    $('#nPending').textContent = groups.pending.length ? ` ${groups.pending.length}` : '';
    $('#nConfirmed').textContent = groups.confirmed.length ? ` ${groups.confirmed.length}` : '';
    document.title = (groups.pending.length ? `(${groups.pending.length}) ` : '') + 'paneli · brows by ilda';

    const list = groups[tab];
    if (!list.length) {
      $('#list').innerHTML = `<p class="empty">${{ pending: 'nuk ka kërkesa të reja.', confirmed: 'nuk ka termine të konfirmuara.', past: 'asgjë këtu ende.' }[tab]}</p>`;
      return;
    }
    let lastDay = '';
    $('#list').innerHTML = list.map(b => {
      const head = b.day !== lastDay ? `<p class="day">${esc(longDate(b.day))}</p>` : '';
      lastDay = b.day;
      const label = { pending: 'në pritje', confirmed: 'konfirmuar', declined: 'refuzuar', cancelled: 'anuluar' }[b.status] || '';
      const id = Number(b.id);
      let actions = '';
      if (b.status === 'pending') actions = `
        <button class="pill small" data-act="confirmed" data-id="${id}">konfirmo</button>
        <button class="pill small ghost" data-act="declined" data-id="${id}">refuzo</button>`;
      if (b.status === 'confirmed' && b.day >= today) actions = `
        <a class="pill small ghost" href="${esc(messageLink(b, confirmMessage(b)))}" target="_blank" rel="noopener noreferrer">${isMail(b.contact) ? 'dërgo email' : 'dërgo në whatsapp'}</a>
        <button class="pill small ghost" data-act="cancelled" data-id="${id}">anulo</button>`;
      if (b.status === 'declined' && b.day >= today) actions = `
        <a class="pill small ghost" href="${esc(messageLink(b, declineMessage(b)))}" target="_blank" rel="noopener noreferrer">propozo një orë tjetër</a>`;
      return `${head}<article class="card">
        <div class="row"><span class="time">${esc(b.time)}</span><span class="status ${esc(b.status)}">${label}</span></div>
        <div class="svc">${esc(SERVICES[b.service] || b.service)}</div>
        <div class="who">${esc(b.name)} · ${contactLink(b)}</div>
        ${b.note ? `<div class="note">“${esc(b.note)}”</div>` : ''}
        <div class="actions">${actions}</div>
      </article>`;
    }).join('');
  }

  async function load(quiet) {
    if (!token) return;
    try {
      const data = await rpc('studio_bookings', { p_token: token });
      bookings = Array.isArray(data.bookings) ? data.bookings : [];
      render();
      const n = new Date();
      $('#updated').textContent = `përditësuar në ${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`;
    } catch (e) {
      if (e.auth) signedOut('seanca mbaroi. hyni përsëri.');
      else if (!quiet) toast(e.message);
    }
  }

  // ---------- sign in ----------
  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const pass = $('#pass').value;
    if (!pass) return;
    const done = busy($('#loginBtn'), 'duke hyrë…'); $('#loginMsg').textContent = '';
    try {
      const data = await rpc('studio_login', { p_pass: pass });
      token = data.token; store.set(token, $('#remember').checked);
      show('app'); await load();
    } catch (err) {
      $('#loginMsg').textContent = err.message;
      if (err.setup) { show('setup'); $('#setupMsg').textContent = ''; }
    } finally { $('#pass').value = ''; done(); }
  });

  // ---------- one-time setup ----------
  $('#toSetup').addEventListener('click', () => show('setup'));
  $('#toLogin').addEventListener('click', () => show('login'));
  $('#setupForm').addEventListener('submit', async e => {
    e.preventDefault();
    const code = $('#code').value.trim(), p1 = $('#newPass1').value, p2 = $('#newPass2').value;
    const msg = $('#setupMsg');
    if (!code) return (msg.textContent = 'shkruaj kodin e aktivizimit.');
    if (p1.length < 12) return (msg.textContent = 'fjalëkalimi duhet të ketë të paktën 12 shkronja.');
    if (p1 !== p2) return (msg.textContent = 'fjalëkalimet nuk përputhen.');
    const done = busy($('#setupBtn'), 'duke aktivizuar…'); msg.textContent = '';
    try {
      const data = await rpc('studio_setup', { p_code: code, p_new: p1 });
      token = data.token; store.set(token, true);
      show('app'); toast('paneli u aktivizua ✓'); await load();
    } catch (err) { msg.textContent = err.message; }
    finally { done(); }
  });

  // ---------- sign out ----------
  $('#logout').addEventListener('click', async () => {
    const t = token; signedOut();
    try { await rpc('studio_logout', { p_token: t, p_everywhere: false }); } catch (e) {}
  });
  $('#logoutAll').addEventListener('click', async () => {
    if (!window.confirm('të dalësh nga të gjitha pajisjet, edhe nga ky telefon?')) return;
    const t = token; signedOut('dole nga të gjitha pajisjet.');
    try { await rpc('studio_logout', { p_token: t, p_everywhere: true }); } catch (e) {}
  });

  // ---------- change password ----------
  $('#pwForm').addEventListener('submit', async e => {
    e.preventDefault();
    const oldP = $('#oldPass').value, newP = $('#newPass').value, msg = $('#pwMsg');
    if (newP.length < 12) return (msg.textContent = 'fjalëkalimi i ri duhet të ketë të paktën 12 shkronja.');
    try {
      await rpc('studio_change_password', { p_token: token, p_old: oldP, p_new: newP });
      msg.textContent = 'fjalëkalimi u ndryshua. pajisjet e tjera dolën.';
    } catch (err) {
      if (err.auth) return signedOut('seanca mbaroi. hyni përsëri.');
      msg.textContent = err.message;
    } finally { $('#oldPass').value = ''; $('#newPass').value = ''; }
  });

  // ---------- tabs + actions ----------
  document.querySelector('.tabs').addEventListener('click', e => {
    const b = e.target.closest('[data-tab]'); if (!b) return;
    tab = b.dataset.tab;
    document.querySelectorAll('.tabs button').forEach(x => x.setAttribute('aria-selected', String(x === b)));
    render();
  });

  $('#list').addEventListener('click', async e => {
    const btn = e.target.closest('[data-act]'); if (!btn) return;
    const b = bookings.find(x => String(x.id) === btn.dataset.id); if (!b) return;
    const status = btn.dataset.act;
    if (!['confirmed', 'declined', 'cancelled'].includes(status)) return;
    if (status === 'cancelled' && !window.confirm('ta anulosh këtë termin? ora lirohet për të tjerët.')) return;
    // open the message window now: phones block windows opened after waiting
    const msgWin = status === 'confirmed' ? window.open('', '_blank') : null;
    if (msgWin) msgWin.opener = null;
    btn.disabled = true;
    try {
      await rpc('studio_set_status', { p_token: token, p_id: b.id, p_status: status });
      b.status = status; render();
      toast({ confirmed: 'u konfirmua ✓', declined: 'u refuzua — ora u lirua', cancelled: 'u anulua — ora u lirua' }[status]);
      if (msgWin) msgWin.location.href = messageLink(b, confirmMessage(b));
    } catch (err) {
      if (msgWin) msgWin.close();
      if (err.auth) return signedOut('seanca mbaroi. hyni përsëri.');
      btn.disabled = false; toast(err.message);
    }
  });

  document.addEventListener('visibilitychange', () => { if (!document.hidden && token && !$('#app').hidden) load(true); });

  // a link like …/paneli/#aktivizo opens the setup screen directly
  if (token) { show('app'); load(); }
  else if (location.hash === '#aktivizo') show('setup');
})();
