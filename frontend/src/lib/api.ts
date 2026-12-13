import type {
  AuthResponse,
  CreateTransactionPayload,
  MarketAnalysisResponse,
  MarketQuote,
  ModelName,
  PortfolioRiskMetrics,
  PortfolioSummary,
  Prediction,
  PredictionMetricsResponse,
  TickerSearchResult,
  Transaction,
  User,
  WatchlistItem,
} from '../types/api';

const TOKEN_STORAGE_KEY = 'redfox_jwt_token';

export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(path, {
    ...init,
    headers,
  });

  const contentType = response.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const payload = isJson ? await response.json() : await response.text();

  if (!response.ok) {
    const message =
      (typeof payload === 'object' && payload !== null && 'error' in payload && typeof (payload as { error: unknown }).error === 'string'
        ? (payload as { error: string }).error
        : typeof payload === 'object' && payload !== null && 'message' in payload && typeof (payload as { message: unknown }).message === 'string'
          ? (payload as { message: string }).message
          : `Request failed with status ${response.status}`);
    throw new ApiError(message, response.status, payload);
  }

  return payload as T;
}

export const api = {
  auth: {
    register(data: { email: string; password: string; name: string }): Promise<AuthResponse> {
      return request<AuthResponse>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(data),
      });
    },
    login(data: { email: string; password: string }): Promise<AuthResponse> {
      return request<AuthResponse>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(data),
      });
    },
    demo(): Promise<AuthResponse> {
      return request<AuthResponse>('/api/auth/demo', {
        method: 'POST',
      });
    },
    me(): Promise<{ user: User }> {
      return request<{ user: User }>('/api/auth/me');
    },
  },

  market: {
    search(q: string): Promise<{ results: TickerSearchResult[] }> {
      return request<{ results: TickerSearchResult[] }>(
        `/api/market/search?q=${encodeURIComponent(q)}`
      );
    },
    quote(ticker: string): Promise<MarketQuote> {
      return request<MarketQuote>(`/api/market/quote/${encodeURIComponent(ticker)}`);
    },
    overview(): Promise<{ quotes: MarketQuote[] }> {
      return request<{ quotes: MarketQuote[] }>('/api/market/overview');
    },
    analysis(ticker: string, period = '6mo'): Promise<MarketAnalysisResponse> {
      return request<MarketAnalysisResponse>(
        `/api/market/analysis/${encodeURIComponent(ticker)}?period=${encodeURIComponent(period)}`
      );
    },
  },

  portfolio: {
    summary(): Promise<PortfolioSummary> {
      return request<PortfolioSummary>('/api/portfolio/summary');
    },
    transactions(): Promise<{ transactions: Transaction[] }> {
      return request<{ transactions: Transaction[] }>('/api/portfolio/transactions');
    },
    createTransaction(payload: CreateTransactionPayload): Promise<{ transaction: Transaction }> {
      return request<{ transaction: Transaction }>('/api/portfolio/transactions', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    deleteTransaction(id: string): Promise<{ deleted: boolean }> {
      return request<{ deleted: boolean }>(`/api/portfolio/transactions/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
    },
    risk(): Promise<PortfolioRiskMetrics> {
      return request<PortfolioRiskMetrics>('/api/portfolio/risk');
    },
  },

  predictions: {
    generate(
      payload: {
        ticker: string;
        horizonDays: number;
        model: ModelName;
      },
      signal?: AbortSignal
    ): Promise<{ prediction: Prediction }> {
      return request<{ prediction: Prediction }>('/api/predictions/generate', {
        method: 'POST',
        body: JSON.stringify(payload),
        signal,
      });
    },
    list(params?: {
      ticker?: string;
      model?: ModelName;
      status?: string;
    }): Promise<{ predictions: Prediction[] }> {
      const search = new URLSearchParams();
      if (params?.ticker) search.set('ticker', params.ticker);
      if (params?.model) search.set('model', params.model);
      if (params?.status) search.set('status', params.status);
      const qs = search.toString();
      return request<{ predictions: Prediction[] }>(`/api/predictions${qs ? `?${qs}` : ''}`);
    },
    metrics(): Promise<PredictionMetricsResponse> {
      return request<PredictionMetricsResponse>('/api/predictions/metrics');
    },
    evaluate(): Promise<{ evaluatedCount: number; predictions?: Prediction[] }> {
      return request<{ evaluatedCount: number; predictions?: Prediction[] }>(
        '/api/predictions/evaluate',
        { method: 'POST' }
      );
    },
  },

  watchlist: {
    list(): Promise<{ items: WatchlistItem[] }> {
      return request<{ items: WatchlistItem[] }>('/api/watchlist');
    },
    add(ticker: string): Promise<{ item: WatchlistItem }> {
      return request<{ item: WatchlistItem }>('/api/watchlist', {
        method: 'POST',
        body: JSON.stringify({ ticker }),
      });
    },
    remove(ticker: string): Promise<{ removed: boolean }> {
      return request<{ removed: boolean }>(`/api/watchlist/${encodeURIComponent(ticker)}`, {
        method: 'DELETE',
      });
    },
  },
};
