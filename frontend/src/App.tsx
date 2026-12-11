import { useEffect, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { TickerProvider } from './context/TickerContext';
import { AppShell } from './components/AppShell';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { PredictionsPage } from './pages/PredictionsPage';
import { PortfolioPage } from './pages/PortfolioPage';
import { RiskPage } from './pages/RiskPage';
import { TrackerPage } from './pages/TrackerPage';

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Market Overview | RedFox',
  '/predictions': 'Price Predictions | RedFox',
  '/portfolio': 'Portfolio & Ledger | RedFox',
  '/risk': 'Risk Analytics | RedFox',
  '/tracker': 'Model Tracker | RedFox',
  '/auth': 'Sign In | RedFox',
};

function DocumentTitleSync() {
  const location = useLocation();
  useEffect(() => {
    document.title = ROUTE_TITLES[location.pathname] ?? 'RedFox';
  }, [location.pathname]);
  return null;
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[#0B0D11] text-sm text-[#8B949E]">
        Restoring workspace session...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/auth" replace />;
  }

  return <>{children}</>;
}

function PublicAuthRoute() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[#0B0D11] text-sm text-[#8B949E]">
        Restoring workspace session...
      </div>
    );
  }
  if (user) {
    return <Navigate to="/" replace />;
  }
  return <AuthPage />;
}

export function AppRoutes() {
  return (
    <>
      <DocumentTitleSync />
      <Routes>
        <Route path="/auth" element={<PublicAuthRoute />} />
        <Route
          element={
            <RequireAuth>
              <AppShell />
            </RequireAuth>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="predictions" element={<PredictionsPage />} />
          <Route path="portfolio" element={<PortfolioPage />} />
          <Route path="risk" element={<RiskPage />} />
          <Route path="tracker" element={<TrackerPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <TickerProvider>
          <AppRoutes />
        </TickerProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
