"use client";

import React, { useEffect, useRef, useState } from "react";
import {
    CandlestickSeries,
    ColorType,
    IPriceLine,
    LineStyle,
    Time,
    createChart,
} from "lightweight-charts";
import { ArrowUpRight } from "lucide-react";
import {
    PredictionSummary,
    PriceLineItem,
    calculatePredictionLevels,
    buildChartMetrics,
    formatPrice,
} from "../lib/indicators";
import {
    InstrumentDef,
    MarketFeedStatus,
    OHLCVCandle,
    Timeframe,
    aggregateBinanceCandles,
    getBinanceStreamInterval,
    getCurrencySymbol,
} from "../lib/markets";

export interface ScannerCardItem {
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

interface GridMiniChartProps {
    item: ScannerCardItem;
    timeframe: Timeframe;
    rank: number;
    onSelect: (symbol: string) => void;
}

export default function GridMiniChart({
    item,
    timeframe,
    rank,
    onSelect,
}: GridMiniChartProps) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const [livePrice, setLivePrice] = useState<number>(item.latestPrice);
    const [prediction, setPrediction] = useState(item.prediction);
    const candlesRef = useRef<OHLCVCandle[]>(item.candles);

    const currencySymbol = getCurrencySymbol(item.instrument.currency);
    const isBuy = item.side === "BUY";

    useEffect(() => {
        const el = containerRef.current;
        if (!el) return;

        let isCancelled = false;
        let ws: WebSocket | null = null;
        const priceLines: IPriceLine[] = [];

        const chart = createChart(el, {
            autoSize: true,
            layout: {
                background: { type: ColorType.Solid, color: "#090d16" },
                textColor: "#94a3b8",
                fontSize: 10,
            },
            grid: {
                vertLines: { color: "#111a2b" },
                horzLines: { color: "#111a2b" },
            },
            rightPriceScale: {
                borderColor: "#1e293b",
                scaleMargins: { top: 0.1, bottom: 0.1 },
            },
            timeScale: {
                borderColor: "#1e293b",
                timeVisible: true,
                secondsVisible: false,
            },
            handleScroll: false,
            handleScale: false,
        });

        const candleSeries = chart.addSeries(CandlestickSeries, {
            upColor: "#10b981",
            downColor: "#ef4444",
            borderVisible: false,
            wickUpColor: "#10b981",
            wickDownColor: "#ef4444",
        });

        candleSeries.setData(item.candles);
        chart.timeScale().fitContent();

        const syncLines = (lines: PriceLineItem[]) => {
            priceLines.forEach((l) => candleSeries.removePriceLine(l));
            priceLines.length = 0;

            lines.forEach((pl) => {
                const line = candleSeries.createPriceLine({
                    price: pl.price,
                    color: pl.color,
                    lineWidth: pl.lineWidth ?? 1,
                    lineStyle:
                        pl.lineStyle === "dashed"
                            ? LineStyle.Dashed
                            : LineStyle.Solid,
                    axisLabelVisible: true,
                    title: pl.label,
                });
                priceLines.push(line);
            });
        };

        syncLines(item.prediction.lines);

        // Keep Crypto cards live via Binance WebSocket
        if (item.instrument.provider === "binance") {
            const streamInterval = getBinanceStreamInterval(timeframe);
            const wsUrl = `wss://stream.binance.com:9443/ws/${item.instrument.symbol.toLowerCase()}@kline_${streamInterval}`;
            ws = new WebSocket(wsUrl);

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

                if (timeframe === "3h" || timeframe === "2w") {
                    const merged = aggregateBinanceCandles(
                        [...candlesRef.current, incoming],
                        timeframe
                    );
                    candlesRef.current = merged.slice(-140);
                    const last = merged[merged.length - 1];
                    if (last) {
                        candleSeries.update(last);
                        setLivePrice(last.close);
                    }
                } else {
                    const arr = candlesRef.current;
                    if (arr.length > 0 && arr[arr.length - 1].time === incoming.time) {
                        arr[arr.length - 1] = incoming;
                    } else {
                        arr.push(incoming);
                        if (arr.length > 140) arr.shift();
                    }
                    candleSeries.update(incoming);
                    setLivePrice(incoming.close);
                }

                const nextMetrics = buildChartMetrics(candlesRef.current);
                if (nextMetrics) {
                    const nextPred = calculatePredictionLevels(
                        nextMetrics,
                        timeframe
                    );
                    setPrediction(nextPred);
                    syncLines(nextPred.lines);
                }
            };
        }

        return () => {
            isCancelled = true;
            if (ws) {
                if (ws.readyState === WebSocket.OPEN) {
                    ws.close();
                } else {
                    ws.onopen = () => ws?.close();
                }
            }
            priceLines.forEach((l) => candleSeries.removePriceLine(l));
            chart.remove();
        };
    }, [item, timeframe]);

    return (
        <div
            onClick={() => onSelect(item.instrument.symbol)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelect(item.instrument.symbol);
                }
            }}
            className={`group flex flex-col min-h-0 rounded border bg-[#0b101b] overflow-hidden cursor-pointer transition-colors ${
                isBuy
                    ? "border-emerald-500/25 hover:border-emerald-400/70"
                    : "border-rose-500/25 hover:border-rose-400/70"
            }`}
        >
            {/* Card Header: Symbol, Side Tag, Live Price & % */}
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#0d1322] border-b border-slate-800/90">
                <div className="flex items-center gap-2 min-w-0">
                    <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase border ${
                            isBuy
                                ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                                : "bg-rose-500/15 border-rose-500/40 text-rose-300"
                        }`}
                    >
                        #{rank} {item.side}
                    </span>
                    <span className="text-xs font-bold text-slate-100 truncate">
                        {item.instrument.displaySymbol}
                    </span>
                    <span className="text-[10px] font-mono text-slate-500 hidden sm:inline truncate">
                        {item.instrument.category === "Indian Market"
                            ? "NSE"
                            : item.instrument.category === "US Market"
                              ? "US"
                              : "CRYPTO"}
                    </span>
                </div>

                <div className="flex items-center gap-2 shrink-0 font-mono text-xs">
                    <span className="font-semibold text-slate-100 tabular-nums">
                        {currencySymbol}
                        {formatPrice(livePrice)}
                    </span>
                    <span
                        className={`text-[11px] font-semibold tabular-nums ${
                            item.pctChange >= 0
                                ? "text-emerald-400"
                                : "text-rose-400"
                        }`}
                    >
                        {item.pctChange >= 0 ? "+" : ""}
                        {item.pctChange}%
                    </span>
                    <ArrowUpRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-sky-400 transition-colors" />
                </div>
            </div>

            {/* Live Chart */}
            <div
                ref={containerRef}
                className="flex-1 min-h-[120px] w-full pointer-events-none"
            />

            {/* Predicted Levels Readout (TP1, TP2, SL1, SL2 + 1-100 Scores) */}
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 px-2.5 py-1 bg-[#080c15] border-t border-slate-800/80 text-[10px] font-mono">
                <span className="text-emerald-400">
                    TP1 {currencySymbol}
                    {formatPrice(prediction.summary.tp1.price)}{" "}
                    <span className="text-emerald-200 font-semibold">
                        ({prediction.summary.tp1.score}/100)
                    </span>
                </span>
                <span className="text-emerald-300/80">
                    TP2 {currencySymbol}
                    {formatPrice(prediction.summary.tp2.price)}{" "}
                    <span className="text-emerald-200 font-semibold">
                        ({prediction.summary.tp2.score}/100)
                    </span>
                </span>
                <span className="text-amber-400">
                    SL1 {currencySymbol}
                    {formatPrice(prediction.summary.sl1.price)}{" "}
                    <span className="text-amber-200 font-semibold">
                        ({prediction.summary.sl1.score}/100)
                    </span>
                </span>
                <span className="text-rose-400">
                    SL2 {currencySymbol}
                    {formatPrice(prediction.summary.sl2.price)}{" "}
                    <span className="text-rose-200 font-semibold">
                        ({prediction.summary.sl2.score}/100)
                    </span>
                </span>
            </div>
        </div>
    );
}
