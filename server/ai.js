// AI assistance for each step. The model only explains and drafts; it never changes state.
// Provider order: Anthropic → Gemini → rule-based fallback (works with no key at all).

import { MUTATION_TYPES, DOCS } from './rules.js';
import { NOTICE_DAYS } from './workflow.js';

const ANTHROPIC_MODEL = process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

export function provider() {
  if (process.env.ANTHROPIC_API_KEY) return { name: 'anthropic', model: ANTHROPIC_MODEL };
  if (process.env.GEMINI_API_KEY) return { name: 'gemini', model: GEMINI_MODEL };
  return { name: 'rules', model: null };
}

export const TASKS = ['scrutiny', 'notice', 'objections', 'certification'];
const SUGGESTIONS = {
  scrutiny: ['issue_notice', 'return_applicant', 'reject'],
  certification: ['certify', 'reject', 'return_talathi'],
};

async function callLLM(system, prompt) {
  const p = provider();
  const signal = AbortSignal.timeout(25000);
  if (p.name === 'anthropic') {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', signal,
      headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: p.model, max_tokens: 1500, system, messages: [{ role: 'user', content: prompt }] }),
    });
    if (!res.ok) throw new Error(`anthropic ${res.status}`);
    const j = await res.json();
    return j.content?.map((c) => c.text || '').join('');
  }
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${p.model}:generateContent?key=${process.env.GEMINI_API_KEY}`, {
    method: 'POST', signal, headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
    }),
  });
  if (!res.ok) throw new Error(`gemini ${res.status}`);
  const j = await res.json();
  return j.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('');
}

function parseJSON(text) {
  const s = String(text || '');
  const start = s.indexOf('{'), end = s.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('no json');
  return JSON.parse(s.slice(start, end + 1));
}

// Compact case file given to the model. Names and numbers only; no free-form guessing.
function caseFile(app, checks) {
  return JSON.stringify({
    entry_no: app.entry_no, type: MUTATION_TYPES[app.type]?.en, village: app.village, survey_no: app.survey_no,
    received_on: app.received_on, notice_date: app.notice_date, applicant: app.applicant,
    record_7_12: app.record_712, transaction: app.txn,
    documents_received: Object.entries(app.documents || {}).filter(([, v]) => v).map(([k]) => DOCS[k]?.en || k),
    objections: app.objections || [],
    rule_checks: checks.map((c) => ({ ok: c.ok, severity: c.severity, finding: c.en })),
  }, null, 1);
}

const SYSTEM = (lang) => `You assist a village revenue official in Maharashtra, India, processing a mutation entry (ferfar) under Section 150 of the Maharashtra Land Revenue Code, 1966.
Rules:
- Use ONLY facts in the case file. If something is unknown, say so. Never invent names, numbers or documents.
- The rule_checks are computed facts; treat failed high-severity checks as serious.
- You only advise. The official makes the decision.
- Write all text in ${lang === 'en' ? 'simple English' : 'simple, formal Marathi (Devanagari) as used in revenue offices'}. Short sentences.
- Reply with ONE JSON object only, no markdown.`;

const PROMPTS = {
  scrutiny: (cf) => `Step 1: document scrutiny by the Talathi.\nCase file:\n${cf}\n\nReturn JSON: {"summary": "2-3 sentence summary of the case", "issues": ["each problem the Talathi must resolve, most serious first"], "suggestion": "issue_notice" | "return_applicant" | "reject", "reason": "one sentence"}.
Use "reject" only when the transferor has no recorded right in the land. Use "return_applicant" when documents are missing or details conflict.`,
  notice: (cf) => `Step 2: the Namuna 9 notice has been issued with a ${NOTICE_DAYS}-day objection period.\nCase file:\n${cf}\n\nWrite a plain-language SMS (max 300 characters) to the interested parties explaining what entry is proposed, on which land, and how and by when to object at the Talathi office. Return JSON: {"sms": "..."}`,
  objections: (cf) => `Objections were received during the notice period.\nCase file:\n${cf}\n\nReturn JSON: {"summary": "what the objector claims", "points": ["each distinct claim"], "substantive": true|false (true if it disputes title, share or heirship; false if it is only a clerical correction), "next_step": "what the official should do next, e.g. record in register of disputed cases and fix a hearing"}`,
  certification: (cf) => `Step 3: the Circle Officer decides whether to certify the entry.\nCase file:\n${cf}\n\nReturn JSON: {"brief": "3-4 sentence case brief for the officer", "suggestion": "certify" | "reject" | "return_talathi", "reasons": ["short reasons"], "order": "a short draft order (aadesh) the officer can edit, with entry no., survey no., village and decision"}`,
};

// ---------- Rule-based fallback (no API key or AI failure) ----------
const T = (lang, mr, en) => (lang === 'en' ? en : mr);

const fallback = {
  scrutiny(app, checks, lang) {
    const failed = checks.filter((c) => !c.ok);
    const high = failed.filter((c) => c.severity === 'high');
    let suggestion = 'issue_notice';
    if (high.some((c) => ['transferor_is_holder', 'deceased_is_holder', 'charge_exists'].includes(c.code))) suggestion = 'reject';
    else if (high.length) suggestion = 'return_applicant';
    const type = MUTATION_TYPES[app.type];
    return {
      summary: T(lang,
        `${app.village}, गट क्र. ${app.survey_no} — ${type.mr} नोंद. अर्जदार: ${app.applicant}. ${failed.length ? `${failed.length} मुद्दे तपासायचे आहेत.` : 'सर्व तपासण्या पूर्ण.'}`,
        `${app.village}, survey no. ${app.survey_no} — ${type.en} entry. Applicant: ${app.applicant}. ${failed.length ? `${failed.length} points to check.` : 'All checks passed.'}`),
      issues: failed.map((c) => (lang === 'en' ? c.en : c.mr)),
      suggestion,
      reason: T(lang,
        suggestion === 'issue_notice' ? 'कागदपत्रे व ७/१२ जुळतात; नमुना ९ नोटीस काढता येईल.' : suggestion === 'reject' ? 'देणाऱ्याचा ७/१२ वर हक्क दिसत नाही.' : 'अपूर्ण/विसंगत माहिती अर्जदाराकडून पूर्ण करून घ्यावी.',
        suggestion === 'issue_notice' ? 'Documents and 7/12 agree; the Namuna 9 notice can be issued.' : suggestion === 'reject' ? 'The transferor has no recorded right on the 7/12.' : 'Missing or conflicting details must be completed by the applicant.'),
    };
  },
  notice(app, checks, lang) {
    const type = MUTATION_TYPES[app.type];
    return {
      sms: T(lang,
        `सूचना: ${app.village} गट क्र. ${app.survey_no} वर ${type.mr} फेरफार क्र. ${app.entry_no} नोंदवला आहे. हरकत असल्यास ${NOTICE_DAYS} दिवसांत तलाठी कार्यालय, ${app.village} येथे लेखी/तोंडी कळवा. -तलाठी`,
        `Notice: ${type.en} mutation no. ${app.entry_no} entered for survey no. ${app.survey_no}, ${app.village}. Object within ${NOTICE_DAYS} days at the Talathi office, ${app.village}, in writing or in person. -Talathi`),
    };
  },
  objections(app, checks, lang) {
    const objs = app.objections || [];
    return {
      summary: objs.length ? T(lang, `${objs.length} हरकत प्राप्त. मजकूर खाली दिला आहे.`, `${objs.length} objection(s) received. Text below.`) : T(lang, 'हरकत नाही.', 'No objections.'),
      points: objs.map((o) => `${o.by}: ${o.text}`),
      substantive: objs.length > 0,
      next_step: T(lang,
        'हरकत तक्रारी नोंदवहीत नोंदवा; मंडळ अधिकाऱ्यांनी पक्षकारांना सुनावणीची नोटीस द्यावी.',
        'Enter it in the register of disputed cases; the Circle Officer should notify the parties for a hearing.'),
    };
  },
  certification(app, checks, lang) {
    const failed = checks.filter((c) => !c.ok && c.severity === 'high');
    const objs = app.objections || [];
    const type = MUTATION_TYPES[app.type];
    let suggestion = 'certify';
    if (failed.length) suggestion = 'return_talathi';
    if (objs.length) suggestion = null; // disputed: the officer must hear the parties; no automatic suggestion
    const reasons = [
      ...failed.map((c) => (lang === 'en' ? c.en : c.mr)),
      ...(objs.length ? [T(lang, `${objs.length} हरकत — सुनावणी घेऊन निर्णय घ्यावा`, `${objs.length} objection(s) — decide after hearing`)] : []),
      ...(!failed.length && !objs.length ? [T(lang, `नोटीस कालावधी पूर्ण, हरकत नाही, तपासण्या पूर्ण`, 'Notice period over, no objections, checks passed')] : []),
    ];
    return {
      brief: T(lang,
        `${type.mr} फेरफार क्र. ${app.entry_no}, ${app.village} गट क्र. ${app.survey_no}. अर्जदार ${app.applicant}. नोटीस दिनांक ${app.notice_date || '—'}. हरकती: ${objs.length}.`,
        `${type.en} mutation no. ${app.entry_no}, survey no. ${app.survey_no}, ${app.village}. Applicant ${app.applicant}. Notice date ${app.notice_date || '—'}. Objections: ${objs.length}.`),
      suggestion, reasons,
      order: T(lang,
        `आदेश\nफेरफार क्र. ${app.entry_no}, मौजे ${app.village}, गट क्र. ${app.survey_no}.\nकलम 150 (2) अन्वये नमुना ९ नोटीस बजावण्यात आली. विहित मुदतीत ${objs.length ? 'हरकत प्राप्त झाली, सुनावणी घेण्यात आली.' : 'कोणतीही हरकत प्राप्त झाली नाही.'}\nसबब, सदर ${type.mr} फेरफार नोंद कलम 150 (6) अन्वये प्रमाणित करण्यात येत आहे.\n\nमंडळ अधिकारी`,
        `ORDER\nMutation no. ${app.entry_no}, village ${app.village}, survey no. ${app.survey_no}.\nNamuna 9 notice was served under Section 150(2). ${objs.length ? 'Objections were received and the parties heard.' : 'No objection was received within the period.'}\nThe ${type.en} entry is therefore certified under Section 150(6).\n\nCircle Officer`),
    };
  },
};

function clean(task, out, fb) {
  const r = { ...fb, ...out };
  if (SUGGESTIONS[task] && !SUGGESTIONS[task].includes(r.suggestion)) r.suggestion = fb.suggestion ?? null;
  if (task === 'certification' && (fb.suggestion === null)) r.suggestion = r.suggestion ?? null;
  for (const k of ['issues', 'points', 'reasons']) if (k in r && !Array.isArray(r[k])) r[k] = [String(r[k])];
  return r;
}

export async function runTask(task, app, checks, lang = 'mr') {
  if (!TASKS.includes(task)) throw new Error('unknown task');
  const fb = fallback[task](app, checks, lang);
  const p = provider();
  if (p.name === 'rules') return { ...fb, source: 'rules' };
  try {
    const text = await callLLM(SYSTEM(lang), PROMPTS[task](caseFile(app, checks)));
    return { ...clean(task, parseJSON(text), fb), source: p.model };
  } catch (e) {
    console.warn('AI call failed, using rules:', e.message);
    return { ...fb, source: 'rules', degraded: true };
  }
}
