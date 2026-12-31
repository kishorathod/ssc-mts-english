import { useEffect, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../db/database';
import { seedSampleQuestions } from '../db/seed';
import {
  validateCsvImport,
  validateJsonImport,
  type ImportValidationResult,
} from '../lib/importQuestions';
import type { Question } from '../schemas/question';

type ImportFormat = 'json' | 'csv';

const SAMPLE_JSON = `{
  "passages": [
    {
      "id": "my-cloze-1",
      "title": "A Walk in the Park",
      "text": "Every morning, Priya walks (1) _____ the quiet park."
    }
  ],
  "questions": [
    {
      "id": "custom-clz-01",
      "type": "cloze",
      "prompt": "Choose the best word for blank (1):",
      "options": ["through", "above", "under", "between"],
      "answer": 0,
      "explanation": "You walk \\"through\\" a park.",
      "rule": "prepositions",
      "passageId": "my-cloze-1",
      "difficulty": 1,
      "source": "user-import",
      "checked": false
    }
  ]
}`;

const SAMPLE_CSV = `id,type,prompt,option0,option1,option2,option3,answer,explanation,rule,passageId,difficulty,source,checked
custom-02,antonym,"Select the antonym of ""Bold"".",Timid,Brave,Strong,Firm,0,"""Bold"" means fearless; its opposite is ""Timid"".",vocab-antonym,,1,user-import,false`;

export function ImportPage() {
  const [format, setFormat] = useState<ImportFormat>('json');
  const [rawText, setRawText] = useState('');
  const [existingQuestions, setExistingQuestions] = useState<Question[]>([]);
  const [existingPassageCount, setExistingPassageCount] = useState(0);
  const [preview, setPreview] = useState<ImportValidationResult | null>(null);
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const refreshExisting = async () => {
    await seedSampleQuestions();
    const [questions, passageCount] = await Promise.all([
      db.questions.toArray(),
      db.passages.count(),
    ]);
    setExistingQuestions(questions);
    setExistingPassageCount(passageCount);
  };

  useEffect(() => {
    void refreshExisting();
  }, []);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRawText(text);
    if (file.name.toLowerCase().endsWith('.csv')) {
      setFormat('csv');
    } else if (file.name.toLowerCase().endsWith('.json')) {
      setFormat('json');
    }
    setPreview(null);
    setImportMessage(null);
    event.target.value = '';
  };

  const handleValidate = async () => {
    setImportMessage(null);
    const [current, passageKeys] = await Promise.all([
      db.questions.toArray(),
      db.passages.toCollection().primaryKeys(),
    ]);
    setExistingQuestions(current);
    setExistingPassageCount(passageKeys.length);
    const knownPassageIds = new Set(passageKeys.map(String));

    if (!rawText.trim()) {
      setPreview({
        validQuestions: [],
        validPassages: [],
        duplicatePassageIds: [],
        duplicates: [],
        errors: [{ row: 0, reason: 'Please paste data or upload a file first.' }],
      });
      return;
    }

    const result =
      format === 'json'
        ? validateJsonImport(rawText, current, knownPassageIds)
        : validateCsvImport(rawText, current, knownPassageIds);
    setPreview(result);
  };

  const handleImport = async () => {
    if (!preview || importing) return;
    if (preview.validQuestions.length === 0 && preview.validPassages.length === 0) return;

    setImporting(true);
    try {
      await db.transaction('rw', [db.questions, db.passages], async () => {
        if (preview.validPassages.length > 0) {
          await db.passages.bulkPut(preview.validPassages);
        }
        if (preview.validQuestions.length > 0) {
          await db.questions.bulkAdd(preview.validQuestions);
        }
      });

      setImportMessage(
        `Imported ${preview.validQuestions.length} question${preview.validQuestions.length === 1 ? '' : 's'}` +
          (preview.validPassages.length > 0
            ? ` and ${preview.validPassages.length} passage${preview.validPassages.length === 1 ? '' : 's'}`
            : '') +
          (preview.duplicates.length > 0
            ? `. Skipped ${preview.duplicates.length} duplicate${preview.duplicates.length === 1 ? '' : 's'}.`
            : '.'),
      );
      setPreview(null);
      setRawText('');
      await refreshExisting();
    } catch (err) {
      setImportMessage(
        `Import failed: ${err instanceof Error ? err.message : 'unexpected database error'}`,
      );
    } finally {
      setImporting(false);
    }
  };

  return (
    <section className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Import Questions
          </h1>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            Current bank: {existingQuestions.length} questions · {existingPassageCount} passages
          </p>
        </div>
        <Link
          to="/more"
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          Back
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        {(['json', 'csv'] as const).map((fmt) => {
          const active = format === fmt;
          return (
            <button
              key={fmt}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setFormat(fmt);
                setPreview(null);
                setImportMessage(null);
              }}
              className={`inline-flex min-h-[48px] items-center justify-center rounded-xl border text-sm font-semibold uppercase transition ${
                active
                  ? 'border-teal-600 bg-teal-600 text-white'
                  : 'border-slate-200 bg-white text-slate-800 hover:border-teal-400 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100'
              }`}
            >
              {fmt}
            </button>
          );
        })}
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <label
            htmlFor="import-file"
            className="block text-sm font-semibold text-slate-900 dark:text-slate-100"
          >
            Upload .{format} file
          </label>
          <input
            id="import-file"
            type="file"
            accept=".json,.csv,application/json,text/csv"
            onChange={(e) => void handleFileChange(e)}
            className="mt-2 block w-full text-xs text-slate-700 file:mr-3 file:min-h-[44px] file:rounded-lg file:border-0 file:bg-slate-100 file:px-4 file:text-xs file:font-semibold file:text-slate-800 hover:file:bg-slate-200 dark:text-slate-300 dark:file:bg-slate-800 dark:file:text-slate-100"
          />
        </div>

        <div>
          <label
            htmlFor="import-text"
            className="block text-sm font-semibold text-slate-900 dark:text-slate-100"
          >
            Or paste {format.toUpperCase()} content
          </label>
          <textarea
            id="import-text"
            rows={7}
            value={rawText}
            onChange={(e) => {
              setRawText(e.target.value);
              setPreview(null);
            }}
            placeholder={format === 'json' ? 'Paste JSON array here...' : 'Paste CSV with header row here...'}
            className="mt-2 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>

        <button
          type="button"
          onClick={() => void handleValidate()}
          className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl border border-teal-600 bg-teal-50 px-4 text-sm font-semibold text-teal-800 transition hover:bg-teal-100 dark:border-teal-500 dark:bg-teal-950/60 dark:text-teal-200"
        >
          Validate &amp; Preview
        </button>
      </div>

      <details className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-slate-800 dark:bg-slate-900">
        <summary className="cursor-pointer font-semibold text-slate-800 dark:text-slate-200">
          Show expected {format.toUpperCase()} format
        </summary>
        <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-100 p-2.5 text-[11px] leading-relaxed text-slate-800 dark:bg-slate-950 dark:text-slate-200">
          {format === 'json' ? SAMPLE_JSON : SAMPLE_CSV}
        </pre>
      </details>

      {importMessage && (
        <div
          role="status"
          className="rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
        >
          {importMessage}
        </div>
      )}

      {preview && (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
            Validation Summary
          </h2>

          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-lg bg-emerald-50 p-2.5 text-center dark:bg-emerald-950/50">
              <p className="text-lg font-bold text-emerald-700 dark:text-emerald-300">
                {preview.validQuestions.length}
              </p>
              <p className="text-[11px] text-emerald-800 dark:text-emerald-200">New Valid</p>
            </div>
            <div className="rounded-lg bg-amber-50 p-2.5 text-center dark:bg-amber-950/50">
              <p className="text-lg font-bold text-amber-700 dark:text-amber-300">
                {preview.duplicates.length}
              </p>
              <p className="text-[11px] text-amber-800 dark:text-amber-200">Duplicates</p>
            </div>
            <div className="rounded-lg bg-rose-50 p-2.5 text-center dark:bg-rose-950/50">
              <p className="text-lg font-bold text-rose-700 dark:text-rose-300">
                {preview.errors.length}
              </p>
              <p className="text-[11px] text-rose-800 dark:text-rose-200">Invalid</p>
            </div>
          </div>

          {(preview.validPassages.length > 0 || preview.duplicatePassageIds.length > 0) && (
            <p className="rounded-lg bg-teal-50 px-3 py-2 text-xs text-teal-900 dark:bg-teal-950/50 dark:text-teal-200">
              Passages: {preview.validPassages.length} new
              {preview.duplicatePassageIds.length > 0
                ? `, ${preview.duplicatePassageIds.length} already exist (reused)`
                : ''}
              .
            </p>
          )}

          {preview.duplicates.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                Skipped Duplicates
              </p>
              <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
                {preview.duplicates.map((dup) => (
                  <li key={`${dup.row}-${dup.id}`}>
                    Row {dup.row} ({dup.id}): duplicate by{' '}
                    {dup.reason === 'id' ? 'id' : 'prompt + options + passageId'}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {preview.errors.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                Validation Errors
              </p>
              <ul className="space-y-1 text-xs text-rose-800 dark:text-rose-200">
                {preview.errors.map((err, idx) => (
                  <li key={`${err.row}-${idx}`}>
                    {err.row > 0 ? `Row ${err.row}: ` : ''}
                    {err.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <button
            type="button"
            disabled={
              importing ||
              (preview.validQuestions.length === 0 && preview.validPassages.length === 0)
            }
            onClick={() => void handleImport()}
            className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {importing
              ? 'Importing...'
              : preview.validQuestions.length === 0 && preview.validPassages.length > 0
                ? `Import ${preview.validPassages.length} New Passage${preview.validPassages.length === 1 ? '' : 's'}`
                : `Import ${preview.validQuestions.length} Valid Question${preview.validQuestions.length === 1 ? '' : 's'}`}
          </button>
        </div>
      )}
    </section>
  );
}
