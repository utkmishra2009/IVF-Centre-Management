import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { ModuleKey } from '../config/permissions';

type GuideKey = ModuleKey | 'login';

interface UiState {
  learnFor: GuideKey | null;
  openLearn: (key: GuideKey) => void;
  closeLearn: () => void;
  searchOpen: boolean;
  setSearchOpen: (v: boolean) => void;
  mobileNavOpen: boolean;
  setMobileNavOpen: (v: boolean) => void;
}

const UiContext = createContext<UiState | null>(null);

export function UiProvider({ children }: { children: ReactNode }) {
  const [learnFor, setLearnFor] = useState<GuideKey | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const value = useMemo<UiState>(
    () => ({
      learnFor,
      openLearn: (k) => setLearnFor(k),
      closeLearn: () => setLearnFor(null),
      searchOpen,
      setSearchOpen,
      mobileNavOpen,
      setMobileNavOpen,
    }),
    [learnFor, searchOpen, mobileNavOpen],
  );
  return <UiContext.Provider value={value}>{children}</UiContext.Provider>;
}

export function useUi(): UiState {
  const ctx = useContext(UiContext);
  if (!ctx) throw new Error('useUi must be used inside UiProvider');
  return ctx;
}
