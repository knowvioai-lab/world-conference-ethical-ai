(() => {
  const $ = s => document.querySelector(s);
  const code = decodeURIComponent(location.pathname.split('/').pop() || '').toUpperCase();
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  fetch(`/api/ticket/${encodeURIComponent(code)}`).then(r => r.ok ? r.json() : Promise.reject(r)).then(t => {
    $('#tpLoading').hidden = true; $('#tp').hidden = false;
    $('#tpFirst').textContent = t.full_name.split(' ')[0];
    $('#tpName').textContent = t.full_name;
    $('#tpMeta').textContent = [t.job_title, t.organization, t.country].filter(Boolean).join(' · ');
    $('#tpCode').textContent = t.ticket_code;
    $('#tpNum').textContent = `#${String(t.attendee_number).padStart(5, '0')}`;
    try { localStorage.setItem('wceai_ticket', t.ticket_code); } catch {}
    const start = new Date(t.event_date_iso);
    $('#tpLocal').textContent = `Your local time: ${start.toLocaleString(undefined, { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })}`;
    const links = [];
    const zoomIco = '<svg viewBox="0 0 24 24"><rect x="1" y="6" width="15" height="12" rx="3" fill="#fff"/><path d="M16 10.5 23 7v10l-7-3.5z" fill="#fff"/></svg>';
    const ytIco = '<svg viewBox="0 0 24 24"><rect x="1" y="5" width="22" height="14" rx="4" fill="#fff"/><path d="M10 9v6l5-3z" fill="#f00"/></svg>';
    if (t.zoom_link) links.push(`<a class="join-link zoom" href="${esc(t.zoom_link)}" target="_blank" rel="noopener">${zoomIco}<span>Join on Zoom<small>Interactive · ask questions live</small></span></a>`);
    if (t.youtube_link) links.push(`<a class="join-link yt" href="${esc(t.youtube_link)}" target="_blank" rel="noopener">${ytIco}<span>Watch on YouTube<small>Livestream · open to all</small></span></a>`);
    $('#joinLinks').innerHTML = links.length ? links.join('') : '<p class="join-pending">Joining links will appear here before the event starts. Bookmark this page. It is your personal entry point.</p>';
    // countdown
    const el = $('#tpCountdown');
    const tick = () => { let d = start - Date.now(); if (d <= 0) { el.hidden = true; return; } const v = { d: Math.floor(d / 864e5), h: Math.floor(d % 864e5 / 36e5), m: Math.floor(d % 36e5 / 6e4), s: Math.floor(d % 6e4 / 1e3) }; for (const k in v) el.querySelector(`[data-cd="${k}"]`).textContent = String(v[k]).padStart(2, '0'); setTimeout(tick, 1000); };
    tick();
    const end = new Date(start.getTime() + 3 * 3600e3); const f = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const det = `${t.theme}\n\nYour ticket & joining links: ${location.href}`;
    $('#tpGcal').href = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(t.event_name)}&dates=${f(start)}/${f(end)}&details=${encodeURIComponent(det)}&location=${encodeURIComponent('Online · Zoom & YouTube')}`;
    $('#tpIcs').onclick = () => { const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Knowvio AI//WCEAI//EN', 'BEGIN:VEVENT', `UID:${t.ticket_code}@wceai`, `DTSTAMP:${f(new Date())}`, `DTSTART:${f(start)}`, `DTEND:${f(end)}`, `SUMMARY:${t.event_name}`, `DESCRIPTION:${det.replace(/\n/g, '\\n')}`, `URL:${location.href}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); a.download = 'world-conference-on-ethical-ai.ics'; a.click(); };
    $('#tpPrint').onclick = () => print();
  }).catch(() => { $('#tpLoading').hidden = true; $('#tpError').hidden = false; });
})();
