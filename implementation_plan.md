# Implementation Plan — SSC MTS English Prep App

> Note: Created from `AGENTS.md` and current session approvals (the earlier draft file was not present in the repository). Please review and edit if any prior customization needs to be added.

Single-user, mobile-first, offline-capable web app for preparing for the English Language and Comprehension section of the SSC MTS exam. No backend, no login, no paid services, no AI API calls.

## Exam Facts & Constraints
- **Questions per mock test**: 25 (75 marks)
- **Scoring**: `+3` correct, `-1` wrong, `0` skipped
- **Options per question**: 4 (0-indexed: `0–3`)
- **Level**: Class 10 English
- **Default mock timer**: 20 minutes (adjustable)
- **Viewport target**: Mobile-first (`390×844`), light & dark mode, tap targets `>= 44×44 px`

## Core Architecture
- **Frontend**: React 18 + TypeScript + Vite 6 + Tailwind CSS 3 + React Router 7 (`HashRouter`)
- **Storage**: IndexedDB via Dexie 4 (`questions`, `passages`, `attempts`, `reviewItems`, `mockTests`, `reports`, `settings`)
- **Validation**: Zod 4 (strict canonical `Question` and `Passage` schemas; `reports` kept in separate table)
- **CSV Parsing**: `papaparse` (Phase 2)
- **Testing**: Vitest 4 (unit tests) + Playwright (E2E at `390×844`)
- **Hosting**: Static build deployed to Cloudflare Pages (Phase 2)

## Data & Behavior Rules
- Canonical `Question`: `{ id, type, prompt, options, answer, explanation, rule, passageId, difficulty, source, checked }`
- `passages`: `{ id, title, text }`; `passageId` required for `cloze` & `comprehension`, `null` for all others
- `reports`: `{ id, questionId, note, status: 'open' | 'resolved', createdAt, resolvedAt }` — reporting hides a question without mutating canonical fields
- Start with 10 original sample questions per type (`checked: false`, marked `unchecked` in practice) and at least 2 passages each for `cloze` and `comprehension`
- Option shuffling keeps `spot_error` and any `"No error"` / `"No improvement"` option pinned at its original index; scoring always follows the shuffled index
- Too few questions in topic practice (`10 / 20 / 30`): start with available count and clearly notify the user
- Import duplicate detection: by `id` OR normalized `(prompt + options + passageId)` (never `prompt` alone)
- Spaced-repetition schedule (shared by Mistake Book & Vocab Cards): `1, 3, 7, 15` days → `mastered`
  - Correct on/after due date advances stage
  - Correct before due date does NOT advance stage
  - Wrong ALWAYS resets to day 1 (`stage: 0`)
- Vocabulary cards built from `synonym`, `antonym`, `idiom`, `one_word` — added only after answered once
- Mock tests: `checked: true` and non-reported questions only, passage groups kept together, no explanations during test

## Dependency Audit Notes — Resolved
All 9 `npm audit` findings were resolved via individual approved major upgrades (no `--force`):
- `vitest@4.1.12` (commit `016e438`) — resolved 6 dev-only advisories
- `zod@4.6.7` (commit `99ca3ad`) — resolved `GHSA-mrhx-c7xc-m3w5`
- `react-router-dom@7.18.8` (commit `dd328bc`) — resolved `react-router` advisories
- Post-upgrade `npm audit`: **0 vulnerabilities**

## Phases

### Phase 0 — Complete & Approved (commit `599e1c1`)
- Project setup, `AGENTS.md`, `.gitignore`, canonical schemas (`src/schemas/question.ts`), Dexie DB (`src/db/database.ts`), pure helpers (`scoring.ts`, `schedule.ts`, `shuffle.ts`), mobile-first shell (`Layout`, `HomePage`, placeholders), unit & E2E tests.

### Phase 1 — Complete & Approved (commit `0868d9f`)
- 50 original sample questions (`10` each): `spot_error`, `fill_blank`, `sentence_improvement`, `synonym`, `antonym` (all `checked: false`, `source: 'original-sample'`, `passageId: null`)
- Idempotent atomic DB seeding + report storage (`db.reports` with `status: 'open' | 'resolved'`)
- Topic Practice quiz screen (`/practice`): type selector, count selector (`10 / 20 / 30`) with clear shortage notice, `unchecked` badge, shuffled options respecting pinned rules, instant explanation + `rule` tag, score delta (`+3 / -1 / 0`), skip/next, report-question dialog (hides question from future practice), session summary
- Unit tests for Phase 1 questions & practice session helpers + Playwright E2E test at `390×844` (light & dark mode)

### Phase 2 — Complete & Approved (commit `69eefb0`, deployed)
- `one_word`, `idiom`, `spelling` (10 original sample questions each, all `checked: false`)
- JSON/CSV import (`papaparse`) with Zod validation & duplicate detection (by `id` OR normalized `prompt + options + passageId`; never `prompt` alone)
- Review screen (approve `checked: true`, edit unchecked, resolve reported)
- Export / restore backup (single JSON file, Zod-validated — must work before deployment)
- First deploy to Cloudflare Pages (completed by user)

### Phase 3 — Complete & Approved (commit `50dfee9`, pushed)
- `cloze`, `comprehension` (10 questions + 2 passages each), `para_jumble` (10 questions)
- Passage mode UI keeping passage questions grouped together with collapsible passage card
- Non-destructive seeding so existing users receive new passages/questions without losing progress, edits, or approvals
- Passage support across import, review/edit, and backup/restore validation

### Phase 4 — Complete & Approved (commit `2ade3be`, pushed)
- Mistake book (auto-populated on wrong answers including passage questions; skipped questions never added; shows passage during review; reported questions stay hidden)
- Vocabulary cards (from `synonym`, `antonym`, `idiom`, `one_word`, added only after answered once)
- Shared `1, 3, 7, 15` day → `mastered` review schedule with early-correct guard and wrong reset
- Backup & restore preserve full `reviewItems` schedule (verified with controllable clock tests)

### Phase 5 — Complete & Approved (commit `9946ebe`, pushed)
- Mock test screen (up to 25 mixed `checked: true` non-reported questions, passage questions kept together intact even when filling 25, adjustable timer default 20 min, wall-clock timer surviving refresh/lock/app switch, unfinished mock resume, single idempotent auto-submit, palette, mark for review, no explanations during test, post-test review)
- Mock submit integration: wrong answers → Mistake Book, skipped → ignored, answered vocab → Vocab Cards
- Progress screen (`/more/progress`: accuracy & avg time by type weakest first, mock score history)

### Phase 6 — Complete & Approved (commit `7fda0f1`, pushed)
- Grammar lessons (`react-markdown`) linked by `rule` tag — all 17 rule tags covered (`/more/lessons`, `/more/lessons/:rule`), plus missing-rule detection
- `active_passive`, `direct_indirect` (10 original sample questions each, `checked: false`, added non-destructively → 130 total across all 13 types)
- Offline PWA (`vite-plugin-pwa`, `registerType: 'prompt'`, `skipWaiting: false` — never auto-reloads or interrupts an active mock test)
- Rollup `manualChunks` splitting to eliminate bundle size warnings
- Note: `vite-plugin-pwa` introduces 4 dev-only moderate audit warnings (`workbox-build` → `glob` → `minimatch`); 0 production vulnerabilities.

### Previous Year Papers Mode — In Progress
- Import one paper at a time with `name`, `year`, `date`, `shift`, and exactly 25 questions in original order with original option order
- Duplicate paper rejection (`id` or normalized `name + year + date + shift`)
- Repeated questions across papers preserved (linked to existing record or scoped ID on collision)
- Unknown question types and missing lesson tags explicitly reported, never silently dropped
- Timed mock attempt (`+3 / -1 / 0`), resume/wall-clock timer, single auto-submit, post-test review, wrong answers → Mistake Book, skipped excluded
- Best score and attempt count per paper
- Whole-paper answer-key verification (`/papers/:paperId/verify`) before marking paper checked
- Included in Backup & Restore (v2 with v1 backward compatibility); zero paper content in source code, git, or deployed bundle
