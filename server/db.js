import { DatabaseSync } from 'node:sqlite';
import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { isoDay } from './workflow.js';

const db = new DatabaseSync(process.env.DB_PATH || ':memory:');
db.exec(`
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, pass_hash TEXT NOT NULL,
  name TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('talathi','mandal')), office TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS applications (
  id INTEGER PRIMARY KEY, entry_no TEXT UNIQUE NOT NULL, type TEXT NOT NULL, village TEXT NOT NULL,
  survey_no TEXT NOT NULL, applicant TEXT NOT NULL, phone TEXT, received_on TEXT NOT NULL,
  stage TEXT NOT NULL, notice_date TEXT, decided_on TEXT, returned_by_officer INTEGER DEFAULT 0,
  record_712 TEXT NOT NULL, txn TEXT NOT NULL, documents TEXT NOT NULL, objections TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS history (
  id INTEGER PRIMARY KEY, app_id INTEGER NOT NULL REFERENCES applications(id), at TEXT NOT NULL,
  actor TEXT NOT NULL, role TEXT, kind TEXT NOT NULL, action TEXT, from_stage TEXT, to_stage TEXT, note TEXT, ai TEXT
);
CREATE TABLE IF NOT EXISTS ai_results (
  app_id INTEGER NOT NULL, task TEXT NOT NULL, lang TEXT NOT NULL, result TEXT NOT NULL, at TEXT NOT NULL,
  PRIMARY KEY (app_id, task, lang)
);
CREATE INDEX IF NOT EXISTS idx_history_app ON history(app_id);
`);

// ---------- passwords ----------
export function hashPassword(pw) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(pw, salt, 32).toString('hex')}`;
}
export function verifyPassword(pw, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const a = scryptSync(pw, salt, 32), b = Buffer.from(hash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

// ---------- row mapping ----------
const JSON_COLS = ['record_712', 'txn', 'documents', 'objections'];
export function rowToApp(r) {
  if (!r) return null;
  const a = { ...r };
  for (const c of JSON_COLS) a[c] = JSON.parse(a[c] || (c === 'objections' ? '[]' : '{}'));
  return a;
}

export const q = {
  userByName: db.prepare('SELECT * FROM users WHERE username = ?'),
  userById: db.prepare('SELECT id, username, name, role, office FROM users WHERE id = ?'),
  apps: db.prepare('SELECT * FROM applications ORDER BY id'),
  app: db.prepare('SELECT * FROM applications WHERE id = ?'),
  history: db.prepare('SELECT * FROM history WHERE app_id = ? ORDER BY at, id'),
  allHistory: db.prepare('SELECT * FROM history'),
  aiResults: db.prepare('SELECT task, result, at FROM ai_results WHERE app_id = ? AND lang = ?'),
  saveAi: db.prepare('INSERT OR REPLACE INTO ai_results (app_id, task, lang, result, at) VALUES (?, ?, ?, ?, ?)'),
  latestAi: db.prepare('SELECT result FROM ai_results WHERE app_id = ? AND task = ? ORDER BY at DESC LIMIT 1'),
  clearAi: db.prepare('DELETE FROM ai_results WHERE app_id = ?'),
  nextEntryNo: db.prepare("SELECT COALESCE(MAX(CAST(SUBSTR(entry_no, 4) AS INTEGER)), 1200) + 1 AS n FROM applications"),
};

export function addHistory({ app_id, at = new Date().toISOString(), actor, role = null, kind, action = null, from_stage = null, to_stage = null, note = null, ai = null }) {
  db.prepare(`INSERT INTO history (app_id, at, actor, role, kind, action, from_stage, to_stage, note, ai)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(app_id, at, actor, role, kind, action, from_stage, to_stage, note, ai ? JSON.stringify(ai) : null);
}

export function insertApp(a) {
  const res = db.prepare(`INSERT INTO applications
    (entry_no, type, village, survey_no, applicant, phone, received_on, stage, notice_date, decided_on, returned_by_officer, record_712, txn, documents, objections, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    a.entry_no, a.type, a.village, a.survey_no, a.applicant, a.phone || null, a.received_on, a.stage,
    a.notice_date || null, a.decided_on || null, a.returned_by_officer ? 1 : 0,
    JSON.stringify(a.record_712), JSON.stringify(a.txn), JSON.stringify(a.documents), JSON.stringify(a.objections || []),
    new Date().toISOString());
  return Number(res.lastInsertRowid);
}

export function updateApp(id, patch) {
  const cols = Object.keys(patch);
  if (!cols.length) return;
  const vals = cols.map((c) => (JSON_COLS.includes(c) ? JSON.stringify(patch[c]) : patch[c]));
  db.prepare(`UPDATE applications SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = ? WHERE id = ?`)
    .run(...vals, new Date().toISOString(), id);
}

export function transaction(fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

export function resetAll() {
  db.exec('DELETE FROM ai_results; DELETE FROM history; DELETE FROM applications;');
}

export { db, isoDay };
