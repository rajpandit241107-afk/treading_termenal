import { NextRequest, NextResponse } from "next/server";
import type { Time } from "lightweight-charts";
import {
    PredictionSummary,
    PriceLineItem,
    computeMomentumAnalysis,
} from "../../lib/indicators";
import {
    CANDIDATE_INSTRUMENTS,
    InstrumentDef,
    MARKET_CATEGORIES,
    MarketCategory,
    MarketFeedStatus,
    OHLCVCandle,
    TIMEFRAMES,
    Timeframe,
    aggregateBinanceCandles,
    aggregateSessionHourlyCandles,
    aggregateTwoWeekCandles,
    getBinanceStreamInterval,
} from "../../lib/markets";

const YAHOO_HEADERS = {
    "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    Accept: "application/json,text/plain,*/*",
};

interface YahooChartMeta {
    currency?: string;
    symbol?: string;
    exchangeName?: string;
    marketState?: string;
    regularMarketPrice?: number;
    currentTradingPeriod?: {
        regular?: {
            start?: number;
            end?: number;
        };
    };
}

interface YahooChartResponse {
    chart?: {
        result?: Array<{
            meta?: YahooChartMeta;
            timestamp?: Array<number | null>;
            indicators?: {
                quote?: Array<{
                    open?: Array<number | null>;
                    high?: Array<number | null>;
                    low?: Array<number | null>;
                    close?: Array<number | null>;
                    volume?: Array<number | null>;
                }>;
            };
        }>;
        error?: { code?: string; description?: string } | null;
    };
}

function getYahooParams(tf: Timeframe): {
    interval: string;
    range: string;
    aggregate: "none" | "2h" | "3h" | "4h" | "2w";
} {
    switch (tf) {
        case "1m":
            return { interval: "1m", range: "5d", aggregate: "none" };
        case "5m":
            return { interval: "5m", range: "1mo", aggregate: "none" };
        case "15m":
            return { interval: "15m", range: "1mo", aggregate: "none" };
        case "30m":
            return { interval: "30m", range: "1mo", aggregate: "none" };
        case "1h":
            return { interval: "1h", range: "6mo", aggregate: "none" };
        case "2h":
            return { interval: "1h", range: "1y", aggregate: "2h" };
        case "3h":
            return { interval: "1h", range: "1y", aggregate: "3h" };
        case "4h":
            return { interval: "1h", range: "2y", aggregate: "4h" };
        case "1d":
            return { interval: "1d", range: "2y", aggregate: "none" };
        case "1w":
            return { interval: "1wk", range: "10y", aggregate: "none" };
        case "2w":
            return { interval: "1wk", range: "10y", aggregate: "2w" };
    }
}

function resolveMarketStatus(meta?: YahooChartMeta): MarketFeedStatus {
    const state = meta?.marketState?.toUpperCase();
    const regular = meta?.currentTradingPeriod?.regular;
    const nowSec = Math.floor(Date.now() / 1000);

    if (state === "REGULAR") {
        // Confirm we are actually inside the regular trading period if provided
        if (regular?.start && regular?.end) {
            if (nowSec >= regular.start - 60 && nowSec <= regular.end + 120) {
                return "LIVE";
            }
            return "MARKET CLOSED";
        }
        return "LIVE";
    }
    if (state === "PRE") return "PRE-MARKET";
    if (state === "POST") return "AFTER-HOURS";
    if (state === "CLOSED" || state === "PREPRE" || state === "POSTPOST") {
        return "MARKET CLOSED";
    }

    if (regular?.start && regular?.end) {
        if (nowSec >= regular.start && nowSec <= regular.end) {
            return "LIVE";
        }
    }
    return "MARKET CLOSED";
}

function getTimeframeSeconds(tf: Timeframe): number {
    switch (tf) {
        case "1m":
            return 60;
        case "5m":
            return 300;
        case "15m":
            return 900;
        case "30m":
            return 1800;
        case "1h":
            return 3600;
        case "2h":
            return 7200;
        case "3h":
            return 10800;
        case "4h":
            return 14400;
        case "1d":
            return 86400;
        case "1w":
            return 7 * 86400;
        case "2w":
            return 14 * 86400;
    }
}

function isLatestCandleFresh(
    candles: OHLCVCandle[],
    timeframe: Timeframe,
    provider: "binance" | "yahoo"
): boolean {
    const last = candles[candles.length - 1];
    if (!last) return false;
    const lastSec = Number(last.time);
    if (!Number.isFinite(lastSec)) return false;

    const nowSec = Math.floor(Date.now() / 1000);
    const ageSec = nowSec - lastSec;
    const tfSec = getTimeframeSeconds(timeframe);

    if (provider === "binance") {
        return ageSec <= Math.max(1800, tfSec * 2.5);
    }

    // Yahoo Finance: intraday must be actively updating; daily/weekly must belong to current session window
    if (
        timeframe === "1d" ||
        timeframe === "1w" ||
        timeframe === "2w"
    ) {
        return ageSec <= tfSec * 1.5 + 43200;
    }
    return ageSec <= Math.max(2700, tfSec * 2.5);
}

async function fetchYahooChart(
    symbol: string,
    interval: string,
    range: string,
    timeoutMs = 7000
): Promise<YahooChartResponse> {
    const encoded = encodeURIComponent(symbol);
    const hosts = [
        "https://query1.finance.yahoo.com",
        "https://query2.finance.yahoo.com",
    ];

    let lastErr: unknown = null;
    for (const host of hosts) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const url = `${host}/v8/finance/chart/${encoded}?interval=${encodeURIComponent(
                interval
            )}&range=${encodeURIComponent(range)}&includePrePost=false`;
            const res = await fetch(url, {
                headers: YAHOO_HEADERS,
                cache: "no-store",
                signal: controller.signal,
            });
            clearTimeout(timer);
            if (!res.ok) {
                lastErr = new Error(`Yahoo HTTP ${res.status}`);
                continue;
            }
            const json = (await res.json()) as YahooChartResponse;
            if (json?.chart?.result?.[0]) {
                return json;
            }
            lastErr = new Error(
                json?.chart?.error?.description || "Empty Yahoo chart result"
            );
        } catch (err) {
            clearTimeout(timer);
            lastErr = err;
        }
    }

    throw lastErr instanceof Error
        ? lastErr
        : new Error("Failed to fetch Yahoo Finance data");
}

function parseYahooCandles(payload: YahooChartResponse): {
    candles: OHLCVCandle[];
    meta?: YahooChartMeta;
} {
    const result = payload.chart?.result?.[0];
    if (!result) return { candles: [] };

    const timestamps = result.timestamp ?? [];
    const quote = result.indicators?.quote?.[0];
    if (!quote || timestamps.length === 0) {
        return { candles: [], meta: result.meta };
    }

    const opens = quote.open ?? [];
    const highs = quote.high ?? [];
    const lows = quote.low ?? [];
    const closes = quote.close ?? [];
    const volumes = quote.volume ?? [];

    const deduped = new Map<number, OHLCVCandle>();

    for (let i = 0; i < timestamps.length; i++) {
        const ts = timestamps[i];
        const o = opens[i];
        const h = highs[i];
        const l = lows[i];
        const c = closes[i];
        const v = volumes[i];

        if (
            typeof ts !== "number" ||
            typeof o !== "number" ||
            typeof h !== "number" ||
            typeof l !== "number" ||
            typeof c !== "number" ||
            !Number.isFinite(o) ||
            !Number.isFinite(h) ||
            !Number.isFinite(l) ||
            !Number.isFinite(c)
        ) {
            continue;
        }

        const vol = typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0;
        deduped.set(ts, {
            time: ts as Time,
            open: o,
            high: h,
            low: l,
            close: c,
            volume: vol,
        });
    }

    const candles = Array.from(deduped.values()).sort(
        (a, b) => Number(a.time) - Number(b.time)
    );

    return { candles, meta: result.meta };
}

async function validateBinanceSymbols(
    cryptoInstruments: InstrumentDef[]
): Promise<Map<string, MarketFeedStatus>> {
    const valid = new Map<string, MarketFeedStatus>();
    const symbolList = JSON.stringify(cryptoInstruments.map((i) => i.symbol));
    const endpoints = [
        `https://api.binance.com/api/v3/exchangeInfo?symbols=${encodeURIComponent(symbolList)}`,
        `https://data-api.binance.vision/api/v3/exchangeInfo?symbols=${encodeURIComponent(symbolList)}`,
    ];

    for (const url of endpoints) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        try {
            const res = await fetch(url, {
                cache: "no-store",
                signal: controller.signal,
            });
            clearTimeout(timer);
            if (!res.ok) continue;
            const json = (await res.json()) as {
                symbols?: Array<{ symbol: string; status: string }>;
            };
            if (Array.isArray(json.symbols)) {
                for (const s of json.symbols) {
                    if (s.status === "TRADING") {
                        valid.set(s.symbol, "LIVE");
                    }
                }
                return valid;
            }
        } catch {
            clearTimeout(timer);
        }
    }

    return valid;
}

async function handleCatalogValidation() {
    const cryptoList = CANDIDATE_INSTRUMENTS.filter(
        (i) => i.provider === "binance"
    );
    const yahooList = CANDIDATE_INSTRUMENTS.filter(
        (i) => i.provider === "yahoo"
    );

    const [binanceValidMap, yahooResults] = await Promise.all([
        validateBinanceSymbols(cryptoList),
        Promise.all(
            yahooList.map(async (inst) => {
                try {
                    const payload = await fetchYahooChart(
                        inst.symbol,
                        "1d",
                        "5d",
                        4500
                    );
                    const { candles, meta } = parseYahooCandles(payload);
                    if (candles.length === 0) return null;
                    return {
                        ...inst,
                        marketStatus: resolveMarketStatus(meta),
                    } satisfies InstrumentDef;
                } catch {
                    return null;
                }
            })
        ),
    ]);

    const verified: InstrumentDef[] = [];

    for (const inst of cryptoList) {
        const status = binanceValidMap.get(inst.symbol);
        if (status) {
            verified.push({ ...inst, marketStatus: status });
        }
    }

    for (const inst of yahooResults) {
        if (inst) {
            verified.push(inst);
        }
    }

    return NextResponse.json(
        {
            instruments: verified,
            checkedCount: CANDIDATE_INSTRUMENTS.length,
            verifiedCount: verified.length,
        },
        {
            headers: {
                "Cache-Control": "no-store, max-age=0",
            },
        }
    );
}

export interface ScannerCardResult {
    instrument: InstrumentDef;
    marketStatus: MarketFeedStatus;
    side: "BUY" | "SELL";
    momentumScore: number;
    pctChange: number;
    volumeRatio: number;
    latestPrice: number;
    candles: OHLCVCandle[];
    prediction: {
        summary: PredictionSummary;
        lines: PriceLineItem[];
    };
}

async function fetchBinanceServerCandles(
    symbol: string,
    timeframe: Timeframe,
    timeoutMs = 5000
): Promise<OHLCVCandle[]> {
    const streamInterval = getBinanceStreamInterval(timeframe);
    const limit = timeframe === "3h" ? 360 : timeframe === "2w" ? 240 : 120;
    const hosts = [
        "https://data-api.binance.vision",
        "https://api.binance.com",
    ];

    for (const host of hosts) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const url = `${host}/api/v3/klines?symbol=${encodeURIComponent(
                symbol
            )}&interval=${encodeURIComponent(streamInterval)}&limit=${limit}`;
            const res = await fetch(url, {
                cache: "no-store",
                signal: controller.signal,
            });
            clearTimeout(timer);
            if (!res.ok) continue;
            const raw = await res.json();
            if (!Array.isArray(raw) || raw.length === 0) continue;

            const parsed: OHLCVCandle[] = raw.map((k: unknown[]) => ({
                time: Math.floor(Number(k[0]) / 1000) as Time,
                open: parseFloat(String(k[1])),
                high: parseFloat(String(k[2])),
                low: parseFloat(String(k[3])),
                close: parseFloat(String(k[4])),
                volume: parseFloat(String(k[5])),
            }));

            return aggregateBinanceCandles(parsed, timeframe);
        } catch {
            clearTimeout(timer);
        }
    }

    return [];
}

async function handleMomentumScanner(timeframe: Timeframe) {
    const { interval, range, aggregate } = getYahooParams(timeframe);
    const categoryLiveSet = new Set<MarketCategory>();
    const categoryClosedSet = new Set<MarketCategory>();

    const results = await Promise.all(
        CANDIDATE_INSTRUMENTS.map(async (inst): Promise<ScannerCardResult | null> => {
            try {
                let candles: OHLCVCandle[] = [];
                let marketStatus: MarketFeedStatus = "LIVE";

                if (inst.provider === "binance") {
                    candles = await fetchBinanceServerCandles(
                        inst.symbol,
                        timeframe
                    );
                    if (
                        candles.length < 16 ||
                        !isLatestCandleFresh(candles, timeframe, "binance")
                    ) {
                        categoryClosedSet.add(inst.category);
                        return null;
                    }
                } else {
                    const payload = await fetchYahooChart(
                        inst.symbol,
                        interval,
                        range,
                        5500
                    );
                    const parsed = parseYahooCandles(payload);
                    marketStatus = resolveMarketStatus(parsed.meta);

                    // Strictly exclude closed, pre-market, or after-hours markets
                    if (marketStatus !== "LIVE") {
                        categoryClosedSet.add(inst.category);
                        return null;
                    }

                    candles = parsed.candles;
                    if (aggregate === "2h") {
                        candles = aggregateSessionHourlyCandles(candles, 2);
                    } else if (aggregate === "3h") {
                        candles = aggregateSessionHourlyCandles(candles, 3);
                    } else if (aggregate === "4h") {
                        candles = aggregateSessionHourlyCandles(candles, 4);
                    } else if (aggregate === "2w") {
                        candles = aggregateTwoWeekCandles(candles);
                    }

                    if (
                        candles.length < 16 ||
                        !isLatestCandleFresh(candles, timeframe, "yahoo")
                    ) {
                        categoryClosedSet.add(inst.category);
                        return null;
                    }
                }

                categoryLiveSet.add(inst.category);

                const analysis = computeMomentumAnalysis(candles, timeframe);
                if (!analysis) return null;

                return {
                    instrument: { ...inst, marketStatus: "LIVE" },
                    marketStatus: "LIVE",
                    side: analysis.side,
                    momentumScore: analysis.momentumScore,
                    pctChange: analysis.pctChange,
                    volumeRatio: analysis.volumeRatio,
                    latestPrice: analysis.metrics.price,
                    candles: candles.slice(-140),
                    prediction: analysis.prediction,
                };
            } catch {
                return null;
            }
        })
    );

    const validItems = results.filter(
        (item): item is ScannerCardResult => item !== null
    );

    const openMarkets = MARKET_CATEGORIES.filter((c) => categoryLiveSet.has(c));
    const closedMarkets = MARKET_CATEGORIES.filter(
        (c) => !categoryLiveSet.has(c) && categoryClosedSet.has(c)
    );

    // Strictly rank Buying (positive momentumScore) and Selling (negative momentumScore)
    // from currently open/live instruments only.
    const buying = [...validItems]
        .filter((i) => i.momentumScore > 0)
        .sort((a, b) => b.momentumScore - a.momentumScore)
        .slice(0, 3)
        .map((item) => ({ ...item, side: "BUY" as const }));

    const buyingSymbols = new Set(buying.map((b) => b.instrument.symbol));
    const selling = [...validItems]
        .filter(
            (i) =>
                !buyingSymbols.has(i.instrument.symbol) &&
                i.momentumScore < 0
        )
        .sort((a, b) => a.momentumScore - b.momentumScore)
        .slice(0, 3)
        .map((item) => ({ ...item, side: "SELL" as const }));

    return NextResponse.json(
        {
            timeframe,
            buying,
            selling,
            openMarkets,
            closedMarkets,
            scannedCount: CANDIDATE_INSTRUMENTS.length,
            validCount: validItems.length,
        },
        {
            headers: {
                "Cache-Control": "no-store, max-age=0",
            },
        }
    );
}

export async function GET(req: NextRequest) {
    const action = req.nextUrl.searchParams.get("action");
    const tfParam = (req.nextUrl.searchParams.get("timeframe")?.trim() ??
        "15m") as Timeframe;
    const timeframe: Timeframe = TIMEFRAMES.includes(tfParam) ? tfParam : "15m";

    if (action === "catalog") {
        return handleCatalogValidation();
    }
    if (action === "scanner") {
        return handleMomentumScanner(timeframe);
    }

    const symbol = req.nextUrl.searchParams.get("symbol")?.trim() ?? "";

    if (!symbol) {
        return NextResponse.json(
            { error: "Missing required symbol query parameter" },
            { status: 400 }
        );
    }

    const instrument = CANDIDATE_INSTRUMENTS.find((i) => i.symbol === symbol);
    if (!instrument || instrument.provider !== "yahoo") {
        return NextResponse.json(
            { error: `Unsupported Yahoo Finance symbol: ${symbol}` },
            { status: 400 }
        );
    }

    const { interval, range, aggregate } = getYahooParams(timeframe);

    try {
        const payload = await fetchYahooChart(instrument.symbol, interval, range);
        const { candles: rawCandles, meta } = parseYahooCandles(payload);

        let candles = rawCandles;
        if (aggregate === "2h") {
            candles = aggregateSessionHourlyCandles(rawCandles, 2);
        } else if (aggregate === "3h") {
            candles = aggregateSessionHourlyCandles(rawCandles, 3);
        } else if (aggregate === "4h") {
            candles = aggregateSessionHourlyCandles(rawCandles, 4);
        } else if (aggregate === "2w") {
            candles = aggregateTwoWeekCandles(rawCandles);
        }

        if (candles.length === 0) {
            return NextResponse.json(
                { error: `No valid live OHLCV candles available for ${symbol}` },
                { status: 404 }
            );
        }

        const marketStatus = resolveMarketStatus(meta);

        return NextResponse.json(
            {
                symbol: instrument.symbol,
                timeframe,
                currency: meta?.currency === "INR" ? "INR" : instrument.currency,
                exchangeName: meta?.exchangeName ?? instrument.category,
                marketStatus,
                candles,
            },
            {
                headers: {
                    "Cache-Control": "no-store, max-age=0",
                },
            }
        );
    } catch (err) {
        const message =
            err instanceof Error
                ? err.message
                : `Failed to fetch live market data for ${symbol}`;
        return NextResponse.json({ error: message }, { status: 502 });
    }
}
