import { createContext, useContext, useState, type ReactNode } from 'react';

interface TickerContextValue {
  selectedTicker: string;
  setSelectedTicker: (ticker: string) => void;
}

const TickerContext = createContext<TickerContextValue | null>(null);

export function TickerProvider({ children }: { children: ReactNode }) {
  const [selectedTicker, setSelectedTickerState] = useState<string>('NVDA');

  const setSelectedTicker = (ticker: string) => {
    const clean = ticker.trim().toUpperCase();
    if (clean) setSelectedTickerState(clean);
  };

  return (
    <TickerContext.Provider value={{ selectedTicker, setSelectedTicker }}>
      {children}
    </TickerContext.Provider>
  );
}

export function useSelectedTicker(): TickerContextValue {
  const ctx = useContext(TickerContext);
  if (!ctx) {
    throw new Error('useSelectedTicker must be used within a TickerProvider');
  }
  return ctx;
}
