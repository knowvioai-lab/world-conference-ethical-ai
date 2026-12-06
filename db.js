// Database layer: PostgreSQL when DATABASE_URL is set (production / Railway),
// otherwise a local SQLite file (development). Queries are written with $1, $2 placeholders.
const path = require('path');
const fs = require('fs');

const usePg = !!process.env.DATABASE_URL;
let pool = null;
let sqlite = null;

const PG_SCHEMA = `
CREATE TABLE IF NOT EXISTS registrations (
  id SERIAL PRIMARY KEY,
  ticket_code TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  phone TEXT,
  country TEXT NOT NULL,
  organization TEXT,
  job_title TEXT,
  participant_type TEXT,
  interests TEXT,
  heard_from TEXT,
  consent_updates BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS speakers (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  title TEXT,
  organization TEXT,
  country TEXT,
  topic TEXT,
  bio TEXT,
  photo TEXT,
  linkedin TEXT,
  twitter TEXT,
  is_keynote BOOLEAN DEFAULT FALSE,
  is_published BOOLEAN DEFAULT TRUE,
  sort_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS agenda (
  id SERIAL PRIMARY KEY,
  start_time TEXT NOT NULL,
  end_time TEXT,
  title TEXT NOT NULL,
  description TEXT,
  session_type TEXT,
  speaker_id INTEGER,
  sort_order INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS partners (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  tier TEXT DEFAULT 'Partner',
  logo TEXT,
  website TEXT,
  sort_order INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);
CREATE TABLE IF NOT EXISTS subscribers (
  id SERIAL PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
`;

const SQLITE_SCHEMA = PG_SCHEMA
  .replace(/SERIAL PRIMARY KEY/g, 'INTEGER PRIMARY KEY AUTOINCREMENT')
  .replace(/TIMESTAMPTZ DEFAULT NOW\(\)/g, "TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))")
  .replace(/BOOLEAN DEFAULT TRUE/g, 'INTEGER DEFAULT 1')
  .replace(/BOOLEAN DEFAULT FALSE/g, 'INTEGER DEFAULT 0');

const BOOL_COLS = new Set(['consent_updates', 'is_keynote', 'is_published']);

function normalizeRow(row) {
  if (!row) return row;
  const out = { ...row };
  for (const k of Object.keys(out)) {
    if (BOOL_COLS.has(k)) out[k] = out[k] === true || out[k] === 1 || out[k] === '1';
    if (out[k] instanceof Date) out[k] = out[k].toISOString();
    if (typeof out[k] === 'bigint') out[k] = Number(out[k]);
  }
  return out;
}

async function init() {
  if (usePg) {
    const { Pool } = require('pg');
    const ssl = /sslmode=require/.test(process.env.DATABASE_URL) || process.env.PGSSL === 'true'
      ? { rejectUnauthorized: false } : false;
    pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl, max: 10 });
    await pool.query(PG_SCHEMA);
    console.log('[db] PostgreSQL connected');
  } else {
    const { DatabaseSync } = require('node:sqlite');
    const dir = process.env.DATA_DIR || path.join(__dirname, 'data');
    fs.mkdirSync(dir, { recursive: true });
    sqlite = new DatabaseSync(path.join(dir, 'wceai.sqlite'));
    sqlite.exec('PRAGMA journal_mode = WAL;');
    sqlite.exec(SQLITE_SCHEMA);
    console.log('[db] SQLite at', path.join(dir, 'wceai.sqlite'));
  }
}

function toSqliteParams(params) {
  return params.map(p => (typeof p === 'boolean' ? (p ? 1 : 0) : p === undefined ? null : p));
}

async function query(sql, params = []) {
  if (usePg) {
    const r = await pool.query(sql, params);
    return r.rows.map(normalizeRow);
  }
  const stmt = sqlite.prepare(sql.replace(/\$(\d+)/g, '?$1'));
  const isRead = /^\s*(SELECT|WITH)/i.test(sql) || /RETURNING/i.test(sql);
  if (isRead) return stmt.all(...toSqliteParams(params)).map(normalizeRow);
  stmt.run(...toSqliteParams(params));
  return [];
}

async function one(sql, params = []) {
  const rows = await query(sql, params);
  return rows[0] || null;
}

function isUniqueViolation(err) {
  return err && (err.code === '23505' || /UNIQUE constraint failed/i.test(err.message || ''));
}

module.exports = { init, query, one, isUniqueViolation, usePg };
