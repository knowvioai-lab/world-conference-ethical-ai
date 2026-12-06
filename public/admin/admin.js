(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const initials = n => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  const toast = (m, bad) => { const t = $('#toast'); t.textContent = m; t.classList.toggle('bad', !!bad); t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2600); };
  async function api(url, opts = {}) {
    const res = await fetch(url, { credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, ...opts });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && !url.endsWith('/login')) { showLogin(); throw new Error('Signed out'); }
    if (!res.ok) { const e = new Error(data.error || 'Request failed'); e.data = data; throw e; }
    return data;
  }

  // ---------- auth ----------
  function showLogin() { $('#app').hidden = true; $('#login').hidden = false; }
  async function boot() {
    try { const me = await api('/api/admin/me'); $('#whoami').textContent = `Signed in as ${me.email}`; $('#login').hidden = true; $('#app').hidden = false; go(location.hash.slice(1) || 'overview'); }
    catch { showLogin(); }
  }
  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault(); $('#loginErr').textContent = '';
    try { await api('/api/admin/login', { method: 'POST', body: JSON.stringify({ email: e.target.email.value, password: e.target.password.value }) }); boot(); }
    catch (err) { $('#loginErr').textContent = err.message; }
  });
  $('#logout').addEventListener('click', async () => { await api('/api/admin/logout', { method: 'POST' }).catch(() => {}); showLogin(); });

  // ---------- tabs ----------
  const loaders = {};
  function go(tab) {
    if (!$(`[data-panel="${tab}"]`)) tab = 'overview';
    $$('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    $$('.panel').forEach(p => p.hidden = p.dataset.panel !== tab);
    history.replaceState(null, '', '#' + tab);
    loaders[tab] && loaders[tab]();
  }
  $$('#tabs button').forEach(b => b.addEventListener('click', () => go(b.dataset.tab)));

  // ---------- overview ----------
  const hbars = (rows) => {
    if (!rows.length) return '<div class="empty">No data yet</div>';
    const max = Math.max(...rows.map(r => r.c));
    return rows.map((r, i) => `<div class="hbar"><span class="lbl" title="${esc(r.label)}">${esc(r.label)}</span><span class="track"><span class="fill" style="width:${(r.c / max) * 100}%;animation-delay:${i * 60}ms"></span></span><b>${r.c}</b></div>`).join('');
  };
  loaders.overview = async () => {
    const s = await api('/api/admin/stats');
    $('#kpis').innerHTML = [[s.total, 'Total registrations'], [s.last24, 'Last 24 hours'], [s.distinct_countries, 'Countries'], [s.speakers, 'Speakers added']].map(([v, l]) => `<div class="kpi"><b data-n="${v}">0</b><span>${l}</span></div>`).join('');
    $$('.kpi b').forEach(b => { const end = +b.dataset.n; const t0 = performance.now(); const step = t => { const p = Math.min(1, (t - t0) / 900); b.textContent = Math.round(end * (1 - Math.pow(1 - p, 3))).toLocaleString(); if (p < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); });
    const max = Math.max(1, ...s.daily.map(d => d.c));
    $('#dailyChart').innerHTML = s.daily.map((d, i) => `<div class="bar" style="height:${(d.c / max) * 100}%;animation-delay:${i * 15}ms" data-tip="${d.d}: ${d.c}"></div>`).join('');
    $('#countryBars').innerHTML = hbars(s.countries);
    $('#typeBars').innerHTML = hbars(s.types);
    $('#sourceBars').innerHTML = hbars(s.sources);
  };

  // ---------- registrations ----------
  let regPage = 1, regQ = '', regTimer;
  loaders.registrations = async () => {
    const d = await api(`/api/admin/registrations?page=${regPage}&size=25&q=${encodeURIComponent(regQ)}`);
    $('#regCount').textContent = `${d.total.toLocaleString()} ${regQ ? 'matching' : 'total'} registration${d.total === 1 ? '' : 's'}`;
    $('#regBody').innerHTML = d.rows.length ? d.rows.map(r => `<tr>
      <td><span class="code">${esc(r.ticket_code)}</span></td>
      <td><b>${esc(r.full_name)}</b>${r.job_title ? `<br><small class="muted">${esc(r.job_title)}</small>` : ''}</td>
      <td><a href="mailto:${esc(r.email)}">${esc(r.email)}</a>${r.phone ? `<br><small class="muted">${esc(r.phone)}</small>` : ''}</td>
      <td>${esc(r.country)}</td><td>${esc(r.organization)}</td><td>${esc(r.participant_type)}</td>
      <td><small>${new Date(r.created_at).toLocaleString()}</small></td>
      <td><button class="btn danger small" data-del-reg="${r.id}" data-name="${esc(r.full_name)}">Delete</button></td></tr>`).join('')
      : `<tr><td colspan="8" class="empty">No registrations${regQ ? ' match your search' : ' yet'}.</td></tr>`;
    const pages = Math.max(1, Math.ceil(d.total / d.size));
    $('#regPager').innerHTML = `<button class="btn ghost small" ${regPage <= 1 ? 'disabled' : ''} data-pg="-1">← Prev</button><span>Page ${regPage} of ${pages}</span><button class="btn ghost small" ${regPage >= pages ? 'disabled' : ''} data-pg="1">Next →</button>`;
  };
  $('#regSearch').addEventListener('input', e => { clearTimeout(regTimer); regTimer = setTimeout(() => { regQ = e.target.value.trim(); regPage = 1; loaders.registrations(); }, 250); });
  $('#regPager').addEventListener('click', e => { const b = e.target.closest('[data-pg]'); if (!b) return; regPage += +b.dataset.pg; loaders.registrations(); });
  $('#regBody').addEventListener('click', async e => {
    const b = e.target.closest('[data-del-reg]'); if (!b) return;
    if (!confirm(`Delete the registration for ${b.dataset.name}? This cannot be undone.`)) return;
    await api(`/api/admin/registrations/${b.dataset.delReg}`, { method: 'DELETE' }); toast('Registration deleted'); loaders.registrations();
  });

  // ---------- resource editors ----------
  const SCHEMAS = {
    speakers: {
      label: 'speaker',
      fields: [
        { k: 'photo', t: 'image', label: 'Photo', hint: 'Square or portrait works best. Resized automatically.' },
        { k: 'name', label: 'Full name *', req: true },
        { row: [{ k: 'title', label: 'Title / role' }, { k: 'organization', label: 'Organization' }] },
        { row: [{ k: 'country', label: 'Country' }, { k: 'sort_order', label: 'Sort order', t: 'number' }] },
        { k: 'topic', label: 'Talk title / topic' },
        { k: 'bio', label: 'Short bio', t: 'textarea' },
        { row: [{ k: 'linkedin', label: 'LinkedIn URL', ph: 'https://' }, { k: 'twitter', label: 'X / Twitter URL', ph: 'https://' }] },
        { row: [{ k: 'is_keynote', label: 'Keynote speaker', t: 'check' }, { k: 'is_published', label: 'Published (visible on site)', t: 'check', def: true }] },
      ],
    },
    agenda: {
      label: 'session',
      fields: [
        { row: [{ k: 'start_time', label: 'Start time *', t: 'time', req: true }, { k: 'end_time', label: 'End time', t: 'time' }] },
        { k: 'title', label: 'Session title *', req: true },
        { row: [{ k: 'session_type', label: 'Type', t: 'select', opts: ['', 'Opening', 'Keynote', 'Panel', 'Fireside chat', 'Talk', 'Workshop', 'Q&A', 'Break', 'Closing'] }, { k: 'sort_order', label: 'Sort order', t: 'number' }] },
        { k: 'speaker_id', label: 'Speaker', t: 'speaker' },
        { k: 'description', label: 'Description', t: 'textarea' },
      ],
    },
    partners: {
      label: 'partner',
      fields: [
        { k: 'logo', t: 'image', label: 'Logo', contain: true, hint: 'Transparent PNG or SVG recommended.' },
        { k: 'name', label: 'Name *', req: true },
        { row: [{ k: 'tier', label: 'Tier', t: 'select', opts: ['Headline Partner', 'Strategic Partner', 'Partner', 'Exhibitor', 'Media Partner', 'Community Partner'], def: 'Partner' }, { k: 'sort_order', label: 'Sort order', t: 'number' }] },
        { k: 'website', label: 'Website', ph: 'https://' },
      ],
    },
  };
  const cache = { speakers: [], agenda: [], partners: [] };

  function fieldHtml(f, v) {
    const val = v ?? f.def ?? '';
    const id = `f_${f.k}`;
    switch (f.t) {
      case 'textarea': return `<label>${f.label}<textarea name="${f.k}" id="${id}">${esc(val)}</textarea></label>`;
      case 'check': return `<label class="check"><input type="checkbox" name="${f.k}" ${val === true || val === 1 ? 'checked' : ''} /> ${f.label}</label>`;
      case 'select': return `<label>${f.label}<select name="${f.k}">${f.opts.map(o => `<option ${o === val ? 'selected' : ''} value="${esc(o)}">${esc(o || '—')}</option>`).join('')}</select></label>`;
      case 'speaker': return `<label>${f.label}<select name="${f.k}"><option value="">— None —</option>${cache.speakers.map(s => `<option value="${s.id}" ${+val === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select><span class="hint">Add speakers first in the Speakers tab.</span></label>`;
      case 'image': return `<div><label>${f.label}</label><div class="upload"><div class="preview ${f.contain ? 'contain' : ''}" id="pv_${f.k}">${val ? `<img src="${esc(val)}" alt="" />` : 'No image'}</div>
        <div class="upload-actions"><input type="file" accept="image/*" data-img="${f.k}" data-contain="${f.contain ? 1 : ''}" /><input type="hidden" name="${f.k}" value="${esc(val)}" /><button type="button" class="btn ghost small" data-clear-img="${f.k}">Remove image</button><span class="hint">${f.hint || ''}</span></div></div></div>`;
      default: return `<label>${f.label}<input name="${f.k}" type="${f.t || 'text'}" value="${esc(val)}" placeholder="${esc(f.ph || '')}" ${f.req ? 'required' : ''} /></label>`;
    }
  }
  let editing = null;
  function openEditor(res, item) {
    editing = { res, id: item ? item.id : null };
    const sc = SCHEMAS[res];
    $('#editTitle').textContent = `${item ? 'Edit' : 'Add'} ${sc.label}`;
    $('#editErr').textContent = '';
    $('#editBody').innerHTML = sc.fields.map(f => f.row ? `<div class="two">${f.row.map(x => fieldHtml(x, item && item[x.k])).join('')}</div>` : fieldHtml(f, item && item[f.k])).join('');
    $('#drawer').hidden = false;
    setTimeout(() => { const i = $('#editBody input:not([type=file]):not([type=hidden])'); if (i) i.focus(); }, 100);
  }
  const closeDrawer = () => { $('#drawer').hidden = true; editing = null; };
  $('#drawer').addEventListener('click', e => { if (e.target.closest('[data-close]')) closeDrawer(); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#drawer').hidden) closeDrawer(); });

  // resize uploaded images in the browser so the DB stays small
  function resizeImage(file, max, contain) {
    return new Promise((resolve, reject) => {
      if (file.type === 'image/svg+xml') { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(file); return; }
      const img = new Image(); const url = URL.createObjectURL(file);
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        resolve(contain ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => reject(new Error('Could not read that image'));
      img.src = url;
    });
  }
  $('#editBody').addEventListener('change', async e => {
    const inp = e.target.closest('[data-img]'); if (!inp || !inp.files[0]) return;
    try {
      const data = await resizeImage(inp.files[0], inp.dataset.contain ? 500 : 800, !!inp.dataset.contain);
      $(`#editForm [name="${inp.dataset.img}"]`).value = data;
      $(`#pv_${inp.dataset.img}`).innerHTML = `<img src="${data}" alt="" />`;
    } catch (err) { toast(err.message, true); }
  });
  $('#editBody').addEventListener('click', e => {
    const b = e.target.closest('[data-clear-img]'); if (!b) return;
    $(`#editForm [name="${b.dataset.clearImg}"]`).value = ''; $(`#pv_${b.dataset.clearImg}`).textContent = 'No image';
  });
  $('#editForm').addEventListener('submit', async e => {
    e.preventDefault(); if (!editing) return;
    const form = e.target; const body = {};
    $$('[name]', form).forEach(el => { body[el.name] = el.type === 'checkbox' ? el.checked : el.value; });
    try {
      await api(`/api/admin/${editing.res}${editing.id ? '/' + editing.id : ''}`, { method: editing.id ? 'PUT' : 'POST', body: JSON.stringify(body) });
      toast('Saved ✓'); const res = editing.res; closeDrawer(); loaders[res]();
    } catch (err) {
      $('#editErr').textContent = err.message + (err.data && err.data.fields ? ' ' + Object.entries(err.data.fields).map(([k, v]) => `${k}: ${v}`).join('; ') : '');
    }
  });
  $$('[data-new]').forEach(b => b.addEventListener('click', async () => { if (b.dataset.new === 'agenda') cache.speakers = await api('/api/admin/speakers'); openEditor(b.dataset.new); }));

  async function removeItem(res, id, name) {
    if (!confirm(`Delete “${name}”?`)) return;
    await api(`/api/admin/${res}/${id}`, { method: 'DELETE' }); toast('Deleted'); loaders[res]();
  }
  document.addEventListener('click', e => {
    const ed = e.target.closest('[data-edit]'); const del = e.target.closest('[data-del]'); const tg = e.target.closest('[data-toggle-pub]');
    if (ed) { const [res, id] = ed.dataset.edit.split(':'); openEditor(res, cache[res].find(x => x.id === +id)); }
    if (del) { const [res, id] = del.dataset.del.split(':'); removeItem(res, id, del.dataset.name); }
    if (tg) { const s = cache.speakers.find(x => x.id === +tg.dataset.togglePub); api(`/api/admin/speakers/${s.id}`, { method: 'PUT', body: JSON.stringify({ ...s, is_published: !s.is_published }) }).then(() => { toast(s.is_published ? 'Hidden from site' : 'Published'); loaders.speakers(); }); }
  });

  loaders.speakers = async () => {
    cache.speakers = await api('/api/admin/speakers');
    $('#list-speakers').innerHTML = cache.speakers.length ? cache.speakers.map((s, i) => `<div class="item" style="animation-delay:${i * 40}ms">
      <div class="ph-img">${s.photo ? `<img src="${esc(s.photo)}" alt="" />` : esc(initials(s.name))}</div>
      <div class="body"><h4>${esc(s.name)}</h4><p>${esc([s.title, s.organization].filter(Boolean).join(', '))}</p><p>${esc(s.topic || '')}</p>
        <div class="tags">${s.is_keynote ? '<span class="tag yellow">KEYNOTE</span>' : ''}${s.is_published ? '<span class="tag">PUBLISHED</span>' : '<span class="tag red">HIDDEN</span>'}${s.country ? `<span class="tag">${esc(s.country)}</span>` : ''}</div></div>
      <div class="actions"><button class="btn primary small" data-edit="speakers:${s.id}">Edit</button><button class="btn ghost small" data-toggle-pub="${s.id}">${s.is_published ? 'Hide' : 'Publish'}</button><button class="btn danger small" data-del="speakers:${s.id}" data-name="${esc(s.name)}">Delete</button></div></div>`).join('')
      : '<div class="blank">No speakers yet. Click <b>+ Add speaker</b>. Until then, the landing page shows animated “Revealing soon” cards.</div>';
  };
  loaders.agenda = async () => {
    [cache.agenda, cache.speakers] = await Promise.all([api('/api/admin/agenda'), api('/api/admin/speakers')]);
    const sp = id => (cache.speakers.find(s => s.id === id) || {}).name;
    $('#list-agenda').innerHTML = cache.agenda.length ? cache.agenda.map((a, i) => `<div class="row" style="animation-delay:${i * 40}ms"><span class="time">${esc(a.start_time)}${a.end_time ? '–' + esc(a.end_time) : ''}</span>
      <div><h4>${esc(a.title)}</h4><p>${esc([a.session_type, sp(a.speaker_id)].filter(Boolean).join(' · '))}</p></div>
      <div class="actions"><button class="btn primary small" data-edit="agenda:${a.id}">Edit</button><button class="btn danger small" data-del="agenda:${a.id}" data-name="${esc(a.title)}">Delete</button></div></div>`).join('')
      : '<div class="blank">No sessions yet. The landing page shows “Agenda dropping soon” until you add some.</div>';
  };
  loaders.partners = async () => {
    cache.partners = await api('/api/admin/partners');
    $('#list-partners').innerHTML = cache.partners.length ? cache.partners.map((p, i) => `<div class="item" style="animation-delay:${i * 40}ms">
      <div class="ph-img logo-img">${p.logo ? `<img src="${esc(p.logo)}" alt="" />` : `<span style="color:var(--navy)">${esc(initials(p.name))}</span>`}</div>
      <div class="body"><h4>${esc(p.name)}</h4><div class="tags"><span class="tag">${esc(p.tier)}</span></div></div>
      <div class="actions"><button class="btn primary small" data-edit="partners:${p.id}">Edit</button><button class="btn danger small" data-del="partners:${p.id}" data-name="${esc(p.name)}">Delete</button></div></div>`).join('')
      : '<div class="blank">No partners yet. The landing page shows “Your logo” slots and a partnership call-to-action.</div>';
  };

  // ---------- settings ----------
  const SETTINGS = [
    { h: 'Event details' },
    { k: 'event_name', label: 'Event name', full: true },
    { k: 'theme', label: 'Theme', full: true },
    { k: 'tagline', label: 'Tagline (About section)', full: true, t: 'textarea' },
    { k: 'event_date_iso', label: 'Start date & time (ISO, with offset)', hint: 'e.g. 2026-12-19T18:00:00+01:00 drives the countdown and calendar invites' },
    { k: 'timezone_label', label: 'Time zone label', hint: 'Shown next to times, e.g. WAT (GMT+1)' },
    { k: 'registration_open', label: 'Registration open', t: 'check' },
    { h: 'Joining links (shown only on attendees’ ticket pages)' },
    { k: 'zoom_link', label: 'Zoom link', ph: 'https://zoom.us/j/…' },
    { k: 'youtube_link', label: 'YouTube livestream link', ph: 'https://youtube.com/live/…' },
    { h: 'Event rollout numbers' },
    { k: 'stat_days', label: 'Conference days' }, { k: 'stat_speakers', label: 'Global speakers' },
    { k: 'stat_countries', label: 'Countries represented' }, { k: 'stat_participants', label: 'Virtual participants' },
    { k: 'stat_exhibitors', label: 'Exhibitors' }, { k: 'stat_partners', label: 'Strategic partners' },
    { h: 'Organizer & socials' },
    { k: 'host', label: 'Host name' }, { k: 'host_url', label: 'Host website' },
    { k: 'contact_email', label: 'Contact email' }, { k: 'social_x', label: 'X profile URL' },
    { k: 'social_linkedin', label: 'LinkedIn URL' }, { k: 'social_instagram', label: 'Instagram URL' },
  ];
  loaders.settings = async () => {
    const s = await api('/api/admin/settings');
    $('#settingsForm').innerHTML = SETTINGS.map(f => {
      if (f.h) return `<h3>${f.h}</h3>`;
      const v = s[f.k] ?? '';
      if (f.t === 'check') return `<label class="check"><input type="checkbox" name="${f.k}" ${v === 'true' ? 'checked' : ''} /> ${f.label}</label>`;
      if (f.t === 'textarea') return `<label class="full">${f.label}<textarea name="${f.k}">${esc(v)}</textarea></label>`;
      return `<label class="${f.full ? 'full' : ''}">${f.label}<input name="${f.k}" value="${esc(v)}" placeholder="${esc(f.ph || '')}" />${f.hint ? `<span class="hint">${f.hint}</span>` : ''}</label>`;
    }).join('') + '<div class="save-bar"><button class="btn primary" type="submit">Save settings</button></div>';
  };
  $('#settingsForm').addEventListener('submit', async e => {
    e.preventDefault(); const body = {};
    $$('[name]', e.target).forEach(el => { body[el.name] = el.type === 'checkbox' ? el.checked : el.value; });
    try { await api('/api/admin/settings', { method: 'PUT', body: JSON.stringify(body) }); toast('Settings saved ✓'); } catch (err) { toast(err.message, true); }
  });

  boot();
})();
