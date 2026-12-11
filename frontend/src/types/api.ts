export type ModelName = 'ensemble' | 'xgboost' | 'sklearn' | 'pytorch';
export type Direction = 'BULLISH' | 'BEARISH' | 'NEUTRAL';
export type TradeSide = 'BUY' | 'SELL';
export type PredictionMode = 'ml_service' | 'technical_baseline_stub';
export type PredictionStatus = 'PENDING' | 'EVALUATED';

export type TrendRegime =
  | 'STRONG_BULLISH'
  | 'BULLISH'
  | 'NEUTRAL'
  | 'BEARISH'
  | 'STRONG_BEARISH';

export interface User {
  id: string;
  email: string;
  name: string;
  role: string;
  isDemo?: boolean;
  createdAt?: string;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface TickerSearchResult {
  ticker: string;
  name: string;
  sector?: string;
  exchange?: string;
  price?: number;
  changePercent?: number;
}

export interface MarketQuote {
  ticker: string;
  name: string;
  sector?: string;
  price: number;
  previousClose: number;
  change: number;
  changePercent: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  source?: string;
  updatedAt?: string;
}

export interface OHLCVBar {
  time: string;
  timestamp?: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface AnalysisIndicatorPoint {
  time: string;
  sma20: number | null;
  sma50: number | null;
  sma200: number | null;
  ema12: number | null;
  ema26: number | null;
  rsi14: number | null;
  macd: number | null;
  macdSignal: number | null;
  macdHistogram: number | null;
  bbUpper: number | null;
  bbMiddle: number | null;
  bbLower: number | null;
  atr14: number | null;
}

export interface LatestIndicators {
  rsi14: number | null;
  macd: number | null;
  macdSignal: number | null;
  macdHistogram: number | null;
  sma20: number | null;
  sma50: number | null;
  sma200: number | null;
  ema12: number | null;
  ema26: number | null;
  bbUpper: number | null;
  bbMiddle: number | null;
  bbLower: number | null;
  atr14: number | null;
}

export interface TrendAnalysis {
  regime: TrendRegime | string;
  score: number;
  signals: string[];
}

export interface MarketAnalysisResponse {
  ticker: string;
  name: string;
  sector?: string;
  period: string;
  source?: string;
  quote: MarketQuote;
  candles: OHLCVBar[];
  indicators: AnalysisIndicatorPoint[];
  latestIndicators: LatestIndicators;
  trend: TrendAnalysis;
}

export interface PortfolioHolding {
  ticker: string;
  name?: string;
  quantity: number;
  avgCostBasis: number;
  costBasis: number;
  currentPrice: number;
  marketValue: number;
  unrealizedPnl: number;
  unrealizedPnlPercent: number;
  realizedPnl: number;
  weight: number; // percentage 0..100
  dayChangePercent?: number;
}

export interface PortfolioSummary {
  portfolioId: string;
  name: string;
  currency: string;
  totalValue: number;
  totalCostBasis: number;
  unrealizedPnl: number;
  unrealizedPnlPercent: number;
  realizedPnl: number;
  totalPnl: number;
  dayChange: number;
  dayChangePercent: number;
  holdingsCount: number;
  holdings: PortfolioHolding[];
  closedTickers?: Array<{ ticker: string; realizedPnl: number }>;
}

export interface Transaction {
  id: string;
  portfolioId: string;
  ticker: string;
  side: TradeSide;
  quantity: number;
  price: number;
  fees: number;
  executedAt: string;
  notes: string | null;
  createdAt: string;
}

export interface CreateTransactionPayload {
  ticker: string;
  side: TradeSide;
  quantity: number;
  price: number;
  fees?: number;
  executedAt?: string;
  notes?: string;
}

export interface RiskHoldingWeight {
  ticker: string;
  weight: number; // percentage 0..100
  annualizedVolatility: number; // percentage
  beta: number;
  riskContribution: number; // percentage
}

export interface PortfolioRiskMetrics {
  annualizedReturn: number;
  annualizedVolatility: number;
  sharpeRatio: number;
  sortinoRatio: number;
  maxDrawdown: number;
  var95: number;
  betaVsSpy: number;
  diversificationScore: number;
  hhi?: number;
  holdingWeights: RiskHoldingWeight[];
  correlationMatrix: {
    tickers: string[];
    matrix: number[][];
  };
}

export interface FeatureDriver {
  feature: string;
  impact: number;
  value: string;
  direction: Direction;
}

export interface PredictionEvaluation {
  id: string;
  predictionId: string;
  actualClose: number;
  actualDirection: Direction;
  directionCorrect: boolean;
  absoluteError: number;
  percentageError: number;
  withinRange: boolean;
  evaluatedAt: string;
}

export interface Prediction {
  id: string;
  userId: string | null;
  ticker: string;
  model: ModelName;
  horizonDays: number;
  mode: PredictionMode;
  direction: Direction;
  confidence: number;
  basePrice: number;
  predictedLow: number;
  predictedMedian: number;
  predictedHigh: number;
  featureDrivers: FeatureDriver[];
  outOfSampleAccuracy: number | null;
  status: PredictionStatus;
  targetDate: string;
  createdAt: string;
  evaluation?: PredictionEvaluation | null;
}

export interface ModelMetric {
  model: ModelName;
  totalPredictions: number;
  evaluatedPredictions: number;
  pendingPredictions: number;
  directionalAccuracy: number; // 0..100 %
  mae: number; // USD
  mape: number; // %
  rangeHitRate: number; // 0..100 %
  avgConfidence: number; // 0..1
}

export interface PredictionMetricsResponse {
  overall: {
    totalPredictions: number;
    evaluatedPredictions: number;
    pendingPredictions: number;
    directionalAccuracy: number;
    mae: number;
    mape: number;
    rangeHitRate: number;
  };
  models: ModelMetric[];
}

export interface WatchlistItem {
  id: string;
  ticker: string;
  addedAt: string;
  quote?: MarketQuote;
}
