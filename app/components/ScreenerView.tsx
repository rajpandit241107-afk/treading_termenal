"use client";

import React, { useMemo, useState } from "react";
import { ArrowLeft, RefreshCw, Search } from "lucide-react";
import { formatPrice } from "../lib/indicators";
import type { Timeframe } from "../lib/markets";

export interface ScreenerCoin {
    symbol: string;
    displaySymbol: string;
    name: string;
    sector: string;
    latestPrice: number;
    pctChange: number;
    momentumScore: number;
    spark: number[];
    smc: {
        structure: string;
        breakType: string;
        badge: string;
        obText: string;
        fvgText: string;
        liqSwept: boolean;
    };
}

export interface ScreenerSector {
    sector: string;
    avgPct: number;
    count: number;
    bullish: number;
}

export interface ScreenerSeries {
    symbol: string;
    displaySymbol: string;
    pct: number;
    points: number[];
}

interface ScreenerViewProps {
    coins: ScreenerCoin[];
    sectors: ScreenerSector[];
    series: ScreenerSeries[];
    breadth: { bullish: number; bearish: number; total: number };
    timeframe: Timeframe;
    loading: boolean;
    error: string | null;
    scannedCount: number;
    onSelect: (symbol: string) => void;
    onBack: () => void;
    onRetry: () => void;
}

function sparklinePoints(values: number[], w: number, h: number): string {
    if (values.length < 2) return "";
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min || 1;
    return values
        .map((v, i) => {
            const x = (i / (values.length - 1)) * w;
            const y = h - 2 - ((v - min) / range) * (h - 4);
            return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(" ");
}

function CoinCard({
    coin,
    onSelect,
}: {
    coin: ScreenerCoin;
    onSelect: (symbol: string) => void;
}) {
    const up = coin.pctChange >= 0;
    return (
        <button
            type="button"
            onClick={() => onSelect(coin.symbol)}
            className={`w-full text-left rounded border bg-[#0b101b] px-2.5 py-2 transition-colors ${
                up
                    ? "border-emerald-500/25 hover:border-emerald-400/70"
                    : "border-rose-500/25 hover:border-rose-400/70"
            }`}
        >
            <div className="flex items-center justify-between gap-2">
                <span className="min-w-0">
                    <span className="text-xs font-bold text-slate-100">
                        {coin.displaySymbol}
                    </span>{" "}
                    <span className="text-[10px] text-slate-500 truncate">
                        {coin.name} · {coin.sector}
                    </span>
                </span>
                <span
                    className={`shrink-0 text-[11px] font-mono font-semibold px-1.5 py-0.5 rounded border ${
                        up
                            ? "text-emerald-300 border-emerald-500/30 bg-emerald-500/10"
                            : "text-rose-300 border-rose-500/30 bg-rose-500/10"
                    }`}
                >
                    {up ? "+" : ""}
                    {coin.pctChange.toFixed(2)}%
                </span>
            </div>

            <div className="mt-1.5 flex items-end justify-between gap-2">
                <svg
                    viewBox="0 0 96 32"
                    className="w-24 h-8 shrink-0"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                >
                    <polyline
                        points={sparklinePoints(coin.spark, 96, 32)}
                        fill="none"
                        stroke={up ? "#22c55e" : "#ef4444"}
                        strokeWidth="1.5"
                    />
                </svg>
                <span className="text-right">
                    <span className="block text-xs font-mono font-semibold text-slate-100 tabular-nums">
                        ${formatPrice(coin.latestPrice)}
                    </span>
                    <span
                        className={`inline-block mt-0.5 text-[9px] font-mono font-semibold px-1 py-px rounded border ${
                            coin.smc.badge.includes("↓")
                                ? "text-rose-300 border-rose-500/30 bg-rose-500/10"
                                : coin.smc.badge.includes("↑")
                                  ? "text-emerald-300 border-emerald-500/30 bg-emerald-500/10"
                                  : "text-slate-400 border-slate-600/50 bg-slate-800/80"
                        }`}
                    >
                        SMC {coin.smc.badge}
                    </span>
                </span>
            </div>

            <div className="mt-1.5 flex flex-wrap gap-x-2.5 gap-y-0.5 text-[10px] font-mono text-slate-400">
                <span>{coin.smc.obText}</span>
                <span>{coin.smc.fvgText}</span>
                <span className={coin.smc.liqSwept ? "text-amber-300" : "text-slate-500"}>
                    {coin.smc.liqSwept ? "LIQ swept" : "LIQ not swept"}
                </span>
            </div>
        </button>
    );
}

export default function ScreenerView({
    coins,
    sectors,
    series,
    breadth,
    timeframe,
    loading,
    error,
    scannedCount,
    onSelect,
    onBack,
    onRetry,
}: ScreenerViewProps) {
    const [query, setQuery] = useState("");
    const [sectorFilter, setSectorFilter] = useState<string>("ALL");

    const matches = (name: string, symbol: string, sector: string) => {
        if (sectorFilter !== "ALL" && sector !== sectorFilter) return false;
        const q = query.trim().toLowerCase();
        if (!q) return true;
        return (
            symbol.toLowerCase().includes(q) ||
            name.toLowerCase().includes(q) ||
            sector.toLowerCase().includes(q)
        );
    };

    const filteredCoins = useMemo(
        () => coins.filter((c) => matches(c.name, c.symbol, c.sector)),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [coins, query, sectorFilter]
    );
    const filteredSeries = useMemo(
        () =>
            series.filter((s) => {
                const coin = coins.find((c) => c.symbol === s.symbol);
                return coin ? matches(coin.name, s.symbol, coin.sector) : true;
            }),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [series, coins, query, sectorFilter]
    );

    const bullishCoins = filteredCoins
        .filter((c) => c.pctChange >= 0)
        .sort((a, b) => b.pctChange - a.pctChange);
    const bearishCoins = filteredCoins
        .filter((c) => c.pctChange < 0)
        .sort((a, b) => a.pctChange - b.pctChange);

    const advancersPct =
        breadth.total > 0 ? (breadth.bullish / breadth.total) * 100 : 50;

    // Time-series chart geometry (normalized): plot + right-edge labels.
    const chart = useMemo(() => {
        const W = 360;
        const H = 210;
        const plotW = 268;
        const pad = 6;
        let min = Infinity;
        let max = -Infinity;
        for (const s of filteredSeries) {
            for (const v of s.points) {
                if (v < min) min = v;
                if (v > max) max = v;
            }
        }
        if (!Number.isFinite(min)) {
            min = 98;
            max = 102;
        }
        const span = max - min || 1;
        min -= span * 0.08;
        max += span * 0.08;
        const y = (v: number) => pad + ((max - v) / (max - min)) * (H - pad * 2);
        const benchY = y(100);
        return { W, H, plotW, labelX: plotW + 8, y, benchY };
    }, [filteredSeries]);

    return (
        <div className="flex flex-col h-full min-h-0">
            {/* Header: disclaimer + search + actions */}
            <div className="flex flex-wrap items-center gap-2 px-3 py-1.5 bg-[#090e1a] border-b border-slate-800 text-[11px]">
                <span
                    className="text-slate-500 truncate max-w-md"
                    title="Educational software - not investment advice. Crypto is volatile; SMC/Order Block signals are probabilistic estimates derived from public market data, not guarantees of future movement."
                >
                    Educational software — not investment advice. Signals are
                    probabilistic estimates from public data.
                </span>
                <div className="relative flex-1 min-w-40 max-w-xs">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                        type="text"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Search coin, symbol, sector…"
                        className="w-full bg-[#070b13] border border-slate-700 rounded pl-8 pr-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                    />
                </div>
                <span className="px-1.5 py-0.5 rounded bg-slate-800/80 border border-slate-700 text-slate-400 font-mono">
                    {timeframe} · {breadth.total}/{scannedCount} live
                </span>
                <button
                    type="button"
                    disabled={loading}
                    onClick={onRetry}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200"
                >
                    <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
                    <span>Refresh</span>
                </button>
                <button
                    type="button"
                    onClick={onBack}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-500/15 border border-sky-500/40 hover:bg-sky-500/25 text-sky-300"
                >
                    <ArrowLeft className="w-3 h-3" />
                    <span>Single Chart</span>
                </button>
            </div>

            {/* Breadth strip */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 bg-[#070b13] border-b border-slate-800 text-[11px] font-mono">
                <span className="text-emerald-300 font-semibold">
                    ▲ Bullish {breadth.bullish}
                </span>
                <span className="text-rose-300 font-semibold">
                    ▼ Bearish {breadth.bearish}
                </span>
                <div className="flex flex-1 min-w-32 h-2 rounded overflow-hidden bg-slate-800">
                    <div
                        className="bg-emerald-500/80"
                        style={{ width: `${advancersPct}%` }}
                    />
                    <div className="bg-rose-500/80 flex-1" />
                </div>
                <span className="text-slate-400">
                    {advancersPct.toFixed(0)}% advancers
                </span>
                {loading && <span className="text-sky-400">Scanning Binance…</span>}
            </div>

            {error && coins.length === 0 ? (
                <div className="flex-1 flex items-center justify-center p-6">
                    <div className="px-4 py-3 rounded bg-[#140e14] border border-rose-500/40 text-xs font-mono text-rose-300 space-y-2 text-center">
                        <div>Live screener error: {error}</div>
                        <button
                            type="button"
                            onClick={onRetry}
                            className="px-3 py-1 rounded bg-rose-500/20 border border-rose-500/40 text-rose-200 hover:bg-rose-500/30"
                        >
                            Retry Live Scan
                        </button>
                    </div>
                </div>
            ) : loading && coins.length === 0 ? (
                <div className="flex-1 flex items-center justify-center p-6">
                    <div className="px-4 py-3 rounded bg-[#0d1322] border border-slate-800 text-xs font-mono text-slate-300 flex items-center gap-2.5">
                        <RefreshCw className="w-4 h-4 text-sky-400 animate-spin" />
                        <span>Scanning live Binance markets ({timeframe})…</span>
                    </div>
                </div>
            ) : (
                <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] gap-2 p-2 overflow-y-auto lg:overflow-hidden">
                    {/* Left: sectors + relative performance curves */}
                    <div className="flex flex-col gap-2 min-h-0">
                        <div className="rounded border border-slate-800 bg-[#0b101b] p-2 lg:flex-1 lg:min-h-0 lg:overflow-y-auto">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                                Crypto Sectors
                            </div>
                            <div className="space-y-1">
                                {sectors.map((s) => {
                                    const up = s.avgPct >= 0;
                                    const wPct = Math.min(Math.abs(s.avgPct), 12) / 12 * 50;
                                    const active = sectorFilter === s.sector;
                                    return (
                                        <button
                                            key={s.sector}
                                            type="button"
                                            onClick={() =>
                                                setSectorFilter(active ? "ALL" : s.sector)
                                            }
                                            className={`w-full rounded px-1.5 py-1 text-left border transition-colors ${
                                                active
                                                    ? "border-sky-500/50 bg-sky-500/10"
                                                    : "border-transparent hover:bg-slate-800/50"
                                            }`}
                                        >
                                            <div className="flex items-center justify-between text-[11px]">
                                                <span className="text-slate-200 font-medium">
                                                    {s.sector}
                                                    <span className="text-slate-500">
                                                        {" "}
                                                        · {s.bullish}/{s.count} up
                                                    </span>
                                                </span>
                                                <span
                                                    className={`font-mono font-semibold ${up ? "text-emerald-400" : "text-rose-400"}`}
                                                >
                                                    {up ? "+" : ""}
                                                    {s.avgPct.toFixed(2)}%
                                                </span>
                                            </div>
                                            <div className="relative h-1.5 mt-1 rounded bg-slate-800 overflow-hidden">
                                                <div className="absolute left-1/2 top-0 h-full w-px bg-slate-600" />
                                                <div
                                                    className={`absolute top-0 h-full ${up ? "bg-emerald-500/80" : "bg-rose-500/80"}`}
                                                    style={
                                                        up
                                                            ? { left: "50%", width: `${wPct}%` }
                                                            : { left: `${50 - wPct}%`, width: `${wPct}%` }
                                                    }
                                                />
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="rounded border border-slate-800 bg-[#0b101b] p-2 shrink-0">
                            <div className="flex items-center justify-between mb-1">
                                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                                    Relative Performance (start = 100)
                                </span>
                                {sectorFilter !== "ALL" && (
                                    <button
                                        type="button"
                                        onClick={() => setSectorFilter("ALL")}
                                        className="text-[10px] text-sky-400 underline underline-offset-2"
                                    >
                                        Clear {sectorFilter}
                                    </button>
                                )}
                            </div>
                            {filteredSeries.length === 0 ? (
                                <div className="py-8 text-center text-[11px] text-slate-500">
                                    No curves match the current filter.
                                </div>
                            ) : (
                                <svg
                                    viewBox={`0 0 ${chart.W} ${chart.H}`}
                                    className="w-full h-auto"
                                    role="img"
                                    aria-label="Relative performance curves indexed to 100 at window start"
                                >
                                    <line
                                        x1={0}
                                        x2={chart.plotW}
                                        y1={chart.benchY}
                                        y2={chart.benchY}
                                        stroke="#475569"
                                        strokeWidth="1"
                                        strokeDasharray="4 3"
                                    />
                                    <text
                                        x={2}
                                        y={chart.benchY - 3}
                                        fill="#64748b"
                                        fontSize="9"
                                        fontFamily="monospace"
                                    >
                                        100
                                    </text>
                                    {filteredSeries.map((s) => {
                                        const up = s.pct >= 0;
                                        const color = up ? "#22c55e" : "#ef4444";
                                        const pts = s.points
                                            .map((v, i) => {
                                                const x =
                                                    (i / Math.max(1, s.points.length - 1)) *
                                                    chart.plotW;
                                                return `${x.toFixed(1)},${chart.y(v).toFixed(1)}`;
                                            })
                                            .join(" ");
                                        const lastY = chart.y(s.points[s.points.length - 1]);
                                        return (
                                            <g key={s.symbol}>
                                                <polyline
                                                    points={pts}
                                                    fill="none"
                                                    stroke={color}
                                                    strokeWidth="1.2"
                                                    opacity="0.65"
                                                />
                                                <circle
                                                    cx={chart.plotW}
                                                    cy={lastY}
                                                    r="2.2"
                                                    fill={color}
                                                />
                                                <text
                                                    x={chart.labelX}
                                                    y={lastY + 3}
                                                    fill={color}
                                                    fontSize="8"
                                                    fontFamily="monospace"
                                                >
                                                    {s.displaySymbol.replace("/USDT", "")}{" "}
                                                    {up ? "+" : ""}
                                                    {s.pct.toFixed(1)}%
                                                </text>
                                            </g>
                                        );
                                    })}
                                </svg>
                            )}
                        </div>
                    </div>

                    {/* Right: bullish cards top, bearish bottom */}
                    <div className="flex flex-col gap-2 min-h-0 lg:overflow-y-auto pr-0.5">
                        {filteredCoins.length === 0 ? (
                            <div className="rounded border border-dashed border-slate-800 px-4 py-10 text-center text-xs text-slate-500 space-y-2">
                                <div>No coins match the current search/filter.</div>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setQuery("");
                                        setSectorFilter("ALL");
                                    }}
                                    className="text-sky-400 underline underline-offset-2"
                                >
                                    Clear search &amp; sector filter
                                </button>
                            </div>
                        ) : (
                            <>
                                <div>
                                    <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400 mb-1">
                                        Bullish / Gaining ({bullishCoins.length})
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                        {bullishCoins.map((c) => (
                                            <CoinCard key={c.symbol} coin={c} onSelect={onSelect} />
                                        ))}
                                    </div>
                                </div>
                                <div>
                                    <div className="text-[10px] font-semibold uppercase tracking-wider text-rose-400 mb-1">
                                        Bearish / Losing ({bearishCoins.length})
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                        {bearishCoins.map((c) => (
                                            <CoinCard key={c.symbol} coin={c} onSelect={onSelect} />
                                        ))}
                                    </div>
                                </div>
                            </>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
