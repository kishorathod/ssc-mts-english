import { useEffect, useState } from 'react';
import { HashRouter, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { applyTheme, getInitialTheme, type ThemeMode } from './lib/theme';
import { BackupPage } from './pages/BackupPage';
import { HomePage } from './pages/HomePage';
import { ImportPage } from './pages/ImportPage';
import { MorePage } from './pages/MorePage';
import { PhasePlaceholderPage } from './pages/PhasePlaceholderPage';
import { PracticePage } from './pages/PracticePage';
import { QuestionReviewPage } from './pages/QuestionReviewPage';

export function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  return (
    <HashRouter>
      <Routes>
        <Route element={<Layout theme={theme} onToggleTheme={toggleTheme} />}>
          <Route index element={<HomePage />} />
          <Route path="/practice" element={<PracticePage />} />
          <Route
            path="/review"
            element={
              <PhasePlaceholderPage
                title="Review Queue"
                phase={4}
                description="Mistake book and vocabulary cards scheduled at 1, 3, 7, and 15 days until mastered."
              />
            }
          />
          <Route
            path="/mock"
            element={
              <PhasePlaceholderPage
                title="Mock Test"
                phase={5}
                description="25 mixed checked-only questions, adjustable timer (default 20 min), palette, mark for review, and post-test review."
              />
            }
          />
          <Route path="/more" element={<MorePage />} />
          <Route path="/more/import" element={<ImportPage />} />
          <Route path="/more/review" element={<QuestionReviewPage />} />
          <Route path="/more/backup" element={<BackupPage />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
