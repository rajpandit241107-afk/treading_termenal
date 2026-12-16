"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
    CandlestickSeries,
    ColorType,
    CrosshairMode,
    HistogramData,
    HistogramSeries,
    IChartApi,
    IPaneApi,
    IPriceLine,
    ISeriesApi,
    LineSeries,
    LineStyle,
    Logical,
    MouseEventParams,
    Time,
    createChart,
} from "lightweight-charts";
import {
    ChartAnchor,
    ChartDrawing,
    ChartDrawingPrimitive,
    ChartToolId,
} from "../lib/drawingPrimitive";
import {
    ChartMetrics,
    DEFAULT_INDICATOR_PERIODS,
    IndicatorPeriods,
    IndicatorToggles,
    PriceLineItem,
    buildChartMetrics,
    calculateADX,
    calculateATR,
    calculateBollingerBands,
    calculateCCI,
    calculateEMA,
    calculateMACD,
    calculateOBV,
    calculateRSI,
    calculateSMA,
    calculateStochastic,
    calculateVWAP,
    calculateWMA,
    calculateWilliamsR,
    computeLinearRegression,
    formatPrice,
} from "../lib/indicators";
import {
    InstrumentDef,
    MarketFeedStatus,
    OHLCVCandle,
    Timeframe,
    aggregateBinanceCandles,
    getBinanceFetchLimit,
    isAggregatedTimeframe,
    getBinanceStreamInterval,
    getCurrencySymbol,
} from "../lib/markets";

interface CryptoChartProps {
    instrument: InstrumentDef;
    timeframe: Timeframe;
    indicators: IndicatorToggles;
    indicatorPeriods?: IndicatorPeriods;
    showVolume: boolean;
    priceLines: PriceLineItem[];
    activeTool: ChartToolId;
    drawings: ChartDrawing[];
    hideDrawings?: boolean;
    calloutText: string;
    onAddDrawing: (drawing: ChartDrawing) => void;
    onToolStepChange?: (pendingCount: number) => void;
    onPriceUpdate?: (price: number) => void;
    onMetricsUpdate?: (metrics: ChartMetrics) => void;
    onStatusUpdate?: (status: MarketFeedStatus) => void;
    onInstrumentUnavailable?: (symbol: string, reason: string) => void;
}

interface OhlcReadout {
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
}

function mapLineStyle(style?: PriceLineItem["lineStyle"]): LineStyle {
    if (style === "dotted") return LineStyle.Dotted;
    if (style === "dashed") return LineStyle.Dashed;
    return LineStyle.Solid;
}

function toVolumeHistogram(candles: OHLCVCandle[]): HistogramData<Time>[] {
    return candles.map((c) => ({
        time: c.time,
        value: c.volume,
        color:
            c.close >= c.open
                ? "rgba(16, 185, 129, 0.42)"
                : "rgba(239, 68, 68, 0.42)",
    }));
}

async function fetchBinanceKlines(
    upperSymbol: string,
    interval: string,
    limit: number,
    signal: AbortSignal
): Promise<OHLCVCandle[]> {
    const hosts = [
        "https://api.binance.com",
        "https://data-api.binance.vision",
    ];
    let lastError: unknown = null;

    for (const host of hosts) {
        try {
            // Paginate backwards with endTime when limit exceeds the 1000 API cap
            // (needed for 15s/30s aggregated from 1s base candles).
            const collected: unknown[][] = [];
            let endTime: number | undefined;
            while (collected.length < limit) {
                const batchLimit = Math.min(1000, limit - collected.length);
                const endParam =
                    endTime !== undefined ? `&endTime=${endTime}` : "";
                const res = await fetch(
                    `${host}/api/v3/klines?symbol=${encodeURIComponent(
                        upperSymbol
                    )}&interval=${encodeURIComponent(interval)}&limit=${batchLimit}${endParam}`,
                    { signal }
                );
                if (!res.ok) {
                    lastError = new Error(`Binance HTTP ${res.status}`);
                    break;
                }
                const batch = (await res.json()) as unknown[][];
                if (!Array.isArray(batch) || batch.length === 0) break;
                collected.unshift(...batch);
                endTime = Number(batch[0][0]) - 1;
                if (batch.length < batchLimit) break;
            }
            if (collected.length === 0) {
                lastError =
                    lastError ??
                    new Error(`No candles returned for ${upperSymbol}`);
                continue;
            }
            return collected.map((k: unknown[]) => ({
                time: Math.floor(Number(k[0]) / 1000) as Time,
                open: parseFloat(String(k[1])),
                high: parseFloat(String(k[2])),
                low: parseFloat(String(k[3])),
                close: parseFloat(String(k[4])),
                volume: parseFloat(String(k[5])),
            }));
        } catch (err) {
            if (signal.aborted) throw err;
            lastError = err;
        }
    }

    throw lastError instanceof Error
        ? lastError
        : new Error(`Unable to fetch Binance data for ${upperSymbol}`);
}

export default function CryptoChart({
    instrument,
    timeframe,
    indicators,
    indicatorPeriods,
    showVolume,
    priceLines,
    activeTool,
    drawings,
    hideDrawings = false,
    calloutText,
    onAddDrawing,
    onToolStepChange,
    onPriceUpdate,
    onMetricsUpdate,
    onStatusUpdate,
    onInstrumentUnavailable,
}: CryptoChartProps) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const chartRef = useRef<IChartApi | null>(null);

    // Main pane (pane 0) series
    const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
    const volumeSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
    const ema20SeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
    const ema50SeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
    const ema200SeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
    const sma20SeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
    const wma20SeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
    const vwapSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
    const bbUpperSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
    const bbMiddleSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
    const bbLowerSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);

    // Sub-pane series & panes
    const rsiPaneRef = useRef<IPaneApi<Time> | null>(null);
    const rsiSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);

    const atrPaneRef = useRef<IPaneApi<Time> | null>(null);
    const atrSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);

    const macdPaneRef = useRef<IPaneApi<Time> | null>(null);
    const macdLineSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
    const macdSignalSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
    const macdHistSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);

    const stochPaneRef = useRef<IPaneApi<Time> | null>(null);
    const stochKSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
    const stochDSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
    const adxPaneRef = useRef<IPaneApi<Time> | null>(null);
    const adxSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
    const cciPaneRef = useRef<IPaneApi<Time> | null>(null);
    const cciSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
    const williamsPaneRef = useRef<IPaneApi<Time> | null>(null);
    const williamsSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
    const obvPaneRef = useRef<IPaneApi<Time> | null>(null);
    const obvSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);

    // Active price lines, drawing primitive & candle buffers
    const activePriceLinesRef = useRef<IPriceLine[]>([]);
    const drawingPrimitiveRef = useRef<ChartDrawingPrimitive | null>(null);
    const pendingAnchorsRef = useRef<ChartAnchor[]>([]);
    const draftDrawingRef = useRef<ChartDrawing | null>(null);
    const latestAtrRef = useRef<number | null>(null);
    const candlesRef = useRef<OHLCVCandle[]>([]);
    const rawSubCandlesRef = useRef<OHLCVCandle[]>([]);

    // Prop refs updated inside useEffect to comply with React 19 hooks rules
    const indicatorsRef = useRef<IndicatorToggles>(indicators);
    const periodsRef = useRef<IndicatorPeriods>({
        ...DEFAULT_INDICATOR_PERIODS,
        ...indicatorPeriods,
    });
    const showVolumeRef = useRef<boolean>(showVolume);
    const timeframeRef = useRef<Timeframe>(timeframe);
    const activeToolRef = useRef<ChartToolId>(activeTool);
    const drawingsRef = useRef<ChartDrawing[]>(drawings);
    const hideDrawingsRef = useRef<boolean>(hideDrawings);
    const brushPointsRef = useRef<ChartAnchor[]>([]);
    const isBrushingRef = useRef<boolean>(false);
    const calloutTextRef = useRef<string>(calloutText);
    const currencySymbolRef = useRef<string>(
        getCurrencySymbol(instrument.currency)
    );
    const onAddDrawingRef = useRef(onAddDrawing);
    const onToolStepChangeRef = useRef(onToolStepChange);
    const onPriceUpdateRef = useRef(onPriceUpdate);
    const onMetricsUpdateRef = useRef(onMetricsUpdate);
    const onStatusUpdateRef = useRef(onStatusUpdate);
    const onUnavailableRef = useRef(onInstrumentUnavailable);

    useEffect(() => {
        indicatorsRef.current = indicators;
        periodsRef.current = { ...DEFAULT_INDICATOR_PERIODS, ...indicatorPeriods };
        showVolumeRef.current = showVolume;
        timeframeRef.current = timeframe;
        activeToolRef.current = activeTool;
        drawingsRef.current = drawings;
        hideDrawingsRef.current = hideDrawings;
        calloutTextRef.current = calloutText;
        currencySymbolRef.current = getCurrencySymbol(instrument.currency);
        onAddDrawingRef.current = onAddDrawing;
        onToolStepChangeRef.current = onToolStepChange;
        onPriceUpdateRef.current = onPriceUpdate;
        onMetricsUpdateRef.current = onMetricsUpdate;
        onStatusUpdateRef.current = onStatusUpdate;
        onUnavailableRef.current = onInstrumentUnavailable;
    }, [
        indicators,
        indicatorPeriods,
        showVolume,
        timeframe,
        activeTool,
        drawings,
        hideDrawings,
        calloutText,
        instrument.currency,
        onAddDrawing,
        onToolStepChange,
        onPriceUpdate,
        onMetricsUpdate,
        onStatusUpdate,
        onInstrumentUnavailable,
    ]);

    const activeFeedKey = `${instrument.symbol}:${timeframe}`;
    const [feedStatus, setFeedStatus] = useState<{
        key: string;
        error: string | null;
    }>({ key: "", error: null });
    const [ohlcReadout, setOhlcReadout] = useState<OhlcReadout | null>(null);

    const isLoading = feedStatus.key !== activeFeedKey;
    const loadError =
        feedStatus.key === activeFeedKey ? feedStatus.error : null;

    const rebalancePanes = useCallback((chart: IChartApi) => {
        const panes = chart.panes();
        if (panes.length === 0) return;

        const mainStretch =
            panes.length === 1
                ? 1
                : panes.length === 2
                    ? 3.2
                    : panes.length === 3
                        ? 2.8
                        : 2.5;
        panes[0].setStretchFactor(mainStretch);
        for (let i = 1; i < panes.length; i++) {
            panes[i].setStretchFactor(1);
        }
    }, []);

    const syncIndicatorSeriesData = useCallback(
        (
            candles: OHLCVCandle[],
            active: IndicatorToggles,
            tf: Timeframe,
            volumeVisible: boolean,
            periods: IndicatorPeriods
        ) => {
            if (volumeSeriesRef.current) {
                volumeSeriesRef.current.setData(
                    volumeVisible ? toVolumeHistogram(candles) : []
                );
            }
            if (ema20SeriesRef.current) {
                ema20SeriesRef.current.setData(
                    active.ema20 ? calculateEMA(candles, 20) : []
                );
            }
            if (ema50SeriesRef.current) {
                ema50SeriesRef.current.setData(
                    active.ema50 ? calculateEMA(candles, 50) : []
                );
            }
            if (ema200SeriesRef.current) {
                ema200SeriesRef.current.setData(
                    active.ema200 ? calculateEMA(candles, 200) : []
                );
            }
            if (sma20SeriesRef.current) {
                sma20SeriesRef.current.setData(
                    active.sma20 ? calculateSMA(candles, 20) : []
                );
            }
            if (vwapSeriesRef.current) {
                vwapSeriesRef.current.setData(
                    active.vwap ? calculateVWAP(candles, tf) : []
                );
            }
            if (wma20SeriesRef.current) {
                wma20SeriesRef.current.setData(
                    active.wma20 ? calculateWMA(candles, 20) : []
                );
            }

            if (
                bbUpperSeriesRef.current &&
                bbMiddleSeriesRef.current &&
                bbLowerSeriesRef.current
            ) {
                if (active.bollingerBands) {
                    const bb = calculateBollingerBands(
                        candles,
                        periods.bbPeriod,
                        periods.bbMult
                    );
                    bbUpperSeriesRef.current.setData(bb.upper);
                    bbMiddleSeriesRef.current.setData(bb.middle);
                    bbLowerSeriesRef.current.setData(bb.lower);
                } else {
                    bbUpperSeriesRef.current.setData([]);
                    bbMiddleSeriesRef.current.setData([]);
                    bbLowerSeriesRef.current.setData([]);
                }
            }

            if (rsiSeriesRef.current && active.rsi14) {
                rsiSeriesRef.current.setData(calculateRSI(candles, periods.rsi));
            }
            if (atrSeriesRef.current && active.atr14) {
                atrSeriesRef.current.setData(calculateATR(candles, periods.atr));
            }
            if (stochKSeriesRef.current && stochDSeriesRef.current && active.stochastic14) {
                const stoch = calculateStochastic(candles, periods.stoch, 3);
                stochKSeriesRef.current.setData(stoch.k);
                stochDSeriesRef.current.setData(stoch.d);
            }
            if (adxSeriesRef.current && active.adx14) {
                adxSeriesRef.current.setData(calculateADX(candles, periods.adx));
            }
            if (cciSeriesRef.current && active.cci20) {
                cciSeriesRef.current.setData(calculateCCI(candles, periods.cci));
            }
            if (williamsSeriesRef.current && active.williams14) {
                williamsSeriesRef.current.setData(
                    calculateWilliamsR(candles, periods.williams)
                );
            }
            if (obvSeriesRef.current && active.obv) {
                obvSeriesRef.current.setData(calculateOBV(candles));
            }
            if (
                macdLineSeriesRef.current &&
                macdSignalSeriesRef.current &&
                macdHistSeriesRef.current &&
                active.macd
            ) {
                const macd = calculateMACD(candles, 12, 26, 9);
                macdHistSeriesRef.current.setData(macd.histogram);
                macdLineSeriesRef.current.setData(macd.macd);
                macdSignalSeriesRef.current.setData(macd.signal);
            }
        },
        []
    );

    const emitMetrics = useCallback((candles: OHLCVCandle[]) => {
        const last = candles[candles.length - 1];
        if (!last) return;

        onPriceUpdateRef.current?.(last.close);

        const atrData = calculateATR(candles, 14);
        const latestAtr =
            atrData.length > 0 ? atrData[atrData.length - 1].value : null;
        latestAtrRef.current = latestAtr;

        if (onMetricsUpdateRef.current) {
            const nextMetrics = buildChartMetrics(candles);
            if (nextMetrics) {
                onMetricsUpdateRef.current(nextMetrics);
            }
        }
    }, []);

    // 1. Initialize chart instance & main pane series once
    useEffect(() => {
        const el = containerRef.current;
        if (!el) return;

        const chart = createChart(el, {
            autoSize: true,
            layout: {
                background: { type: ColorType.Solid, color: "#090d16" },
                textColor: "#94a3b8",
                panes: {
                    separatorColor: "#1e293b",
                    separatorHoverColor: "#334155",
                    enableResize: true,
                },
            },
            grid: {
                vertLines: { color: "#131c2e" },
                horzLines: { color: "#131c2e" },
            },
            crosshair: {
                mode: CrosshairMode.Normal,
                vertLine: {
                    color: "#475569",
                    labelBackgroundColor: "#1e293b",
                },
                horzLine: {
                    color: "#475569",
                    labelBackgroundColor: "#1e293b",
                },
            },
            rightPriceScale: {
                borderColor: "#1e293b",
                scaleMargins: { top: 0.08, bottom: 0.18 },
            },
            timeScale: {
                borderColor: "#1e293b",
                timeVisible: true,
                secondsVisible: false,
            },
        });

        const candleSeries = chart.addSeries(CandlestickSeries, {
            upColor: "#10b981",
            downColor: "#ef4444",
            borderVisible: false,
            wickUpColor: "#10b981",
            wickDownColor: "#ef4444",
        });

        const volumeSeries = chart.addSeries(HistogramSeries, {
            priceScaleId: "volume",
            priceFormat: { type: "volume" },
            priceLineVisible: false,
            lastValueVisible: false,
            visible: false,
        });

        chart.priceScale("volume").applyOptions({
            scaleMargins: { top: 0.82, bottom: 0 },
        });

        const overlayBase = {
            lineWidth: 2 as const,
            visible: false,
            priceLineVisible: false,
            lastValueVisible: false,
            crosshairMarkerVisible: false,
        };

        const ema20Series = chart.addSeries(LineSeries, {
            ...overlayBase,
            color: "#38bdf8",
        });
        const ema50Series = chart.addSeries(LineSeries, {
            ...overlayBase,
            color: "#f59e0b",
        });
        const ema200Series = chart.addSeries(LineSeries, {
            ...overlayBase,
            color: "#a855f7",
        });
        const sma20Series = chart.addSeries(LineSeries, {
            ...overlayBase,
            color: "#ec4899",
            lineStyle: LineStyle.Dashed,
        });
        const vwapSeries = chart.addSeries(LineSeries, {
            ...overlayBase,
            color: "#14b8a6",
        });
        const wma20Series = chart.addSeries(LineSeries, {
            ...overlayBase,
            color: "#fb7185",
            lineStyle: LineStyle.Dotted,
        });

        const bbUpperSeries = chart.addSeries(LineSeries, {
            ...overlayBase,
            lineWidth: 1,
            color: "rgba(99, 102, 241, 0.85)",
        });
        const bbMiddleSeries = chart.addSeries(LineSeries, {
            ...overlayBase,
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            color: "rgba(129, 140, 248, 0.6)",
        });
        const bbLowerSeries = chart.addSeries(LineSeries, {
            ...overlayBase,
            lineWidth: 1,
            color: "rgba(99, 102, 241, 0.85)",
        });

        const drawingPrimitive = new ChartDrawingPrimitive();
        candleSeries.attachPrimitive(drawingPrimitive);
        drawingPrimitiveRef.current = drawingPrimitive;

        chartRef.current = chart;
        candleSeriesRef.current = candleSeries;
        volumeSeriesRef.current = volumeSeries;
        ema20SeriesRef.current = ema20Series;
        ema50SeriesRef.current = ema50Series;
        ema200SeriesRef.current = ema200Series;
        sma20SeriesRef.current = sma20Series;
        wma20SeriesRef.current = wma20Series;
        vwapSeriesRef.current = vwapSeries;
        bbUpperSeriesRef.current = bbUpperSeries;
        bbMiddleSeriesRef.current = bbMiddleSeries;
        bbLowerSeriesRef.current = bbLowerSeries;

        const buildAnchorFromPoint = (
            x: number,
            y: number,
            time: Time | null = null
        ): ChartAnchor | null => {
            const pane0Height = chart.panes()[0]?.getHeight();
            if (pane0Height !== undefined && y > pane0Height) {
                return null;
            }
            const price = candleSeries.coordinateToPrice(y);
            const logical = chart.timeScale().coordinateToLogical(x);
            if (price === null || logical === null) return null;
            return {
                time,
                logical,
                price: Number(price),
            };
        };

        const buildAnchor = (
            param: MouseEventParams<Time>
        ): ChartAnchor | null => {
            if (!param.point) return null;
            if (param.paneIndex !== undefined && param.paneIndex !== 0) {
                return null;
            }
            return buildAnchorFromPoint(
                param.point.x,
                param.point.y,
                param.time ?? null
            );
        };

        const buildMultiPointDrawing = (
            id: string,
            tool: ChartToolId,
            points: ChartAnchor[]
        ): ChartDrawing | null => {
            if (points.length === 0) return null;
            const p1 = points[0];
            const p2 = points[1] ?? p1;
            const p3 = points[2] ?? p2;
            const p4 = points[3] ?? p3;

            switch (tool) {
                case "trendline":
                case "extendedRay":
                    return { id, type: tool, p1, p2, color: "#38bdf8" };
                case "arrow":
                    return { id, type: "arrow", p1, p2, color: "#fbbf24" };
                case "fibRetracement":
                case "fibTimeZone":
                case "measure":
                case "dateRange":
                case "rectangle":
                    return { id, type: tool, p1, p2 };
                case "regressionTrend": {
                    const reg = computeLinearRegression(
                        candlesRef.current,
                        p1.logical as number,
                        p2.logical as number,
                        p1.price,
                        p2.price
                    );
                    return {
                        id,
                        type: "regressionTrend",
                        p1,
                        p2,
                        slope: reg.slope,
                        intercept: reg.intercept,
                        startLogical: reg.startLogical,
                        stdDev: reg.stdDev,
                        r2: reg.r2,
                    };
                }
                case "parallelChannel":
                case "fibChannel":
                    return { id, type: tool, p1, p2, p3, color: "#38bdf8" };
                case "fibExtension":
                case "pitchfork":
                    return { id, type: tool, p1, p2, p3 };
                case "disjointChannel":
                    return {
                        id,
                        type: "disjointChannel",
                        p1,
                        p2,
                        p3,
                        p4,
                        color: "#a855f7",
                    };
                default:
                    return null;
            }
        };

        const requiredClicksForTool = (tool: ChartToolId): number => {
            if (
                tool === "parallelChannel" ||
                tool === "fibChannel" ||
                tool === "fibExtension" ||
                tool === "pitchfork"
            ) {
                return 3;
            }
            if (tool === "disjointChannel") return 4;
            return 2;
        };

        const handleChartClick = (param: MouseEventParams<Time>) => {
            const tool = activeToolRef.current;
            if (tool === "cursor" || tool === "brush") return;

            const anchor = buildAnchor(param);
            if (!anchor) return;

            const makeId = () =>
                `draw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

            // 1-click tools
            if (
                tool === "horizontalLine" ||
                tool === "horizontalRay" ||
                tool === "verticalLine"
            ) {
                onAddDrawingRef.current({
                    id: makeId(),
                    type: tool,
                    p1: anchor,
                    color:
                        tool === "verticalLine"
                            ? "#a78bfa"
                            : tool === "horizontalLine"
                              ? "#38bdf8"
                              : "#22d3ee",
                });
                return;
            }

            if (
                tool === "callout" ||
                tool === "priceLabel" ||
                tool === "textNote"
            ) {
                onAddDrawingRef.current({
                    id: makeId(),
                    type: tool,
                    p1: anchor,
                    text: calloutTextRef.current.trim() || "Note",
                });
                return;
            }

            if (tool === "longPosition" || tool === "shortPosition") {
                const atr =
                    latestAtrRef.current && latestAtrRef.current > 0
                        ? latestAtrRef.current
                        : anchor.price * 0.012;
                const isLong = tool === "longPosition";
                const targetPrice = isLong
                    ? anchor.price + atr * 2.0
                    : Math.max(anchor.price * 0.05, anchor.price - atr * 2.0);
                const stopPrice = isLong
                    ? Math.max(anchor.price * 0.05, anchor.price - atr * 1.0)
                    : anchor.price + atr * 1.0;

                onAddDrawingRef.current({
                    id: makeId(),
                    type: tool,
                    entry: anchor,
                    targetPrice,
                    stopPrice,
                    endLogical: ((anchor.logical as number) + 18) as Logical,
                });
                return;
            }

            // 2-, 3-, and 4-click tools
            const needed = requiredClicksForTool(tool);
            const nextPoints = [...pendingAnchorsRef.current, anchor];

            if (nextPoints.length < needed) {
                pendingAnchorsRef.current = nextPoints;
                const draft = buildMultiPointDrawing("draft", tool, [
                    ...nextPoints,
                    anchor,
                ]);
                draftDrawingRef.current = draft;
                drawingPrimitive.setState(
                    drawingsRef.current,
                    draft,
                    currencySymbolRef.current,
                    hideDrawingsRef.current
                );
                onToolStepChangeRef.current?.(nextPoints.length);
            } else {
                pendingAnchorsRef.current = [];
                draftDrawingRef.current = null;
                drawingPrimitive.setState(
                    drawingsRef.current,
                    null,
                    currencySymbolRef.current,
                    hideDrawingsRef.current
                );
                onToolStepChangeRef.current?.(0);

                const committed = buildMultiPointDrawing(
                    makeId(),
                    tool,
                    nextPoints
                );
                if (committed) {
                    onAddDrawingRef.current(committed);
                }
            }
        };

        const handleCrosshairMove = (param: MouseEventParams<Time>) => {
            const point = param.seriesData.get(candleSeries) as
                | OHLCVCandle
                | undefined;
            if (point && typeof point.open === "number") {
                const match = candlesRef.current.find(
                    (c) => c.time === point.time
                );
                setOhlcReadout({
                    open: point.open,
                    high: point.high,
                    low: point.low,
                    close: point.close,
                    volume: match?.volume ?? 0,
                });
            } else {
                const latest = candlesRef.current[candlesRef.current.length - 1];
                if (latest) {
                    setOhlcReadout({
                        open: latest.open,
                        high: latest.high,
                        low: latest.low,
                        close: latest.close,
                        volume: latest.volume,
                    });
                }
            }

            const tool = activeToolRef.current;
            if (
                tool !== "cursor" &&
                tool !== "brush" &&
                pendingAnchorsRef.current.length > 0
            ) {
                const hoverAnchor = buildAnchor(param);
                if (hoverAnchor) {
                    const draft = buildMultiPointDrawing("draft", tool, [
                        ...pendingAnchorsRef.current,
                        hoverAnchor,
                    ]);
                    draftDrawingRef.current = draft;
                    drawingPrimitive.setState(
                        drawingsRef.current,
                        draft,
                        currencySymbolRef.current,
                        hideDrawingsRef.current
                    );
                }
            }
        };

        // Freehand brush pointer handlers on chart container
        const handlePointerDown = (e: PointerEvent) => {
            if (activeToolRef.current !== "brush" || e.button !== 0) return;
            const rect = el.getBoundingClientRect();
            const anchor = buildAnchorFromPoint(
                e.clientX - rect.left,
                e.clientY - rect.top
            );
            if (!anchor) return;
            isBrushingRef.current = true;
            brushPointsRef.current = [anchor];
            const draft: ChartDrawing = {
                id: "draft",
                type: "brush",
                points: [anchor],
                color: "#f59e0b",
            };
            draftDrawingRef.current = draft;
            drawingPrimitive.setState(
                drawingsRef.current,
                draft,
                currencySymbolRef.current,
                hideDrawingsRef.current
            );
        };

        const handlePointerMove = (e: PointerEvent) => {
            if (!isBrushingRef.current || activeToolRef.current !== "brush") {
                return;
            }
            const rect = el.getBoundingClientRect();
            const anchor = buildAnchorFromPoint(
                e.clientX - rect.left,
                e.clientY - rect.top
            );
            if (!anchor) return;
            brushPointsRef.current.push(anchor);
            const draft: ChartDrawing = {
                id: "draft",
                type: "brush",
                points: brushPointsRef.current,
                color: "#f59e0b",
            };
            draftDrawingRef.current = draft;
            drawingPrimitive.setState(
                drawingsRef.current,
                draft,
                currencySymbolRef.current,
                hideDrawingsRef.current
            );
        };

        const finishBrush = () => {
            if (!isBrushingRef.current) return;
            isBrushingRef.current = false;
            const pts = brushPointsRef.current;
            brushPointsRef.current = [];
            draftDrawingRef.current = null;
            drawingPrimitive.setState(
                drawingsRef.current,
                null,
                currencySymbolRef.current,
                hideDrawingsRef.current
            );
            if (pts.length >= 2) {
                onAddDrawingRef.current({
                    id: `draw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                    type: "brush",
                    points: pts,
                    color: "#f59e0b",
                });
            }
        };

        el.addEventListener("pointerdown", handlePointerDown);
        el.addEventListener("pointermove", handlePointerMove);
        window.addEventListener("pointerup", finishBrush);

        chart.subscribeClick(handleChartClick);
        chart.subscribeCrosshairMove(handleCrosshairMove);

        return () => {
            el.removeEventListener("pointerdown", handlePointerDown);
            el.removeEventListener("pointermove", handlePointerMove);
            window.removeEventListener("pointerup", finishBrush);
            chart.unsubscribeClick(handleChartClick);
            chart.unsubscribeCrosshairMove(handleCrosshairMove);
            candleSeries.detachPrimitive(drawingPrimitive);
            drawingPrimitiveRef.current = null;
            activePriceLinesRef.current = [];
            rsiPaneRef.current = null;
            rsiSeriesRef.current = null;
            atrPaneRef.current = null;
            atrSeriesRef.current = null;
            macdPaneRef.current = null;
            stochPaneRef.current = null;
            stochKSeriesRef.current = null;
            stochDSeriesRef.current = null;
            adxPaneRef.current = null;
            adxSeriesRef.current = null;
            cciPaneRef.current = null;
            cciSeriesRef.current = null;
            williamsPaneRef.current = null;
            williamsSeriesRef.current = null;
            obvPaneRef.current = null;
            obvSeriesRef.current = null;
            macdLineSeriesRef.current = null;
            macdSignalSeriesRef.current = null;
            macdHistSeriesRef.current = null;
            chart.remove();
            chartRef.current = null;
        };
    }, []);

    // 2. Sync visibility + sub-pane lifecycles when indicator or volume toggles change
    useEffect(() => {
        const chart = chartRef.current;
        if (!chart) return;

        volumeSeriesRef.current?.applyOptions({ visible: showVolume });
        chart.priceScale("right").applyOptions({
            scaleMargins: { top: 0.08, bottom: showVolume ? 0.2 : 0.08 },
        });

        ema20SeriesRef.current?.applyOptions({ visible: indicators.ema20 });
        ema50SeriesRef.current?.applyOptions({ visible: indicators.ema50 });
        ema200SeriesRef.current?.applyOptions({ visible: indicators.ema200 });
        sma20SeriesRef.current?.applyOptions({ visible: indicators.sma20 });
        wma20SeriesRef.current?.applyOptions({ visible: indicators.wma20 });
        vwapSeriesRef.current?.applyOptions({ visible: indicators.vwap });

        bbUpperSeriesRef.current?.applyOptions({
            visible: indicators.bollingerBands,
        });
        bbMiddleSeriesRef.current?.applyOptions({
            visible: indicators.bollingerBands,
        });
        bbLowerSeriesRef.current?.applyOptions({
            visible: indicators.bollingerBands,
        });

        // RSI (14) sub-pane
        if (indicators.rsi14 && !rsiSeriesRef.current) {
            const pane = chart.addPane();
            const rsiSeries = pane.addSeries(LineSeries, {
                color: "#c084fc",
                lineWidth: 2,
                priceLineVisible: false,
                lastValueVisible: true,
                title: "RSI(14)",
            });
            rsiSeries.createPriceLine({
                price: 70,
                color: "rgba(239, 68, 68, 0.55)",
                lineWidth: 1,
                lineStyle: LineStyle.Dashed,
                axisLabelVisible: true,
                title: "70",
            });
            rsiSeries.createPriceLine({
                price: 30,
                color: "rgba(16, 185, 129, 0.55)",
                lineWidth: 1,
                lineStyle: LineStyle.Dashed,
                axisLabelVisible: true,
                title: "30",
            });
            rsiPaneRef.current = pane;
            rsiSeriesRef.current = rsiSeries;
        } else if (!indicators.rsi14 && rsiSeriesRef.current) {
            chart.removeSeries(rsiSeriesRef.current);
            rsiSeriesRef.current = null;
            if (rsiPaneRef.current) {
                const idx = chart.panes().indexOf(rsiPaneRef.current);
                if (idx > 0) chart.removePane(idx);
                rsiPaneRef.current = null;
            }
        }

        // ATR (14) sub-pane
        if (indicators.atr14 && !atrSeriesRef.current) {
            const pane = chart.addPane();
            const atrSeries = pane.addSeries(LineSeries, {
                color: "#fb923c",
                lineWidth: 2,
                priceLineVisible: false,
                lastValueVisible: true,
                title: "ATR(14)",
            });
            atrPaneRef.current = pane;
            atrSeriesRef.current = atrSeries;
        } else if (!indicators.atr14 && atrSeriesRef.current) {
            chart.removeSeries(atrSeriesRef.current);
            atrSeriesRef.current = null;
            if (atrPaneRef.current) {
                const idx = chart.panes().indexOf(atrPaneRef.current);
                if (idx > 0) chart.removePane(idx);
                atrPaneRef.current = null;
            }
        }

        // MACD (12, 26, 9) sub-pane
        if (indicators.macd && !macdLineSeriesRef.current) {
            const pane = chart.addPane();
            const histSeries = pane.addSeries(HistogramSeries, {
                priceLineVisible: false,
                lastValueVisible: false,
            });
            const macdLine = pane.addSeries(LineSeries, {
                color: "#38bdf8",
                lineWidth: 2,
                priceLineVisible: false,
                lastValueVisible: true,
                title: "MACD",
            });
            const signalLine = pane.addSeries(LineSeries, {
                color: "#f59e0b",
                lineWidth: 1,
                priceLineVisible: false,
                lastValueVisible: true,
                title: "Signal",
            });
            macdLine.createPriceLine({
                price: 0,
                color: "rgba(148, 163, 184, 0.35)",
                lineWidth: 1,
                lineStyle: LineStyle.Dotted,
                axisLabelVisible: false,
                title: "",
            });

            macdPaneRef.current = pane;
            macdHistSeriesRef.current = histSeries;
            macdLineSeriesRef.current = macdLine;
            macdSignalSeriesRef.current = signalLine;
        } else if (!indicators.macd && macdLineSeriesRef.current) {
            if (macdHistSeriesRef.current) {
                chart.removeSeries(macdHistSeriesRef.current);
                macdHistSeriesRef.current = null;
            }
            if (macdSignalSeriesRef.current) {
                chart.removeSeries(macdSignalSeriesRef.current);
                macdSignalSeriesRef.current = null;
            }
            chart.removeSeries(macdLineSeriesRef.current);
            macdLineSeriesRef.current = null;
            if (macdPaneRef.current) {
                const idx = chart.panes().indexOf(macdPaneRef.current);
                if (idx > 0) chart.removePane(idx);
                macdPaneRef.current = null;
            }
        }

        // Generic single-line sub-pane lifecycle (Stochastic handled below).
        const syncLinePane = (
            enabled: boolean,
            paneRef: React.RefObject<IPaneApi<Time> | null>,
            seriesRef: React.RefObject<ISeriesApi<"Line"> | null>,
            color: string,
            title: string
        ) => {
            if (enabled && !seriesRef.current) {
                const pane = chart.addPane();
                seriesRef.current = pane.addSeries(LineSeries, {
                    color,
                    lineWidth: 2,
                    priceLineVisible: false,
                    lastValueVisible: true,
                    title,
                });
                paneRef.current = pane;
            } else if (!enabled && seriesRef.current) {
                chart.removeSeries(seriesRef.current);
                seriesRef.current = null;
                if (paneRef.current) {
                    const idx = chart.panes().indexOf(paneRef.current);
                    if (idx > 0) chart.removePane(idx);
                    paneRef.current = null;
                }
            }
        };
        syncLinePane(indicators.adx14, adxPaneRef, adxSeriesRef, "#f472b6", "ADX");
        syncLinePane(indicators.cci20, cciPaneRef, cciSeriesRef, "#34d399", "CCI");
        syncLinePane(indicators.williams14, williamsPaneRef, williamsSeriesRef, "#facc15", "Williams %R");
        syncLinePane(indicators.obv, obvPaneRef, obvSeriesRef, "#38bdf8", "OBV");

        // Stochastic (14,3) sub-pane: %K + %D with 20/80 guides
        if (indicators.stochastic14 && !stochKSeriesRef.current) {
            const pane = chart.addPane();
            const kSeries = pane.addSeries(LineSeries, {
                color: "#38bdf8",
                lineWidth: 2,
                priceLineVisible: false,
                lastValueVisible: true,
                title: "Stoch %K",
            });
            const dSeries = pane.addSeries(LineSeries, {
                color: "#f59e0b",
                lineWidth: 1,
                priceLineVisible: false,
                lastValueVisible: true,
                title: "Stoch %D",
            });
            kSeries.createPriceLine({
                price: 80,
                color: "rgba(239, 68, 68, 0.55)",
                lineWidth: 1,
                lineStyle: LineStyle.Dashed,
                axisLabelVisible: true,
                title: "80",
            });
            kSeries.createPriceLine({
                price: 20,
                color: "rgba(16, 185, 129, 0.55)",
                lineWidth: 1,
                lineStyle: LineStyle.Dashed,
                axisLabelVisible: true,
                title: "20",
            });
            stochPaneRef.current = pane;
            stochKSeriesRef.current = kSeries;
            stochDSeriesRef.current = dSeries;
        } else if (!indicators.stochastic14 && stochKSeriesRef.current) {
            if (stochDSeriesRef.current) {
                chart.removeSeries(stochDSeriesRef.current);
                stochDSeriesRef.current = null;
            }
            chart.removeSeries(stochKSeriesRef.current);
            stochKSeriesRef.current = null;
            if (stochPaneRef.current) {
                const idx = chart.panes().indexOf(stochPaneRef.current);
                if (idx > 0) chart.removePane(idx);
                stochPaneRef.current = null;
            }
        }

        rebalancePanes(chart);
        syncIndicatorSeriesData(
            candlesRef.current,
            indicators,
            timeframe,
            showVolume,
            periodsRef.current
        );
    }, [
        indicators,
        indicatorPeriods,
        showVolume,
        timeframe,
        rebalancePanes,
        syncIndicatorSeriesData,
    ]);

    // 3. Load real market data (Binance for Crypto, /api/market Yahoo Finance for US/India)
    useEffect(() => {
        let ws: WebSocket | null = null;
        let pollTimer: ReturnType<typeof setTimeout> | null = null;
        let isCancelled = false;
        const abortController = new AbortController();

        const feedKey = `${instrument.symbol}:${timeframe}`;
        onStatusUpdateRef.current?.("CONNECTING");

        // Clear stale series data immediately when switching symbol/timeframe
        candlesRef.current = [];
        rawSubCandlesRef.current = [];
        candleSeriesRef.current?.setData([]);
        volumeSeriesRef.current?.setData([]);
        syncIndicatorSeriesData(
            [],
            indicatorsRef.current,
            timeframe,
            showVolumeRef.current,
            periodsRef.current
        );

        async function loadCryptoFeed() {
            const upperSymbol = instrument.symbol.toUpperCase();
            const streamInterval = getBinanceStreamInterval(timeframe);
            const limit = getBinanceFetchLimit(timeframe);

            try {
                const parsed = await fetchBinanceKlines(
                    upperSymbol,
                    streamInterval,
                    limit,
                    abortController.signal
                );
                if (isCancelled) return;

                const isAggregated = isAggregatedTimeframe(timeframe);
                if (isAggregated) {
                    rawSubCandlesRef.current = parsed;
                }
                const formatted = aggregateBinanceCandles(parsed, timeframe);

                candlesRef.current = formatted;
                candleSeriesRef.current?.setData(formatted);
                syncIndicatorSeriesData(
                    formatted,
                    indicatorsRef.current,
                    timeframe,
                    showVolumeRef.current,
                    periodsRef.current
                );

                const latest = formatted[formatted.length - 1];
                if (latest) {
                    setOhlcReadout({
                        open: latest.open,
                        high: latest.high,
                        low: latest.low,
                        close: latest.close,
                        volume: latest.volume,
                    });
                }

                chartRef.current?.timeScale().fitContent();
                emitMetrics(formatted);
                setFeedStatus({ key: feedKey, error: null });

                const wsUrl = `wss://stream.binance.com:9443/ws/${upperSymbol.toLowerCase()}@kline_${streamInterval}`;
                ws = new WebSocket(wsUrl);

                ws.onopen = () => {
                    if (!isCancelled) onStatusUpdateRef.current?.("LIVE");
                };

                ws.onerror = () => {
                    if (!isCancelled) onStatusUpdateRef.current?.("ERROR");
                };

                ws.onmessage = (event) => {
                    if (isCancelled) return;
                    const msg = JSON.parse(event.data);
                    const k = msg?.k;
                    if (!k) return;

                    const incoming: OHLCVCandle = {
                        time: Math.floor(Number(k.t) / 1000) as Time,
                        open: parseFloat(k.o),
                        high: parseFloat(k.h),
                        low: parseFloat(k.l),
                        close: parseFloat(k.c),
                        volume: parseFloat(k.v),
                    };

                    const tf = timeframeRef.current;
                    if (isAggregatedTimeframe(tf)) {
                        const sub = rawSubCandlesRef.current;
                        if (
                            sub.length > 0 &&
                            sub[sub.length - 1].time === incoming.time
                        ) {
                            sub[sub.length - 1] = incoming;
                        } else {
                            sub.push(incoming);
                            if (sub.length > 1000) sub.shift();
                        }
                        const aggregated = aggregateBinanceCandles(sub, tf);
                        candlesRef.current = aggregated;
                        const lastAgg = aggregated[aggregated.length - 1];
                        if (lastAgg) {
                            candleSeriesRef.current?.update(lastAgg);
                            if (showVolumeRef.current) {
                                volumeSeriesRef.current?.update({
                                    time: lastAgg.time,
                                    value: lastAgg.volume,
                                    color:
                                        lastAgg.close >= lastAgg.open
                                            ? "rgba(16, 185, 129, 0.42)"
                                            : "rgba(239, 68, 68, 0.42)",
                                });
                            }
                            setOhlcReadout({
                                open: lastAgg.open,
                                high: lastAgg.high,
                                low: lastAgg.low,
                                close: lastAgg.close,
                                volume: lastAgg.volume,
                            });
                        }
                    } else {
                        const arr = candlesRef.current;
                        if (
                            arr.length > 0 &&
                            arr[arr.length - 1].time === incoming.time
                        ) {
                            arr[arr.length - 1] = incoming;
                        } else {
                            arr.push(incoming);
                            if (arr.length > 600) arr.shift();
                        }
                        candleSeriesRef.current?.update(incoming);
                        if (showVolumeRef.current) {
                            volumeSeriesRef.current?.update({
                                time: incoming.time,
                                value: incoming.volume,
                                color:
                                    incoming.close >= incoming.open
                                        ? "rgba(16, 185, 129, 0.42)"
                                        : "rgba(239, 68, 68, 0.42)",
                            });
                        }
                        setOhlcReadout({
                            open: incoming.open,
                            high: incoming.high,
                            low: incoming.low,
                            close: incoming.close,
                            volume: incoming.volume,
                        });
                    }

                    syncIndicatorSeriesData(
                        candlesRef.current,
                        indicatorsRef.current,
                        tf,
                        showVolumeRef.current,
                        periodsRef.current
                    );
                    emitMetrics(candlesRef.current);
                };
            } catch (err) {
                if (isCancelled || abortController.signal.aborted) return;
                const message =
                    err instanceof Error
                        ? err.message
                        : `Failed to fetch live data for ${instrument.symbol}`;
                setFeedStatus({ key: feedKey, error: message });
                onStatusUpdateRef.current?.("ERROR");
                onUnavailableRef.current?.(instrument.symbol, message);
            }
        }

        async function loadYahooFeed(isInitialLoad: boolean) {
            try {
                const res = await fetch(
                    `/api/market?symbol=${encodeURIComponent(
                        instrument.symbol
                    )}&timeframe=${encodeURIComponent(timeframe)}`,
                    {
                        cache: "no-store",
                        signal: abortController.signal,
                    }
                );
                const data = (await res.json()) as {
                    candles?: OHLCVCandle[];
                    marketStatus?: MarketFeedStatus;
                    error?: string;
                };
                if (isCancelled) return;

                if (
                    !res.ok ||
                    !Array.isArray(data.candles) ||
                    data.candles.length === 0
                ) {
                    throw new Error(
                        data.error ||
                        `No live market candles for ${instrument.symbol}`
                    );
                }

                const candles = data.candles;
                const status: MarketFeedStatus =
                    data.marketStatus ?? "ERROR";

                candlesRef.current = candles;
                candleSeriesRef.current?.setData(candles);
                syncIndicatorSeriesData(
                    candles,
                    indicatorsRef.current,
                    timeframe,
                    showVolumeRef.current,
                    periodsRef.current
                );

                const latest = candles[candles.length - 1];
                if (latest) {
                    setOhlcReadout({
                        open: latest.open,
                        high: latest.high,
                        low: latest.low,
                        close: latest.close,
                        volume: latest.volume,
                    });
                }

                if (isInitialLoad) {
                    chartRef.current?.timeScale().fitContent();
                }

                emitMetrics(candles);
                onStatusUpdateRef.current?.(status);
                setFeedStatus({ key: feedKey, error: null });

                const nextPollMs = status === "LIVE" ? 12000 : 30000;
                pollTimer = setTimeout(() => {
                    if (!isCancelled) {
                        void loadYahooFeed(false);
                    }
                }, nextPollMs);
            } catch (err) {
                if (isCancelled || abortController.signal.aborted) return;
                const message =
                    err instanceof Error
                        ? err.message
                        : `Unable to load ${instrument.symbol}`;
                if (isInitialLoad) {
                    setFeedStatus({ key: feedKey, error: message });
                    onStatusUpdateRef.current?.("ERROR");
                    onUnavailableRef.current?.(instrument.symbol, message);
                } else {
                    pollTimer = setTimeout(() => {
                        if (!isCancelled) {
                            void loadYahooFeed(false);
                        }
                    }, 30000);
                }
            }
        }

        if (instrument.provider === "binance") {
            void loadCryptoFeed();
        } else {
            void loadYahooFeed(true);
        }

        return () => {
            isCancelled = true;
            abortController.abort();
            if (pollTimer) clearTimeout(pollTimer);
            if (ws) {
                if (ws.readyState === WebSocket.OPEN) {
                    ws.close();
                } else {
                    ws.onopen = () => ws?.close();
                }
            }
        };
    }, [instrument.symbol, instrument.provider, timeframe, emitMetrics, syncIndicatorSeriesData]);

    // 4. Sync horizontal price lines (custom, liquidity, TP/SL predictions)
    useEffect(() => {
        const series = candleSeriesRef.current;
        if (!series) return;

        activePriceLinesRef.current.forEach((line) => {
            series.removePriceLine(line);
        });
        activePriceLinesRef.current = [];

        priceLines.forEach((item) => {
            if (!Number.isFinite(item.price)) return;
            const line = series.createPriceLine({
                price: item.price,
                color: item.color,
                lineWidth: item.lineWidth ?? 2,
                lineStyle: mapLineStyle(item.lineStyle),
                axisLabelVisible: true,
                title: item.label,
            });
            activePriceLinesRef.current.push(line);
        });
    }, [priceLines]);

    // 5. Reset pending draft when switching tool, symbol, or timeframe
    useEffect(() => {
        pendingAnchorsRef.current = [];
        brushPointsRef.current = [];
        isBrushingRef.current = false;
        draftDrawingRef.current = null;
        onToolStepChangeRef.current?.(0);
        chartRef.current?.applyOptions({
            handleScroll: activeTool !== "brush",
        });
        drawingPrimitiveRef.current?.setState(
            drawingsRef.current,
            null,
            currencySymbolRef.current,
            hideDrawingsRef.current
        );
    }, [activeTool, instrument.symbol, timeframe]);

    // 6. Sync committed drawings, visibility & currency symbol to the canvas primitive
    useEffect(() => {
        drawingPrimitiveRef.current?.setState(
            drawings,
            draftDrawingRef.current,
            getCurrencySymbol(instrument.currency),
            hideDrawings
        );
    }, [drawings, hideDrawings, instrument.currency]);

    const legendPeriods = { ...DEFAULT_INDICATOR_PERIODS, ...indicatorPeriods };
    const activeOverlayLegend = [
        indicators.ema20 && { label: "EMA 20", color: "#38bdf8" },
        indicators.ema50 && { label: "EMA 50", color: "#f59e0b" },
        indicators.ema200 && { label: "EMA 200", color: "#a855f7" },
        indicators.sma20 && { label: "SMA 20", color: "#ec4899" },
        indicators.wma20 && { label: "WMA 20", color: "#fb7185" },
        indicators.pivots && { label: "Pivots", color: "#94a3b8" },
        indicators.bollingerBands && { label: "BB(20,2)", color: "#818cf8" },
        indicators.vwap && { label: "VWAP", color: "#14b8a6" },
        showVolume && { label: "Volume", color: "#10b981" },
        indicators.rsi14 && { label: "RSI(14)", color: "#c084fc" },
        indicators.atr14 && { label: "ATR(14)", color: "#fb923c" },
        indicators.macd && { label: "MACD(12,26,9)", color: "#38bdf8" },
        indicators.stochastic14 && { label: `Stoch(${legendPeriods.stoch},3)`, color: "#38bdf8" },
        indicators.adx14 && { label: `ADX(${legendPeriods.adx})`, color: "#f472b6" },
        indicators.cci20 && { label: `CCI(${legendPeriods.cci})`, color: "#34d399" },
        indicators.williams14 && { label: `Williams %R(${legendPeriods.williams})`, color: "#facc15" },
        indicators.obv && { label: "OBV", color: "#38bdf8" },
    ].filter(Boolean) as { label: string; color: string }[];

    const isCandleUp = ohlcReadout ? ohlcReadout.close >= ohlcReadout.open : true;
    const currencyPrefix = getCurrencySymbol(instrument.currency);

    return (
        <div className="relative flex flex-col w-full h-full bg-[#090d16]">
            {/* Docked OHLCV & Active Indicator Strip */}
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-1.5 bg-[#0b101b] border-b border-slate-800/80 text-[11px] font-mono">
                <div className="flex flex-wrap items-center gap-3 text-slate-400">
                    <span className="font-semibold text-slate-200">
                        {instrument.displaySymbol} · {timeframe}
                    </span>
                    {ohlcReadout ? (
                        <>
                            <span>
                                O{" "}
                                <span
                                    className={
                                        isCandleUp
                                            ? "text-emerald-400"
                                            : "text-rose-400"
                                    }
                                >
                                    {currencyPrefix}
                                    {formatPrice(ohlcReadout.open)}
                                </span>
                            </span>
                            <span>
                                H{" "}
                                <span
                                    className={
                                        isCandleUp
                                            ? "text-emerald-400"
                                            : "text-rose-400"
                                    }
                                >
                                    {currencyPrefix}
                                    {formatPrice(ohlcReadout.high)}
                                </span>
                            </span>
                            <span>
                                L{" "}
                                <span
                                    className={
                                        isCandleUp
                                            ? "text-emerald-400"
                                            : "text-rose-400"
                                    }
                                >
                                    {currencyPrefix}
                                    {formatPrice(ohlcReadout.low)}
                                </span>
                            </span>
                            <span>
                                C{" "}
                                <span
                                    className={
                                        isCandleUp
                                            ? "text-emerald-400"
                                            : "text-rose-400"
                                    }
                                >
                                    {currencyPrefix}
                                    {formatPrice(ohlcReadout.close)}
                                </span>
                            </span>
                            <span className="hidden sm:inline text-slate-500">
                                Vol{" "}
                                {ohlcReadout.volume.toLocaleString(undefined, {
                                    maximumFractionDigits: 2,
                                })}
                            </span>
                        </>
                    ) : (
                        <span className="text-slate-500">
                            Fetching live OHLCV...
                        </span>
                    )}
                </div>

                {activeOverlayLegend.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2.5">
                        {activeOverlayLegend.map((item) => (
                            <span
                                key={item.label}
                                className="inline-flex items-center gap-1 text-slate-300"
                            >
                                <span
                                    className="inline-block w-2 h-2 rounded-full"
                                    style={{ backgroundColor: item.color }}
                                />
                                {item.label}
                            </span>
                        ))}
                    </div>
                )}
            </div>

            {/* Chart Canvas Container */}
            <div
                className={`relative flex-1 min-h-0 w-full ${activeTool === "cursor" ? "cursor-default" : "cursor-crosshair"
                    }`}
            >
                <div ref={containerRef} className="w-full h-full" />

                {isLoading && (
                    <div className="absolute inset-0 flex items-center justify-center bg-[#090d16]/85 pointer-events-none">
                        <span className="px-3 py-1.5 text-xs font-mono text-slate-300 bg-[#0d1322] border border-slate-700 rounded">
                            Loading live {instrument.displaySymbol} ({timeframe})
                            candles...
                        </span>
                    </div>
                )}

                {loadError && (
                    <div className="absolute inset-0 flex items-center justify-center bg-[#090d16]/95">
                        <div className="px-4 py-3 text-xs font-mono text-rose-300 bg-[#140e14] border border-rose-500/40 rounded max-w-md text-center space-y-1">
                            <div className="font-semibold text-rose-200">
                                Live Feed Unavailable ({instrument.displaySymbol})
                            </div>
                            <div className="text-rose-300/80">{loadError}</div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
