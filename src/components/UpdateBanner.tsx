import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { loadActiveMockSession } from '../db/mockStore';
import { loadActivePaperSession } from '../db/paperStore';

/**
 * Non-destructive PWA update banner.
 * Never auto-reloads the page, and prevents manual reload while an active mock
 * test is in progress so timers, selections, and saved data are never interrupted.
 */
export function UpdateBanner() {
  const location = useLocation();
  const [hasActiveMock, setHasActiveMock] = useState(false);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  useEffect(() => {
    if (!needRefresh) return;
    let cancelled = false;
    const checkMock = async () => {
      try {
        const [activeMock, activePaper] = await Promise.all([
          loadActiveMockSession(),
          loadActivePaperSession(),
        ]);
        if (!cancelled) {
          setHasActiveMock(activeMock !== null || activePaper !== null);
        }
      } catch {
        if (!cancelled) {
          setHasActiveMock(false);
        }
      }
    };
    void checkMock();
    return () => {
      cancelled = true;
    };
  }, [needRefresh, location.pathname]);

  if (!needRefresh) return null;

  const isBlockedForMock =
    hasActiveMock ||
    location.pathname === '/mock' ||
    (location.pathname.startsWith('/papers/') && !location.pathname.endsWith('/verify'));

  return (
    <div
      role="status"
      className="border-b border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-950 dark:border-teal-900 dark:bg-teal-950/70 dark:text-teal-100"
    >
      <div className="mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-2">
        <p className="font-medium leading-snug">
          {isBlockedForMock
            ? 'App update ready — postponed until you finish your mock test. Your saved data is safe.'
            : 'A new version of the app is ready. Updating keeps all saved data.'}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setNeedRefresh(false)}
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-teal-300 bg-white px-3 text-xs font-semibold text-teal-900 dark:border-teal-800 dark:bg-slate-900 dark:text-teal-100"
          >
            Later
          </button>
          {!isBlockedForMock && (
            <button
              type="button"
              onClick={() => void updateServiceWorker(true)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-teal-600 px-3 text-xs font-semibold text-white hover:bg-teal-700"
            >
              Update now
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
