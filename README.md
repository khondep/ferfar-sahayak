# फेरफार सहाय्यक · Ferfar Sahayak

A Marathi-first workflow tool for **Talathis** (village revenue officers) and **Circle Officers (मंडळ अधिकारी)** in Maharashtra to process **mutation entries (फेरफार नोंद)**: the step that puts a new owner's name on the 7/12 (सातबारा) land record after a sale, gift, inheritance or loan repayment.

**Live demo:** `<https://ferfar-sahayak.onrender.com>`  
**Logins:** Talathi `talathi` / `talathi@123` · Circle Officer `mandal` / `mandal@123` (also one-tap buttons on the login screen)

| Overview | Case (desktop) | Case (phone) |
|---|---|---|
| ![](docs/dashboard.png) | ![](docs/detail.png) | ![](docs/mobile.png) |

---

## 1. The problem and who it affects

Every land sale, gift, inheritance or bank-loan release in Maharashtra must be recorded as a mutation before the new holder's name appears on the 7/12. Without it, farmers cannot get crop loans, PM-KISAN, crop insurance or compensation, and cannot sell.

The legal process (Sections 149–150, Maharashtra Land Revenue Code 1966):

1. **Talathi** makes the entry in the mutation register after checking the deed / heirship documents against the 7/12.
2. Talathi serves the **Namuna 9 (Form IX) notice** on all interested parties and posts it at the chavadi. Parties have **15 days** to object. Objections go to the register of disputed cases.
3. **Circle Officer** certifies the entry under Section 150(6) — or rejects it — after the window closes, hearing the parties if there is a dispute.

The Right to Public Services Act gives **30 days** for this. In practice:

- One Talathi holds several villages (a *saja*), works from the field, and tracks cases in registers and e-Ferfar screens that don't say *what to do next*.
- Cases miss the 30-day limit because nobody sees which notice windows have closed or which ones are about to go overdue.
- The most common errors are clerical but serious: seller's name written differently from the 7/12, area sold larger than what the seller holds, a co-holder or a married daughter left out of the heir list. These lead to appeals (RTS appeals to the SDO) months later.

**Who it affects:** farmers and buyers waiting for their names on the 7/12; Talathis and Circle Officers carrying the caseload; SDOs hearing appeals caused by bad entries.

## 2. What the application does

**Overview (आधी हे पहा).** Each worker opens to *their* queue, ranked by what needs attention first: overdue against the 30-day limit → notice windows that have closed (ready to forward) → cases returned by the Circle Officer → objections → the rest. Each card shows days left, a progress bar of the 30 days, and plain tags (मुदत संपली, नोटीस कालावधी पूर्ण, हरकत …).

**Workflow (3 steps + decision):**

| Step | Who | What happens | Exits |
|---|---|---|---|
| 1. छाननी (Scrutiny) | Talathi | Tick documents received; automatic rule checks of deed vs 7/12 | **नोटीस काढा** (issue notice) · **अर्जदाराकडे परत** (return to applicant, reason required) · **नामंजूर** (reject, reason required) |
| 2. नोटीस व हरकत | Talathi | Namuna 9 notice generated; record objections; 15-day countdown | **प्रमाणनासाठी पाठवा** (blocked until 15 days pass) · **पुन्हा छाननीला** |
| 3. प्रमाणन (Certification) | Circle Officer | Case brief, objections, draft order | **प्रमाणित** (certify) · **नामंजूर** (reject) · **तलाठ्याकडे परत** (return, reason required) |

The rules are enforced on the server: only the right role can act at each stage, reject/return need a reason, and an entry cannot be forwarded before the 15-day objection window closes.

**History (इतिहास).** Every event — received, documents ticked, AI suggestion requested, objection recorded, decision — is logged with who, when and remarks. Each decision also stores what the AI suggested at that moment and is tagged *AI शी सहमत* (agreed) or *AI पेक्षा वेगळा निर्णय* (overrode).

Also: new walk-in entry form (inheritance cases often start at the Talathi office), printable Namuna 9 notice, Marathi / English toggle, demo reset.

## 3. Where AI helps — and where it deliberately doesn't

The design principle: **deterministic checks decide what is true; AI explains, summarises and drafts; the officer decides.**

| Step | AI does | Why it helps |
|---|---|---|
| 1. Scrutiny | Summarises the case and lists issues in priority order, with a suggested action (notice / return / reject) and a reason | The Talathi gets a second reader on every file. Name mismatches (initials, spellings), area > holding, missing co-holders or daughters in heir lists are the errors that cause appeals later |
| 2. Notice | Drafts a plain-Marathi **SMS** to interested parties | The legal notice is formal and posted at the chavadi; an SMS in simple language actually reaches people and tells them how to object |
| 2/3. Objections | Summarises each objection and classifies it as **हक्काबाबत वाद** (disputes title/share/heirship) vs **फक्त लेखन दुरुस्ती** (clerical) with a next step | Separates objections needing a hearing from spelling fixes |
| 3. Certification | Case brief for the officer + suggestion + **draft order (आदेश)** the officer edits | Circle Officers certify dozens of entries; a ready brief and draft order cut the time per file |

Where AI is **not** used, on purpose:
- **Rule checks** (documents, survey no., transferor is a holder, area, co-holders, existing charge, daughters in heir list) are plain code (`server/rules.js`). They are fed to the model as facts, so it cannot "decide" that a missing document is fine.
- **The Namuna 9 notice** is a fixed template — statutory wording should not vary between cases.
- **When there is an objection, the AI gives no certification suggestion** — a disputed case needs a hearing, not a model's opinion.
- **AI can never change state.** Only the decision endpoint does, and only when a logged-in officer presses a button and confirms.

**Providers:** Anthropic (`ANTHROPIC_API_KEY`) or Google Gemini (`GEMINI_API_KEY`, has a free tier). With no key, or if the API fails or times out, a rule-based assistant produces the same fields, so the tool never blocks a worker. The source is shown on every suggestion.

## 4. Measuring impact

The app logs everything needed; the **कामगिरी** panel on the overview shows the first four live.

| Metric | Why it matters | Target |
|---|---|---|
| Median days from receipt to decision | Core service speed | Down from baseline |
| % decided within 30 days (RTS) | Legal compliance | > 90% |
| Open cases overdue | Backlog health | Near 0 |
| Returns per case (back to applicant / to Talathi) | Rework from poor scrutiny | Down |
| AI agreement rate and **override reasons** | Whether AI is useful or noise; overrides show where prompts or rules are wrong | Track, don't maximise — 100% agreement would suggest rubber-stamping |
| RTS appeals per 100 certified entries (from SDO records) | Quality of decisions — the outcome that matters most | Down |

**How to run the evaluation:** pilot in one circle (मंडळ) for 8 weeks with a matched neighbouring circle as control; compare the metrics above against the previous 3 months of e-Ferfar data for both. Add a 5-question survey for Talathis on time spent per file.

**Why it should work:** the delays are mostly about *visibility* (not knowing which notice windows closed, which cases are about to go overdue) and *rework* (errors found late). The priority queue addresses the first directly. The rule checks + AI scrutiny catch errors at step 1, when fixing them costs a phone call instead of an appeal. Nothing in the tool adds steps the law doesn't already require.

## 5. Technical decisions

- **Node 22 + Express + built-in `node:sqlite`.** One small dependency (Express), no native build, starts in under a second on a free host. SQLite is enough for one office's caseload and keeps a single deployable unit.
- **No frontend framework or build step.** Plain ES modules, ~40 KB total. Field staff use cheap Android phones on patchy 3G/4G; a small page loads fast and is easy for a government team to maintain.
- **Workflow as data** (`server/workflow.js`): stages, roles and actions are a table; guards (role, reason, 15-day window) and the priority score are pure functions with unit tests.
- **Rules separate from AI** (`server/rules.js` vs `server/ai.js`), with graceful fallback; AI results are stored per case/step so a decision can be compared with the suggestion shown.
- **Auth:** scrypt-hashed passwords, HMAC-signed HttpOnly cookie sessions, server-side role checks on every action.
- **Field-friendly UI:** Marathi by default (Mukta font), 44–52 px touch targets, sticky decision bar within thumb reach, one-tap reason chips so little typing is needed, confirmation before every decision, colour plus text labels (not colour alone), Devanagari dates.
- **Demo data** is relative to today, so overdue / ready / running cases always exist. All names and records are fictional.

**What I'd add next:** offline queue (service worker) for areas without signal, voice input for objections, integration with e-Ferfar / Index II feeds, SMS gateway, Tehsildar dashboard across circles, and audit export.

## 6. Run locally

```bash
git clone <repo-url> && cd ferfar-sahayak
npm install
cp .env.example .env     # optional: add GEMINI_API_KEY or ANTHROPIC_API_KEY
npm start                # http://localhost:3000
npm test                 # 10 unit tests (workflow, rules, fallback)
```
Requires Node 22.13+. Set `DB_PATH=./ferfar.db` to keep data across restarts (default is in-memory, reseeded on start).

## 7. Deploy (Render, free)

1. Push to GitHub → Render → **New → Blueprint** → select the repo (uses `render.yaml`).
2. Optionally set `GEMINI_API_KEY` (or `ANTHROPIC_API_KEY`) in the service's Environment tab.
3. Open the URL and log in with the demo accounts.

## Project structure

```
server/
  index.js     routes, auth, API
  workflow.js  stages, roles, guards, priority, metrics (pure)
  rules.js     deterministic document & record checks
  ai.js        LLM prompts, providers, rule-based fallback
  notice.js    Namuna 9 notice template
  db.js        SQLite schema & queries
  seed.js      demo data
public/        index.html, app.js, i18n.js (Marathi/English), style.css
test/          node:test unit tests
```
