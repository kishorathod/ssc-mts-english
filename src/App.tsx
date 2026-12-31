import { useEffect, useState } from 'react';
import { HashRouter, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { applyTheme, getInitialTheme, type ThemeMode } from './lib/theme';
import { HomePage } from './pages/HomePage';
import { PhasePlaceholderPage } from './pages/PhasePlaceholderPage';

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
          <Route
            path="/practice"
            element={
              <PhasePlaceholderPage
                title="Topic Practice"
                phase={1}
                description="Practice by question type with 10, 20, or 30 questions, instant explanations, shuffled options, and report button."
              />
            }
          />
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
          <Route
            path="/more"
            element={
              <PhasePlaceholderPage
                title="Manage & Learn"
                phase={2}
                description="Import (JSON/CSV), Question Review & Fix, Export/Restore backup (Phase 2), Progress (Phase 5), and Grammar Lessons (Phase 6)."
              />
            }
          />
        </Route>
      </Routes>
    </HashRouter>
  );
}
