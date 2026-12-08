import { loadConfig } from '../services/config';
import { useEffect, useState } from 'react';
import { initDatabase } from '../services/repository';
import { SessionProvider } from '../store/session';
import { ToastProvider } from '../store/toast';
import { UiProvider } from '../store/ui';
import { AppRoutes, Router } from '../routes/AppRoutes';
import { GuideProvider } from '../modules/academy/engine/guide';
import { SpectrumBars } from '../components/brand/BrandLogo';

function Loading({ error }: { error?: string }) {
  return (
    <div className="boot" role="status" aria-live="polite">
      <SpectrumBars className="boot__bars" />
      <div className="boot__text">{error ? 'Unable to open the local database' : 'Sofscript · IVF Centre Management'}</div>
      {error && <p style={{ maxWidth: 420, textAlign: 'center', fontSize: 13, opacity: 0.85 }}>{error}</p>}
    </div>
  );
}

export function App() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string>();
  useEffect(() => {
    initDatabase()
      .then(() => loadConfig())
      .then(() => setReady(true))
      .catch((e: unknown) => setError(`This browser blocked IndexedDB storage (${e instanceof Error ? e.message : String(e)}). Use a normal browser window to run the demo.`));
  }, []);
  if (!ready) return <Loading error={error} />;
  return (
    <ToastProvider>
      <SessionProvider>
        <UiProvider>
          <GuideProvider>
            <Router>
              <AppRoutes />
            </Router>
          </GuideProvider>
        </UiProvider>
      </SessionProvider>
    </ToastProvider>
  );
}
