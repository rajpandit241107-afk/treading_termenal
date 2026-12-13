import { NextRequest, NextResponse } from "next/server";
import type { Time } from "lightweight-charts";
import { computeMomentumAnalysis } from "../../lib/indicators";
import {
    CANDIDATE_INSTRUMENTS,
    CATALOG_QUOTE_ASSETS,
    InstrumentDef,
    OHLCVCandle,
    TIMEFRAMES,
    Timeframe,
    aggregateBinanceCandles,
    getBinanceStreamInterval,
    instrumentFromSymbol,
    isLeveragedToken,
    sortCatalog,
} from "../../lib/markets";

const BINANCE_HOSTS = ["https://data-api.binance.vision", "https://api.binance.com"];
const CATALOG_TTL_MS = 5 * 60 * 1000;

// Module-level cache: survives across requests on a warm server instance, so
// exchangeInfo (heavy) is fetched at most once per TTL window and a transient
// Binance 429/network error can fall back to the last good catalog.
let catalogCache: { at: number; instruments: InstrumentDef[] } | null = null;

interface BinanceSymbolInfo {
    symbol: string;
    baseAsset: string;
    quoteAsset: string;
    status: string;
    isSpotTradingAllowed?: boolean;
    permissions?: string[];
}

async function fetchBinanceExchangeInfo(): Promise<InstrumentDef[]> {
    let lastErr: unknown = null;
    for (const host of BINANCE_HOSTS) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 20000);
        try {
            const res = await fetch(`${host}/api/v3/exchangeInfo`, {
                cache: "no-store",
                signal: controller.signal,
            });
            clearTimeout(timer);
            if (res.status === 429) {
                throw new Error("Binance rate limit (429) on exchangeInfo");
            }
            if (!res.ok) {
                lastErr = new Error(`Binance HTTP ${res.status}`);
                continue;
            }
            const json = (await res.json()) as { symbols?: BinanceSymbolInfo[] };
            if (!Array.isArray(json.symbols) || json.symbols.length === 0) {
                lastErr = new Error("Empty Binance exchangeInfo");
                continue;
            }
            const quoteSet = new Set<string>(CATALOG_QUOTE_ASSETS);
            const instruments: InstrumentDef[] = [];
            for (const s of json.symbols) {
                if (s.status !== "TRADING") continue;
                if (s.isSpotTradingAllowed === false) continue;
                // NOTE: Binance now returns permissions: [] with spot access in
                // permissionSets, so isSpotTradingAllowed is the reliable gate.
                if (!quoteSet.has(s.quoteAsset)) continue;
                if (isLeveragedToken(s.baseAsset)) continue;
                const inst = instrumentFromSymbol(s.symbol, s.baseAsset, s.quoteAsset);
                if (inst) instruments.push(inst);
            }
            return sortCatalog(instruments);
        } catch (err) {
            clearTimeout(timer);
            lastErr = err;
            if (err instanceof Error && err.message.includes("429")) break;
        }
    }
    throw lastErr instanceof Error ? lastErr : new Error("Failed to fetch Binance exchangeInfo");
}

async function handleCatalog() {
    const now = Date.now();
    if (catalogCache && now - catalogCache.at < CATALOG_TTL_MS) {
        return NextResponse.json({
            instruments: catalogCache.instruments,
            total: catalogCache.instruments.length,
            source: "cache",
            stale: false,
        });
    }
    try {
        const instruments = await fetchBinanceExchangeInfo();
        if (instruments.length === 0) throw new Error("No tradable Binance pairs returned");
        catalogCache = { at: now, instruments };
        return NextResponse.json({
            instruments,
            total: instruments.length,
            source: "binance",
            stale: false,
        });
    } catch (err) {
        const message = err instanceof Error ? err.message : "Binance catalog unavailable";
        // Graceful degradation: last good catalog, else the hardcoded majors.
        const fallback = catalogCache?.instruments ?? [...CANDIDATE_INSTRUMENTS];
        return NextResponse.json(
            {
                instruments: fallback,
                total: fallback.length,
                source: catalogCache ? "cache" : "fallback",
                stale: true,
                error: message,
            },
            { headers: { "Cache-Control": "no-store, max-age=0", "Retry-After": "60" } }
        );
    }
}

async function fetchBinanceServerCandles(
    symbol: string,
    timeframe: Timeframe,
    limit: number,
    timeoutMs = 6000
): Promise<OHLCVCandle[]> {
    const streamInterval = getBinanceStreamInterval(timeframe);
    for (const host of BINANCE_HOSTS) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const url = `${host}/api/v3/klines?symbol=${encodeURIComponent(
                symbol
            )}&interval=${encodeURIComponent(streamInterval)}&limit=${limit}`;
            const res = await fetch(url, { cache: "no-store", signal: controller.signal });
            clearTimeout(timer);
            if (!res.ok) continue;
            const raw = (await res.json()) as unknown[][];
            if (!Array.isArray(raw) || raw.length === 0) continue;
            const parsed: OHLCVCandle[] = raw.map((k) => ({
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

// Scanner stays scoped to the majors: scanning ~1,000 pairs would blow Binance
// rate limits. The chart itself accepts any catalog symbol dynamically.
async function handleMomentumScanner(timeframe: Timeframe) {
    const results = await Promise.all(
        CANDIDATE_INSTRUMENTS.map(async (inst) => {
            try {
                const candles = await fetchBinanceServerCandles(inst.symbol, timeframe, 140, 5000);
                if (candles.length < 16) return null;
                const analysis = computeMomentumAnalysis(candles, timeframe);
                if (!analysis) return null;
                return {
                    instrument: { ...inst, marketStatus: "LIVE" as const },
                    marketStatus: "LIVE" as const,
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
    const valid = results.filter((r) => r !== null);
    const buying = valid
        .filter((i) => i.momentumScore > 0)
        .sort((a, b) => b.momentumScore - a.momentumScore)
        .slice(0, 3);
    const buyingSymbols = new Set(buying.map((b) => b.instrument.symbol));
    const selling = valid
        .filter((i) => !buyingSymbols.has(i.instrument.symbol) && i.momentumScore < 0)
        .sort((a, b) => a.momentumScore - b.momentumScore)
        .slice(0, 3);
    return NextResponse.json(
        {
            timeframe,
            buying,
            selling,
            openMarkets: valid.length ? ["Crypto"] : [],
            closedMarkets: valid.length ? [] : ["Crypto"],
            scannedCount: CANDIDATE_INSTRUMENTS.length,
            validCount: valid.length,
        },
        { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
}

export async function GET(req: NextRequest) {
    const action = req.nextUrl.searchParams.get("action");
    const tfParam = (req.nextUrl.searchParams.get("timeframe")?.trim() ?? "15m") as Timeframe;
    const timeframe: Timeframe = TIMEFRAMES.includes(tfParam) ? tfParam : "15m";

    if (action === "catalog") return handleCatalog();
    if (action === "scanner") return handleMomentumScanner(timeframe);

    const symbol = req.nextUrl.searchParams.get("symbol")?.trim().toUpperCase() ?? "";
    const instrument = symbol ? instrumentFromSymbol(symbol) : null;
    if (!instrument) {
        return NextResponse.json(
            { error: symbol ? `Unsupported Binance symbol: ${symbol}` : "Missing required symbol query parameter" },
            { status: 400 }
        );
    }
    const limit = timeframe === "3h" ? 360 : timeframe === "2w" ? 240 : 200;
    const candles = await fetchBinanceServerCandles(instrument.symbol, timeframe, limit);
    if (candles.length === 0) {
        return NextResponse.json(
            { error: `No live candles available for ${instrument.symbol}` },
            { status: 404 }
        );
    }
    return NextResponse.json(
        {
            symbol: instrument.symbol,
            timeframe,
            currency: "USD",
            exchangeName: "Binance Spot",
            marketStatus: "LIVE",
            candles,
        },
        { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
}
