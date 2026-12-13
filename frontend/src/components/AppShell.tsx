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
        'inline-flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-md border border-[#2A394C] bg-[#141D28]',
        className
      )}
      aria-hidden="true"
    >
      <img
        src="/redfox-logo.png"
        alt=""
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
    <div className="flex min-h-[100dvh] flex-col bg-[#080D14] text-[#E8EFF7]">
      <a
        href="#main-content"
        className="visually-hidden rounded-md bg-[#4CC3F7] px-3 py-2 text-xs font-semibold text-[#04121C]"
      >
        Skip to main content
      </a>

      <div className="flex flex-1">
        {/* Mobile Backdrop */}
        {mobileNavOpen && (
          <div
            className="fixed inset-0 z-30 bg-black/70 lg:hidden"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* Slim Left Navigation Rail */}
        <aside
          id="primary-rail"
          aria-label="Workspace sidebar"
          className={cn(
            'fixed inset-y-0 left-0 z-40 flex w-56 shrink-0 flex-col border-r border-[#1D2836] bg-[#0A1018] transition-transform duration-150 lg:static lg:translate-x-0',
            mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
          )}
        >
          {/* Brand Header */}
          <div className="flex h-12 items-center justify-between border-b border-[#1D2836] px-3.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <RedFoxLogo className="h-7 w-7" />
              <div className="min-w-0 leading-tight">
                <div className="truncate text-sm font-semibold tracking-tight text-[#E8EFF7]">
                  RedFox
                </div>
                <div className="truncate text-[10px] font-medium text-[#7E8FA3]">
                  Market &amp; Portfolio
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="rounded-md p-1 text-[#A5B3C4] hover:bg-[#141D28] hover:text-[#E8EFF7] lg:hidden"
              aria-label="Close navigation menu"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Primary Navigation */}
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
                        ? 'border-[#4CC3F7] bg-[#141D28] text-white'
                        : 'border-transparent text-[#A5B3C4] hover:bg-[#141D28]/50 hover:text-[#E8EFF7]'
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        className={cn(
                          'h-4 w-4 shrink-0',
                          isActive ? 'text-[#4CC3F7]' : 'text-[#7E8FA3]'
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

          {/* Vertical Watchlist Rows */}
          <div className="flex-1 overflow-y-auto border-t border-[#1D2836]">
            <div className="flex items-center justify-between px-3.5 py-2 text-[11px] font-medium text-[#7E8FA3]">
              <span>Watchlist</span>
              <span className="font-mono-num text-[10px] text-[#7E8FA3]">
                {watchlistRows.length}
              </span>
            </div>
            <div className="divide-y divide-[#1D2836]/60 border-t border-[#1D2836]/60">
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
                        ? 'border-[#4CC3F7] bg-[#141D28] text-white'
                        : 'border-transparent text-[#A5B3C4] hover:bg-[#141D28]/50 hover:text-[#E8EFF7]'
                    )}
                  >
                    <span className="font-mono-num text-xs font-medium tracking-tight">
                      {item.ticker}
                    </span>
                    {typeof item.changePercent === 'number' ? (
                      <span
                        className={cn(
                          'font-mono-num text-[11px]',
                          item.changePercent >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'
                        )}
                      >
                        {item.changePercent >= 0 ? '+' : ''}
                        {item.changePercent.toFixed(2)}%
                      </span>
                    ) : (
                      <span
                        className={cn(
                          'h-1.5 w-1.5 rounded-full',
                          active ? 'bg-[#4CC3F7]' : 'bg-transparent'
                        )}
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Main Content Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Compact Top Bar */}
          <header className="sticky top-0 z-20 flex h-12 items-center justify-between gap-3 border-b border-[#1D2836] bg-[#080D14]/95 px-4 backdrop-blur lg:px-5">
            <div className="flex flex-1 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-expanded={mobileNavOpen}
                aria-controls="primary-rail"
                aria-label="Open navigation menu"
                className="rounded-md border border-[#1D2836] bg-[#0E151E] p-1.5 text-[#A5B3C4] hover:border-[#2A394C] hover:text-[#E8EFF7] lg:hidden"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </button>

              {/* Ticker Search */}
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
                        className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7E8FA3]"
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
                        placeholder="Search ticker (NVDA, AAPL, SPY)..."
                        autoComplete="off"
                        spellCheck={false}
                        autoCapitalize="none"
                        enterKeyHint="search"
                        className="h-8 w-full rounded-md border border-[#1D2836] bg-[#0E151E] pl-8 pr-2.5 text-xs text-[#E8EFF7] placeholder-[#7E8FA3] focus:border-[#2A394C] focus:outline-none"
                      />
                    </div>
                  </form>
                </search>

                {searchOpen && (
                  <div
                    role="listbox"
                    aria-label="Ticker search results"
                    className="absolute left-0 right-0 top-9 z-50 max-h-72 overflow-auto rounded-md border border-[#2A394C] bg-[#0E151E] py-1"
                  >
                    {searching ? (
                      <div className="px-3 py-2 text-xs text-[#A5B3C4]">Searching universe...</div>
                    ) : searchResults.length === 0 ? (
                      <div className="px-3 py-2 text-xs text-[#A5B3C4]">
                        No matches. Press Enter to load{' '}
                        <span className="font-mono-num text-[#E8EFF7]">
                          {searchQuery.toUpperCase()}
                        </span>
                      </div>
                    ) : (
                      searchResults.map((item) => (
                        <button
                          key={item.ticker}
                          type="button"
                          onClick={() => handleSelectTicker(item.ticker)}
                          className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs hover:bg-[#141D28]"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="font-mono-num font-semibold text-[#4CC3F7]">
                              {item.ticker}
                            </span>
                            <span className="truncate text-[#E8EFF7]">{item.name}</span>
                          </div>
                          {item.sector && (
                            <span className="ml-2 shrink-0 text-[11px] text-[#7E8FA3]">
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

            {/* Active Symbol + Compact User Menu + Sign Out */}
            <div className="flex items-center gap-2">
              <div className="hidden items-center gap-1.5 rounded-md border border-[#1D2836] bg-[#0E151E] px-2.5 py-1 text-xs sm:flex">
                <span className="h-1.5 w-1.5 rounded-full bg-[#4CC3F7]" aria-hidden="true" />
                <span className="text-[#7E8FA3]">Active</span>
                <span className="font-mono-num font-medium text-[#E8EFF7]">{selectedTicker}</span>
              </div>

              <div className="flex items-center gap-2 rounded-md border border-[#1D2836] bg-[#0E151E] px-2.5 py-1">
                {isDemoAccount && (
                  <span className="rounded bg-[#4CC3F7]/15 px-1.5 py-0.5 font-mono-num text-[10px] font-medium uppercase tracking-wide text-[#4CC3F7]">
                    Demo
                  </span>
                )}
                <span className="max-w-[130px] truncate text-xs font-medium text-[#E8EFF7]">
                  {user?.name || user?.email || 'Analyst'}
                </span>
              </div>

              <button
                type="button"
                onClick={logout}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#1D2836] bg-[#0E151E] px-2.5 py-1 text-xs font-medium text-[#A5B3C4] transition-colors hover:border-[#2A394C] hover:text-[#E8EFF7]"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          </header>

          {/* Main Workspace Canvas */}
          <main id="main-content" tabIndex={-1} className="flex-1 p-4 lg:p-5">
            <Outlet />
          </main>

          {/* Clean Disclaimer Bar */}
          <footer className="border-t border-[#1D2836] bg-[#080D14] px-4 py-2.5 text-[11px] text-[#7E8FA3] lg:px-5">
            Analytical predictions only — not financial advice.
          </footer>
        </div>
      </div>
    </div>
  );
}
