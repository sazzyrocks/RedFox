import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Briefcase,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  ShieldAlert,
  TrendingUp,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { cn } from '../lib/cn';
import { useAuth } from '../context/AuthContext';
import { useSelectedTicker } from '../context/TickerContext';
import type { TickerSearchResult, WatchlistItem } from '../types/api';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/predictions', label: 'Predictions', icon: TrendingUp, end: false },
  { to: '/portfolio', label: 'Portfolio', icon: Briefcase, end: false },
  { to: '/risk', label: 'Risk Analytics', icon: ShieldAlert, end: false },
  { to: '/tracker', label: 'Model Tracker', icon: Activity, end: false },
];

const FALLBACK_WATCHLIST = ['SPY', 'NVDA', 'AAPL', 'MSFT', 'QQQ'];

export function RedFoxLogo({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'rf-logo-photo h-8 w-8 shrink-0',
        className
      )}
      aria-hidden="true"
    >
      <img
        src="/redfox-logo.png"
        alt=""
        width={32}
        height={32}
        loading="eager"
        decoding="async"
        className="block h-full w-full object-cover object-center"
      />
    </span>
  );
}

export function AppShell() {
  const { user, logout } = useAuth();
  const { selectedTicker, setSelectedTicker } = useSelectedTicker();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<TickerSearchResult[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    api.watchlist
      .list()
      .then((res) => {
        if (active) setWatchlist(res.items ?? []);
      })
      .catch(() => {
        // Non-fatal in shell watchlist rail
      });
    return () => {
      active = false;
    };
  }, [location.pathname]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      setSearchOpen(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      api.market
        .search(q)
        .then((res) => {
          if (!cancelled) {
            setSearchResults(res.results ?? []);
            setSearchOpen(true);
          }
        })
        .catch(() => {
          if (!cancelled) setSearchResults([]);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery]);

  useEffect(() => {
    function handleOutside(event: MouseEvent) {
      if (searchContainerRef.current && !searchContainerRef.current.contains(event.target as Node)) {
        setSearchOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleSelectTicker = (ticker: string) => {
    setSelectedTicker(ticker);
    setSearchQuery('');
    setSearchOpen(false);
    setMobileNavOpen(false);
    if (location.pathname !== '/' && location.pathname !== '/predictions') {
      navigate('/');
    }
  };

  const isDemoAccount = Boolean(user?.isDemo || user?.email === 'demo@redfox.ai');
  const watchlistRows: Array<{ ticker: string; price?: number; changePercent?: number }> =
    watchlist.length > 0
      ? watchlist.map((w) => ({
          ticker: w.ticker,
          price: w.quote?.price,
          changePercent: w.quote?.changePercent,
        }))
      : FALLBACK_WATCHLIST.map((ticker) => ({ ticker }));

  return (
    <div className="flex min-h-[100dvh] flex-col bg-paper text-ink">
      <a
        href="#main-content"
        className="visually-hidden bg-accent px-3 py-2 text-xs font-medium text-accent-ink"
      >
        Skip to main content
      </a>

      <div className="flex flex-1">
        {mobileNavOpen && (
          <div
            className="fixed inset-0 z-30 bg-paper-3/80 lg:hidden"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
        )}

        <aside
          id="primary-rail"
          aria-label="Workspace sidebar"
          className={cn(
            'fixed inset-y-0 left-0 z-40 flex w-56 shrink-0 flex-col border-r border-rule bg-paper-3 transition-transform duration-150 lg:static lg:translate-x-0',
            mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
          )}
        >
          <div className="flex h-12 items-center justify-between border-b border-rule px-3.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <RedFoxLogo className="h-7 w-7" />
              <div className="min-w-0 leading-tight">
                <div className="truncate text-sm font-medium text-ink">
                  RedFox
                </div>
                <div className="truncate text-[11px] text-muted">
                  Market &amp; Portfolio
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="p-1 text-ink-2 transition-colors hover:bg-paper-2 hover:text-ink lg:hidden"
              aria-label="Close navigation menu"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <nav aria-label="Primary" className="py-2">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileNavOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-2.5 border-l-2 px-3.5 py-2 text-[13px] font-medium transition-colors',
                      isActive
                        ? 'border-accent bg-paper-2 text-ink'
                        : 'border-transparent text-ink-2 hover:bg-paper-2/60 hover:text-ink'
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        className={cn(
                          'h-4 w-4 shrink-0',
                          isActive ? 'text-accent' : 'text-muted'
                        )}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.label}</span>
                    </>
                  )}
                </NavLink>
              );
            })}
          </nav>

          <div className="flex-1 overflow-y-auto border-t border-rule">
            <div className="flex items-center justify-between px-3.5 py-2 text-xs font-medium text-muted">
              <span>Watchlist</span>
              <span className="font-mono-num text-[11px] text-muted">
                {watchlistRows.length}
              </span>
            </div>
            <div className="divide-y divide-rule-2 border-t border-rule-2">
              {watchlistRows.map((item) => {
                const active = selectedTicker === item.ticker;
                return (
                  <button
                    key={item.ticker}
                    type="button"
                    onClick={() => handleSelectTicker(item.ticker)}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 border-l-2 px-3.5 py-1.5 text-left transition-colors',
                      active
                        ? 'border-accent bg-paper-2 text-ink'
                        : 'border-transparent text-ink-2 hover:bg-paper-2/60 hover:text-ink'
                    )}
                  >
                    <span className="font-mono-num text-xs font-medium">
                      {item.ticker}
                    </span>
                    {typeof item.changePercent === 'number' ? (
                      <span
                        className={cn(
                          'font-mono-num text-[11px]',
                          item.changePercent >= 0 ? 'text-bullish' : 'text-bearish'
                        )}
                      >
                        {item.changePercent >= 0 ? '+' : ''}
                        {item.changePercent.toFixed(2)}%
                      </span>
                    ) : (
                      <span
                        className={cn(
                          'font-mono-num text-[11px]',
                          active ? 'text-accent' : 'text-transparent'
                        )}
                        aria-hidden="true"
                      >
                        [active]
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex h-12 items-center justify-between gap-3 border-b border-rule bg-paper/95 px-4 lg:px-5">
            <div className="flex flex-1 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-expanded={mobileNavOpen}
                aria-controls="primary-rail"
                aria-label="Open navigation menu"
                className="border border-rule bg-paper-2 p-1.5 text-ink-2 transition-colors hover:border-muted hover:text-ink lg:hidden"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </button>

              <div ref={searchContainerRef} className="relative w-full max-w-sm">
                <search>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (searchResults.length > 0) {
                        handleSelectTicker(searchResults[0].ticker);
                      } else if (searchQuery.trim()) {
                        handleSelectTicker(searchQuery.trim().toUpperCase());
                      }
                    }}
                  >
                    <label htmlFor="global-ticker-search" className="visually-hidden">
                      Search ticker symbol or company
                    </label>
                    <div className="relative">
                      <Search
                        className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                        aria-hidden="true"
                      />
                      <input
                        id="global-ticker-search"
                        name="q"
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        onFocus={() => {
                          if (searchResults.length > 0) setSearchOpen(true);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            setSearchOpen(false);
                          }
                        }}
                        placeholder="Search ticker (NVDA, AAPL, SPY)…"
                        autoComplete="off"
                        spellCheck={false}
                        autoCapitalize="none"
                        enterKeyHint="search"
                        className="h-8 w-full border border-rule bg-paper-2 pl-8 pr-2.5 text-xs text-ink placeholder-muted focus:border-accent focus:outline-none"
                      />
                    </div>
                  </form>
                </search>

                {searchOpen && (
                  <div
                    role="listbox"
                    aria-label="Ticker search results"
                    className="absolute left-0 right-0 top-9 z-50 max-h-72 overflow-auto border border-rule bg-paper-2 py-1"
                  >
                    {searching ? (
                      <div className="px-3 py-2 text-xs text-muted">Searching universe…</div>
                    ) : searchResults.length === 0 ? (
                      <div className="px-3 py-2 text-xs text-muted">
                        No matches. Press Enter to load{' '}
                        <span className="font-mono-num text-ink">
                          {searchQuery.toUpperCase()}
                        </span>
                      </div>
                    ) : (
                      searchResults.map((item) => (
                        <button
                          key={item.ticker}
                          type="button"
                          onClick={() => handleSelectTicker(item.ticker)}
                          className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs transition-colors hover:bg-paper-3"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="font-mono-num font-medium text-accent">
                              {item.ticker}
                            </span>
                            <span className="truncate text-ink">{item.name}</span>
                          </div>
                          {item.sector && (
                            <span className="ml-2 shrink-0 text-[11px] text-muted">
                              {item.sector}
                            </span>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="hidden items-center gap-2 border border-rule bg-paper-2 px-2.5 py-1 text-xs sm:flex">
                <span className="text-muted">Active</span>
                <span className="font-mono-num font-medium text-accent">{selectedTicker}</span>
              </div>

              <div className="flex items-center gap-2 border border-rule bg-paper-2 px-2.5 py-1">
                {isDemoAccount && (
                  <span className="border border-accent/40 bg-accent/15 px-1.5 py-0.5 font-mono-num text-[11px] font-medium text-accent">
                    Demo
                  </span>
                )}
                <span className="max-w-[130px] truncate text-xs font-medium text-ink">
                  {user?.name || user?.email || 'Analyst'}
                </span>
              </div>

              <button
                type="button"
                onClick={logout}
                className="inline-flex items-center gap-1.5 border border-rule bg-paper-2 px-2.5 py-1 text-xs font-medium text-ink-2 transition-colors hover:border-muted hover:text-ink"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          </header>

          <main id="main-content" tabIndex={-1} className="flex-1 p-4 lg:p-5">
            <Outlet />
          </main>

          <footer className="border-t border-rule bg-paper px-4 py-2.5 text-xs text-muted lg:px-5">
            Analytical predictions only — not financial advice.
          </footer>
        </div>
      </div>
    </div>
  );
}
