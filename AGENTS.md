# AGENTS.md — SSC MTS English Prep App

Single-user, mobile-first, offline-capable web app for preparing for the English Language and Comprehension section of the SSC MTS exam. No backend, no login, no paid services, no AI API calls.

## Exam Facts
- **Questions per mock test**: 25
- **Total marks**: 75
- **Options per question**: 4 (0-indexed: `0`, `1`, `2`, `3`)
- **Scoring**: `+3` correct, `-1` wrong, `0` skipped
- **Level**: Class 10 English
- **Default mock timer**: 20 minutes (adjustable)

## Question Types (13)
- **Single question (10)**: `spot_error`, `fill_blank`, `sentence_improvement`, `synonym`, `antonym`, `one_word`, `idiom`, `spelling`, `active_passive`, `direct_indirect`
- **Passage based (2)**: `cloze`, `comprehension`
- **Ordering (1)**: `para_jumble`

## Data Schema
Canonical `Question` shape (do not pollute with UI/operational fields):
```json
{
  "id": "string",
  "type": "QuestionType",
  "prompt": "string",
  "options": ["opt0", "opt1", "opt2", "opt3"],
  "answer": 0,
  "explanation": "string",
  "rule": "string",
  "passageId": null,
  "difficulty": 1,
  "source": "original-sample",
  "checked": false
}
```
Passages are stored separately: `{ id, title, text }`.
- `passageId` is required for `cloze` and `comprehension`, and `null` for all other types.
- `reports` are stored in a separate IndexedDB table (`status: 'open' | 'resolved'`) so flagging a question hides it until fixed without mutating the canonical Question format.

## Content & Behavior Rules
- Start with **10 original sample questions per type** and **at least 2 passages each** for `cloze` and `comprehension`.
- Never copy questions from books or coaching sites.
- Never label a question as a previous year question (PYQ) unless supplied by the user.
- Every agent-written sample question must be marked `checked: false` and display an **`unchecked`** label in practice.
- Every question must have **exact one correct answer** (`0–3`) and an **explanation**.
- Provide a **Review screen** to approve (`checked: true`), edit unchecked questions, and resolve reported questions.
- **Too few questions in topic practice (10 / 20 / 30)**: start with the available count and clearly tell the user.
- **Option shuffling**: shuffle answer options when presenting a question, *except* for `spot_error` and any `"No error"` or `"No improvement"` option, which keep their original position. Scoring must always follow the shuffled answer index.
- **Import duplicate detection**: detect duplicates by `id`, OR by normalized `(prompt + options + passageId)`. Never detect by `prompt` alone.
- **Mock tests**: use `checked: true` (and non-reported) questions only; include a mix of all available types with passage questions kept together. Do not claim it matches the official SSC MTS distribution. If fewer than 25 are available, clearly tell the user how many are available. No explanations during the test.
- **Mistake book & Vocabulary cards**: shared spaced-repetition schedule of `1, 3, 7, 15` days → `mastered`.
  - Answering correctly **on or after** the due date advances to the next stage.
  - Answering correctly **before** the due date does **not** advance the stage.
  - Answering wrongly **always** resets the item to day 1.
- **Vocabulary cards**: built from `synonym`, `antonym`, `idiom`, and `one_word` questions; add a word only after the user has answered it once.
- **Report wrong question**: hides the question from practice, mocks, and cards until fixed.

## Tech Choices
- **Framework**: React + TypeScript + Vite
- **Styling**: Tailwind CSS (mobile-first, light & dark mode, large tap targets ≥ 44×44 px)
- **Routing**: React Router (`HashRouter`) for clean static hosting on Cloudflare Pages
- **Storage**: IndexedDB via Dexie
- **Validation**: Zod (imports, backup restores, core schemas)
- **CSV parsing** (Phase 2): `papaparse`
- **Markdown rendering** (Phase 6): `react-markdown`
- **Offline PWA** (Phase 6): `vite-plugin-pwa`
- **Testing**: Vitest (unit tests) + Playwright (phone width `390×844` checks)
- **Package manager**: `npm`
- **Hosting**: Cloudflare Pages (first deploy in Phase 2)
- **No** backend, login, paid services, or AI API calls.

## Phases
0. Setup, `AGENTS.md`, data schema, folder structure, pure helpers (`scoring`, `schedule`, `shuffle`), mobile-first shell
1. Quiz screen with `spot_error`, `fill_blank`, `sentence_improvement`, `synonym`, `antonym` + report button
2. `one_word`, `idiom`, `spelling`, JSON/CSV import, review screen, export/restore, first deploy to Cloudflare Pages
3. `cloze`, `comprehension`, `para_jumble`, passage mode
4. Mistake book, vocabulary cards (added after answered once)
5. Mock test, progress screen
6. Lessons (Markdown notes linked by `rule` tag), `active_passive`, `direct_indirect`, offline PWA, final deploy check

## Workflow Rules
- Build **one phase at a time**.
- Do **not** add unrequested features. Ask if anything is unclear.
- Unit-test scoring, review schedule (including early-correct guard & wrong reset), option shuffling, import validation, and duplicate detection.
- After each phase: run Vitest, run `npm run build`, check screens in Playwright at phone width (`390×844`), explain how to try it, and wait for user approval.
