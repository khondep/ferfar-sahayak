# फेरफार सहाय्यक · Ferfar Sahayak

A Marathi-first workflow tool for **Talathis** (village revenue officers) and **Circle Officers (मंडळ अधिकारी)** in Maharashtra to process **mutation entries (फेरफार नोंद)**: the step that puts a new owner's name on the 7/12 (सातबारा) land record after a sale, gift, inheritance or loan repayment.

**Live demo:** https://ferfar-sahayak.onrender.com
*(Render free tier: the first load may take ~50 seconds to wake up.)*

**Logins** (also one-tap buttons on the login screen):

| Role | Username | Password |
|---|---|---|
| Talathi (तलाठी) | `talathi` | `talathi@123` |
| Circle Officer (मंडळ अधिकारी) | `mandal` | `mandal@123` |

**Video walkthrough:** [add link]

| Overview | Case (desktop) | Case (phone) |
|---|---|---|
| ![](docs/dashboard.png) | ![](docs/detail.png) | ![](docs/mobile.png) |

### Try it in 3 minutes
1. Log in as **talathi**. The overview is ranked by urgency: overdue first, then notices ready to forward.
2. Open **FF-1203**, then click **AI सूचना घ्या**. The AI flags the missing death certificate. Click **अर्जदाराकडे परत** (return to applicant) and pick a reason.
3. Open **FF-1205**. Its notice period is over, so click **प्रमाणनासाठी पाठवा** (send for certification).
4. Log out and log in as **mandal**. Open **FF-1206**: it has an objection, so the AI gives no suggestion and the officer must hear the parties.
5. Open **FF-1205**, get the AI case brief and draft order, then **प्रमाणित करा** (certify). The history shows every step and whether the officer agreed with the AI.
6. Use the **English** button at the top to switch languages. **डेमो डेटा पुन्हा सुरू करा** at the bottom of the overview resets the demo.

---

## 1. The problem and who it affects

Every land sale, gift, inheritance or bank-loan release in Maharashtra must be recorded as a mutation before the new holder's name appears on the 7/12. Without it, farmers cannot get crop loans, PM-KISAN, crop insurance or compensation, and cannot sell.

The legal process (Sections 149–150, Maharashtra Land Revenue Code 1966):

1. The **Talathi** makes the entry in the mutation register after checking the deed or heirship documents against the 7/12.
2. The Talathi serves the **Namuna 9 (Form IX) notice** on all interested parties and posts it at the chavadi. Parties have **15 days** to object. Objections go to the register of disputed cases.
3. The **Circle Officer** certifies the entry under Section 150(6), or rejects it, after the window closes, hearing the parties if there is a dispute.

The Right to Public Services Act gives **30 days** for this. In practice:

- One Talathi covers several villages (a *saja*), works from the field, and tracks cases in registers and e-Ferfar screens that don't say *what to do next*.
- Cases miss the 30-day limit because nobody sees which notice windows have closed or which cases are about to go overdue.
- The most common errors are clerical but serious: a seller's name written differently from the 7/12, an area sold larger than what the seller holds, a co-holder or a married daughter left out of the heir list. These lead to RTS appeals to the SDO months later.

**Who it affects:** farmers and buyers waiting for their names on the 7/12; Talathis and Circle Officers carrying the caseload; SDOs hearing appeals caused by bad entries.

## 2. What the application does

**Overview (आधी हे पहा).** Each worker opens to *their* queue, ranked by what needs attention first: cases overdue against the 30-day limit, then notice windows that have closed (ready to forward), then cases returned by the Circle Officer, then objections, then the rest. Each card shows days left, a progress bar of the 30 days, and plain tags (मुदत संपली, नोटीस कालावधी पूर्ण, हरकत …).

**Workflow (3 steps + decision):**

| Step | Who | What happens | Exits |
|---|---|---|---|
| 1. छाननी (Scrutiny) | Talathi | Tick documents received; automatic rule checks of the deed against the 7/12 | **नोटीस काढा** (issue notice) · **अर्जदाराकडे परत** (return to applicant, reason required) · **नामंजूर** (reject, reason required) |
| 2. नोटीस व हरकत (Notice & objections) | Talathi | Namuna 9 notice generated; objections recorded; 15-day countdown | **प्रमाणनासाठी पाठवा** (send for certification; blocked until 15 days pass) · **पुन्हा छाननीला** (back to scrutiny) |
| 3. प्रमाणन (Certification) | Circle Officer | Case brief, objections, draft order | **प्रमाणित** (certify) · **नामंजूर** (reject) · **तलाठ्याकडे परत** (return to Talathi, reason required) |

The server enforces the rules: only the right role can act at each stage, a reject or return needs a reason, and an entry cannot be forwarded before the 15-day objection window closes.

**History (इतिहास).** Every event is logged with who did it, when, and any remarks: entry received, documents ticked, AI suggestion requested, objection recorded, decision taken. Each decision also stores what the AI suggested at that moment and is tagged *AI शी सहमत* (agreed with AI) or *AI पेक्षा वेगळा निर्णय* (decided differently).

Also included: a new walk-in entry form (inheritance cases often start at the Talathi office), a printable Namuna 9 notice, a Marathi/English toggle and a demo reset.

## 3. Where AI helps, and where it deliberately doesn't

The design principle: **plain-code checks establish the facts; AI explains, summarises and drafts; the officer decides.**

| Step | What the AI does | Why it helps |
|---|---|---|
| 1. Scrutiny | Summarises the case, lists issues by severity, suggests an action (notice / return / reject) with a reason | The Talathi gets a second reader on every file. Name mismatches, an area larger than the holding, and missing co-holders or daughters are the errors that cause appeals later |
| 2. Notice | Drafts a plain-Marathi **SMS** to the interested parties | The legal notice is formal and posted at the chavadi; a simple SMS actually reaches people and tells them how to object |
| 2–3. Objections | Summarises each objection and classifies it as **हक्काबाबत वाद** (disputes title, share or heirship) or **फक्त लेखन दुरुस्ती** (clerical only), with a next step | Separates objections that need a hearing from spelling fixes |
| 3. Certification | Writes a case brief, a suggestion and a **draft order (आदेश)** that the officer edits | Circle Officers certify many entries; a ready brief and draft order cut the time per file |

Where AI is **not** used, on purpose:
- **Rule checks** (documents, survey number, transferor is a holder, area, co-holders, existing loan charge, daughters in the heir list) are plain code in `server/rules.js`. They are given to the model as facts, so it cannot decide that a missing document is fine.
- **The Namuna 9 notice** is a fixed template, because statutory wording should not vary between cases.
- **If there is an objection, the AI gives no certification suggestion.** A disputed case needs a hearing, not a model's opinion.
- **AI can never change a case's status.** Only the decision endpoint can, and only when a logged-in officer presses a button and confirms.

**Providers:** Google Gemini (`GEMINI_API_KEY`) or Anthropic (`ANTHROPIC_API_KEY`). If there is no key, or the API fails or times out, a rule-based assistant fills in the same fields, so the tool never blocks a worker. Every suggestion shows its source.

## 4. Measuring impact

The app logs everything these metrics need. The **कामगिरी** (performance) panel on the overview shows the first four live.

| Metric | Why it matters | Target |
|---|---|---|
| Median days from receipt to decision | Core service speed | Down from baseline |
| % decided within 30 days (RTS limit) | Legal compliance | Above 90% |
| Open cases overdue | Backlog health | Near zero |
| Returns per case (to applicant or to Talathi) | Rework caused by weak scrutiny | Down |
| AI agreement rate and **override reasons** | Whether the AI is useful or noise; overrides show where prompts or rules are wrong | Track it, don't maximise it: 100% agreement would suggest rubber-stamping |
| RTS appeals per 100 certified entries (from SDO records) | Quality of decisions, the outcome that matters most | Down |

**How to evaluate it:** pilot the tool in one circle (मंडळ) for 8 weeks, with a similar neighbouring circle as the control. Compare the metrics above for both circles against their previous 3 months of e-Ferfar data. Add a short survey for Talathis on time spent per file.

**Why it should work:** most delays come from poor *visibility* (not knowing which notice windows have closed or which cases are about to go overdue) and from *rework* (errors found late). The priority queue fixes the first directly. The rule checks and AI scrutiny catch errors at step 1, when fixing them costs a phone call instead of an appeal. The tool adds no steps beyond what the law already requires.

## 5. Technical decisions

- **Node 22 + Express + built-in `node:sqlite`.** One small dependency, no native build, starts in under a second on a free host. SQLite is enough for one office's caseload and keeps the app a single deployable unit.
- **No frontend framework or build step.** Plain ES modules, about 40 KB in total. Field staff use low-cost Android phones on patchy mobile data; a small page loads fast and is easy for a government team to maintain.
- **Workflow as data** (`server/workflow.js`): stages, roles and actions are defined in a table. The guards (role, reason, 15-day window) and the priority score are pure functions with unit tests.
- **Rules kept separate from AI** (`server/rules.js` and `server/ai.js`), with a graceful fallback. AI results are stored per case and step, so each decision can be compared with the suggestion the officer saw.
- **Auth:** scrypt-hashed passwords, HMAC-signed HttpOnly cookie sessions, and server-side role checks on every action.
- **Field-friendly UI:** Marathi by default (Mukta font), 44–52 px touch targets, a sticky decision bar within thumb reach, one-tap reason chips so little typing is needed, a confirmation before every decision, and colour always paired with a text label.
- **Demo data** is dated relative to today, so overdue, ready and running cases always exist. All names and records are fictional.

**What I'd add next:** an offline queue (service worker) for areas without signal, voice input for objections, integration with e-Ferfar and Index II feeds, an SMS gateway, a Tehsildar dashboard across circles, and audit export.

## 6. Run locally

Requires **Node 22.13+**.

```bash
git clone https://github.com/khondep/ferfar-sahayak.git
cd ferfar-sahayak
npm install
cp .env.example .env    # optional: add GEMINI_API_KEY and GEMINI_MODEL
npm start               # http://localhost:3000
npm test                # 10 unit tests (workflow, rules, AI fallback)
```

Without an API key, the app uses rule-based suggestions. Set `DB_PATH=./ferfar.db` in `.env` to keep data across restarts; by default the database is in memory and reseeded on start.

## 7. Deploy (Render, free)

1. On Render, choose **New → Blueprint** and select this repo (it uses `render.yaml`).
2. Under **Environment**, set `GEMINI_API_KEY` and `GEMINI_MODEL`.
3. Open the URL and log in with the demo accounts.

## Project structure

```
server/
  index.js     routes, auth, API
  workflow.js  stages, roles, guards, priority, metrics (pure functions)
  rules.js     plain-code document and record checks
  ai.js        LLM prompts, providers, rule-based fallback
  notice.js    Namuna 9 notice template
  db.js        SQLite schema and queries
  seed.js      demo data
public/        index.html, app.js, i18n.js (Marathi/English), style.css
test/          node:test unit tests
```
