require('./load-env');
const express = require('express');
const path = require('path');
const crypto = require('crypto');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const db = require('./db');
const mailer = require('./mailer');

const PORT = process.env.PORT || 3000;
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'admin@knowvioai.com').toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'change-me-now';
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
if (!process.env.JWT_SECRET) console.warn('[warn] JWT_SECRET not set — admin sessions reset on every restart.');
if (!process.env.ADMIN_PASSWORD) console.warn('[warn] ADMIN_PASSWORD not set — using the default "change-me-now". Set it before going live!');

const DEFAULT_SETTINGS = {
  event_name: 'World Conference on Ethical AI',
  short_name: 'WCEAI 2026',
  theme: 'Building A Resourceful AI Future For Humanity',
  tagline: 'A free, global, virtual gathering of researchers, builders, policymakers and learners shaping how AI should serve people.',
  event_date_iso: '2026-12-19T18:00:00+01:00',
  timezone_label: 'WAT (GMT+1)',
  host: 'Knowvio AI',
  host_url: 'https://www.knowvioai.com',
  contact_email: 'hello@knowvioai.com',
  zoom_link: '',
  youtube_link: '',
  registration_open: 'true',
  stat_days: '1',
  stat_speakers: '5',
  stat_countries: '20+',
  stat_participants: '500,000+',
  stat_exhibitors: '20+',
  stat_partners: '10+',
  social_x: '',
  social_linkedin: '',
  social_instagram: '',
};
const PUBLIC_SETTING_KEYS = Object.keys(DEFAULT_SETTINGS).filter(k => !['zoom_link', 'youtube_link'].includes(k));

async function getSettings() {
  const rows = await db.query('SELECT key, value FROM settings');
  const s = { ...DEFAULT_SETTINGS };
  for (const r of rows) s[r.key] = r.value;
  return s;
}

const app = express();
app.set('trust proxy', 1);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
      imgSrc: ["'self'", 'data:', 'https:'],
      connectSrc: ["'self'"],
      frameSrc: ["'self'", 'https://www.youtube.com', 'https://www.youtube-nocookie.com'],
    },
  },
  crossOriginEmbedderPolicy: false,
}));
app.use(express.json({ limit: '4mb' }));
app.use(cookieParser());

// ---------- helpers ----------
const clean = (v, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const isEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
const isImage = v => !v || /^data:image\/(png|jpe?g|webp|gif|svg\+xml);base64,/.test(v) || /^https?:\/\//.test(v);
const isUrl = v => !v || /^https?:\/\//i.test(v);
function ticketCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (const b of crypto.randomBytes(6)) s += chars[b % chars.length];
  return `WCEAI-${s}`;
}
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// ---------- public API ----------
app.get('/api/event', wrap(async (req, res) => {
  const s = await getSettings();
  const pub = {};
  for (const k of PUBLIC_SETTING_KEYS) pub[k] = s[k];
  const { count } = await db.one('SELECT COUNT(*) AS count FROM registrations');
  const countries = await db.one('SELECT COUNT(DISTINCT country) AS c FROM registrations');
  res.json({ ...pub, registration_open: s.registration_open === 'true', registrations: Number(count), registered_countries: Number(countries.c) });
}));

app.get('/api/speakers', wrap(async (req, res) => {
  res.json(await db.query('SELECT id, name, title, organization, country, topic, bio, photo, linkedin, twitter, is_keynote FROM speakers WHERE is_published = $1 ORDER BY is_keynote DESC, sort_order ASC, id ASC', [true]));
}));

app.get('/api/agenda', wrap(async (req, res) => {
  res.json(await db.query(`SELECT a.*, s.name AS speaker_name, s.photo AS speaker_photo, s.title AS speaker_title
    FROM agenda a LEFT JOIN speakers s ON s.id = a.speaker_id AND s.is_published = $1
    ORDER BY a.sort_order ASC, a.start_time ASC, a.id ASC`, [true]));
}));

app.get('/api/partners', wrap(async (req, res) => {
  res.json(await db.query('SELECT id, name, tier, logo, website FROM partners ORDER BY sort_order ASC, id ASC'));
}));

const registerLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts. Please try again in a few minutes.' } });

app.post('/api/register', registerLimiter, wrap(async (req, res) => {
  const s = await getSettings();
  if (s.registration_open !== 'true') return res.status(403).json({ error: 'Registration is currently closed.' });
  const b = req.body || {};
  if (clean(b.website_hp)) return res.json({ ok: true }); // honeypot
  const data = {
    full_name: clean(b.full_name, 120),
    email: clean(b.email, 160).toLowerCase(),
    phone: clean(b.phone, 40),
    country: clean(b.country, 80),
    organization: clean(b.organization, 160),
    job_title: clean(b.job_title, 120),
    participant_type: clean(b.participant_type, 60),
    interests: Array.isArray(b.interests) ? b.interests.map(i => clean(i, 60)).filter(Boolean).slice(0, 10).join(', ') : clean(b.interests, 400),
    heard_from: clean(b.heard_from, 80),
    consent_updates: b.consent_updates !== false,
  };
  const errors = {};
  if (data.full_name.length < 2) errors.full_name = 'Please enter your full name.';
  if (!isEmail(data.email)) errors.email = 'Please enter a valid email address.';
  if (!data.country) errors.country = 'Please select your country.';
  if (Object.keys(errors).length) return res.status(400).json({ error: 'Please check the highlighted fields.', fields: errors });

  const existing = await db.one('SELECT ticket_code, full_name FROM registrations WHERE email = $1', [data.email]);
  if (existing) return res.status(409).json({ error: 'This email is already registered.', ticket_code: existing.ticket_code, already: true });

  let row = null;
  for (let attempt = 0; attempt < 5 && !row; attempt++) {
    try {
      row = await db.one(`INSERT INTO registrations (ticket_code, full_name, email, phone, country, organization, job_title, participant_type, interests, heard_from, consent_updates)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id, ticket_code, full_name, country, created_at`,
      [ticketCode(), data.full_name, data.email, data.phone, data.country, data.organization, data.job_title, data.participant_type, data.interests, data.heard_from, data.consent_updates]);
    } catch (e) {
      if (!db.isUniqueViolation(e)) throw e;
      const dup = await db.one('SELECT ticket_code FROM registrations WHERE email = $1', [data.email]);
      if (dup) return res.status(409).json({ error: 'This email is already registered.', ticket_code: dup.ticket_code, already: true });
    }
  }
  const { count } = await db.one('SELECT COUNT(*) AS count FROM registrations');
  mailer.sendConfirmation({ ...data, ticket_code: row.ticket_code }, s, req).catch(err => console.error('[mail]', err.message));
  res.status(201).json({ ok: true, ticket_code: row.ticket_code, full_name: row.full_name, country: row.country, attendee_number: Number(count) });
}));

app.get('/api/ticket/:code', wrap(async (req, res) => {
  const code = clean(req.params.code, 20).toUpperCase();
  const r = await db.one('SELECT id, ticket_code, full_name, country, organization, job_title, created_at FROM registrations WHERE ticket_code = $1', [code]);
  if (!r) return res.status(404).json({ error: 'Ticket not found.' });
  const s = await getSettings();
  res.json({ ...r, attendee_number: r.id, zoom_link: s.zoom_link, youtube_link: s.youtube_link, event_date_iso: s.event_date_iso, event_name: s.event_name, theme: s.theme, timezone_label: s.timezone_label });
}));

app.post('/api/ticket/find', registerLimiter, wrap(async (req, res) => {
  const email = clean(req.body && req.body.email, 160).toLowerCase();
  if (!isEmail(email)) return res.status(400).json({ error: 'Enter the email you registered with.' });
  const r = await db.one('SELECT ticket_code FROM registrations WHERE email = $1', [email]);
  if (!r) return res.status(404).json({ error: 'No registration found for that email.' });
  res.json({ ticket_code: r.ticket_code });
}));

app.post('/api/subscribe', registerLimiter, wrap(async (req, res) => {
  const email = clean(req.body && req.body.email, 160).toLowerCase();
  if (!isEmail(email)) return res.status(400).json({ error: 'Please enter a valid email.' });
  try { await db.query('INSERT INTO subscribers (email) VALUES ($1)', [email]); } catch (e) { if (!db.isUniqueViolation(e)) throw e; }
  res.json({ ok: true });
}));

// ---------- admin auth ----------
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, message: { error: 'Too many login attempts. Try again later.' } });
function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}
app.post('/api/admin/login', loginLimiter, (req, res) => {
  const email = clean(req.body && req.body.email, 160).toLowerCase();
  const password = (req.body && req.body.password) || '';
  if (!safeEqual(email, ADMIN_EMAIL) || !safeEqual(password, ADMIN_PASSWORD)) return res.status(401).json({ error: 'Invalid email or password.' });
  const token = jwt.sign({ role: 'admin', email }, JWT_SECRET, { expiresIn: '12h' });
  res.cookie('wceai_admin', token, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: 12 * 3600 * 1000 });
  res.json({ ok: true, email });
});
app.post('/api/admin/logout', (req, res) => { res.clearCookie('wceai_admin'); res.json({ ok: true }); });
function requireAdmin(req, res, next) {
  try {
    const p = jwt.verify(req.cookies.wceai_admin || '', JWT_SECRET);
    if (p.role !== 'admin') throw new Error('bad role');
    req.admin = p; next();
  } catch { res.status(401).json({ error: 'Not signed in.' }); }
}
app.get('/api/admin/me', requireAdmin, (req, res) => res.json({ email: req.admin.email }));

// ---------- admin: dashboard & registrations ----------
app.get('/api/admin/stats', requireAdmin, wrap(async (req, res) => {
  const total = Number((await db.one('SELECT COUNT(*) AS c FROM registrations')).c);
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const last24 = Number((await db.one('SELECT COUNT(*) AS c FROM registrations WHERE created_at >= $1', [since])).c);
  const countries = await db.query('SELECT country, COUNT(*) AS c FROM registrations GROUP BY country ORDER BY COUNT(*) DESC LIMIT 10');
  const types = await db.query("SELECT COALESCE(NULLIF(participant_type, ''), 'Not specified') AS label, COUNT(*) AS c FROM registrations GROUP BY 1 ORDER BY 2 DESC");
  const sources = await db.query("SELECT COALESCE(NULLIF(heard_from, ''), 'Not specified') AS label, COUNT(*) AS c FROM registrations GROUP BY 1 ORDER BY 2 DESC");
  const all = await db.query('SELECT created_at FROM registrations');
  const days = {};
  for (let i = 29; i >= 0; i--) days[new Date(Date.now() - i * 86400000).toISOString().slice(0, 10)] = 0;
  for (const r of all) { const d = String(r.created_at).slice(0, 10); if (d in days) days[d]++; }
  const speakers = Number((await db.one('SELECT COUNT(*) AS c FROM speakers')).c);
  const subscribers = Number((await db.one('SELECT COUNT(*) AS c FROM subscribers')).c);
  res.json({ total, last24, speakers, subscribers, distinct_countries: Number((await db.one('SELECT COUNT(DISTINCT country) AS c FROM registrations')).c),
    countries: countries.map(r => ({ label: r.country, c: Number(r.c) })), types: types.map(r => ({ label: r.label, c: Number(r.c) })),
    sources: sources.map(r => ({ label: r.label, c: Number(r.c) })), daily: Object.entries(days).map(([d, c]) => ({ d, c })) });
}));

app.get('/api/admin/registrations', requireAdmin, wrap(async (req, res) => {
  const q = `%${clean(req.query.q, 100).toLowerCase()}%`;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const size = Math.min(100, Math.max(5, parseInt(req.query.size, 10) || 25));
  const where = `WHERE LOWER(full_name) LIKE $1 OR LOWER(email) LIKE $1 OR LOWER(country) LIKE $1 OR LOWER(COALESCE(organization,'')) LIKE $1 OR LOWER(ticket_code) LIKE $1`;
  const total = Number((await db.one(`SELECT COUNT(*) AS c FROM registrations ${where}`, [q])).c);
  const rows = await db.query(`SELECT * FROM registrations ${where} ORDER BY id DESC LIMIT $2 OFFSET $3`, [q, size, (page - 1) * size]);
  res.json({ total, page, size, rows });
}));

app.delete('/api/admin/registrations/:id', requireAdmin, wrap(async (req, res) => {
  await db.query('DELETE FROM registrations WHERE id = $1', [parseInt(req.params.id, 10)]);
  res.json({ ok: true });
}));

function csvCell(v) {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@]/.test(s)) s = "'" + s; // guard against spreadsheet formula injection
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
app.get('/api/admin/registrations.csv', requireAdmin, wrap(async (req, res) => {
  const rows = await db.query('SELECT * FROM registrations ORDER BY id ASC');
  const cols = ['id', 'ticket_code', 'full_name', 'email', 'phone', 'country', 'organization', 'job_title', 'participant_type', 'interests', 'heard_from', 'consent_updates', 'created_at'];
  const csv = [cols.join(',')].concat(rows.map(r => cols.map(c => csvCell(r[c])).join(','))).join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="wceai-registrations-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send('﻿' + csv);
}));

app.get('/api/admin/subscribers.csv', requireAdmin, wrap(async (req, res) => {
  const rows = await db.query('SELECT email, created_at FROM subscribers ORDER BY id ASC');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="wceai-subscribers.csv"');
  res.send('﻿email,created_at\n' + rows.map(r => `${csvCell(r.email)},${csvCell(r.created_at)}`).join('\n'));
}));

// ---------- admin: generic CRUD for speakers, agenda, partners ----------
const RESOURCES = {
  speakers: {
    fields: { name: 120, title: 120, organization: 160, country: 80, topic: 200, bio: 1500, photo: 0, linkedin: 300, twitter: 300, is_keynote: 'bool', is_published: 'bool', sort_order: 'int' },
    required: ['name'], images: ['photo'], urls: ['linkedin', 'twitter'],
    order: 'sort_order ASC, id ASC',
  },
  agenda: {
    fields: { start_time: 10, end_time: 10, title: 200, description: 1000, session_type: 60, speaker_id: 'int', sort_order: 'int' },
    required: ['start_time', 'title'], images: [], urls: [],
    order: 'sort_order ASC, start_time ASC, id ASC',
  },
  partners: {
    fields: { name: 120, tier: 60, logo: 0, website: 300, sort_order: 'int' },
    required: ['name'], images: ['logo'], urls: ['website'],
    order: 'sort_order ASC, id ASC',
  },
};

function readBody(def, body) {
  const out = {}; const errors = {};
  for (const [k, t] of Object.entries(def.fields)) {
    const v = body[k];
    if (t === 'bool') out[k] = v === true || v === 'true' || v === 1 || v === 'on';
    else if (t === 'int') out[k] = v === '' || v == null ? (k === 'speaker_id' ? null : 0) : parseInt(v, 10) || 0;
    else if (t === 0) out[k] = typeof v === 'string' ? v.trim() : '';
    else out[k] = clean(v, t);
  }
  for (const r of def.required) if (!out[r]) errors[r] = 'Required';
  for (const i of def.images) {
    if (!isImage(out[i])) errors[i] = 'Must be an uploaded image or an https URL';
    if (out[i] && out[i].length > 3_000_000) errors[i] = 'Image too large';
  }
  for (const u of def.urls) if (!isUrl(out[u])) errors[u] = 'Must start with https://';
  return { out, errors };
}

for (const [name, def] of Object.entries(RESOURCES)) {
  app.get(`/api/admin/${name}`, requireAdmin, wrap(async (req, res) => {
    res.json(await db.query(`SELECT * FROM ${name} ORDER BY ${def.order}`));
  }));
  app.post(`/api/admin/${name}`, requireAdmin, wrap(async (req, res) => {
    const { out, errors } = readBody(def, req.body || {});
    if (Object.keys(errors).length) return res.status(400).json({ error: 'Please fix the highlighted fields.', fields: errors });
    const keys = Object.keys(out);
    const row = await db.one(`INSERT INTO ${name} (${keys.join(',')}) VALUES (${keys.map((_, i) => '$' + (i + 1)).join(',')}) RETURNING *`, keys.map(k => out[k]));
    res.status(201).json(row);
  }));
  app.put(`/api/admin/${name}/:id`, requireAdmin, wrap(async (req, res) => {
    const { out, errors } = readBody(def, req.body || {});
    if (Object.keys(errors).length) return res.status(400).json({ error: 'Please fix the highlighted fields.', fields: errors });
    const keys = Object.keys(out);
    const row = await db.one(`UPDATE ${name} SET ${keys.map((k, i) => `${k} = $${i + 1}`).join(', ')} WHERE id = $${keys.length + 1} RETURNING *`, [...keys.map(k => out[k]), parseInt(req.params.id, 10)]);
    if (!row) return res.status(404).json({ error: 'Not found' });
    res.json(row);
  }));
  app.delete(`/api/admin/${name}/:id`, requireAdmin, wrap(async (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (name === 'speakers') await db.query('UPDATE agenda SET speaker_id = NULL WHERE speaker_id = $1', [id]);
    await db.query(`DELETE FROM ${name} WHERE id = $1`, [id]);
    res.json({ ok: true });
  }));
}

// ---------- admin: settings ----------
app.get('/api/admin/settings', requireAdmin, wrap(async (req, res) => res.json(await getSettings())));
app.put('/api/admin/settings', requireAdmin, wrap(async (req, res) => {
  const b = req.body || {};
  for (const k of Object.keys(DEFAULT_SETTINGS)) {
    if (!(k in b)) continue;
    let v = k === 'registration_open' ? String(b[k] === true || b[k] === 'true') : clean(String(b[k] ?? ''), 600);
    if (['zoom_link', 'youtube_link', 'host_url', 'social_x', 'social_linkedin', 'social_instagram'].includes(k) && !isUrl(v)) return res.status(400).json({ error: `${k} must start with https://` });
    if (k === 'event_date_iso' && isNaN(Date.parse(v))) return res.status(400).json({ error: 'Event date is not a valid date/time.' });
    const exists = await db.one('SELECT key FROM settings WHERE key = $1', [k]);
    if (exists) await db.query('UPDATE settings SET value = $1 WHERE key = $2', [v, k]);
    else await db.query('INSERT INTO settings (key, value) VALUES ($1, $2)', [k, v]);
  }
  res.json(await getSettings());
}));

// ---------- static & pages ----------
app.get('/healthz', (req, res) => res.json({ ok: true }));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'], maxAge: '1h' }));
app.get(['/admin', '/admin/{*rest}'], (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin', 'index.html')));
app.get('/ticket/:code', (req, res) => res.sendFile(path.join(__dirname, 'public', 'ticket.html')));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use((req, res) => res.status(404).sendFile(path.join(__dirname, 'public', 'index.html')));
app.use((err, req, res, next) => {
  console.error(err);
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Upload too large.' });
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

db.init().then(() => {
  app.listen(PORT, () => console.log(`WCEAI running on http://localhost:${PORT}`));
}).catch(err => { console.error('Failed to start:', err); process.exit(1); });
