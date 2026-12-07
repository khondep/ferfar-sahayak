import express from 'express';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { q, rowToApp, verifyPassword, addHistory, insertApp, updateApp, transaction } from './db.js';
import { seed } from './seed.js';
import { runChecks, checksSummary, REQUIRED_DOCS, MUTATION_TYPES, DOCS } from './rules.js';
import { runTask, provider, TASKS } from './ai.js';
import { FLOW, ACTIONS, allowedActions, validateTransition, transitionPatch, computeStatus, computeMetrics, isoDay, NOTICE_DAYS } from './workflow.js';
import { namuna9 } from './notice.js';

const PORT = process.env.PORT || 3000;
const SECRET = process.env.SESSION_SECRET || randomBytes(32).toString('hex');
const __dirname = path.dirname(fileURLToPath(import.meta.url));

if (!q.userByName.get('talathi')) seed();

const app = express();
app.use(express.json({ limit: '100kb' }));
app.use((req, res, next) => { res.set('X-Content-Type-Options', 'nosniff'); res.set('Referrer-Policy', 'same-origin'); next(); });
app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: '1h' }));

// ---------- auth: signed cookie, 12-hour sessions ----------
const sign = (v) => createHmac('sha256', SECRET).update(v).digest('base64url');
function makeToken(userId) { const v = `${userId}.${Date.now() + 12 * 3600e3}`; return `${v}.${sign(v)}`; }
function readToken(t) {
  const [id, exp, sig] = String(t || '').split('.');
  if (!id || !exp || !sig) return null;
  const good = Buffer.from(sign(`${id}.${exp}`)), got = Buffer.from(sig);
  if (good.length !== got.length || !timingSafeEqual(good, got) || Date.now() > Number(exp)) return null;
  return Number(id);
}
const cookie = (req) => Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).filter((p) => p[0]));

function auth(req, res, next) {
  const id = readToken(cookie(req).sid);
  const user = id && q.userById.get(id);
  if (!user) return res.status(401).json({ error: 'login_required' });
  req.user = user; next();
}
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

app.post('/api/login', (req, res) => {
  const { username, password } = req.body || {};
  const u = q.userByName.get(String(username || '').trim().toLowerCase());
  if (!u || !verifyPassword(String(password || ''), u.pass_hash)) return res.status(401).json({ error: 'bad_credentials' });
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  res.set('Set-Cookie', `sid=${makeToken(u.id)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=43200${secure}`);
  res.json({ user: q.userById.get(u.id) });
});
app.post('/api/logout', (req, res) => { res.set('Set-Cookie', 'sid=; HttpOnly; Path=/; Max-Age=0'); res.json({ ok: true }); });
app.get('/api/me', auth, (req, res) => res.json({ user: req.user, ai: provider().name, meta: { types: MUTATION_TYPES, docs: DOCS, requiredDocs: REQUIRED_DOCS, actions: ACTIONS, flow: FLOW, noticeDays: NOTICE_DAYS } }));

// ---------- applications ----------
const loadApp = (id) => rowToApp(q.app.get(Number(id)));

function listItem(a) {
  const checks = runChecks(a);
  return {
    id: a.id, entry_no: a.entry_no, type: a.type, village: a.village, survey_no: a.survey_no, applicant: a.applicant,
    stage: a.stage, received_on: a.received_on, notice_date: a.notice_date, decided_on: a.decided_on,
    objections: a.objections.length, status: computeStatus(a), problems: checksSummary(checks),
  };
}

app.get('/api/applications', auth, (req, res) => {
  const items = q.apps.all().map(rowToApp).map(listItem);
  items.sort((x, y) => y.status.priority - x.status.priority || x.id - y.id);
  res.json({ items });
});

function detail(a, user, lang) {
  const ai = {};
  for (const r of q.aiResults.all(a.id, lang)) ai[r.task] = { ...JSON.parse(r.result), at: r.at };
  return {
    app: a, status: computeStatus(a), checks: runChecks(a), ai, actions: allowedActions(a, user),
    history: q.history.all(a.id).map((h) => ({ ...h, ai: h.ai ? JSON.parse(h.ai) : null })),
    notice: a.notice_date ? namuna9(a) : null,
  };
}

app.get('/api/applications/:id', auth, (req, res) => {
  const a = loadApp(req.params.id);
  if (!a) return res.status(404).json({ error: 'not_found' });
  res.json(detail(a, req.user, req.query.lang === 'en' ? 'en' : 'mr'));
});

const clean = (s, n = 200) => String(s ?? '').trim().slice(0, n);
const lines = (s) => String(s || '').split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 20);

app.post('/api/applications', auth, (req, res) => {
  if (req.user.role !== 'talathi') return res.status(403).json({ error: 'not_allowed' });
  const b = req.body || {};
  if (!MUTATION_TYPES[b.type]) return res.status(400).json({ error: 'bad_type' });
  const holders = (Array.isArray(b.holders) ? b.holders : []).map((h) => ({ name: clean(h.name), area: Number(h.area) || 0 })).filter((h) => h.name);
  if (!clean(b.village) || !clean(b.survey_no) || !clean(b.applicant) || !holders.length) return res.status(400).json({ error: 'missing_fields' });

  let txn;
  if (b.type === 'inheritance') txn = { deceased: clean(b.deceased), heirs: lines(b.heirs).map((l) => { const [name, relation] = l.split(/[-–,]/).map((x) => x.trim()); return { name, relation: relation || '' }; }) };
  else if (b.type === 'loan_release') txn = { bank: clean(b.bank), noc_no: clean(b.doc_no), survey_no: clean(b.survey_no) };
  else txn = { from: lines(b.from), to: lines(b.to), area: Number(b.area) || 0, survey_no: clean(b.survey_no), doc_no: clean(b.doc_no) };

  const documents = Object.fromEntries((REQUIRED_DOCS[b.type] || []).map((k) => [k, !!b.documents?.[k]]));
  const id = transaction(() => {
    const entry_no = `FF-${q.nextEntryNo.get().n}`;
    const id = insertApp({
      entry_no, type: b.type, village: clean(b.village, 60), survey_no: clean(b.survey_no, 30), applicant: clean(b.applicant, 100),
      phone: clean(b.phone, 15), received_on: isoDay(), stage: 'scrutiny',
      record_712: { holders, total_area: holders.reduce((s, h) => s + h.area, 0), encumbrance: clean(b.encumbrance) || null },
      txn, documents, objections: [],
    });
    addHistory({ app_id: id, actor: `${req.user.name} (तलाठी)`, role: req.user.role, kind: 'create', to_stage: 'scrutiny', note: 'तलाठी कार्यालयात अर्ज प्राप्त व नोंद केली' });
    return id;
  });
  res.status(201).json({ id });
});

// Talathi ticks documents as they are received (step 1 only).
app.post('/api/applications/:id/documents', auth, (req, res) => {
  const a = loadApp(req.params.id);
  if (!a) return res.status(404).json({ error: 'not_found' });
  if (req.user.role !== 'talathi' || !['scrutiny', 'returned'].includes(a.stage)) return res.status(403).json({ error: 'not_allowed' });
  const key = String(req.body?.key);
  if (!(REQUIRED_DOCS[a.type] || []).includes(key)) return res.status(400).json({ error: 'bad_doc' });
  const documents = { ...a.documents, [key]: !!req.body.received };
  transaction(() => {
    updateApp(a.id, { documents });
    addHistory({ app_id: a.id, actor: `${req.user.name} (तलाठी)`, role: req.user.role, kind: 'document', note: `${DOCS[key].mr}: ${documents[key] ? 'प्राप्त' : 'अप्राप्त'}` });
    q.clearAi.run(a.id);
  });
  res.json(detail(loadApp(a.id), req.user, req.query.lang === 'en' ? 'en' : 'mr'));
});

// Talathi records an objection received during the notice period (step 2).
app.post('/api/applications/:id/objections', auth, (req, res) => {
  const a = loadApp(req.params.id);
  if (!a) return res.status(404).json({ error: 'not_found' });
  if (req.user.role !== 'talathi' || a.stage !== 'notice') return res.status(403).json({ error: 'not_allowed' });
  const by = clean(req.body?.by, 120), text = clean(req.body?.text, 1000);
  if (!by || !text) return res.status(400).json({ error: 'missing_fields' });
  const objections = [...a.objections, { by, text, date: isoDay() }];
  transaction(() => {
    updateApp(a.id, { objections });
    addHistory({ app_id: a.id, actor: `${req.user.name} (तलाठी)`, role: req.user.role, kind: 'objection', note: `${by}: ${text}` });
    q.clearAi.run(a.id);
  });
  res.json(detail(loadApp(a.id), req.user, req.query.lang === 'en' ? 'en' : 'mr'));
});

// AI assistance. Stored so the decision can be compared with the suggestion later.
app.post('/api/applications/:id/ai', auth, wrap(async (req, res) => {
  const a = loadApp(req.params.id);
  if (!a) return res.status(404).json({ error: 'not_found' });
  const task = String(req.body?.task);
  if (!TASKS.includes(task)) return res.status(400).json({ error: 'bad_task' });
  const lang = req.query.lang === 'en' ? 'en' : 'mr';
  const result = await runTask(task, a, runChecks(a), lang);
  const now = new Date().toISOString();
  q.saveAi.run(a.id, task, lang, JSON.stringify(result), now);
  addHistory({ app_id: a.id, actor: 'AI सहाय्यक', kind: 'ai', action: task, note: result.suggestion ? `सूचना: ${result.suggestion}` : null, ai: { task, suggestion: result.suggestion ?? null, source: result.source } });
  res.json({ task, result: { ...result, at: now } });
}));

// The worker's decision. AI never calls this.
app.post('/api/applications/:id/actions', auth, (req, res) => {
  const a = loadApp(req.params.id);
  if (!a) return res.status(404).json({ error: 'not_found' });
  const { action } = req.body || {};
  const note = clean(req.body?.note, 1000);
  const err = validateTransition(a, action, req.user, note);
  if (err) return res.status(err === 'not_allowed' ? 403 : 400).json({ error: err });

  const aiTask = { scrutiny: 'scrutiny', certification: 'certification' }[a.stage];
  const latest = aiTask && q.latestAi.get(a.id, aiTask);
  const ai = latest ? (({ suggestion, source }) => ({ suggestion: suggestion ?? null, source }))(JSON.parse(latest.result)) : null;
  const patch = transitionPatch(a, action);
  transaction(() => {
    updateApp(a.id, patch);
    addHistory({ app_id: a.id, actor: `${req.user.name} (${req.user.role === 'talathi' ? 'तलाठी' : 'मंडळ अधिकारी'})`, role: req.user.role,
      kind: 'action', action, from_stage: a.stage, to_stage: patch.stage, note: note || null, ai });
    q.clearAi.run(a.id);
  });
  res.json(detail(loadApp(a.id), req.user, req.query.lang === 'en' ? 'en' : 'mr'));
});

app.get('/api/metrics', auth, (req, res) => {
  res.json(computeMetrics(q.apps.all().map(rowToApp), q.allHistory.all()));
});

app.post('/api/demo/reset', auth, (req, res) => { seed(); res.json({ ok: true }); });

app.use('/api', (req, res) => res.status(404).json({ error: 'not_found' }));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));
app.use((err, req, res, next) => { console.error(err); res.status(500).json({ error: 'server_error' }); });

app.listen(PORT, () => console.log(`फेरफार सहाय्यक on http://localhost:${PORT} · AI: ${provider().name}`));
