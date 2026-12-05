import type { Time } from "lightweight-charts";

export type Timeframe =
    | "1m"
    | "5m"
    | "15m"
    | "30m"
    | "1h"
    | "2h"
    | "3h"
    | "4h"
    | "1d"
    | "1w"
    | "2w";

export const TIMEFRAMES: readonly Timeframe[] = [
    "1m",
    "5m",
    "15m",
    "30m",
    "1h",
    "2h",
    "3h",
    "4h",
    "1d",
    "1w",
    "2w",
];

export type MarketCategory = "Crypto" | "US Market" | "Indian Market";
export type MarketProvider = "binance" | "yahoo";
export type MarketFeedStatus =
    | "LIVE"
    | "PRE-MARKET"
    | "AFTER-HOURS"
    | "MARKET CLOSED"
    | "CONNECTING"
    | "ERROR";

export interface InstrumentDef {
    symbol: string;
    displaySymbol: string;
    name: string;
    category: MarketCategory;
    provider: MarketProvider;
    currency: "USD" | "INR";
    marketStatus?: MarketFeedStatus;
}

export interface OHLCVCandle {
    time: Time;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
}

export const MARKET_CATEGORIES: readonly MarketCategory[] = [
    "Crypto",
    "US Market",
    "Indian Market",
];

export const CANDIDATE_INSTRUMENTS: readonly InstrumentDef[] = [
    // Crypto (Binance Public API)
    {
        symbol: "BTCUSDT",
        displaySymbol: "BTC/USDT",
        name: "Bitcoin",
        category: "Crypto",
        provider: "binance",
        currency: "USD",
    },
    {
        symbol: "ETHUSDT",
        displaySymbol: "ETH/USDT",
        name: "Ethereum",
        category: "Crypto",
        provider: "binance",
        currency: "USD",
    },
    {
        symbol: "SOLUSDT",
        displaySymbol: "SOL/USDT",
        name: "Solana",
        category: "Crypto",
        provider: "binance",
        currency: "USD",
    },
    {
        symbol: "BNBUSDT",
        displaySymbol: "BNB/USDT",
        name: "BNB",
        category: "Crypto",
        provider: "binance",
        currency: "USD",
    },
    {
        symbol: "XRPUSDT",
        displaySymbol: "XRP/USDT",
        name: "XRP",
        category: "Crypto",
        provider: "binance",
        currency: "USD",
    },
    {
        symbol: "ADAUSDT",
        displaySymbol: "ADA/USDT",
        name: "Cardano",
        category: "Crypto",
        provider: "binance",
        currency: "USD",
    },
    {
        symbol: "DOGEUSDT",
        displaySymbol: "DOGE/USDT",
        name: "Dogecoin",
        category: "Crypto",
        provider: "binance",
        currency: "USD",
    },
    {
        symbol: "UNIUSDT",
        displaySymbol: "UNI/USDT",
        name: "Uniswap",
        category: "Crypto",
        provider: "binance",
        currency: "USD",
    },

    // US Market (Yahoo Finance)
    {
        symbol: "SPY",
        displaySymbol: "SPY",
        name: "SPDR S&P 500 ETF",
        category: "US Market",
        provider: "yahoo",
        currency: "USD",
    },
    {
        symbol: "QQQ",
        displaySymbol: "QQQ",
        name: "Invesco QQQ Trust",
        category: "US Market",
        provider: "yahoo",
        currency: "USD",
    },
    {
        symbol: "AAPL",
        displaySymbol: "AAPL",
        name: "Apple Inc.",
        category: "US Market",
        provider: "yahoo",
        currency: "USD",
    },
    {
        symbol: "NVDA",
        displaySymbol: "NVDA",
        name: "NVIDIA Corp.",
        category: "US Market",
        provider: "yahoo",
        currency: "USD",
    },
    {
        symbol: "MSFT",
        displaySymbol: "MSFT",
        name: "Microsoft Corp.",
        category: "US Market",
        provider: "yahoo",
        currency: "USD",
    },
    {
        symbol: "TSLA",
        displaySymbol: "TSLA",
        name: "Tesla Inc.",
        category: "US Market",
        provider: "yahoo",
        currency: "USD",
    },
    {
        symbol: "AMZN",
        displaySymbol: "AMZN",
        name: "Amazon.com Inc.",
        category: "US Market",
        provider: "yahoo",
        currency: "USD",
    },

    // Indian Market (NSE via Yahoo Finance)
    {
        symbol: "^NSEI",
        displaySymbol: "NIFTY 50",
        name: "Nifty 50 Index (^NSEI)",
        category: "Indian Market",
        provider: "yahoo",
        currency: "INR",
    },
    {
        symbol: "^NSEBANK",
        displaySymbol: "BANKNIFTY",
        name: "Nifty Bank Index (^NSEBANK)",
        category: "Indian Market",
        provider: "yahoo",
        currency: "INR",
    },
    {
        symbol: "RELIANCE.NS",
        displaySymbol: "RELIANCE.NS",
        name: "Reliance Industries",
        category: "Indian Market",
        provider: "yahoo",
        currency: "INR",
    },
    {
        symbol: "TCS.NS",
        displaySymbol: "TCS.NS",
        name: "Tata Consultancy Services",
        category: "Indian Market",
        provider: "yahoo",
        currency: "INR",
    },
    {
        symbol: "HDFCBANK.NS",
        displaySymbol: "HDFCBANK.NS",
        name: "HDFC Bank Ltd.",
        category: "Indian Market",
        provider: "yahoo",
        currency: "INR",
    },
    {
        symbol: "INFY.NS",
        displaySymbol: "INFY.NS",
        name: "Infosys Ltd.",
        category: "Indian Market",
        provider: "yahoo",
        currency: "INR",
    },
    {
        symbol: "ICICIBANK.NS",
        displaySymbol: "ICICIBANK.NS",
        name: "ICICI Bank Ltd.",
        category: "Indian Market",
        provider: "yahoo",
        currency: "INR",
    },
    {
        symbol: "SBIN.NS",
        displaySymbol: "SBIN.NS",
        name: "State Bank of India",
        category: "Indian Market",
        provider: "yahoo",
        currency: "INR",
    },
];

export function findInstrument(symbol: string): InstrumentDef {
    return (
        CANDIDATE_INSTRUMENTS.find((i) => i.symbol === symbol) ??
        CANDIDATE_INSTRUMENTS[0]
    );
}

export function getCurrencySymbol(currency: "USD" | "INR"): string {
    return currency === "INR" ? "₹" : "$";
}

export function getBinanceStreamInterval(tf: Timeframe): string {
    if (tf === "3h") return "1h";
    if (tf === "2w") return "1w";
    return tf;
}

export function getBinanceFetchLimit(tf: Timeframe): number {
    if (tf === "3h") return 900;
    return 500;
}

const TWO_WEEKS_SEC = 14 * 24 * 60 * 60;
const MONDAY_ANCHOR_SEC = 4 * 24 * 60 * 60;

export function aggregateUtcBucketCandles(
    candles: OHLCVCandle[],
    bucketSeconds: number,
    anchorSeconds = 0
): OHLCVCandle[] {
    if (candles.length === 0) return [];
    const buckets = new Map<number, OHLCVCandle>();

    for (const c of candles) {
        const tSec = Number(c.time);
        const bucketSec =
            Math.floor((tSec - anchorSeconds) / bucketSeconds) * bucketSeconds +
            anchorSeconds;
        const existing = buckets.get(bucketSec);
        if (!existing) {
            buckets.set(bucketSec, {
                time: bucketSec as Time,
                open: c.open,
                high: c.high,
                low: c.low,
                close: c.close,
                volume: c.volume,
            });
        } else {
            existing.high = Math.max(existing.high, c.high);
            existing.low = Math.min(existing.low, c.low);
            existing.close = c.close;
            existing.volume += c.volume;
        }
    }

    return Array.from(buckets.values()).sort(
        (a, b) => Number(a.time) - Number(b.time)
    );
}

export function aggregateTwoWeekCandles(
    weeklyCandles: OHLCVCandle[]
): OHLCVCandle[] {
    return aggregateUtcBucketCandles(
        weeklyCandles,
        TWO_WEEKS_SEC,
        MONDAY_ANCHOR_SEC
    );
}

export function aggregateBinanceCandles(
    candles: OHLCVCandle[],
    tf: Timeframe
): OHLCVCandle[] {
    if (tf === "3h") {
        return aggregateUtcBucketCandles(candles, 3 * 3600, 0);
    }
    if (tf === "2w") {
        return aggregateTwoWeekCandles(candles);
    }
    return candles;
}

/**
 * Aggregates 1h stock/index candles into 2h, 3h, or 4h bars grouped within each
 * UTC trading day so overnight and weekend gaps are never merged into a bar.
 */
export function aggregateSessionHourlyCandles(
    hourlyCandles: OHLCVCandle[],
    groupSize: 2 | 3 | 4
): OHLCVCandle[] {
    if (hourlyCandles.length === 0) return [];
    const out: OHLCVCandle[] = [];

    let currentDay = "";
    let countInGroup = 0;
    let currentBar: OHLCVCandle | null = null;

    for (const c of hourlyCandles) {
        const d = new Date(Number(c.time) * 1000);
        const dayKey = `${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}`;

        if (!currentBar || dayKey !== currentDay || countInGroup >= groupSize) {
            if (currentBar) out.push(currentBar);
            currentDay = dayKey;
            countInGroup = 1;
            currentBar = { ...c };
        } else {
            currentBar.high = Math.max(currentBar.high, c.high);
            currentBar.low = Math.min(currentBar.low, c.low);
            currentBar.close = c.close;
            currentBar.volume += c.volume;
            countInGroup += 1;
        }
    }

    if (currentBar) out.push(currentBar);
    return out;
}
