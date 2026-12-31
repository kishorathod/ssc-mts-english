import { useEffect, useState } from 'react';
import { HashRouter, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { applyTheme, getInitialTheme, type ThemeMode } from './lib/theme';
import { BackupPage } from './pages/BackupPage';
import { HomePage } from './pages/HomePage';
import { ImportPage } from './pages/ImportPage';
import { LessonsPage } from './pages/LessonsPage';
import { MockPage } from './pages/MockPage';
import { MorePage } from './pages/MorePage';
import { PracticePage } from './pages/PracticePage';
import { ProgressPage } from './pages/ProgressPage';
import { QuestionReviewPage } from './pages/QuestionReviewPage';
import { ReviewPage } from './pages/ReviewPage';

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
          <Route path="/review" element={<ReviewPage />} />
          <Route path="/mock" element={<MockPage />} />
          <Route path="/more" element={<MorePage />} />
          <Route path="/more/import" element={<ImportPage />} />
          <Route path="/more/review" element={<QuestionReviewPage />} />
          <Route path="/more/backup" element={<BackupPage />} />
          <Route path="/more/progress" element={<ProgressPage />} />
          <Route path="/more/lessons" element={<LessonsPage />} />
          <Route path="/more/lessons/:rule" element={<LessonsPage />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
