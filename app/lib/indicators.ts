import type { HistogramData, LineData, Time } from "lightweight-charts";
import { aggregateUtcBucketCandles } from "./markets";
import type { OHLCVCandle, Timeframe } from "./markets";

export type { OHLCVCandle, Timeframe };

export interface IndicatorToggles {
    ema20: boolean;
    ema50: boolean;
    ema200: boolean;
    sma20: boolean;
    wma20: boolean;
    rsi14: boolean;
    atr14: boolean;
    macd: boolean;
    stochastic14: boolean;
    adx14: boolean;
    cci20: boolean;
    williams14: boolean;
    obv: boolean;
    pivots: boolean;
    bollingerBands: boolean;
    vwap: boolean;
}

export const DEFAULT_INDICATORS: IndicatorToggles = {
    ema20: true,
    ema50: false,
    ema200: false,
    sma20: false,
    wma20: false,
    rsi14: false,
    atr14: false,
    macd: false,
    stochastic14: false,
    adx14: false,
    cci20: false,
    williams14: false,
    obv: false,
    pivots: false,
    bollingerBands: false,
    vwap: false,
};

/** User-adjustable periods for parameterized indicators (UI steppers). */
export interface IndicatorPeriods {
    rsi: number;
    atr: number;
    stoch: number;
    adx: number;
    cci: number;
    williams: number;
    bbPeriod: number;
    bbMult: number;
}

export const DEFAULT_INDICATOR_PERIODS: IndicatorPeriods = {
    rsi: 14,
    atr: 14,
    stoch: 14,
    adx: 14,
    cci: 20,
    williams: 14,
    bbPeriod: 20,
    bbMult: 2,
};

export interface PriceLineItem {
    id: string;
    label: string;
    price: number;
    color: string;
    lineStyle?: "solid" | "dotted" | "dashed";
    lineWidth?: 1 | 2 | 3 | 4;
    kind: "custom" | "support" | "resistance" | "liquidity" | "prediction";
    note?: string;
}

export type SMCSignalType = "LONG" | "SHORT" | "NO_TRADE";

export interface OrderBlockZone {
    kind: "bullish" | "bearish";
    top: number;
    bottom: number;
    /** Candle index in the loaded series (chart logical coordinate). */
    index: number;
    mitigated: boolean;
}

export interface SMCAnalysis {
    signal: SMCSignalType;
    structure: "bullish" | "bearish" | "ranging";
    sweep: "bullish_sweep" | "bearish_sweep" | "none";
    confluence: string[];
    noTradeReason: string | null;
    smcLines: PriceLineItem[];
    preferredSl: number | null;
    preferredTp: number | null;
    orderBlocks: OrderBlockZone[];
    breakType: "BOS" | "CHoCH" | "none";
}

export interface ChartMetrics {
    price: number;
    atr14: number | null;
    ema20: number | null;
    ema50: number | null;
    rsi14: number | null;
    supports: number[];
    resistances: number[];
    liquidityLines: PriceLineItem[];
    smc: SMCAnalysis;
    candleCount: number;
    macdHist: number | null;
    bbPctB: number | null;
    volumeRatio: number | null;
    pivots: { label: string; price: number }[];
}

export interface PredictionLevelDetail {
    price: number;
    pct: number;
    score: number; // 1..100 technical probability score
    structuralAligned: boolean;
}

export interface PredictionSummary {
    basePrice: number;
    timeframe: Timeframe;
    volatility: number;
    usedAtr: boolean;
    bias: "Bullish" | "Bearish";
    smcSignal: SMCSignalType;
    noTradeReason: string | null;
    confluenceLabel: string;
    tp1: PredictionLevelDetail;
    tp2: PredictionLevelDetail;
    sl1: PredictionLevelDetail;
    sl2: PredictionLevelDetail;
    entryZoneLow: number;
    entryZoneHigh: number;
    /** Reward-to-risk to TP2 (entry-zone mid vs SL1). Valid setups require >= 2. */
    riskReward: number;
}

export interface BollingerOutput {
    upper: LineData<Time>[];
    middle: LineData<Time>[];
    lower: LineData<Time>[];
}

export interface MacdOutput {
    macd: LineData<Time>[];
    signal: LineData<Time>[];
    histogram: HistogramData<Time>[];
}

export function formatPrice(price: number): string {
    if (!Number.isFinite(price)) return "0.00";
    if (price >= 1000) {
        return price.toLocaleString(undefined, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        });
    }
    if (price >= 1) {
        return price.toLocaleString(undefined, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 4,
        });
    }
    return price.toLocaleString(undefined, {
        minimumFractionDigits: 4,
        maximumFractionDigits: 6,
    });
}

export function roundToPricePrecision(
    value: number,
    referencePrice: number
): number {
    if (referencePrice >= 1000) return Number(value.toFixed(2));
    if (referencePrice >= 1) return Number(value.toFixed(4));
    return Number(value.toFixed(6));
}

export function calculateEMA(
    candles: OHLCVCandle[],
    period: number
): LineData<Time>[] {
    if (candles.length < period || period <= 0) return [];
    const k = 2 / (period + 1);
    const out: LineData<Time>[] = [];

    let sum = 0;
    for (let i = 0; i < period; i++) {
        sum += candles[i].close;
    }
    let prev = sum / period;
    out.push({ time: candles[period - 1].time, value: prev });

    for (let i = period; i < candles.length; i++) {
        prev = candles[i].close * k + prev * (1 - k);
        out.push({ time: candles[i].time, value: prev });
    }
    return out;
}

export function calculateSMA(
    candles: OHLCVCandle[],
    period: number
): LineData<Time>[] {
    if (candles.length < period || period <= 0) return [];
    const out: LineData<Time>[] = [];
    let rollingSum = 0;

    for (let i = 0; i < candles.length; i++) {
        rollingSum += candles[i].close;
        if (i >= period) {
            rollingSum -= candles[i - period].close;
        }
        if (i >= period - 1) {
            out.push({ time: candles[i].time, value: rollingSum / period });
        }
    }
    return out;
}

export function calculateBollingerBands(
    candles: OHLCVCandle[],
    period = 20,
    stdDevMultiplier = 2
): BollingerOutput {
    if (candles.length < period) {
        return { upper: [], middle: [], lower: [] };
    }

    const upper: LineData<Time>[] = [];
    const middle: LineData<Time>[] = [];
    const lower: LineData<Time>[] = [];

    for (let i = period - 1; i < candles.length; i++) {
        let sum = 0;
        for (let j = i - period + 1; j <= i; j++) {
            sum += candles[j].close;
        }
        const mean = sum / period;

        let sqDiffSum = 0;
        for (let j = i - period + 1; j <= i; j++) {
            const diff = candles[j].close - mean;
            sqDiffSum += diff * diff;
        }
        const std = Math.sqrt(sqDiffSum / period);

        const time = candles[i].time;
        middle.push({ time, value: mean });
        upper.push({ time, value: mean + stdDevMultiplier * std });
        lower.push({ time, value: mean - stdDevMultiplier * std });
    }

    return { upper, middle, lower };
}

function getVwapSessionKey(timeSec: number, timeframe: Timeframe): string {
    const d = new Date(timeSec * 1000);
    const year = d.getUTCFullYear();
    if (
        timeframe === "1w" ||
        timeframe === "2w" ||
        timeframe === "1M" ||
        timeframe === "3M" ||
        timeframe === "6M" ||
        timeframe === "1Y"
    ) {
        return `${year}`;
    }
    if (timeframe === "1d" || timeframe === "3d") {
        return `${year}-${d.getUTCMonth()}`;
    }
    return `${year}-${d.getUTCMonth()}-${d.getUTCDate()}`;
}

export function calculateVWAP(
    candles: OHLCVCandle[],
    timeframe: Timeframe
): LineData<Time>[] {
    if (candles.length === 0) return [];
    const out: LineData<Time>[] = [];

    let currentSession = "";
    let cumulativePV = 0;
    let cumulativeVol = 0;

    for (const c of candles) {
        const session = getVwapSessionKey(Number(c.time), timeframe);
        if (session !== currentSession) {
            currentSession = session;
            cumulativePV = 0;
            cumulativeVol = 0;
        }

        const typicalPrice = (c.high + c.low + c.close) / 3;
        const vol = c.volume > 0 ? c.volume : 0;
        cumulativePV += typicalPrice * vol;
        cumulativeVol += vol;

        const vwap = cumulativeVol > 0 ? cumulativePV / cumulativeVol : typicalPrice;
        out.push({ time: c.time, value: vwap });
    }

    return out;
}

export function calculateRSI(
    candles: OHLCVCandle[],
    period = 14
): LineData<Time>[] {
    if (candles.length <= period) return [];
    const out: LineData<Time>[] = [];

    let gainSum = 0;
    let lossSum = 0;
    for (let i = 1; i <= period; i++) {
        const change = candles[i].close - candles[i - 1].close;
        if (change > 0) gainSum += change;
        else lossSum += Math.abs(change);
    }

    let avgGain = gainSum / period;
    let avgLoss = lossSum / period;

    const toRsi = (g: number, l: number): number => {
        if (l === 0) return g === 0 ? 50 : 100;
        const rs = g / l;
        return 100 - 100 / (1 + rs);
    };

    out.push({ time: candles[period].time, value: toRsi(avgGain, avgLoss) });

    for (let i = period + 1; i < candles.length; i++) {
        const change = candles[i].close - candles[i - 1].close;
        const gain = change > 0 ? change : 0;
        const loss = change < 0 ? Math.abs(change) : 0;

        avgGain = (avgGain * (period - 1) + gain) / period;
        avgLoss = (avgLoss * (period - 1) + loss) / period;

        out.push({ time: candles[i].time, value: toRsi(avgGain, avgLoss) });
    }

    return out;
}

export function calculateATR(
    candles: OHLCVCandle[],
    period = 14
): LineData<Time>[] {
    if (candles.length <= period) return [];
    const out: LineData<Time>[] = [];

    const trueRanges: number[] = [];
    for (let i = 1; i < candles.length; i++) {
        const high = candles[i].high;
        const low = candles[i].low;
        const prevClose = candles[i - 1].close;
        const tr = Math.max(
            high - low,
            Math.abs(high - prevClose),
            Math.abs(low - prevClose)
        );
        trueRanges.push(tr);
    }

    let sum = 0;
    for (let i = 0; i < period; i++) {
        sum += trueRanges[i];
    }
    let prevAtr = sum / period;
    out.push({ time: candles[period].time, value: prevAtr });

    for (let i = period; i < trueRanges.length; i++) {
        prevAtr = (prevAtr * (period - 1) + trueRanges[i]) / period;
        out.push({ time: candles[i + 1].time, value: prevAtr });
    }

    return out;
}

function calculateEMAFromValues(
    points: LineData<Time>[],
    period: number
): LineData<Time>[] {
    if (points.length < period || period <= 0) return [];
    const k = 2 / (period + 1);
    const out: LineData<Time>[] = [];

    let sum = 0;
    for (let i = 0; i < period; i++) {
        sum += points[i].value;
    }
    let prev = sum / period;
    out.push({ time: points[period - 1].time, value: prev });

    for (let i = period; i < points.length; i++) {
        prev = points[i].value * k + prev * (1 - k);
        out.push({ time: points[i].time, value: prev });
    }
    return out;
}

export function calculateMACD(
    candles: OHLCVCandle[],
    fastPeriod = 12,
    slowPeriod = 26,
    signalPeriod = 9
): MacdOutput {
    if (candles.length < slowPeriod + signalPeriod) {
        return { macd: [], signal: [], histogram: [] };
    }

    const emaFast = calculateEMA(candles, fastPeriod);
    const emaSlow = calculateEMA(candles, slowPeriod);
    const offset = slowPeriod - fastPeriod;

    const macdLine: LineData<Time>[] = [];
    for (let i = 0; i < emaSlow.length; i++) {
        const fastPt = emaFast[i + offset];
        const slowPt = emaSlow[i];
        if (!fastPt || !slowPt) continue;
        macdLine.push({
            time: slowPt.time,
            value: fastPt.value - slowPt.value,
        });
    }

    const signalLine = calculateEMAFromValues(macdLine, signalPeriod);
    const sigOffset = signalPeriod - 1;
    const histogram: HistogramData<Time>[] = [];

    for (let i = 0; i < signalLine.length; i++) {
        const macdPt = macdLine[i + sigOffset];
        const sigPt = signalLine[i];
        if (!macdPt || !sigPt) continue;
        const diff = macdPt.value - sigPt.value;
        histogram.push({
            time: sigPt.time,
            value: diff,
            color:
                diff >= 0
                    ? "rgba(16, 185, 129, 0.7)"
                    : "rgba(239, 68, 68, 0.7)",
        });
    }

    return {
        macd: macdLine,
        signal: signalLine,
        histogram,
    };
}

export function calculateWMA(
    candles: OHLCVCandle[],
    period: number
): LineData<Time>[] {
    if (candles.length < period || period <= 0) return [];
    const denom = (period * (period + 1)) / 2;
    const out: LineData<Time>[] = [];
    for (let i = period - 1; i < candles.length; i++) {
        let sum = 0;
        for (let j = 0; j < period; j++) {
            sum += candles[i - period + 1 + j].close * (j + 1);
        }
        out.push({ time: candles[i].time, value: sum / denom });
    }
    return out;
}

export interface StochasticOutput {
    k: LineData<Time>[];
    d: LineData<Time>[];
}

export function calculateStochastic(
    candles: OHLCVCandle[],
    kPeriod = 14,
    smooth = 3
): StochasticOutput {
    if (candles.length < kPeriod || kPeriod <= 0) return { k: [], d: [] };
    const raw: number[] = new Array(candles.length).fill(Number.NaN);
    for (let i = kPeriod - 1; i < candles.length; i++) {
        let hh = -Infinity;
        let ll = Infinity;
        for (let j = i - kPeriod + 1; j <= i; j++) {
            hh = Math.max(hh, candles[j].high);
            ll = Math.min(ll, candles[j].low);
        }
        raw[i] = hh === ll ? 50 : ((candles[i].close - ll) / (hh - ll)) * 100;
    }
    const k: LineData<Time>[] = [];
    const d: LineData<Time>[] = [];
    for (let i = kPeriod - 1; i < candles.length; i++) {
        let sum = 0;
        let n = 0;
        for (let j = Math.max(kPeriod - 1, i - smooth + 1); j <= i; j++) {
            sum += raw[j];
            n++;
        }
        const kv = sum / n;
        k.push({ time: candles[i].time, value: kv });
        if (i >= kPeriod - 1 + smooth - 1) {
            const dvals = k.slice(-smooth);
            const dv = dvals.reduce((s, p) => s + p.value, 0) / dvals.length;
            d.push({ time: candles[i].time, value: dv });
        }
    }
    return { k, d };
}

export function calculateADX(
    candles: OHLCVCandle[],
    period = 14
): LineData<Time>[] {
    if (candles.length <= period * 2 || period <= 0) return [];
    const trs: number[] = [];
    const plusDM: number[] = [];
    const minusDM: number[] = [];
    for (let i = 1; i < candles.length; i++) {
        const c = candles[i];
        const prev = candles[i - 1];
        const up = c.high - prev.high;
        const down = prev.low - c.low;
        trs.push(
            Math.max(
                c.high - c.low,
                Math.abs(c.high - prev.close),
                Math.abs(c.low - prev.close)
            )
        );
        plusDM.push(up > down && up > 0 ? up : 0);
        minusDM.push(down > up && down > 0 ? down : 0);
    }
    // Wilder smoothing
    const smooth = (arr: number[]): number[] => {
        const out: number[] = [];
        let acc = 0;
        for (let i = 0; i < arr.length; i++) {
            if (i < period) acc += arr[i];
            else acc = acc - acc / period + arr[i];
            if (i >= period - 1) out.push(acc);
        }
        return out;
    };
    const sTR = smooth(trs);
    const sPlus = smooth(plusDM);
    const sMinus = smooth(minusDM);
    const dx: number[] = [];
    for (let i = 0; i < sTR.length; i++) {
        if (sTR[i] === 0) {
            dx.push(0);
            continue;
        }
        const plusDI = (sPlus[i] / sTR[i]) * 100;
        const minusDI = (sMinus[i] / sTR[i]) * 100;
        const denom = plusDI + minusDI;
        dx.push(denom === 0 ? 0 : (Math.abs(plusDI - minusDI) / denom) * 100);
    }
    const adx = smooth(dx).map((v) => v / period);
    const offset = period - 1 + period; // first ADX aligns after 2*period-1 bars
    const out: LineData<Time>[] = [];
    for (let i = 0; i < adx.length; i++) {
        const idx = offset + i;
        if (idx < candles.length) out.push({ time: candles[idx].time, value: adx[i] });
    }
    return out;
}

export function calculateCCI(
    candles: OHLCVCandle[],
    period = 20
): LineData<Time>[] {
    if (candles.length < period || period <= 0) return [];
    const tp = candles.map((c) => (c.high + c.low + c.close) / 3);
    const out: LineData<Time>[] = [];
    for (let i = period - 1; i < candles.length; i++) {
        let sum = 0;
        for (let j = i - period + 1; j <= i; j++) sum += tp[j];
        const sma = sum / period;
        let md = 0;
        for (let j = i - period + 1; j <= i; j++) md += Math.abs(tp[j] - sma);
        md /= period;
        out.push({
            time: candles[i].time,
            value: md === 0 ? 0 : (tp[i] - sma) / (0.015 * md),
        });
    }
    return out;
}

export function calculateWilliamsR(
    candles: OHLCVCandle[],
    period = 14
): LineData<Time>[] {
    if (candles.length < period || period <= 0) return [];
    const out: LineData<Time>[] = [];
    for (let i = period - 1; i < candles.length; i++) {
        let hh = -Infinity;
        let ll = Infinity;
        for (let j = i - period + 1; j <= i; j++) {
            hh = Math.max(hh, candles[j].high);
            ll = Math.min(ll, candles[j].low);
        }
        out.push({
            time: candles[i].time,
            value: hh === ll ? -50 : ((hh - candles[i].close) / (hh - ll)) * -100,
        });
    }
    return out;
}

export function calculateOBV(candles: OHLCVCandle[]): LineData<Time>[] {
    const out: LineData<Time>[] = [];
    let obv = 0;
    for (let i = 0; i < candles.length; i++) {
        if (i > 0) {
            if (candles[i].close > candles[i - 1].close) obv += candles[i].volume;
            else if (candles[i].close < candles[i - 1].close) obv -= candles[i].volume;
        }
        out.push({ time: candles[i].time, value: obv });
    }
    return out;
}

/** Classic daily pivot points from the previous completed UTC day bucket. */
export function calculatePivots(
    candles: OHLCVCandle[]
): { label: string; price: number }[] {
    const days = aggregateUtcBucketCandles(candles, 86400, 0);
    if (days.length < 1) return [];
    const prev = days.length >= 2 ? days[days.length - 2] : days[days.length - 1];
    const pp = (prev.high + prev.low + prev.close) / 3;
    const range = prev.high - prev.low;
    const ref = prev.close;
    const levels = [
        { label: "R2", price: pp + range },
        { label: "R1", price: 2 * pp - prev.low },
        { label: "PP", price: pp },
        { label: "S1", price: 2 * pp - prev.high },
        { label: "S2", price: pp - range },
    ];
    return levels
        .filter((l) => Number.isFinite(l.price) && l.price > 0)
        .map((l) => ({ label: l.label, price: roundToPricePrecision(l.price, ref) }));
}

function clusterLevels(levels: number[], tolerancePct = 0.004): number[] {
    if (levels.length === 0) return [];
    const sorted = [...levels].sort((a, b) => a - b);
    const clusters: { sum: number; count: number; anchor: number }[] = [];

    for (const lvl of sorted) {
        const last = clusters[clusters.length - 1];
        if (last && Math.abs(lvl - last.anchor) / last.anchor <= tolerancePct) {
            last.sum += lvl;
            last.count += 1;
        } else {
            clusters.push({ sum: lvl, count: 1, anchor: lvl });
        }
    }

    return clusters.map((c) => c.sum / c.count);
}

export function detectSupportResistance(
    candles: OHLCVCandle[],
    currentPrice: number
): { supports: number[]; resistances: number[] } {
    if (
        candles.length < 15 ||
        !Number.isFinite(currentPrice) ||
        currentPrice <= 0
    ) {
        return { supports: [], resistances: [] };
    }

    const lookback = candles.slice(-220);
    const window = 4;
    const pivotHighs: number[] = [];
    const pivotLows: number[] = [];

    for (let i = window; i < lookback.length - window; i++) {
        const hi = lookback[i].high;
        const lo = lookback[i].low;
        let isPivotHigh = true;
        let isPivotLow = true;

        for (let j = i - window; j <= i + window; j++) {
            if (j === i) continue;
            if (lookback[j].high > hi) isPivotHigh = false;
            if (lookback[j].low < lo) isPivotLow = false;
            if (!isPivotHigh && !isPivotLow) break;
        }

        if (isPivotHigh) pivotHighs.push(hi);
        if (isPivotLow) pivotLows.push(lo);
    }

    const clusteredSupports = clusterLevels(pivotLows)
        .filter((p) => p < currentPrice * 0.9985)
        .sort((a, b) => b - a)
        .slice(0, 3)
        .map((p) => roundToPricePrecision(p, currentPrice));

    const clusteredResistances = clusterLevels(pivotHighs)
        .filter((p) => p > currentPrice * 1.0015)
        .sort((a, b) => a - b)
        .slice(0, 3)
        .map((p) => roundToPricePrecision(p, currentPrice));

    return {
        supports: clusteredSupports,
        resistances: clusteredResistances,
    };
}

/**
 * Computes Buy-Side Liquidity (BSL swing highs), Sell-Side Liquidity (SSL swing lows),
 * and High-Volume Liquidity Nodes (volume-at-price profile) directly from real candles.
 */
export function detectLiquidityLevels(
    candles: OHLCVCandle[],
    currentPrice: number
): PriceLineItem[] {
    if (
        candles.length < 20 ||
        !Number.isFinite(currentPrice) ||
        currentPrice <= 0
    ) {
        return [];
    }

    const lookback = candles.slice(-180);
    const window = 3;
    const swingHighs: { price: number; volume: number }[] = [];
    const swingLows: { price: number; volume: number }[] = [];

    let minLow = Infinity;
    let maxHigh = -Infinity;
    let totalVolume = 0;

    for (const c of lookback) {
        if (c.low < minLow) minLow = c.low;
        if (c.high > maxHigh) maxHigh = c.high;
        totalVolume += c.volume > 0 ? c.volume : 0;
    }

    for (let i = window; i < lookback.length - window; i++) {
        const hi = lookback[i].high;
        const lo = lookback[i].low;
        let isHigh = true;
        let isLow = true;

        for (let j = i - window; j <= i + window; j++) {
            if (j === i) continue;
            if (lookback[j].high > hi) isHigh = false;
            if (lookback[j].low < lo) isLow = false;
            if (!isHigh && !isLow) break;
        }

        if (isHigh && hi > currentPrice * 1.001) {
            swingHighs.push({ price: hi, volume: lookback[i].volume });
        }
        if (isLow && lo < currentPrice * 0.999) {
            swingLows.push({ price: lo, volume: lookback[i].volume });
        }
    }

    const lines: PriceLineItem[] = [];

    // Cluster swing highs into Buy-Side Liquidity (BSL) pools
    const bslPrices = clusterLevels(
        swingHighs.map((s) => s.price),
        0.0035
    )
        .sort((a, b) => a - b)
        .slice(0, 2);

    bslPrices.forEach((raw, idx) => {
        const price = roundToPricePrecision(raw, currentPrice);
        lines.push({
            id: `liq-bsl-${idx}`,
            label: idx === 0 ? "BSL · Liq High" : "BSL2 · Ext High",
            price,
            color: "#fbbf24",
            lineStyle: "dashed",
            lineWidth: 1,
            kind: "liquidity",
        });
    });

    // Cluster swing lows into Sell-Side Liquidity (SSL) pools
    const sslPrices = clusterLevels(
        swingLows.map((s) => s.price),
        0.0035
    )
        .sort((a, b) => b - a)
        .slice(0, 2);

    sslPrices.forEach((raw, idx) => {
        const price = roundToPricePrecision(raw, currentPrice);
        lines.push({
            id: `liq-ssl-${idx}`,
            label: idx === 0 ? "SSL · Liq Low" : "SSL2 · Ext Low",
            price,
            color: "#38bdf8",
            lineStyle: "dashed",
            lineWidth: 1,
            kind: "liquidity",
        });
    });

    // High-Volume Liquidity Node (POC) from volume-at-price distribution
    if (totalVolume > 0 && maxHigh > minLow) {
        const binCount = 24;
        const binSize = (maxHigh - minLow) / binCount;
        const bins = new Array<number>(binCount).fill(0);

        for (const c of lookback) {
            const typical = (c.high + c.low + c.close) / 3;
            const idx = Math.min(
                binCount - 1,
                Math.max(0, Math.floor((typical - minLow) / binSize))
            );
            bins[idx] += c.volume > 0 ? c.volume : 0;
        }

        let bestIdx = 0;
        for (let i = 1; i < bins.length; i++) {
            if (bins[i] > bins[bestIdx]) bestIdx = i;
        }

        const hvnRaw = minLow + (bestIdx + 0.5) * binSize;
        const hvnPrice = roundToPricePrecision(hvnRaw, currentPrice);
        const tooCloseToExisting = lines.some(
            (l) => Math.abs(l.price - hvnPrice) / currentPrice < 0.0025
        );
        if (!tooCloseToExisting) {
            lines.push({
                id: "liq-hvn",
                label: "HVN · Vol Pool",
                price: hvnPrice,
                color: "#a78bfa",
                lineStyle: "dotted",
                lineWidth: 2,
                kind: "liquidity",
            });
        }
    }

    return lines;
}

const FALLBACK_VOL_PCT_BY_TF: Record<Timeframe, number> = {
    "1s": 0.0009,
    "5s": 0.0018,
    "15s": 0.0028,
    "30s": 0.0035,
    "1m": 0.0025,
    "3m": 0.0038,
    "5m": 0.0045,
    "15m": 0.0075,
    "30m": 0.01,
    "45m": 0.0115,
    "1h": 0.013,
    "2h": 0.018,
    "3h": 0.021,
    "4h": 0.024,
    "6h": 0.029,
    "8h": 0.033,
    "12h": 0.037,
    "1d": 0.042,
    "3d": 0.06,
    "1w": 0.08,
    "2w": 0.115,
    "1M": 0.14,
    "3M": 0.22,
    "6M": 0.32,
    "1Y": 0.45,
};

function clampScore(value: number): number {
    return Math.max(1, Math.min(99, Math.round(value)));
}

/**
 * Calculates TP1, TP2, SL1, SL2 from real candle ATR(14), swing structure,
 * and EMA(20)/EMA(50)/RSI(14) trend alignment with 1-100 probability scores.
 */
export function calculatePredictionLevels(
    metrics: ChartMetrics,
    timeframe: Timeframe
): { summary: PredictionSummary; lines: PriceLineItem[] } {
    const currentPrice = metrics.price;
    const usedAtr = Boolean(
        metrics.atr14 && Number.isFinite(metrics.atr14) && metrics.atr14 > 0
    );
    const rawVol =
        usedAtr && metrics.atr14
            ? metrics.atr14
            : currentPrice * FALLBACK_VOL_PCT_BY_TF[timeframe];

    const unitAtr = Math.min(rawVol, currentPrice * 0.22);

    // Trend confluence from real EMA 20 / EMA 50 / RSI 14
    let trendScore = 0;
    const reasons: string[] = [];

    if (metrics.ema20 !== null) {
        if (currentPrice >= metrics.ema20) {
            trendScore += 1;
            reasons.push("Price>EMA20");
        } else {
            trendScore -= 1;
            reasons.push("Price<EMA20");
        }
    }
    if (metrics.ema20 !== null && metrics.ema50 !== null) {
        if (metrics.ema20 >= metrics.ema50) {
            trendScore += 1;
            reasons.push("EMA20>EMA50");
        } else {
            trendScore -= 1;
            reasons.push("EMA20<EMA50");
        }
    }
    if (metrics.rsi14 !== null) {
        if (metrics.rsi14 >= 53 && metrics.rsi14 <= 72) {
            trendScore += 0.75;
            reasons.push(`RSI ${metrics.rsi14.toFixed(0)}`);
        } else if (metrics.rsi14 <= 47 && metrics.rsi14 >= 28) {
            trendScore -= 0.75;
            reasons.push(`RSI ${metrics.rsi14.toFixed(0)}`);
        } else if (metrics.rsi14 > 72) {
            trendScore -= 0.5;
            reasons.push(`RSI OB ${metrics.rsi14.toFixed(0)}`);
        } else if (metrics.rsi14 < 28) {
            trendScore += 0.5;
            reasons.push(`RSI OS ${metrics.rsi14.toFixed(0)}`);
        }
    }

    const bias: "Bullish" | "Bearish" = trendScore >= 0 ? "Bullish" : "Bearish";
    const confluenceStrength = Math.min(1, Math.abs(trendScore) / 2.75);
    const confluenceLabel =
        reasons.length > 0 ? reasons.join(" · ") : "ATR Volatility";

    const supportsAsc = [...metrics.supports].sort((a, b) => b - a); // nearest first below price
    const resistancesAsc = [...metrics.resistances].sort((a, b) => a - b); // nearest first above price

    let tp1Raw: number;
    let tp2Raw: number;
    let sl1Raw: number;
    let sl2Raw: number;
    let tp1Aligned = false;
    let tp2Aligned = false;
    let sl1Aligned = false;
    let sl2Aligned = false;

    if (bias === "Bullish") {
        const atrTp1 = currentPrice + unitAtr * 1.2;
        const atrTp2 = currentPrice + unitAtr * 2.4;
        const atrSl1 = Math.max(currentPrice * 0.05, currentPrice - unitAtr * 0.95);
        const atrSl2 = Math.max(currentPrice * 0.02, currentPrice - unitAtr * 1.9);

        const nearRes = resistancesAsc.find(
            (r) => r > currentPrice + unitAtr * 0.7 && r < currentPrice + unitAtr * 1.85
        );
        const extRes = resistancesAsc.find(
            (r) => r > (nearRes ?? atrTp1) + unitAtr * 0.5 && r < currentPrice + unitAtr * 3.4
        );
        const nearSup = supportsAsc.find(
            (s) => s < currentPrice - unitAtr * 0.5 && s > currentPrice - unitAtr * 1.55
        );
        const extSup = supportsAsc.find(
            (s) => s < (nearSup ?? atrSl1) - unitAtr * 0.4 && s > currentPrice - unitAtr * 2.8
        );

        tp1Raw = nearRes ? atrTp1 * 0.4 + nearRes * 0.6 : atrTp1;
        tp2Raw = extRes ? atrTp2 * 0.4 + extRes * 0.6 : Math.max(atrTp2, tp1Raw + unitAtr * 0.85);
        sl1Raw = nearSup ? atrSl1 * 0.4 + nearSup * 0.6 : atrSl1;
        sl2Raw = extSup ? atrSl2 * 0.4 + extSup * 0.6 : Math.min(atrSl2, sl1Raw - unitAtr * 0.75);

        tp1Aligned = Boolean(nearRes);
        tp2Aligned = Boolean(extRes);
        sl1Aligned = Boolean(nearSup);
        sl2Aligned = Boolean(extSup);
    } else {
        const atrTp1 = Math.max(currentPrice * 0.05, currentPrice - unitAtr * 1.2);
        const atrTp2 = Math.max(currentPrice * 0.02, currentPrice - unitAtr * 2.4);
        const atrSl1 = currentPrice + unitAtr * 0.95;
        const atrSl2 = currentPrice + unitAtr * 1.9;

        const nearSup = supportsAsc.find(
            (s) => s < currentPrice - unitAtr * 0.7 && s > currentPrice - unitAtr * 1.85
        );
        const extSup = supportsAsc.find(
            (s) => s < (nearSup ?? atrTp1) - unitAtr * 0.5 && s > currentPrice - unitAtr * 3.4
        );
        const nearRes = resistancesAsc.find(
            (r) => r > currentPrice + unitAtr * 0.5 && r < currentPrice + unitAtr * 1.55
        );
        const extRes = resistancesAsc.find(
            (r) => r > (nearRes ?? atrSl1) + unitAtr * 0.4 && r < currentPrice + unitAtr * 2.8
        );

        tp1Raw = nearSup ? atrTp1 * 0.4 + nearSup * 0.6 : atrTp1;
        tp2Raw = extSup ? atrTp2 * 0.4 + extSup * 0.6 : Math.min(atrTp2, tp1Raw - unitAtr * 0.85);
        sl1Raw = nearRes ? atrSl1 * 0.4 + nearRes * 0.6 : atrSl1;
        sl2Raw = extRes ? atrSl2 * 0.4 + extRes * 0.6 : Math.max(atrSl2, sl1Raw + unitAtr * 0.75);

        tp1Aligned = Boolean(nearSup);
        tp2Aligned = Boolean(extSup);
        sl1Aligned = Boolean(nearRes);
        sl2Aligned = Boolean(extRes);
    }

    const tp1 = roundToPricePrecision(Math.max(0.000001, tp1Raw), currentPrice);
    const tp2 = roundToPricePrecision(Math.max(0.000001, tp2Raw), currentPrice);
    const sl1 = roundToPricePrecision(Math.max(0.000001, sl1Raw), currentPrice);
    const sl2 = roundToPricePrecision(Math.max(0.000001, sl2Raw), currentPrice);

    const toPct = (target: number) =>
        Number((((target - currentPrice) / currentPrice) * 100).toFixed(2));

    // Probability score (1-100) from ATR distance decay + trend confluence + swing confirmation
    const scoreForTarget = (
        level: number,
        isTakeProfit: boolean,
        aligned: boolean
    ): number => {
        const dAtr = Math.abs(level - currentPrice) / Math.max(unitAtr, 1e-8);
        const baseDecay = 92 * Math.exp(-0.28 * dAtr);
        const trendAdj = isTakeProfit
            ? confluenceStrength * 9
            : -confluenceStrength * 5;
        const structAdj = aligned ? 4 : 0;
        return clampScore(baseDecay + trendAdj + structAdj);
    };

    const tp1Score = scoreForTarget(tp1, true, tp1Aligned);
    const tp2Score = Math.min(tp1Score - 6, scoreForTarget(tp2, true, tp2Aligned));
    const sl1Score = scoreForTarget(sl1, false, sl1Aligned);
    const sl2Score = Math.min(sl1Score - 6, scoreForTarget(sl2, false, sl2Aligned));

    const smc = metrics.smc;
    const isLong = smc.signal === "LONG";
    const isShort = smc.signal === "SHORT";

    // Entry zone: the near unmitigated Order Block on the signal side,
    // otherwise a tight ±0.25 ATR band around the current price.
    const obZone = smc.orderBlocks.find(
        (z) =>
            !z.mitigated &&
            ((isLong && z.kind === "bullish") || (isShort && z.kind === "bearish"))
    );
    const nearOb = Boolean(
        obZone &&
            Math.abs(currentPrice - (isLong ? obZone.top : obZone.bottom)) <= unitAtr * 1.8
    );
    const entryZoneHigh = roundToPricePrecision(
        nearOb && obZone ? obZone.top : currentPrice + unitAtr * 0.25,
        currentPrice
    );
    const entryZoneLow = roundToPricePrecision(
        nearOb && obZone ? obZone.bottom : currentPrice - unitAtr * 0.25,
        currentPrice
    );
    const entryMid = (entryZoneLow + entryZoneHigh) / 2;
    const riskToSl1 = Math.abs(entryMid - sl1);
    const riskReward = riskToSl1 > 0 ? Math.abs(tp2 - entryMid) / riskToSl1 : 0;

    // Strict gate: SMC signal alone is not enough — MACD, volume, RSI,
    // Bollinger position, and RR to TP2 must all confirm, else NO TRADE.
    const failReasons: string[] = [];
    if (smc.signal === "NO_TRADE") {
        failReasons.push(smc.noTradeReason ?? "No valid SMC setup");
    }
    const dirLong = isLong || (smc.signal === "NO_TRADE" && bias === "Bullish");
    if (metrics.macdHist != null) {
        if (dirLong && metrics.macdHist < 0)
            failReasons.push("MACD histogram conflicts (bearish momentum)");
        if (!dirLong && metrics.macdHist > 0)
            failReasons.push("MACD histogram conflicts (bullish momentum)");
    }
    if (metrics.volumeRatio != null && metrics.volumeRatio < 0.8) {
        failReasons.push(
            `Weak volume confirmation (ratio ${metrics.volumeRatio.toFixed(2)}x)`
        );
    }
    if (metrics.rsi14 !== null) {
        if (dirLong && metrics.rsi14 > 75)
            failReasons.push(`RSI overbought (${metrics.rsi14.toFixed(0)}) — chasing risk`);
        if (!dirLong && metrics.rsi14 < 25)
            failReasons.push(`RSI oversold (${metrics.rsi14.toFixed(0)}) — chasing risk`);
    }
    if (metrics.bbPctB != null) {
        const midRange = metrics.bbPctB > 0.35 && metrics.bbPctB < 0.65;
        const hasSweep = dirLong
            ? smc.sweep === "bullish_sweep"
            : smc.sweep === "bearish_sweep";
        if (midRange && !hasSweep)
            failReasons.push("Price mid-range in Bollinger Bands — no edge");
    }
    if (riskReward < 2) {
        failReasons.push(
            `Poor risk-to-reward to TP2 (1:${riskReward.toFixed(2)}, need 1:2)`
        );
    }
    const validSetup = smc.signal !== "NO_TRADE" && failReasons.length === 0;

    const summary: PredictionSummary = {
        basePrice: currentPrice,
        timeframe,
        volatility: roundToPricePrecision(unitAtr, currentPrice),
        usedAtr,
        bias,
        smcSignal: validSetup ? smc.signal : "NO_TRADE",
        noTradeReason: validSetup ? null : failReasons.join("; "),
        confluenceLabel:
            smc.confluence.length > 0
                ? smc.confluence.join(" · ")
                : confluenceLabel,
        tp1: {
            price: tp1,
            pct: toPct(tp1),
            score: clampScore(tp1Score),
            structuralAligned: tp1Aligned,
        },
        tp2: {
            price: tp2,
            pct: toPct(tp2),
            score: clampScore(tp2Score),
            structuralAligned: tp2Aligned,
        },
        sl1: {
            price: sl1,
            pct: toPct(sl1),
            score: clampScore(sl1Score),
            structuralAligned: sl1Aligned,
        },
        sl2: {
            price: sl2,
            pct: toPct(sl2),
            score: clampScore(sl2Score),
            structuralAligned: sl2Aligned,
        },
        entryZoneLow,
        entryZoneHigh,
        riskReward: Number(riskReward.toFixed(2)),
    };

    if (!validSetup) {
        return { summary, lines: [] };
    }

    const lines: PriceLineItem[] = [
        {
            id: "pred-entry-high",
            label: "Entry Zone High",
            price: entryZoneHigh,
            color: "#38bdf8",
            lineStyle: "dashed",
            lineWidth: 2,
            kind: "prediction",
        },
        {
            id: "pred-entry-low",
            label: "Entry Zone Low",
            price: entryZoneLow,
            color: "#38bdf8",
            lineStyle: "dashed",
            lineWidth: 2,
            kind: "prediction",
        },
        {
            id: "pred-tp2",
            label: `TP2 · ${summary.tp2.score}/100`,
            price: tp2,
            color: "#10b981",
            lineStyle: "dashed",
            lineWidth: 2,
            kind: "prediction",
        },
        {
            id: "pred-tp1",
            label: `TP1 · ${summary.tp1.score}/100`,
            price: tp1,
            color: "#22c55e",
            lineStyle: "solid",
            lineWidth: 2,
            kind: "prediction",
        },
        {
            id: "pred-sl1",
            label: `SL1 · ${summary.sl1.score}/100`,
            price: sl1,
            color: "#f59e0b",
            lineStyle: "solid",
            lineWidth: 2,
            kind: "prediction",
        },
        {
            id: "pred-sl2",
            label: `SL2 · ${summary.sl2.score}/100`,
            price: sl2,
            color: "#ef4444",
            lineStyle: "dashed",
            lineWidth: 2,
            kind: "prediction",
        },
    ];

    return { summary, lines };
}

export function analyzeSMC(
    candles: OHLCVCandle[],
    currentPrice: number,
    atr14: number | null
): SMCAnalysis {
    const empty: SMCAnalysis = {
        signal: "NO_TRADE",
        structure: "ranging",
        sweep: "none",
        confluence: [],
        noTradeReason: "Insufficient candle history for SMC structure",
        smcLines: [],
        preferredSl: null,
        preferredTp: null,
        orderBlocks: [],
        breakType: "none",
    };

    if (candles.length < 30 || !Number.isFinite(currentPrice) || currentPrice <= 0) {
        return empty;
    }

    const atr = atr14 && atr14 > 0 ? atr14 : currentPrice * 0.008;
    const lookback = candles.slice(-120);

    // 1. Detect Order Blocks (OB) from displacement moves
    let bullOb: { low: number; high: number; idx: number } | null = null;
    let bearOb: { low: number; high: number; idx: number } | null = null;

    for (let i = lookback.length - 3; i >= 2; i--) {
        const c = lookback[i];
        const next1 = lookback[i + 1];
        const next2 = lookback[i + 2];

        if (
            !bullOb &&
            c.close < c.open &&
            next1.close > c.high &&
            next2.close - c.close > atr * 0.85
        ) {
            bullOb = { low: c.low, high: c.high, idx: i };
        }
        if (
            !bearOb &&
            c.close > c.open &&
            next1.close < c.low &&
            c.close - next2.close > atr * 0.85
        ) {
            bearOb = { low: c.low, high: c.high, idx: i };
        }
        if (bullOb && bearOb) break;
    }

    // 2. Detect Fair Value Gaps (FVG)
    let bullFvg: { bottom: number; top: number } | null = null;
    let bearFvg: { bottom: number; top: number } | null = null;

    for (let i = lookback.length - 1; i >= 2; i--) {
        const c0 = lookback[i - 2];
        const c2 = lookback[i];

        if (!bullFvg && c2.low > c0.high && currentPrice >= c0.high) {
            bullFvg = { bottom: c0.high, top: c2.low };
        }
        if (!bearFvg && c2.high < c0.low && currentPrice <= c0.low) {
            bearFvg = { bottom: c2.high, top: c0.low };
        }
        if (bullFvg && bearFvg) break;
    }

    // 3. Detect recent Liquidity Sweep (wick beyond prior swing, close back inside)
    const recent5 = lookback.slice(-5);
    const prior = lookback.slice(0, -5);
    let priorHigh = -Infinity;
    let priorLow = Infinity;
    for (const c of prior.slice(-40)) {
        if (c.high > priorHigh) priorHigh = c.high;
        if (c.low < priorLow) priorLow = c.low;
    }

    let sweep: SMCAnalysis["sweep"] = "none";
    for (const c of recent5) {
        if (c.low < priorLow && c.close > priorLow) {
            sweep = "bullish_sweep";
        } else if (c.high > priorHigh && c.close < priorHigh) {
            sweep = "bearish_sweep";
        }
    }

    // 4. Market Structure (BOS / HH-HL vs LH-LL)
    const { supports, resistances } = detectSupportResistance(candles, currentPrice);
    let structure: SMCAnalysis["structure"] = "ranging";
    const midWindow = lookback.slice(-30);
    const firstHalfAvg =
        midWindow.slice(0, 15).reduce((s, c) => s + c.close, 0) / 15;
    const secondHalfAvg =
        midWindow.slice(15).reduce((s, c) => s + c.close, 0) /
        Math.max(1, midWindow.length - 15);
    if (secondHalfAvg > firstHalfAvg + atr * 0.4) {
        structure = "bullish";
    } else if (secondHalfAvg < firstHalfAvg - atr * 0.4) {
        structure = "bearish";
    }

    // 4b. BOS / CHoCH: latest close breaking the prior 25-bar swing.
    // A break with the current structure is continuation (BOS); a break
    // against the prior-half trend is a character flip (CHoCH).
    let breakType: SMCAnalysis["breakType"] = "none";
    let breakDir: "bullish" | "bearish" | null = null;
    {
        const swingWindow = lookback.slice(-25, -1);
        const swingHigh = Math.max(...swingWindow.map((c) => c.high));
        const swingLow = Math.min(...swingWindow.map((c) => c.low));
        const priorWindow = lookback.slice(-90, -30);
        const priorAvg =
            priorWindow.reduce((s, c) => s + c.close, 0) / Math.max(1, priorWindow.length);
        const priorDir: "bullish" | "bearish" | "ranging" =
            currentPrice > priorAvg + atr * 0.4
                ? "bullish"
                : currentPrice < priorAvg - atr * 0.4
                  ? "bearish"
                  : "ranging";
        if (currentPrice > swingHigh) breakDir = "bullish";
        else if (currentPrice < swingLow) breakDir = "bearish";
        if (breakDir) {
            breakType =
                breakDir === structure || priorDir === "ranging" || priorDir === breakDir
                    ? "BOS"
                    : "CHoCH";
        }
    }

    // Order Block zones (mitigated = a later close went through the zone).
    const idxOffset = candles.length - lookback.length;
    const orderBlocks: OrderBlockZone[] = [];
    if (bullOb) {
        const mitigated = lookback
            .slice(bullOb.idx + 1)
            .some((c) => c.close < bullOb!.low);
        orderBlocks.push({
            kind: "bullish",
            top: bullOb.high,
            bottom: bullOb.low,
            index: idxOffset + bullOb.idx,
            mitigated,
        });
    }
    if (bearOb) {
        const mitigated = lookback
            .slice(bearOb.idx + 1)
            .some((c) => c.close > bearOb!.high);
        orderBlocks.push({
            kind: "bearish",
            top: bearOb.high,
            bottom: bearOb.low,
            index: idxOffset + bearOb.idx,
            mitigated,
        });
    }

    // 5. Build SMC chart lines (OB & FVG)
    const smcLines: PriceLineItem[] = [];
    if (bullOb) {
        smcLines.push({
            id: "smc-bull-ob",
            label: "Bullish OB",
            price: roundToPricePrecision((bullOb.low + bullOb.high) / 2, currentPrice),
            color: "#22c55e",
            lineStyle: "dashed",
            lineWidth: 1,
            kind: "support",
        });
    }
    if (bearOb) {
        smcLines.push({
            id: "smc-bear-ob",
            label: "Bearish OB",
            price: roundToPricePrecision((bearOb.low + bearOb.high) / 2, currentPrice),
            color: "#ef4444",
            lineStyle: "dashed",
            lineWidth: 1,
            kind: "resistance",
        });
    }
    if (bullFvg) {
        smcLines.push({
            id: "smc-bull-fvg",
            label: "Bullish FVG",
            price: roundToPricePrecision((bullFvg.bottom + bullFvg.top) / 2, currentPrice),
            color: "#14b8a6",
            lineStyle: "dotted",
            lineWidth: 1,
            kind: "support",
        });
    }
    if (bearFvg) {
        smcLines.push({
            id: "smc-bear-fvg",
            label: "Bearish FVG",
            price: roundToPricePrecision((bearFvg.bottom + bearFvg.top) / 2, currentPrice),
            color: "#f97316",
            lineStyle: "dotted",
            lineWidth: 1,
            kind: "resistance",
        });
    }

    // 6. High-conviction signal gate (no forced trades!)
    const nearBullOb =
        bullOb !== null &&
        !orderBlocks.find((z) => z.kind === "bullish")?.mitigated &&
        Math.abs(currentPrice - bullOb.high) <= atr * 1.8;
    const nearBearOb =
        bearOb !== null &&
        !orderBlocks.find((z) => z.kind === "bearish")?.mitigated &&
        Math.abs(currentPrice - bearOb.low) <= atr * 1.8;
    const nearBullFvg =
        bullFvg !== null && Math.abs(currentPrice - bullFvg.top) <= atr * 1.5;
    const nearBearFvg =
        bearFvg !== null && Math.abs(currentPrice - bearFvg.bottom) <= atr * 1.5;

    const bullConfluence: string[] = [];
    if (structure === "bullish") bullConfluence.push("Bullish Structure");
    if (sweep === "bullish_sweep") bullConfluence.push("SSL Sweep");
    if (nearBullOb) bullConfluence.push("Bullish OB");
    if (nearBullFvg) bullConfluence.push("Bullish FVG");
    if (breakDir === "bullish")
        bullConfluence.push(breakType === "CHoCH" ? "CHoCH (Bullish Flip)" : "BOS (Bullish Break)");

    const bearConfluence: string[] = [];
    if (structure === "bearish") bearConfluence.push("Bearish Structure");
    if (sweep === "bearish_sweep") bearConfluence.push("BSL Sweep");
    if (nearBearOb) bearConfluence.push("Bearish OB");
    if (nearBearFvg) bearConfluence.push("Bearish FVG");
    if (breakDir === "bearish")
        bearConfluence.push(breakType === "CHoCH" ? "CHoCH (Bearish Flip)" : "BOS (Bearish Break)");

    if (bullConfluence.length >= 2 && bullConfluence.length > bearConfluence.length) {
        return {
            signal: "LONG",
            structure,
            sweep,
            confluence: bullConfluence,
            noTradeReason: null,
            smcLines,
            preferredSl: bullOb?.low ?? supports[0] ?? null,
            preferredTp: resistances[0] ?? bearOb?.low ?? null,
            orderBlocks,
            breakType,
        };
    }

    if (bearConfluence.length >= 2 && bearConfluence.length > bullConfluence.length) {
        return {
            signal: "SHORT",
            structure,
            sweep,
            confluence: bearConfluence,
            noTradeReason: null,
            smcLines,
            preferredSl: bearOb?.high ?? resistances[0] ?? null,
            preferredTp: supports[0] ?? bullOb?.high ?? null,
            orderBlocks,
            breakType,
        };
    }

    return {
        signal: "NO_TRADE",
        structure,
        sweep,
        confluence: [...bullConfluence, ...bearConfluence],
        noTradeReason:
            "No aligned SMC setup (need >=2 of Structure, OB, FVG, or Liquidity Sweep)",
        smcLines,
        preferredSl: null,
        preferredTp: null,
        orderBlocks,
        breakType,
    };
}

export function buildChartMetrics(candles: OHLCVCandle[]): ChartMetrics | null {
    const last = candles[candles.length - 1];
    if (!last) return null;

    const atrData = calculateATR(candles, 14);
    const ema20Data = calculateEMA(candles, 20);
    const ema50Data = calculateEMA(candles, 50);
    const rsiData = calculateRSI(candles, 14);

    const atr14 = atrData.length > 0 ? atrData[atrData.length - 1].value : null;
    const ema20 =
        ema20Data.length > 0 ? ema20Data[ema20Data.length - 1].value : null;
    const ema50 =
        ema50Data.length > 0 ? ema50Data[ema50Data.length - 1].value : null;
    const rsi14 = rsiData.length > 0 ? rsiData[rsiData.length - 1].value : null;

    const { supports, resistances } = detectSupportResistance(
        candles,
        last.close
    );
    const liquidityLines = detectLiquidityLevels(candles, last.close);
    const smc = analyzeSMC(candles, last.close, atr14);

    const macdOut = calculateMACD(candles, 12, 26, 9);
    const macdHist =
        macdOut.histogram.length > 0
            ? macdOut.histogram[macdOut.histogram.length - 1].value
            : null;

    const bb = calculateBollingerBands(candles, 20, 2);
    let bbPctB: number | null = null;
    if (bb.upper.length > 0 && bb.lower.length > 0) {
        const up = bb.upper[bb.upper.length - 1].value;
        const lo = bb.lower[bb.lower.length - 1].value;
        bbPctB = up > lo ? (last.close - lo) / (up - lo) : null;
    }

    const volSlice20 = candles.slice(-23, -3);
    const volSlice3 = candles.slice(-3);
    const avgVol = (arr: OHLCVCandle[]) =>
        arr.length > 0
            ? arr.reduce((s, c) => s + (c.volume > 0 ? c.volume : 0), 0) / arr.length
            : 0;
    const rawVolRatio = avgVol(volSlice20) > 0 ? avgVol(volSlice3) / avgVol(volSlice20) : 1;
    const volumeRatio = Math.max(0.6, Math.min(2.4, rawVolRatio));

    return {
        price: last.close,
        atr14,
        ema20,
        ema50,
        rsi14,
        supports,
        resistances,
        liquidityLines,
        smc,
        candleCount: candles.length,
        macdHist,
        bbPctB,
        volumeRatio,
        pivots: calculatePivots(candles),
    };
}

export interface LinearRegressionResult {
    slope: number;
    intercept: number;
    startLogical: number;
    stdDev: number;
    r2: number;
}

export function computeLinearRegression(
    candles: OHLCVCandle[],
    logicalA: number,
    logicalB: number,
    fallbackPriceA: number,
    fallbackPriceB: number
): LinearRegressionResult {
    const startIdx = Math.max(0, Math.floor(Math.min(logicalA, logicalB)));
    const endIdx = Math.min(
        candles.length - 1,
        Math.ceil(Math.max(logicalA, logicalB))
    );

    const slice =
        endIdx - startIdx >= 2 ? candles.slice(startIdx, endIdx + 1) : [];

    if (slice.length < 3) {
        const span = Math.max(1, Math.abs(logicalB - logicalA));
        const slope = (fallbackPriceB - fallbackPriceA) / span;
        const intercept =
            logicalA <= logicalB ? fallbackPriceA : fallbackPriceB;
        return {
            slope,
            intercept,
            startLogical: Math.min(logicalA, logicalB),
            stdDev: Math.abs(fallbackPriceB - fallbackPriceA) * 0.15,
            r2: 0,
        };
    }

    const n = slice.length;
    let sumX = 0;
    let sumY = 0;
    for (let i = 0; i < n; i++) {
        sumX += i;
        sumY += slice[i].close;
    }
    const meanX = sumX / n;
    const meanY = sumY / n;

    let num = 0;
    let denX = 0;
    let denY = 0;
    for (let i = 0; i < n; i++) {
        const dx = i - meanX;
        const dy = slice[i].close - meanY;
        num += dx * dy;
        denX += dx * dx;
        denY += dy * dy;
    }

    const slope = denX > 0 ? num / denX : 0;
    const intercept = meanY - slope * meanX;

    let sqErr = 0;
    for (let i = 0; i < n; i++) {
        const pred = intercept + slope * i;
        const err = slice[i].close - pred;
        sqErr += err * err;
    }
    const stdDev = Math.sqrt(sqErr / n);
    const r2 = denX > 0 && denY > 0 ? (num * num) / (denX * denY) : 0;

    return {
        slope,
        intercept,
        startLogical: startIdx,
        stdDev,
        r2: Math.max(0, Math.min(1, r2)),
    };
}

export interface MomentumAnalysis {
    side: "BUY" | "SELL";
    momentumScore: number;
    pctChange: number;
    volumeRatio: number;
    metrics: ChartMetrics;
    prediction: { summary: PredictionSummary; lines: PriceLineItem[] };
}

/**
 * Ranks live buying vs. selling momentum from real recent candle price change,
 * EMA/RSI trend structure, and volume activity.
 */
export function computeMomentumAnalysis(
    candles: OHLCVCandle[],
    timeframe: Timeframe
): MomentumAnalysis | null {
    if (candles.length < 16) return null;
    const metrics = buildChartMetrics(candles);
    if (!metrics) return null;

    const latest = candles[candles.length - 1];
    const lookbackIdx = Math.max(0, candles.length - 13);
    const baseClose = candles[lookbackIdx].close;
    const pctChange =
        baseClose > 0 ? ((latest.close - baseClose) / baseClose) * 100 : 0;

    // 3-bar impulse
    const impulseIdx = Math.max(0, candles.length - 4);
    const impulseBase = candles[impulseIdx].close;
    const impulsePct =
        impulseBase > 0 ? ((latest.close - impulseBase) / impulseBase) * 100 : 0;

    // Volume surge ratio (recent 3 bars vs prior 20 bars)
    const volSlice20 = candles.slice(-23, -3);
    const volSlice3 = candles.slice(-3);
    const avgVol20 =
        volSlice20.length > 0
            ? volSlice20.reduce((s, c) => s + (c.volume > 0 ? c.volume : 0), 0) /
              volSlice20.length
            : 0;
    const avgVol3 =
        volSlice3.length > 0
            ? volSlice3.reduce((s, c) => s + (c.volume > 0 ? c.volume : 0), 0) /
              volSlice3.length
            : 0;
    const rawVolRatio = avgVol20 > 0 ? avgVol3 / avgVol20 : 1;
    const volumeRatio = Math.max(0.6, Math.min(2.4, rawVolRatio));

    // Trend structure score normalized via ATR
    const atr = metrics.atr14 && metrics.atr14 > 0 ? metrics.atr14 : latest.close * 0.01;
    let trendFactor = 0;
    if (metrics.ema20 !== null) {
        trendFactor += Math.max(-2, Math.min(2, (latest.close - metrics.ema20) / atr));
    }
    if (metrics.ema20 !== null && metrics.ema50 !== null) {
        trendFactor += metrics.ema20 >= metrics.ema50 ? 1.0 : -1.0;
    }
    if (metrics.rsi14 !== null) {
        trendFactor += (metrics.rsi14 - 50) / 18;
    }

    const priceVelocity = (pctChange * 0.65 + impulsePct * 1.1) * (0.85 + 0.3 * volumeRatio);
    const momentumScore = Number((priceVelocity + trendFactor * 1.4).toFixed(3));
    const prediction = calculatePredictionLevels(metrics, timeframe);

    return {
        side: momentumScore >= 0 ? "BUY" : "SELL",
        momentumScore,
        pctChange: Number(pctChange.toFixed(2)),
        volumeRatio: Number(volumeRatio.toFixed(2)),
        metrics,
        prediction,
    };
}

export interface AiPredictionResult {
    timeframe: Timeframe;
    analysisTimeframe: Timeframe;
    barsUsed: number;
    direction: "long" | "short";
    guidance: "BUY" | "SELL" | "NO_TRADE";
    /** 0-100 conviction score. */
    score: number;
    entry: number;
    tp: number;
    sl: number;
    tp1: number;
    tp2: number;
    sl1: number;
    sl2: number;
    riskReward: number;
    /** Similar setups found in the last 1 year of historical candles. */
    similar: number;
    movedUp: number;
    movedDown: number;
    neutral: number;
    /** % of similar setups that moved in the predicted direction. */
    winRate: number;
    factors: string[];
    confluence: string[];
    noTradeReason: string | null;
}

const TF_SECONDS: Record<Timeframe, number> = {
    "1s": 1, "5s": 5, "15s": 15, "30s": 30, "1m": 60, "3m": 180, "5m": 300,
    "15m": 900, "30m": 1800, "45m": 2700, "1h": 3600, "2h": 7200, "3h": 10800,
    "4h": 14400, "6h": 21600, "8h": 28800, "12h": 43200, "1d": 86400,
    "3d": 259200, "1w": 604800, "2w": 1209600, "1M": 2592000, "3M": 7776000,
    "6M": 15552000, "1Y": 31536000,
};

/**
 * Multi-factor setup match over ~1 year of candles: fingerprint each bar by
 * trend (EMA20/50), RSI bucket, MACD sign, structure, volume, liquidity
 * sweep, nearby Order Block and Bollinger %B; bars matching >=7/9 factors
 * are "similar setups". Outcome = first touch of ±2*ATR within the horizon
 * (else forward-close direction).
 */
export function computeAiPrediction(
    candles: OHLCVCandle[],
    timeframe: Timeframe,
    analysisTimeframe: Timeframe
): AiPredictionResult | null {
    const n = candles.length;
    if (n < 200) return null;
    const metrics = buildChartMetrics(candles);
    if (!metrics) return null;
    const pred = calculatePredictionLevels(metrics, analysisTimeframe).summary;

    const toArr = (data: { value: number }[]): number[] => {
        const out = new Array<number>(n).fill(Number.NaN);
        const off = n - data.length;
        data.forEach((d, i) => { out[off + i] = d.value; });
        return out;
    };
    const ema20 = toArr(calculateEMA(candles, 20));
    const ema50 = toArr(calculateEMA(candles, 50));
    const rsi = toArr(calculateRSI(candles, 14));
    const atr = toArr(calculateATR(candles, 14));
    const macdHist = new Array<number>(n).fill(0);
    const idxByTime = new Map<number, number>(candles.map((c, i) => [Number(c.time), i]));
    for (const p of calculateMACD(candles, 12, 26, 9).histogram) {
        const i = idxByTime.get(Number(p.time));
        if (i !== undefined) macdHist[i] = p.value;
    }
    // Volume ratio (avg last 3 / avg prior 20) via prefix sums.
    const volPre = new Array<number>(n + 1).fill(0);
    const clPre = new Array<number>(n + 1).fill(0);
    const cl2Pre = new Array<number>(n + 1).fill(0);
    for (let i = 0; i < n; i++) {
        volPre[i + 1] = volPre[i] + Math.max(0, candles[i].volume);
        clPre[i + 1] = clPre[i] + candles[i].close;
        cl2Pre[i + 1] = cl2Pre[i] + candles[i].close * candles[i].close;
    }
    const volRatioAt = (i: number): number => {
        const a3 = (volPre[i + 1] - volPre[Math.max(0, i - 2)]) / 3;
        const a20 = (volPre[Math.max(0, i - 2)] - volPre[Math.max(0, i - 22)]) / 20;
        return a20 > 0 ? a3 / a20 : 1;
    };
    const bbPctBAt = (i: number): number => {
        if (i < 19) return 0.5;
        const len = 20, s = clPre[i + 1] - clPre[i + 1 - len];
        const mean = s / len;
        const variance = Math.max(0, (cl2Pre[i + 1] - cl2Pre[i + 1 - len]) / len - mean * mean);
        const sd = Math.sqrt(variance);
        return sd > 0 ? (candles[i].close - (mean - 2 * sd)) / (4 * sd) : 0.5;
    };
    const obDirAt = (i: number): number => {
        const a = atr[i] && atr[i] > 0 ? atr[i] : candles[i].close * 0.01;
        for (let k = Math.max(2, i - 3); k <= i && k + 2 <= i; k++) {
            const c = candles[k], d1 = candles[k + 1], d2 = candles[k + 2];
            if (c.close < c.open && d1.close > c.high && d2.close - c.close > 0.85 * a && Math.abs(candles[i].close - c.high) <= 1.8 * a) return 1;
            if (c.close > c.open && d1.close < c.low && c.close - d2.close > 0.85 * a && Math.abs(candles[i].close - c.low) <= 1.8 * a) return -1;
        }
        return 0;
    };
    const fingerprint = (i: number): number[] => {
        const c = candles[i];
        const a = atr[i] && atr[i] > 0 ? atr[i] : c.close * 0.01;
        let priorHigh = -Infinity, priorLow = Infinity;
        for (let j = Math.max(0, i - 20); j < i; j++) {
            priorHigh = Math.max(priorHigh, candles[j].high);
            priorLow = Math.min(priorLow, candles[j].low);
        }
        const sweep = c.low < priorLow && c.close > priorLow ? 1 : c.high > priorHigh && c.close < priorHigh ? -1 : 0;
        const structDelta = i >= 20 ? c.close - candles[i - 20].close : 0;
        const r = rsi[i];
        const pctB = bbPctBAt(i);
        return [
            c.close >= (ema20[i] || c.close) ? 1 : 0,
            (ema20[i] || 0) >= (ema50[i] || 0) ? 1 : 0,
            Number.isNaN(r) ? 2 : r < 30 ? 0 : r < 45 ? 1 : r <= 55 ? 2 : r <= 70 ? 3 : 4,
            macdHist[i] >= 0 ? 1 : 0,
            structDelta > 0.5 * a ? 1 : structDelta < -0.5 * a ? -1 : 0,
            volRatioAt(i) >= 0.8 ? 1 : 0,
            sweep,
            obDirAt(i),
            pctB < 0.2 ? 0 : pctB > 0.8 ? 2 : 1,
        ];
    };

    const tfSec = TF_SECONDS[analysisTimeframe] || 3600;
    const horizon = Math.max(8, Math.min(48, Math.round((7 * 86400) / tfSec)));
    const stride = Math.max(1, Math.floor(horizon / 6));
    const cur = fingerprint(n - 1);
    let similar = 0, movedUp = 0, movedDown = 0, neutral = 0;
    for (let i = 60; i + horizon < n; i += stride) {
        const fp = fingerprint(i);
        let matches = 0;
        for (let k = 0; k < 9; k++) if (fp[k] === cur[k]) matches++;
        if (matches < 7) continue;
        similar++;
        const e = candles[i].close;
        const a = atr[i] && atr[i] > 0 ? atr[i] : e * 0.01;
        let outcome = 0;
        for (let j = i + 1; j <= i + horizon; j++) {
            const hitUp = candles[j].high >= e + 2 * a;
            const hitDn = candles[j].low <= e - 2 * a;
            if (hitUp && !hitDn) { outcome = 1; break; }
            if (hitDn && !hitUp) { outcome = -1; break; }
            if (hitUp && hitDn) { outcome = candles[j].close >= e ? 1 : -1; break; }
        }
        if (outcome === 0) {
            const fwd = candles[i + horizon].close - e;
            outcome = fwd > 0.25 * a ? 1 : fwd < -0.25 * a ? -1 : 0;
        }
        if (outcome > 0) movedUp++; else if (outcome < 0) movedDown++; else neutral++;
    }

    const direction: "long" | "short" =
        pred.smcSignal === "SHORT" ? "short"
        : pred.smcSignal === "LONG" ? "long"
        : pred.bias === "Bullish" ? "long" : "short";
    const favorable = direction === "long" ? movedUp : movedDown;
    const winRate = similar > 0 ? Math.round((favorable / similar) * 100) : 0;
    // Shrink small samples toward 50% so a 2/2 history never scores 100.
    const shrunk = ((favorable + 5) / (similar + 10)) * 100;
    const score = Math.max(0, Math.min(100, Math.round(0.65 * shrunk + 0.35 * pred.tp1.score)));
    const reasons: string[] = [];
    if (pred.smcSignal === "NO_TRADE") reasons.push(pred.noTradeReason ?? "No valid SMC setup");
    if (similar < 8) reasons.push(`Only ${similar} similar setups in 1Y (need >= 8)`);
    if (shrunk < 55) reasons.push(`Historical win rate ${winRate}% too low (need >= 55%)`);
    if (pred.riskReward < 1.8) reasons.push(`Risk:reward 1:${pred.riskReward.toFixed(2)} too low (need >= 1:1.8)`);
    if (score < 60) reasons.push(`Score ${score}/100 below 60 threshold`);
    const guidance: AiPredictionResult["guidance"] =
        reasons.length === 0 ? (direction === "long" ? "BUY" : "SELL") : "NO_TRADE";

    const last = candles[n - 1];
    const rci = rsi[n - 1];
    const factors = [
        `Price ${last.close >= (ema20[n - 1] || last.close) ? "above" : "below"} EMA20`,
        `EMA20 ${ema20[n - 1] >= ema50[n - 1] ? "≥" : "<"} EMA50`,
        `RSI ${Number.isNaN(rci) ? "—" : rci.toFixed(0)}`,
        `MACD histogram ${macdHist[n - 1] >= 0 ? "positive" : "negative"}`,
        `Volume ratio ${volRatioAt(n - 1).toFixed(2)}×`,
        `Bollinger %B ${bbPctBAt(n - 1).toFixed(2)}`,
        cur[6] === 1 ? "SSL liquidity sweep" : cur[6] === -1 ? "BSL liquidity sweep" : "No liquidity sweep",
        cur[7] === 1 ? "Bullish Order Block nearby" : cur[7] === -1 ? "Bearish Order Block nearby" : "No nearby Order Block",
    ];

    return {
        timeframe,
        analysisTimeframe,
        barsUsed: n,
        direction,
        guidance,
        score,
        entry: Number(((pred.entryZoneLow + pred.entryZoneHigh) / 2).toFixed(8)),
        tp: pred.tp2.price,
        sl: pred.sl1.price,
        tp1: pred.tp1.price,
        tp2: pred.tp2.price,
        sl1: pred.sl1.price,
        sl2: pred.sl2.price,
        riskReward: pred.riskReward,
        similar,
        movedUp,
        movedDown,
        neutral,
        winRate,
        factors,
        confluence: pred.confluenceLabel ? pred.confluenceLabel.split(" · ") : [],
        noTradeReason: guidance === "NO_TRADE" ? reasons.join("; ") : pred.noTradeReason,
    };
}
