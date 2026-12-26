import React, { useCallback, useEffect, useState } from 'react';
import type { Investigation, SandboxTelemetry } from '../shared/types.js';
import { LandingPage } from './components/LandingPage.js';
import { GitHubWorkspace } from './components/GitHubWorkspace.js';

export default function App() {
  const [darkMode, setDarkMode] = useState(true);
  const [view, setView] = useState<'landing' | 'app'>('landing');
  const [prefillUrl, setPrefillUrl] = useState<string | undefined>(undefined);
  const [telemetry, setTelemetry] = useState<SandboxTelemetry | null>(null);
  const [investigations, setInvestigations] = useState<Investigation[]>([]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  const fetchHealthAndList = useCallback(async () => {
    try {
      const [hRes, lRes] = await Promise.all([
        fetch('/api/health'),
        fetch('/api/investigations'),
      ]);
      if (hRes.ok) setTelemetry((await hRes.json()) as SandboxTelemetry);
      if (lRes.ok) {
        const data = (await lRes.json()) as { investigations: Investigation[] };
        setInvestigations(data.investigations);
      }
    } catch {
      // handled gracefully in UI
    }
  }, []);

  useEffect(() => {
    void fetchHealthAndList();
    const interval = setInterval(() => void fetchHealthAndList(), 12000);
    return () => clearInterval(interval);
  }, [fetchHealthAndList]);

  const handleLaunchApp = (url?: string) => {
    setPrefillUrl(url);
    setView('app');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (view === 'landing') {
    return (
      <LandingPage
        onLaunchApp={handleLaunchApp}
        telemetry={telemetry}
        investigationsCount={investigations.length}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
      />
    );
  }

  return (
    <GitHubWorkspace
      onBackToLanding={() => setView('landing')}
      telemetry={telemetry}
      investigations={investigations}
      setInvestigations={setInvestigations}
      onRefresh={fetchHealthAndList}
      darkMode={darkMode}
      onToggleDarkMode={() => setDarkMode((d) => !d)}
      initialIssueUrl={prefillUrl}
    />
  );
}
