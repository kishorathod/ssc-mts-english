import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../db/database';
import { seedSampleQuestions } from '../db/seed';
import {
  exportDatabaseBackup,
  getBackupCounts,
  parseBackupJson,
  restoreDatabaseBackup,
  type BackupCounts,
  type BackupPayload,
} from '../lib/backup';
import {
  checkStoragePersistence,
  requestPersistentStorage,
  type StoragePersistenceStatus,
} from '../lib/storagePersistence';

export function BackupPage() {
  const [counts, setCounts] = useState<BackupCounts>({
    questions: 0,
    passages: 0,
    attempts: 0,
    reviewItems: 0,
    mockTests: 0,
    papers: 0,
    reports: 0,
    settings: 0,
  });
  const [pendingRestore, setPendingRestore] = useState<BackupPayload | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [storageStatus, setStorageStatus] =
    useState<StoragePersistenceStatus | null>(null);
  const [busy, setBusy] = useState(false);

  const loadCounts = useCallback(async () => {
    await seedSampleQuestions();
    const [questions, passages, attempts, reviewItems, mockTests, papers, reports, settings] =
      await Promise.all([
        db.questions.count(),
        db.passages.count(),
        db.attempts.count(),
        db.reviewItems.count(),
        db.mockTests.count(),
        db.papers.count(),
        db.reports.count(),
        db.settings.count(),
      ]);
    setCounts({
      questions,
      passages,
      attempts,
      reviewItems,
      mockTests,
      papers,
      reports,
      settings,
    });
  }, []);

  useEffect(() => {
    void loadCounts();
    void checkStoragePersistence().then(setStorageStatus);
  }, [loadCounts]);

  const handleRequestPersistence = async () => {
    const next = await requestPersistentStorage();
    setStorageStatus(next);
  };

  const handleExport = async () => {
    setBusy(true);
    setStatusMessage(null);
    setRestoreError(null);
    try {
      const payload = await exportDatabaseBackup();
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const dateStamp = payload.exportedAt.slice(0, 10);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `ssc-mts-backup-${dateStamp}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setStatusMessage(
        `Exported backup with ${payload.questions.length} questions, ${payload.passages.length} passages, ${payload.papers.length} papers, ${payload.attempts.length} attempts, ${payload.reviewItems.length} review items, and ${payload.reports.length} reports.`,
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSelectRestoreFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setStatusMessage(null);
    setRestoreError(null);
    setPendingRestore(null);

    const text = await file.text();
    const parsed = parseBackupJson(text);
    if (!parsed.ok) {
      setRestoreError(parsed.error);
    } else {
      setPendingRestore(parsed.data);
    }
    event.target.value = '';
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore || busy) return;
    setBusy(true);
    setRestoreError(null);
    setStatusMessage(null);
    try {
      await restoreDatabaseBackup(pendingRestore);
      const restoredCounts = getBackupCounts(pendingRestore);
      setPendingRestore(null);
      await loadCounts();
      setStatusMessage(
        `Backup restored: ${restoredCounts.questions} questions, ${restoredCounts.passages} passages, ${restoredCounts.papers} papers, ${restoredCounts.attempts} attempts, ${restoredCounts.reviewItems} review items, and ${restoredCounts.reports} reports.`,
      );
    } catch (err) {
      setRestoreError(
        `Restore failed (database left unchanged): ${err instanceof Error ? err.message : 'unknown error'}`,
      );
    } finally {
      setBusy(false);
    }
  };

  const pendingCounts = pendingRestore ? getBackupCounts(pendingRestore) : null;

  return (
    <section className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Backup &amp; Restore
          </h1>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            Single-file JSON backup for all local IndexedDB tables.
          </p>
        </div>
        <Link
          to="/more"
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          Back
        </Link>
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
            Storage Protection
          </h2>
          {storageStatus && (
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                storageStatus === 'persisted'
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
              }`}
            >
              {storageStatus === 'persisted'
                ? 'Persistent'
                : storageStatus === 'not-persisted'
                  ? 'Not guaranteed'
                  : 'Browser managed'}
            </span>
          )}
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          {storageStatus === 'persisted'
            ? 'Your browser granted persistent storage to help protect approvals and progress from automatic cleanup.'
            : 'Some browsers may clear IndexedDB after inactivity or low disk space. Request persistent storage and keep a JSON backup.'}
        </p>
        {storageStatus === 'not-persisted' && (
          <button
            type="button"
            onClick={() => void handleRequestPersistence()}
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-teal-600 bg-teal-50 px-4 text-xs font-semibold text-teal-800 hover:bg-teal-100 dark:border-teal-500 dark:bg-teal-950/60 dark:text-teal-200"
          >
            Request Persistent Storage
          </button>
        )}
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
          Export Backup
        </h2>
        <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-3">
          <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60">
            <p className="text-base font-bold text-slate-900 dark:text-slate-50">
              {counts.questions}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">Questions</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60">
            <p className="text-base font-bold text-slate-900 dark:text-slate-50">
              {counts.passages}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">Passages</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60">
            <p className="text-base font-bold text-slate-900 dark:text-slate-50">
              {counts.attempts}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">Attempts</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60">
            <p className="text-base font-bold text-slate-900 dark:text-slate-50">
              {counts.reviewItems}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">Review Items</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60">
            <p className="text-base font-bold text-slate-900 dark:text-slate-50">
              {counts.mockTests}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">Mock Tests</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60">
            <p className="text-base font-bold text-slate-900 dark:text-slate-50">
              {counts.papers}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">Papers</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60">
            <p className="text-base font-bold text-slate-900 dark:text-slate-50">
              {counts.reports}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">Reports</p>
          </div>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleExport()}
          className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white transition hover:bg-teal-700 disabled:opacity-50"
        >
          Export Backup JSON
        </button>
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
          Restore Backup
        </h2>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Validates the file before asking to replace local data. Invalid files never touch your database.
        </p>

        <input
          id="restore-file"
          aria-label="Choose backup JSON file"
          type="file"
          accept=".json,application/json"
          onChange={(e) => void handleSelectRestoreFile(e)}
          className="block w-full text-xs text-slate-700 file:mr-3 file:min-h-[44px] file:rounded-lg file:border-0 file:bg-slate-100 file:px-4 file:text-xs file:font-semibold file:text-slate-800 hover:file:bg-slate-200 dark:text-slate-300 dark:file:bg-slate-800 dark:file:text-slate-100"
        />

        {restoreError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-900 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
          >
            {restoreError}
          </div>
        )}

        {pendingRestore && pendingCounts && (
          <div className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5 dark:border-amber-800 dark:bg-amber-950/40">
            <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
              Ready to restore backup from {pendingRestore.exportedAt.slice(0, 10)}:
            </p>
            <p className="text-xs text-amber-800 dark:text-amber-300">
              {pendingCounts.questions} questions, {pendingCounts.passages} passages,{' '}
              {pendingCounts.papers} papers, {pendingCounts.attempts} attempts,{' '}
              {pendingCounts.reviewItems} review items, {pendingCounts.mockTests} mock tests,{' '}
              {pendingCounts.reports} reports.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPendingRestore(null)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmRestore()}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                Replace All Data &amp; Restore
              </button>
            </div>
          </div>
        )}
      </div>

      {statusMessage && (
        <div
          role="status"
          className="rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
        >
          {statusMessage}
        </div>
      )}
    </section>
  );
}
