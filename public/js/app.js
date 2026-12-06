(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const api = async (url, opts = {}) => {
    const res = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...opts });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data.error || 'Request failed'); e.data = data; e.status = res.status; throw e; }
    return data;
  };
  const initials = n => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  const flag = code => code && code.length === 2 ? String.fromCodePoint(...[...code.toUpperCase()].map(c => 127397 + c.charCodeAt(0))) : '';

  let EVENT = { event_date_iso: '2026-12-19T18:00:00+01:00', event_name: 'World Conference on Ethical AI', timezone_label: 'WAT (GMT+1)' };

  // ---------- toast ----------
  const toast = msg => { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2800); };

  // ---------- nav ----------
  const nav = $('#nav'), burger = $('#burger'), links = $('#navLinks');
  const onScroll = () => {
    nav.classList.toggle('scrolled', scrollY > 30);
    const h = document.documentElement.scrollHeight - innerHeight;
    $('.scroll-progress').style.transform = `scaleX(${h > 0 ? scrollY / h : 0})`;
  };
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  burger.addEventListener('click', () => {
    const open = burger.getAttribute('aria-expanded') !== 'true';
    burger.setAttribute('aria-expanded', open); links.classList.toggle('open', open); nav.classList.toggle('menu-open', open);
    document.body.style.overflow = open ? 'hidden' : '';
  });
  $$('a', links).forEach(a => a.addEventListener('click', () => { if (links.classList.contains('open')) burger.click(); }));

  // ---------- reveal on scroll ----------
  const io = new IntersectionObserver(entries => entries.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); if (e.target._onIn) e.target._onIn(); }
  }), { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
  const observe = el => io.observe(el);
  $$('.reveal').forEach(observe);

  // ---------- magnetic buttons ----------
  if (!reduced && matchMedia('(pointer:fine)').matches) {
    $$('.magnetic').forEach(b => {
      b.addEventListener('mousemove', e => { const r = b.getBoundingClientRect(); b.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * .18}px, ${(e.clientY - r.top - r.height / 2) * .3}px)`; });
      b.addEventListener('mouseleave', () => { b.style.transform = ''; });
    });
  }

  // ---------- countdown & local time ----------
  function startCountdown() {
    const target = new Date(EVENT.event_date_iso).getTime();
    const el = $('#countdown'); const prev = {};
    const set = (k, v) => { const b = $(`[data-cd="${k}"]`, el); const s = String(v).padStart(2, '0'); if (prev[k] !== s) { b.textContent = s; b.classList.remove('tick'); void b.offsetWidth; b.classList.add('tick'); prev[k] = s; } };
    const tick = () => {
      let diff = Math.max(0, target - Date.now());
      if (diff === 0) { el.classList.add('live'); const endish = target + 4 * 3600e3; el.innerHTML = Date.now() < endish ? '<div style="width:auto;padding:12px 22px"><b>WE\'RE LIVE</b><span>Join now from your ticket page</span></div>' : '<div style="width:auto;padding:12px 22px"><b>THANK YOU</b><span>See you at the next edition</span></div>'; return; }
      set('d', Math.floor(diff / 864e5)); diff %= 864e5;
      set('h', Math.floor(diff / 36e5)); diff %= 36e5;
      set('m', Math.floor(diff / 6e4)); diff %= 6e4;
      set('s', Math.floor(diff / 1e3));
      setTimeout(tick, 1000 - (Date.now() % 1000));
    };
    tick();
    try {
      const d = new Date(EVENT.event_date_iso);
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const local = d.toLocaleString(undefined, { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
      const msg = `In your time zone (${tz.replace(/_/g, ' ')}) that's ${local}.`;
      $('#localTime').textContent = msg; $('#faqLocal').textContent = msg;
    } catch {}
  }

  // ---------- data binding ----------
  function bind(data) {
    $$('[data-bind]').forEach(el => { const k = el.dataset.bind; if (data[k] != null && data[k] !== '') el.textContent = data[k]; });
    $$('[data-bind-href]').forEach(el => { const k = el.dataset.bindHref; if (!data[k]) return; el.href = k === 'contact_email' ? `mailto:${data[k]}` : data[k]; });
    if (data.contact_email) $('#partnerMail').href = `mailto:${data.contact_email}?subject=${encodeURIComponent('WCEAI 2026 Partnership')}`;
    $$('[data-count]').forEach(el => { const v = data[el.dataset.count]; if (v) el.dataset.target = v; });
    if (data.registrations > 0) { $('#regPill').hidden = false; }
    if (data.registration_open === false) {
      $('#regForm').innerHTML = '<div class="empty-note"><b>Registration closed</b>Registration is currently closed. Follow us for updates on the livestream.</div>';
    }
    const soc = [['social_x', 'X'], ['social_linkedin', 'in'], ['social_instagram', 'IG']].filter(([k]) => data[k]);
    $('#socials').innerHTML = soc.map(([k, l]) => `<a href="${esc(data[k])}" target="_blank" rel="noopener" aria-label="${l}">${l}</a>`).join('');
  }

  // count-up animation for stat tiles (handles "500,000+", "20+")
  function countUp(el) {
    const raw = el.dataset.target || el.textContent;
    const m = String(raw).match(/^([^\d]*)([\d,.]+)(.*)$/);
    if (!m || reduced) { el.textContent = raw; return; }
    const end = parseFloat(m[2].replace(/,/g, '')); const useComma = m[2].includes(',');
    const dur = 1600; const t0 = performance.now();
    const step = now => {
      const p = Math.min(1, (now - t0) / dur); const e = 1 - Math.pow(1 - p, 4);
      const v = Math.round(end * e);
      el.textContent = m[1] + (useComma ? v.toLocaleString('en-US') : v) + (p === 1 ? m[3] : '');
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  $$('.stat').forEach(s => { s._onIn = () => countUp($('b', s)); });

  // ---------- speakers ----------
  function speakerCard(s, i) {
    const photo = s.photo ? `<img src="${esc(s.photo)}" alt="${esc(s.name)}" loading="lazy" />` : `<span class="initials">${esc(initials(s.name))}</span>`;
    const role = [s.title, s.organization].filter(Boolean).join(', ');
    return `<button class="speaker reveal" style="--d:${i % 4}" data-id="${s.id}" aria-label="About ${esc(s.name)}">
      <div class="speaker-inner">
        <div class="speaker-photo">${s.is_keynote ? '<span class="badge-keynote">KEYNOTE</span>' : ''}${photo}</div>
        <div class="speaker-info">
          ${s.country ? `<span class="speaker-country">${esc(s.country)}</span>` : ''}
          <h3>${esc(s.name)}</h3>
          ${role ? `<p>${esc(role)}</p>` : ''}
          ${s.topic ? `<p class="topic">${esc(s.topic)}</p>` : ''}
        </div>
      </div></button>`;
  }
  function placeholderCards(n) {
    return Array.from({ length: n }, (_, i) => `<div class="speaker placeholder reveal" style="--d:${i}"><div class="speaker-inner"><div class="speaker-photo"><div class="silhouette"></div><span class="q">?</span></div><div class="speaker-info"><h3>Speaker ${String(i + 1).padStart(2, '0')}</h3><p>Revealing soon</p></div></div></div>`).join('');
  }
  function tilt(card) {
    if (reduced || !matchMedia('(pointer:fine)').matches) return;
    const inner = $('.speaker-inner', card);
    card.addEventListener('mousemove', e => { const r = card.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5; inner.style.transform = `rotateY(${x * 14}deg) rotateX(${-y * 14}deg) translateZ(10px)`; });
    card.addEventListener('mouseleave', () => { inner.style.transform = ''; });
  }
  let SPEAKERS = [];
  async function loadSpeakers() {
    const grid = $('#speakerGrid');
    try { SPEAKERS = await api('/api/speakers'); } catch { SPEAKERS = []; }
    if (!SPEAKERS.length) {
      const n = Math.min(8, parseInt(EVENT.stat_speakers, 10) || 5);
      grid.innerHTML = placeholderCards(n);
    } else {
      $('#speakersSub').textContent = 'Click a speaker to learn more about them and their session.';
      grid.innerHTML = SPEAKERS.map(speakerCard).join('');
      $$('.speaker', grid).forEach(c => { tilt(c); c.addEventListener('click', () => openSpeaker(+c.dataset.id)); });
    }
    $$('.reveal', grid).forEach(observe);
  }
  function openSpeaker(id) {
    const s = SPEAKERS.find(x => x.id === id); if (!s) return;
    $('#smPhoto').innerHTML = s.photo ? `<img src="${esc(s.photo)}" alt="${esc(s.name)}" />` : `<span class="initials">${esc(initials(s.name))}</span>`;
    $('#smKicker').textContent = s.is_keynote ? 'Keynote speaker' : 'Speaker';
    $('#smName').textContent = s.name;
    $('#smRole').textContent = [s.title, s.organization, s.country].filter(Boolean).join(' · ');
    $('#smTopic').textContent = s.topic || '';
    $('#smBio').textContent = s.bio || '';
    $('#smLinks').innerHTML = [s.linkedin && `<a href="${esc(s.linkedin)}" target="_blank" rel="noopener">LinkedIn</a>`, s.twitter && `<a href="${esc(s.twitter)}" target="_blank" rel="noopener">X / Twitter</a>`].filter(Boolean).join('');
    openModal('#speakerModal');
  }

  // ---------- modal ----------
  let lastFocus = null;
  function openModal(sel) { lastFocus = document.activeElement; const m = $(sel); m.hidden = false; document.body.style.overflow = 'hidden'; setTimeout(() => ($('input', m) || $('.modal-x', m)).focus(), 50); }
  function closeModal(m) { m.hidden = true; document.body.style.overflow = ''; if (lastFocus) lastFocus.focus(); }
  $$('.modal').forEach(m => m.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeModal(m); }));
  addEventListener('keydown', e => { if (e.key === 'Escape') $$('.modal').forEach(m => { if (!m.hidden) closeModal(m); }); });

  // ---------- agenda ----------
  const fmtTime = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); if (isNaN(h)) return esc(t); const ap = h >= 12 ? 'PM' : 'AM'; return `${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, '0')}<small>${ap}</small>`; };
  async function loadAgenda() {
    const tl = $('#timeline');
    let items = []; try { items = await api('/api/agenda'); } catch {}
    if (!items.length) { tl.outerHTML = '<div class="empty-note reveal" id="timeline"><b>Agenda dropping soon</b>Keynotes, panels and live Q&amp;A are being finalised. Register now and we\'ll let you know when the full programme is out.</div>'; observe($('#timeline')); return; }
    tl.innerHTML = items.map((a, i) => `<li class="tl-item reveal" style="--d:${i % 5}">
      <div class="tl-time">${fmtTime(a.start_time)}</div><span class="tl-dot"></span>
      <div class="tl-card">${a.session_type ? `<span class="tl-type">${esc(a.session_type)}</span>` : ''}<h3>${esc(a.title)}</h3>
        ${a.description ? `<p>${esc(a.description)}</p>` : ''}
        ${a.speaker_name ? `<div class="tl-speaker">${a.speaker_photo ? `<img src="${esc(a.speaker_photo)}" alt="" />` : `<span class="mini">${esc(initials(a.speaker_name))}</span>`}<span>${esc(a.speaker_name)}${a.speaker_title ? `<small>${esc(a.speaker_title)}</small>` : ''}</span></div>` : ''}
        ${a.end_time ? `<p style="font-size:.78rem;margin-top:8px">Until ${fmtTime(a.end_time).replace(/<\/?small>/g, ' ')}</p>` : ''}
      </div></li>`).join('');
    $$('.reveal', tl).forEach(observe);
    const lineIO = new IntersectionObserver(([e]) => { if (e.isIntersecting) { tl.style.setProperty('--grow', 1); lineIO.disconnect(); } }, { threshold: .1 });
    lineIO.observe(tl);
  }

  // ---------- partners ----------
  async function loadPartners() {
    const wrap = $('#partnerWrap');
    let items = []; try { items = await api('/api/partners'); } catch {}
    if (!items.length) { wrap.innerHTML = `<div class="partner-ghosts reveal">${Array.from({ length: 4 }, () => '<span>YOUR LOGO</span>').join('')}</div>`; observe($('.reveal', wrap)); return; }
    const tiers = {}; items.forEach(p => { (tiers[p.tier || 'Partner'] = tiers[p.tier || 'Partner'] || []).push(p); });
    wrap.innerHTML = Object.entries(tiers).map(([t, ps]) => `<div class="tier reveal"><h4>${esc(t)}</h4><div class="tier-logos">${ps.map(p => {
      const inner = p.logo ? `<img src="${esc(p.logo)}" alt="${esc(p.name)}" loading="lazy" />` : esc(p.name);
      return p.website ? `<a class="partner" href="${esc(p.website)}" target="_blank" rel="noopener" title="${esc(p.name)}">${inner}</a>` : `<div class="partner" title="${esc(p.name)}">${inner}</div>`;
    }).join('')}</div></div>`).join('');
    $$('.reveal', wrap).forEach(observe);
  }

  // ---------- registration ----------
  function fillCountries() {
    const sel = $('#countrySelect');
    let dn = null; try { dn = new Intl.DisplayNames(['en'], { type: 'region' }); } catch {}
    const list = (window.WCEAI_COUNTRY_CODES || []).map(c => ({ c, n: dn ? dn.of(c) : c })).sort((a, b) => a.n.localeCompare(b.n));
    const pref = ['NG', 'GH', 'KE', 'ZA', 'US', 'GB'];
    const opt = x => `<option value="${esc(x.n)}">${flag(x.c)} ${esc(x.n)}</option>`;
    sel.insertAdjacentHTML('beforeend', `<optgroup label="Popular">${list.filter(x => pref.includes(x.c)).sort((a, b) => pref.indexOf(a.c) - pref.indexOf(b.c)).map(opt).join('')}</optgroup><optgroup label="All countries">${list.map(opt).join('')}</optgroup>`);
    try { // preselect from browser locale
      const region = (new Intl.Locale(navigator.language).maximize().region);
      const hit = list.find(x => x.c === region); if (hit) sel.value = hit.n;
    } catch {}
  }

  function calendarLinks(code) {
    const start = new Date(EVENT.event_date_iso); const end = new Date(start.getTime() + 3 * 3600e3);
    const f = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const ticketUrl = `${location.origin}/ticket/${code}`;
    const details = `${EVENT.theme || ''}\n\nYour ticket & joining links: ${ticketUrl}`;
    const g = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(EVENT.event_name)}&dates=${f(start)}/${f(end)}&details=${encodeURIComponent(details)}&location=${encodeURIComponent('Online · Zoom & YouTube')}`;
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Knowvio AI//WCEAI//EN', 'BEGIN:VEVENT', `UID:${code}@wceai`, `DTSTAMP:${f(new Date())}`, `DTSTART:${f(start)}`, `DTEND:${f(end)}`, `SUMMARY:${EVENT.event_name}`, `DESCRIPTION:${details.replace(/\n/g, '\\n')}`, 'LOCATION:Online (Zoom & YouTube)', `URL:${ticketUrl}`, 'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', 'DESCRIPTION:Reminder', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    return { g, ics, ticketUrl };
  }

  function showSuccess(r) {
    $('#regForm').hidden = true;
    const s = $('#success'); s.hidden = false;
    $('#tName').textContent = r.full_name; $('#tCountry').textContent = r.country || '';
    $('#tCode').textContent = r.ticket_code; $('#tNum').textContent = r.attendee_number ? `#${String(r.attendee_number).padStart(5, '0')}` : '—';
    if (r.already) { $('.success-title').textContent = 'Welcome back!'; $('#successMsg').textContent = 'This email is already registered. Here is your ticket.'; }
    const { g, ics, ticketUrl } = calendarLinks(r.ticket_code);
    $('#ticketLink').href = `/ticket/${r.ticket_code}`; $('#gcalLink').href = g;
    $('#icsBtn').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); a.download = 'world-conference-on-ethical-ai.ics'; a.click(); };
    const shareText = `I just registered for the World Conference on Ethical AI (19 Dec 2026, free & virtual). Join me:`;
    const url = location.origin + '/';
    $('#shareX').href = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(url)}`;
    $('#shareLi').href = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`;
    $('#shareWa').href = `https://wa.me/?text=${encodeURIComponent(shareText + ' ' + url)}`;
    $('#copyLink').onclick = () => navigator.clipboard.writeText(url).then(() => toast('Link copied!'));
    try { localStorage.setItem('wceai_ticket', r.ticket_code); } catch {}
    s.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
    if (!r.already) confetti();
  }

  const form = $('#regForm');
  form.addEventListener('submit', async e => {
    e.preventDefault();
    $$('.field', form).forEach(f => f.classList.remove('invalid')); $$('.err', form).forEach(x => x.textContent = '');
    $('#formError').textContent = '';
    const fd = new FormData(form);
    const body = Object.fromEntries([...fd.entries()].filter(([k]) => k !== 'interests'));
    body.interests = fd.getAll('interests');
    body.consent_updates = form.consent_updates.checked;
    // client-side checks
    const errs = {};
    if ((body.full_name || '').trim().length < 2) errs.full_name = 'Please enter your full name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(body.email || '')) errs.email = 'Please enter a valid email address.';
    if (!body.country) errs.country = 'Please select your country.';
    if (Object.keys(errs).length) return markErrors(errs);
    const btn = $('#regSubmit'); btn.classList.add('loading'); btn.disabled = true;
    try {
      const r = await api('/api/register', { method: 'POST', body: JSON.stringify(body) });
      showSuccess(r); refreshCounts();
    } catch (err) {
      if (err.status === 409 && err.data.ticket_code) { showSuccess({ ticket_code: err.data.ticket_code, full_name: body.full_name, country: body.country, already: true }); }
      else { $('#formError').textContent = err.message; if (err.data && err.data.fields) markErrors(err.data.fields); }
    } finally { btn.classList.remove('loading'); btn.disabled = false; }
  });
  function markErrors(errs) {
    Object.entries(errs).forEach(([k, msg]) => { const inp = form.elements[k]; if (!inp) return; const f = (inp.closest ? inp : inp[0]).closest('.field'); if (f) { f.classList.add('invalid'); const em = $('.err', f); if (em) em.textContent = msg; } });
    const first = $('.field.invalid input, .field.invalid select', form); if (first) first.focus();
  }

  // find ticket
  $('#findTicketBtn').addEventListener('click', () => {
    try { const saved = localStorage.getItem('wceai_ticket'); if (saved) { location.href = `/ticket/${saved}`; return; } } catch {}
    openModal('#findModal');
  });
  $('#findForm').addEventListener('submit', async e => {
    e.preventDefault(); $('#findError').textContent = '';
    try { const r = await api('/api/ticket/find', { method: 'POST', body: JSON.stringify({ email: e.target.email.value }) }); location.href = `/ticket/${r.ticket_code}`; }
    catch (err) { $('#findError').textContent = err.message; }
  });

  // subscribe
  $('#subForm').addEventListener('submit', async e => {
    e.preventDefault();
    try { await api('/api/subscribe', { method: 'POST', body: JSON.stringify({ email: e.target.email.value }) }); $('#subMsg').textContent = 'Thanks! You\'re on the list.'; e.target.reset(); }
    catch (err) { $('#subMsg').textContent = err.message; }
  });

  // ---------- confetti ----------
  function confetti() {
    if (reduced) return;
    const c = $('#confetti'), ctx = c.getContext('2d'); const dpr = devicePixelRatio || 1;
    c.width = innerWidth * dpr; c.height = innerHeight * dpr; ctx.scale(dpr, dpr);
    const colors = ['#2f6bf0', '#ffd21f', '#0c1d9c', '#ffffff', '#ff5c8a'];
    const parts = Array.from({ length: 180 }, () => ({ x: innerWidth / 2 + (Math.random() - .5) * 200, y: innerHeight * .55, vx: (Math.random() - .5) * 16, vy: -Math.random() * 18 - 6, w: 6 + Math.random() * 6, h: 8 + Math.random() * 8, r: Math.random() * 6, vr: (Math.random() - .5) * .3, c: colors[(Math.random() * colors.length) | 0] }));
    let frames = 0;
    (function draw() {
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      parts.forEach(p => { p.vy += .45; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.r += p.vr; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore(); });
      if (++frames < 220) requestAnimationFrame(draw); else ctx.clearRect(0, 0, innerWidth, innerHeight);
    })();
  }

  // ---------- hero globe (dotted rotating sphere with connection arcs) ----------
  function globe() {
    const c = $('#globe'); if (!c) return; const ctx = c.getContext('2d');
    let W, H, R, dpr;
    const N = innerWidth < 700 ? 900 : 1600;
    const pts = []; const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) { const y = 1 - (i / (N - 1)) * 2; const r = Math.sqrt(1 - y * y); const th = golden * i; pts.push([Math.cos(th) * r, y, Math.sin(th) * r]); }
    const hubs = Array.from({ length: 14 }, () => pts[(Math.random() * N) | 0]);
    const arcs = Array.from({ length: 10 }, () => ({ a: hubs[(Math.random() * hubs.length) | 0], b: hubs[(Math.random() * hubs.length) | 0], t: Math.random() }));
    const resize = () => { dpr = Math.min(2, devicePixelRatio || 1); const r = c.getBoundingClientRect(); W = r.width; H = r.height; c.width = W * dpr; c.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); R = Math.min(W, H) * .46; };
    resize(); addEventListener('resize', resize);
    let rot = 0, visible = true; const tilt = -0.35;
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(c);
    const project = (p, a) => { let [x, y, z] = p; const cx = Math.cos(a), sx = Math.sin(a); [x, z] = [x * cx - z * sx, x * sx + z * cx]; const ct = Math.cos(tilt), st = Math.sin(tilt); [y, z] = [y * ct - z * st, y * st + z * ct]; return [W / 2 + x * R, H / 2 + y * R, z]; };
    const slerp = (a, b, t) => { const d = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])); const om = Math.acos(d) || 1e-6; const s = Math.sin(om); const k1 = Math.sin((1 - t) * om) / s, k2 = Math.sin(t * om) / s; const h = 1 + Math.sin(t * Math.PI) * .18; return [(a[0] * k1 + b[0] * k2) * h, (a[1] * k1 + b[1] * k2) * h, (a[2] * k1 + b[2] * k2) * h]; };
    function frame() {
      if (visible) {
        ctx.clearRect(0, 0, W, H);
        const g = ctx.createRadialGradient(W / 2 - R * .3, H / 2 - R * .3, R * .1, W / 2, H / 2, R * 1.05);
        g.addColorStop(0, 'rgba(120,160,255,.30)'); g.addColorStop(1, 'rgba(47,107,240,.05)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(W / 2, H / 2, R, 0, Math.PI * 2); ctx.fill();
        for (const p of pts) { const [x, y, z] = project(p, rot); if (z < -0.05) continue; const a = .15 + z * .75; ctx.fillStyle = `rgba(12,29,156,${a})`; ctx.fillRect(x, y, 1.6 + z * 1.4, 1.6 + z * 1.4); }
        for (const arc of arcs) {
          arc.t += .004; if (arc.t > 1.4) { arc.t = 0; arc.a = hubs[(Math.random() * hubs.length) | 0]; arc.b = hubs[(Math.random() * hubs.length) | 0]; }
          ctx.beginPath(); let started = false;
          const head = Math.min(1, arc.t), tail = Math.max(0, arc.t - .4);
          for (let s = tail; s <= head; s += .02) { const [x, y, z] = project(slerp(arc.a, arc.b, s), rot); if (z < 0) { started = false; continue; } if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y); }
          ctx.strokeStyle = 'rgba(255,190,0,.9)'; ctx.lineWidth = 2; ctx.stroke();
        }
        const pulse = (Date.now() % 2000) / 2000;
        for (const h of hubs) { const [x, y, z] = project(h, rot); if (z < 0.05) continue; ctx.fillStyle = '#ffd21f'; ctx.beginPath(); ctx.arc(x, y, 3.2, 0, 7); ctx.fill(); ctx.strokeStyle = `rgba(255,210,31,${1 - pulse})`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, 3 + pulse * 14, 0, 7); ctx.stroke(); }
        rot += reduced ? 0 : .0022;
      }
      requestAnimationFrame(frame);
    }
    frame();
  }

  // ---------- final CTA particle network ----------
  function ctaDots() {
    const c = $('#ctaDots'); if (!c || reduced) return; const ctx = c.getContext('2d');
    let W, H, pts = [], visible = false;
    const resize = () => { const d = Math.min(2, devicePixelRatio || 1); W = c.offsetWidth; H = c.offsetHeight; c.width = W * d; c.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0); pts = Array.from({ length: Math.round(W / 18) }, () => ({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - .5) * .4, vy: (Math.random() - .5) * .4 })); };
    resize(); addEventListener('resize', resize);
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(c);
    let mx = -999, my = -999; c.parentElement.addEventListener('mousemove', e => { const r = c.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top; });
    (function loop() {
      if (visible) {
        ctx.clearRect(0, 0, W, H);
        for (const p of pts) { p.x += p.vx; p.y += p.vy; if (p.x < 0 || p.x > W) p.vx *= -1; if (p.y < 0 || p.y > H) p.vy *= -1; }
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i]; ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(a.x, a.y, 2, 2);
          for (let j = i + 1; j < pts.length; j++) { const b = pts[j]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (d < 120) { ctx.strokeStyle = `rgba(120,160,255,${(1 - d / 120) * .35})`; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); } }
          const dm = Math.hypot(a.x - mx, a.y - my); if (dm < 160) { ctx.strokeStyle = `rgba(255,210,31,${(1 - dm / 160) * .7})`; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(mx, my); ctx.stroke(); }
        }
      }
      requestAnimationFrame(loop);
    })();
  }

  async function refreshCounts() {
    try { const d = await api('/api/event'); $$('[data-bind="registrations"]').forEach(el => el.textContent = d.registrations.toLocaleString()); $$('[data-bind="registered_countries"]').forEach(el => el.textContent = d.registered_countries); if (d.registrations > 0) $('#regPill').hidden = false; } catch {}
  }

  // ---------- boot ----------
  fillCountries();
  globe(); ctaDots();
  (async () => {
    try { EVENT = { ...EVENT, ...(await api('/api/event')) }; bind({ ...EVENT, registrations: EVENT.registrations.toLocaleString() }); } catch {}
    startCountdown();
    loadSpeakers(); loadAgenda(); loadPartners();
  })();
  setInterval(refreshCounts, 60000);
})();
