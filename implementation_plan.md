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
- **Frontend**: React 18 + TypeScript + Vite 6 + Tailwind CSS 3 + React Router 6 (`HashRouter`)
- **Storage**: IndexedDB via Dexie 4 (`questions`, `passages`, `attempts`, `reviewItems`, `mockTests`, `reports`, `settings`)
- **Validation**: Zod 3 (strict canonical `Question` and `Passage` schemas; `reports` kept in separate table)
- **Testing**: Vitest (unit tests) + Playwright (E2E at `390×844`)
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

## Dependency Audit Notes (Pending Approval)
No `--force` upgrades are run automatically. All 9 reported `npm audit` items require major version upgrades and await explicit user approval:
- **Runtime / built app (`3`)**: `zod` (3 → 4, high), `react-router` / `react-router-dom` (6 → 7, high/moderate)
- **Dev tools only (`6`)**: `vitest` (2 → 4, critical), `tinypool`, nested `vite@5.4.21`, `@vitest/mocker`, nested `esbuild@0.21.5`, `vite-node`

## Phases

### Phase 0 — Complete & Approved (commit `599e1c1`)
- Project setup, `AGENTS.md`, `.gitignore`, canonical schemas (`src/schemas/question.ts`), Dexie DB (`src/db/database.ts`), pure helpers (`scoring.ts`, `schedule.ts`, `shuffle.ts`), mobile-first shell (`Layout`, `HomePage`, placeholders), unit & E2E tests.

### Phase 1 — In Progress
- 50 original sample questions (`10` each): `spot_error`, `fill_blank`, `sentence_improvement`, `synonym`, `antonym` (all `checked: false`, `source: 'original-sample'`, `passageId: null`)
- Idempotent DB seeding + report storage (`db.reports` with `status: 'open' | 'resolved'`)
- Topic Practice quiz screen (`/practice`): type selector, count selector (`10 / 20 / 30`) with clear shortage notice, `unchecked` badge, shuffled options respecting pinned rules, instant explanation + `rule` tag, score delta (`+3 / -1 / 0`), skip/next, report-question dialog (hides question from future practice), session summary
- Unit tests for Phase 1 questions & practice session helpers + Playwright E2E test at `390×844` (light & dark mode)

### Phase 2 — Planned
- `one_word`, `idiom`, `spelling` (10 sample questions each)
- JSON/CSV import (`papaparse`) with Zod validation & duplicate detection
- Review screen (approve `checked: true`, edit unchecked, resolve reported)
- Export / restore backup (single JSON file)
- First deploy to Cloudflare Pages

### Phase 3 — Planned
- `cloze`, `comprehension` (10 questions + at least 2 passages each), `para_jumble` (10 questions)
- Passage mode UI keeping passage questions grouped

### Phase 4 — Planned
- Mistake book (auto-populated on wrong answers, `1, 3, 7, 15` day schedule)
- Vocabulary cards (from `synonym`, `antonym`, `idiom`, `one_word`, added after answered once)

### Phase 5 — Planned
- Mock test screen (25 mixed `checked: true` non-reported questions, adjustable timer default 20 min, palette, mark for review, post-test review)
- Progress screen (accuracy & avg time by type, weakest first)

### Phase 6 — Planned
- Lessons (`react-markdown` notes linked by `rule` tag)
- `active_passive`, `direct_indirect` (10 sample questions each)
- Offline PWA (`vite-plugin-pwa`)
- Final deploy check
