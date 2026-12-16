import { NextRequest, NextResponse } from "next/server";
import type { Time } from "lightweight-charts";
import { computeAiPrediction, computeMomentumAnalysis } from "../../lib/indicators";
import {
    CANDIDATE_INSTRUMENTS,
    CATALOG_QUOTE_ASSETS,
    InstrumentDef,
    OHLCVCandle,
    TIMEFRAMES,
    Timeframe,
    SCREENED_SYMBOLS,
    aggregateBinanceCandles,
    getBinanceFetchLimit,
    getBinanceStreamInterval,
    isAggregatedTimeframe,
    instrumentFromSymbol,
    isLeveragedToken,
    sectorOfBase,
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
            // Paginate backwards with endTime beyond the 1000-candle API cap.
            const rawAll: unknown[][] = [];
            let endTime: number | undefined;
            let failed = false;
            while (rawAll.length < limit) {
                const batchLimit = Math.min(1000, limit - rawAll.length);
                const endParam = endTime !== undefined ? `&endTime=${endTime}` : "";
                const url = `${host}/api/v3/klines?symbol=${encodeURIComponent(
                    symbol
                )}&interval=${encodeURIComponent(streamInterval)}&limit=${batchLimit}${endParam}`;
                const res = await fetch(url, { cache: "no-store", signal: controller.signal });
                if (!res.ok) {
                    failed = true;
                    break;
                }
                const batch = (await res.json()) as unknown[][];
                if (!Array.isArray(batch) || batch.length === 0) break;
                rawAll.unshift(...batch);
                endTime = Number(batch[0][0]) - 1;
                if (batch.length < batchLimit) break;
            }
            clearTimeout(timer);
            if (failed || rawAll.length === 0) continue;
            const parsed: OHLCVCandle[] = rawAll.map((k) => ({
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

// Screener scans a bounded liquid universe (~45 pairs): scanning the full
// ~1,200-pair catalog server-side would blow Binance rate limits. The chart
// itself still accepts any catalog symbol dynamically.
async function handleMomentumScanner(timeframe: Timeframe) {
    const results = await Promise.all(
        SCREENED_SYMBOLS.map(async (symbol) => {
            const inst = instrumentFromSymbol(symbol);
            if (!inst) return null;
            try {
                const scanLimit = isAggregatedTimeframe(timeframe)
                    ? Math.min(getBinanceFetchLimit(timeframe), 1000)
                    : 140;
                const candles = await fetchBinanceServerCandles(symbol, timeframe, scanLimit, 5000);
                if (candles.length < 30) return null;
                const analysis = computeMomentumAnalysis(candles, timeframe);
                if (!analysis) return null;

                const price = analysis.metrics.price;
                const smc = analysis.metrics.smc;

                // Sampled closes: sparkline + normalized performance series.
                const sampled = candles
                    .slice(-60)
                    .filter((_, i, arr) => i % 2 === 0 || i === arr.length - 1)
                    .map((c) => c.close);
                const first = sampled[0];
                const pctChange = first > 0 ? ((price - first) / first) * 100 : 0;
                const round2 = (v: number) => Number(v.toFixed(2));

                // Nearest unmitigated Order Block distance.
                let obText = "OB —";
                let obBest: { dist: number; text: string } | null = null;
                for (const z of smc.orderBlocks) {
                    if (z.mitigated) continue;
                    let dist: number;
                    let text: string;
                    if (price > z.top) {
                        dist = ((price - z.top) / price) * 100;
                        text = `OB ${dist.toFixed(1)}% below`;
                    } else if (price < z.bottom) {
                        dist = ((z.bottom - price) / price) * 100;
                        text = `OB ${dist.toFixed(1)}% above`;
                    } else {
                        dist = 0;
                        text = "In OB zone";
                    }
                    if (!obBest || dist < obBest.dist) obBest = { dist, text };
                }
                if (obBest) obText = obBest.text;

                // Nearest Fair Value Gap line distance.
                let fvgText = "FVG —";
                let fvgBest: { dist: number; text: string } | null = null;
                for (const line of smc.smcLines) {
                    if (!line.label.includes("FVG")) continue;
                    const dist = (Math.abs(line.price - price) / price) * 100;
                    const text =
                        line.price < price
                            ? `FVG ${dist.toFixed(1)}% below`
                            : `FVG ${dist.toFixed(1)}% above`;
                    if (!fvgBest || dist < fvgBest.dist) fvgBest = { dist, text };
                }
                if (fvgBest) fvgText = fvgBest.text;

                const arrow = pctChange >= 0 ? "↑" : "↓";
                const smcBadge =
                    smc.breakType !== "none"
                        ? `${smc.breakType} ${arrow}`
                        : smc.structure !== "ranging"
                          ? `${smc.structure === "bullish" ? "BOS" : "CHoCH"} ${arrow}`
                          : "Ranging";

                return {
                    coin: {
                        symbol: inst.symbol,
                        displaySymbol: inst.displaySymbol,
                        name: inst.name,
                        sector: sectorOfBase(inst.baseAsset ?? ""),
                        latestPrice: price,
                        pctChange: round2(pctChange),
                        momentumScore: analysis.momentumScore,
                        spark: sampled.map(round2),
                        smc: {
                            structure: smc.structure,
                            breakType: smc.breakType,
                            badge: smcBadge,
                            obText,
                            fvgText,
                            liqSwept: smc.sweep !== "none",
                        },
                    },
                    series: {
                        symbol: inst.symbol,
                        displaySymbol: inst.displaySymbol,
                        pct: round2(pctChange),
                        points: sampled.map((v) => round2((v / first) * 100)),
                    },
                };
            } catch {
                return null;
            }
        })
    );

    const valid = results.filter((r) => r !== null);
    const bullish = valid.filter((r) => r.coin.pctChange >= 0).length;

    const sectorMap = new Map<string, { sector: string; sum: number; count: number; bullish: number }>();
    for (const r of valid) {
        const s = r.coin.sector;
        const agg = sectorMap.get(s) ?? { sector: s, sum: 0, count: 0, bullish: 0 };
        agg.sum += r.coin.pctChange;
        agg.count += 1;
        if (r.coin.pctChange >= 0) agg.bullish += 1;
        sectorMap.set(s, agg);
    }
    const sectors = [...sectorMap.values()]
        .map((a) => ({
            sector: a.sector,
            avgPct: Number((a.sum / a.count).toFixed(2)),
            count: a.count,
            bullish: a.bullish,
        }))
        .sort((x, y) => y.avgPct - x.avgPct);

    return NextResponse.json(
        {
            timeframe,
            coins: valid.map((r) => r.coin),
            series: valid.map((r) => r.series),
            sectors,
            breadth: { bullish, bearish: valid.length - bullish, total: valid.length },
            scannedCount: SCREENED_SYMBOLS.length,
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
    if (action === "ai") {
        const symbol = req.nextUrl.searchParams.get("symbol")?.trim().toUpperCase() ?? "";
        const instrument = symbol ? instrumentFromSymbol(symbol) : null;
        if (!instrument) {
            return NextResponse.json({ error: "Missing/unsupported symbol" }, { status: 400 });
        }
        // 1 year at the chart timeframe is up to 525k bars (1m); pick the
        // finest native interval whose 1Y span stays <= ~12k bars so the
        // paginated fetch stays bounded (~12 Binance requests).
        const SEC: Partial<Record<Timeframe, number>> = { "1m": 60, "5m": 300, "15m": 900, "30m": 1800, "1h": 3600, "2h": 7200, "4h": 14400, "12h": 43200, "1d": 86400, "1w": 604800, "1M": 2592000 };
        const ALL_SEC: Record<string, number> = { "1s": 1, "5s": 5, "15s": 15, "30s": 30, "1m": 60, "3m": 180, "5m": 300, "15m": 900, "30m": 1800, "45m": 2700, "1h": 3600, "2h": 7200, "3h": 10800, "4h": 14400, "6h": 21600, "8h": 28800, "12h": 43200, "1d": 86400, "3d": 259200, "1w": 604800, "2w": 1209600, "1M": 2592000, "3M": 7776000, "6M": 15552000, "1Y": 31536000 };
        const curSec = ALL_SEC[timeframe] ?? 900;
        const candidates = Object.keys(SEC) as Timeframe[];
        const analysisTimeframe = candidates.find((c) => (SEC[c] ?? 0) >= curSec && 365 * 86400 / (SEC[c] ?? 1) <= 12000) ?? "1M";
        const limit = Math.min(12000, Math.max(600, Math.ceil((365 * 86400) / (SEC[analysisTimeframe] ?? 3600))));
        const candles = await fetchBinanceServerCandles(instrument.symbol, analysisTimeframe, limit, 15000);
        const result = computeAiPrediction(candles, timeframe, analysisTimeframe);
        if (!result) {
            return NextResponse.json({ error: `Insufficient 1Y history for ${instrument.symbol} (${candles.length} bars)` }, { status: 422 });
        }
        return NextResponse.json(
            { symbol: instrument.symbol, ...result },
            { headers: { "Cache-Control": "no-store, max-age=0" } }
        );
    }

    const symbol = req.nextUrl.searchParams.get("symbol")?.trim().toUpperCase() ?? "";
    const instrument = symbol ? instrumentFromSymbol(symbol) : null;
    if (!instrument) {
        return NextResponse.json(
            { error: symbol ? `Unsupported Binance symbol: ${symbol}` : "Missing required symbol query parameter" },
            { status: 400 }
        );
    }
    const limit = getBinanceFetchLimit(timeframe);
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
