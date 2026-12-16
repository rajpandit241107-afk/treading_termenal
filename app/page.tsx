"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
    Activity,
    ArrowDownRight,
    ArrowLeft,
    ArrowRight,
    ArrowUpRight,
    BarChart2,
    Brush,
    Calendar,
    CandlestickChart,
    ChevronDown,
    Clock,
    Droplets,
    Eye,
    EyeOff,
    GitFork,
    Layers,
    MessageSquare,
    Minus,
    MousePointer,
    Pencil,
    RefreshCw,
    Ruler,
    Search,
    SlidersHorizontal,
    Sparkles,
    Square,
    Tag,
    Target,
    Trash2,
    TrendingUp,
    Type,
    Undo2,
    X,
} from "lucide-react";
import type { Logical } from "lightweight-charts";
import CryptoChart from "./components/CryptoChart";
import ScreenerView, {
    ScreenerCoin,
    ScreenerSector,
    ScreenerSeries,
} from "./components/ScreenerView";
import { ChartDrawing, ChartToolId } from "./lib/drawingPrimitive";
import {
    AiPredictionResult,
    ChartMetrics,
    DEFAULT_INDICATORS,
    DEFAULT_INDICATOR_PERIODS,
    IndicatorPeriods,
    IndicatorToggles,
    PredictionSummary,
    PriceLineItem,
    calculatePredictionLevels,
    formatPrice,
} from "./lib/indicators";
import {
    CANDIDATE_INSTRUMENTS,
    InstrumentDef,
    MarketFeedStatus,
    Timeframe,
    getCurrencySymbol,
} from "./lib/markets";

type IndicatorPeriodKey = "rsi" | "atr" | "stoch" | "adx" | "cci" | "williams" | "bb";

interface IndicatorCatalogItem {
    id: string;
    label: string;
    category: string;
    color: string;
    keywords: string;
    toggleKey?: keyof IndicatorToggles;
    /** SMC/liquidity items map to existing toolbar toggles. */
    special?: "ob" | "smc" | "liq";
    periodKeys?: readonly IndicatorPeriodKey[];
}

const TIMEFRAME_GROUPS: readonly { label: string; items: readonly Timeframe[] }[] = [
    { label: "Seconds", items: ["1s", "5s", "15s", "30s"] },
    { label: "Minutes", items: ["1m", "3m", "5m", "15m", "30m", "45m"] },
    { label: "Hours", items: ["1h", "2h", "3h", "4h", "6h", "8h", "12h"] },
    { label: "Days / Weeks", items: ["1d", "3d", "1w", "2w"] },
    { label: "Months / Year", items: ["1M", "3M", "6M", "1Y"] },
];

const INDICATOR_CATEGORIES: readonly string[] = [
    "Trend / Moving Averages",
    "Momentum / Oscillators",
    "Volatility",
    "Volume / Liquidity",
    "SMC / Price Action",
];

const INDICATOR_CATALOG: readonly IndicatorCatalogItem[] = [
    { id: "ema20", label: "EMA 20", category: "Trend / Moving Averages", color: "#38bdf8", keywords: "ema exponential moving average trend", toggleKey: "ema20" },
    { id: "ema50", label: "EMA 50", category: "Trend / Moving Averages", color: "#f59e0b", keywords: "ema exponential moving average trend", toggleKey: "ema50" },
    { id: "ema200", label: "EMA 200", category: "Trend / Moving Averages", color: "#a855f7", keywords: "ema exponential moving average trend long term", toggleKey: "ema200" },
    { id: "sma20", label: "SMA 20", category: "Trend / Moving Averages", color: "#ec4899", keywords: "sma simple moving average trend", toggleKey: "sma20" },
    { id: "wma20", label: "WMA 20", category: "Trend / Moving Averages", color: "#fb7185", keywords: "wma weighted moving average trend", toggleKey: "wma20" },
    { id: "vwap", label: "VWAP", category: "Trend / Moving Averages", color: "#14b8a6", keywords: "vwap volume weighted average price trend intraday", toggleKey: "vwap" },
    { id: "rsi", label: "RSI", category: "Momentum / Oscillators", color: "#c084fc", keywords: "rsi relative strength index momentum oscillator overbought oversold", toggleKey: "rsi14", periodKeys: ["rsi"] },
    { id: "macd", label: "MACD (12,26,9)", category: "Momentum / Oscillators", color: "#38bdf8", keywords: "macd moving average convergence divergence momentum trend", toggleKey: "macd" },
    { id: "stoch", label: "Stochastic", category: "Momentum / Oscillators", color: "#38bdf8", keywords: "stochastic stoch %k %d momentum oscillator", toggleKey: "stochastic14", periodKeys: ["stoch"] },
    { id: "adx", label: "ADX", category: "Momentum / Oscillators", color: "#f472b6", keywords: "adx average directional index trend strength", toggleKey: "adx14", periodKeys: ["adx"] },
    { id: "cci", label: "CCI", category: "Momentum / Oscillators", color: "#34d399", keywords: "cci commodity channel index momentum oscillator", toggleKey: "cci20", periodKeys: ["cci"] },
    { id: "williams", label: "Williams %R", category: "Momentum / Oscillators", color: "#facc15", keywords: "williams %r willr momentum oscillator", toggleKey: "williams14", periodKeys: ["williams"] },
    { id: "bb", label: "Bollinger Bands", category: "Volatility", color: "#818cf8", keywords: "bollinger bands bb volatility stddev", toggleKey: "bollingerBands", periodKeys: ["bb"] },
    { id: "atr", label: "ATR", category: "Volatility", color: "#fb923c", keywords: "atr average true range volatility", toggleKey: "atr14", periodKeys: ["atr"] },
    { id: "obv", label: "OBV", category: "Volume / Liquidity", color: "#38bdf8", keywords: "obv on balance volume volume flow liquidity", toggleKey: "obv" },
    { id: "liq", label: "Liquidity Zones", category: "Volume / Liquidity", color: "#fbbf24", keywords: "liquidity zones bsl ssl swing highs lows volume", special: "liq" },
    { id: "ob", label: "Order Blocks", category: "SMC / Price Action", color: "#22c55e", keywords: "order block ob smart money smc bullish bearish zones", special: "ob" },
    { id: "fvg", label: "FVG (Fair Value Gaps)", category: "SMC / Price Action", color: "#14b8a6", keywords: "fvg fair value gap imbalance smc smart money", special: "smc" },
    { id: "pivots", label: "Pivot Points", category: "SMC / Price Action", color: "#94a3b8", keywords: "pivot points pp r1 r2 s1 s2 daily levels support resistance", toggleKey: "pivots" },
];

type OpenMenu = "symbol" | "timeframe" | "indicators" | "tools" | null;

type ToolCategory =
    | "Pointers & Measurement"
    | "Lines & Channels"
    | "Fibonacci & Harmonics"
    | "Shapes & Annotations";

const TOOL_CATEGORIES: readonly ToolCategory[] = [
    "Pointers & Measurement",
    "Lines & Channels",
    "Fibonacci & Harmonics",
    "Shapes & Annotations",
];

interface ToolOption {
    id: ChartToolId;
    label: string;
    hint: string;
    category: ToolCategory;
    clicks: 1 | 2 | 3 | 4 | 0;
}

const TOOL_OPTIONS: readonly ToolOption[] = [
    // Pointers & Measurement
    {
        id: "cursor",
        label: "Cursor / Crosshair",
        hint: "Inspect OHLCV and pan/zoom chart",
        category: "Pointers & Measurement",
        clicks: 0,
    },
    {
        id: "measure",
        label: "Price & % Ruler (Measure)",
        hint: "Click 2 points to measure price delta, % & bars",
        category: "Pointers & Measurement",
        clicks: 2,
    },
    {
        id: "dateRange",
        label: "Date / Bar Range Measure",
        hint: "Click 2 bars to measure bar count & duration",
        category: "Pointers & Measurement",
        clicks: 2,
    },
    {
        id: "longPosition",
        label: "Long Position (Risk/Reward)",
        hint: "Click entry price for ATR-sized TP/SL R:R box",
        category: "Pointers & Measurement",
        clicks: 1,
    },
    {
        id: "shortPosition",
        label: "Short Position (Risk/Reward)",
        hint: "Click entry price for ATR-sized TP/SL R:R box",
        category: "Pointers & Measurement",
        clicks: 1,
    },

    // Lines & Channels
    {
        id: "trendline",
        label: "Trendline",
        hint: "Click 2 points to draw a diagonal trendline",
        category: "Lines & Channels",
        clicks: 2,
    },
    {
        id: "extendedRay",
        label: "Extended Trendline / Ray",
        hint: "Click 2 points to extend trendline to edge",
        category: "Lines & Channels",
        clicks: 2,
    },
    {
        id: "horizontalLine",
        label: "Horizontal Line",
        hint: "Click a price level for a full-width line",
        category: "Lines & Channels",
        clicks: 1,
    },
    {
        id: "horizontalRay",
        label: "Horizontal Ray",
        hint: "Click a point to project a ray rightwards",
        category: "Lines & Channels",
        clicks: 1,
    },
    {
        id: "verticalLine",
        label: "Vertical Line",
        hint: "Click a bar to mark a vertical time line",
        category: "Lines & Channels",
        clicks: 1,
    },
    {
        id: "parallelChannel",
        label: "Parallel Channel",
        hint: "Click 2 trend points, then click channel width",
        category: "Lines & Channels",
        clicks: 3,
    },
    {
        id: "disjointChannel",
        label: "Disjoint Channel",
        hint: "Click 2 points for line 1, then 2 points for line 2",
        category: "Lines & Channels",
        clicks: 4,
    },
    {
        id: "regressionTrend",
        label: "Regression Trend",
        hint: "Click 2 bars for OLS regression ±2σ channel",
        category: "Lines & Channels",
        clicks: 2,
    },

    // Fibonacci & Harmonics
    {
        id: "fibRetracement",
        label: "Fib Retracement",
        hint: "Click swing high & low for 0%–100% Fib levels",
        category: "Fibonacci & Harmonics",
        clicks: 2,
    },
    {
        id: "fibExtension",
        label: "Fib Extension",
        hint: "Click swing A, swing B, and retracement C",
        category: "Fibonacci & Harmonics",
        clicks: 3,
    },
    {
        id: "fibChannel",
        label: "Fib Channel",
        hint: "Click 2 base points, then click Fib offset height",
        category: "Fibonacci & Harmonics",
        clicks: 3,
    },
    {
        id: "fibTimeZone",
        label: "Fib Time Zone",
        hint: "Click 2 bars to project Fib sequence intervals",
        category: "Fibonacci & Harmonics",
        clicks: 2,
    },
    {
        id: "pitchfork",
        label: "Pitchfork",
        hint: "Click pivot origin, then swing high & swing low",
        category: "Fibonacci & Harmonics",
        clicks: 3,
    },

    // Shapes & Annotations
    {
        id: "rectangle",
        label: "Rectangle / Zone Box",
        hint: "Click 2 corners to draw a supply/demand box",
        category: "Shapes & Annotations",
        clicks: 2,
    },
    {
        id: "brush",
        label: "Brush / Freehand",
        hint: "Click and drag on the chart to sketch freehand",
        category: "Shapes & Annotations",
        clicks: 0,
    },
    {
        id: "arrow",
        label: "Arrow Marker",
        hint: "Click tail and tip to draw a directional arrow",
        category: "Shapes & Annotations",
        clicks: 2,
    },
    {
        id: "callout",
        label: "Callout Note",
        hint: "Click chart to place a labeled callout box",
        category: "Shapes & Annotations",
        clicks: 1,
    },
    {
        id: "priceLabel",
        label: "Price Label",
        hint: "Click chart to pin an exact price badge",
        category: "Shapes & Annotations",
        clicks: 1,
    },
    {
        id: "textNote",
        label: "Text Note",
        hint: "Click chart to place custom note text",
        category: "Shapes & Annotations",
        clicks: 1,
    },
];

function renderToolIcon(id: ChartToolId) {
    switch (id) {
        case "cursor":
            return <MousePointer className="w-3.5 h-3.5 text-slate-300" />;
        case "measure":
            return <Ruler className="w-3.5 h-3.5 text-emerald-400" />;
        case "dateRange":
            return <Calendar className="w-3.5 h-3.5 text-sky-400" />;
        case "longPosition":
            return <ArrowUpRight className="w-3.5 h-3.5 text-emerald-400" />;
        case "shortPosition":
            return <ArrowDownRight className="w-3.5 h-3.5 text-rose-400" />;
        case "trendline":
        case "extendedRay":
            return <TrendingUp className="w-3.5 h-3.5 text-sky-400" />;
        case "horizontalLine":
        case "horizontalRay":
            return <Minus className="w-3.5 h-3.5 text-cyan-400" />;
        case "verticalLine":
            return <Minus className="w-3.5 h-3.5 text-violet-400 rotate-90" />;
        case "parallelChannel":
        case "disjointChannel":
            return <Layers className="w-3.5 h-3.5 text-sky-400" />;
        case "regressionTrend":
            return <Activity className="w-3.5 h-3.5 text-teal-400" />;
        case "fibRetracement":
        case "fibExtension":
        case "fibChannel":
            return <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400" />;
        case "fibTimeZone":
            return <Clock className="w-3.5 h-3.5 text-amber-400" />;
        case "pitchfork":
            return <GitFork className="w-3.5 h-3.5 text-sky-300" />;
        case "rectangle":
            return <Square className="w-3.5 h-3.5 text-sky-400" />;
        case "brush":
            return <Brush className="w-3.5 h-3.5 text-amber-400" />;
        case "arrow":
            return <ArrowRight className="w-3.5 h-3.5 text-amber-400" />;
        case "callout":
            return <MessageSquare className="w-3.5 h-3.5 text-amber-300" />;
        case "priceLabel":
            return <Tag className="w-3.5 h-3.5 text-sky-300" />;
        case "textNote":
            return <Type className="w-3.5 h-3.5 text-slate-200" />;
    }
}

function statusBadgeClasses(status: MarketFeedStatus): string {
    switch (status) {
        case "LIVE":
            return "border-emerald-500/30 bg-emerald-500/10 text-emerald-400";
        case "ERROR":
            return "border-rose-500/30 bg-rose-500/10 text-rose-400";
        default:
            return "border-amber-500/30 bg-amber-500/10 text-amber-400";
    }
}

const SYMBOL_LIST_PAGE_SIZE = 60;

export default function HomePage() {
    const [instruments, setInstruments] = useState<InstrumentDef[]>([
        ...CANDIDATE_INSTRUMENTS,
    ]);
    const [catalogLoading, setCatalogLoading] = useState(true);
    const [catalogStale, setCatalogStale] = useState(false);
    const [catalogRetrySeq, setCatalogRetrySeq] = useState(0);
    const [quoteFilter, setQuoteFilter] = useState<string>("ALL");
    const [visibleSymbols, setVisibleSymbols] = useState<{ key: string; count: number }>({
        key: "",
        count: SYMBOL_LIST_PAGE_SIZE,
    });
    const [excludedSymbols, setExcludedSymbols] = useState<string[]>([]);

    const [activeSymbol, setActiveSymbol] = useState<string>("BTCUSDT");
    const [timeframe, setTimeframe] = useState<Timeframe>("15m");
    const [livePrice, setLivePrice] = useState<number | null>(null);
    const [metrics, setMetrics] = useState<ChartMetrics | null>(null);
    const [marketStatus, setMarketStatus] =
        useState<MarketFeedStatus>("CONNECTING");

    const [indicators, setIndicators] =
        useState<IndicatorToggles>(DEFAULT_INDICATORS);
    const [indicatorPeriods, setIndicatorPeriods] =
        useState<IndicatorPeriods>(DEFAULT_INDICATOR_PERIODS);
    const [indicatorQuery, setIndicatorQuery] = useState("");
    const [showVolume, setShowVolume] = useState<boolean>(true);
    const [showLiquidity, setShowLiquidity] = useState<boolean>(false);
    const [showSmc, setShowSmc] = useState<boolean>(false);
    const [showOrderBlocks, setShowOrderBlocks] = useState<boolean>(false);
    const [prediction, setPrediction] = useState<{
        summary: PredictionSummary;
        lines: PriceLineItem[];
    } | null>(null);
    // AI split view + last AI Predict result. Lives here (not in CryptoChart)
    // so chart state survives view switches untouched.
    const [aiOpen, setAiOpen] = useState(false);
    const [aiResult, setAiResult] = useState<AiPredictionResult | null>(null);
    const [aiLoading, setAiLoading] = useState(false);
    const [aiError, setAiError] = useState<string | null>(null);

    const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
    const [symbolQuery, setSymbolQuery] = useState("");
    const [activeTool, setActiveTool] = useState<ChartToolId>("cursor");
    const [drawings, setDrawings] = useState<ChartDrawing[]>([]);
    const [hideDrawings, setHideDrawings] = useState(false);
    const [toolPendingSteps, setToolPendingSteps] = useState(0);
    const [calloutText, setCalloutText] = useState("");

    const [viewMode, setViewMode] = useState<"single" | "grid">("single");
    const [scannerData, setScannerData] = useState<{
        seq: number;
        loading: boolean;
        error: string | null;
        timeframe: Timeframe | null;
        coins: ScreenerCoin[];
        sectors: ScreenerSector[];
        series: ScreenerSeries[];
        breadth: { bullish: number; bearish: number; total: number };
        scannedCount: number;
        validCount: number;
    }>({
        seq: 0,
        loading: false,
        error: null,
        timeframe: null,
        coins: [],
        sectors: [],
        series: [],
        breadth: { bullish: 0, bearish: 0, total: 0 },
        scannedCount: 0,
        validCount: 0,
    });
    const menuContainerRef = useRef<HTMLDivElement | null>(null);

    // Load the full live Binance catalog; on error/429 the API returns a stale
    // cached list (or hardcoded majors) — keep showing that instead of breaking.
    useEffect(() => {
        let cancelled = false;
        async function loadCatalog() {
            setCatalogLoading(true);
            try {
                const res = await fetch("/api/market?action=catalog", {
                    cache: "no-store",
                });
                const data = (await res.json().catch(() => ({}))) as {
                    instruments?: InstrumentDef[];
                    stale?: boolean;
                };
                if (cancelled) return;
                if (
                    !res.ok ||
                    !Array.isArray(data.instruments) ||
                    data.instruments.length === 0
                ) {
                    setCatalogStale(true);
                    return;
                }
                setInstruments(data.instruments);
                setCatalogStale(Boolean(data.stale));
                setActiveSymbol((prev) =>
                    data.instruments!.some((item) => item.symbol === prev)
                        ? prev
                        : data.instruments![0].symbol
                );
            } catch {
                if (!cancelled) setCatalogStale(true);
            } finally {
                if (!cancelled) setCatalogLoading(false);
            }
        }

        void loadCatalog();
        return () => {
            cancelled = true;
        };
    }, [catalogRetrySeq]);

    // Render incrementally so a ~1,000-pair catalog never stalls the dropdown.
    // The visible count resets whenever the search/filter/menu key changes.
    const symbolListKey = `${symbolQuery}|${quoteFilter}|${openMenu === "symbol"}`;
    const visibleSymbolCount =
        visibleSymbols.key === symbolListKey
            ? visibleSymbols.count
            : SYMBOL_LIST_PAGE_SIZE;

    // Close open popovers on outside click or Escape
    useEffect(() => {
        const handlePointerDown = (e: MouseEvent) => {
            if (
                menuContainerRef.current &&
                !menuContainerRef.current.contains(e.target as Node)
            ) {
                setOpenMenu(null);
            }
        };
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                setOpenMenu(null);
                setActiveTool("cursor");
            }
        };

        document.addEventListener("mousedown", handlePointerDown);
        document.addEventListener("keydown", handleKeyDown);
        return () => {
            document.removeEventListener("mousedown", handlePointerDown);
            document.removeEventListener("keydown", handleKeyDown);
        };
    }, []);

    const availableInstruments = useMemo(() => {
        if (excludedSymbols.length === 0) return instruments;
        return instruments.filter((i) => !excludedSymbols.includes(i.symbol));
    }, [instruments, excludedSymbols]);

    const activeInstrument = useMemo(() => {
        return (
            availableInstruments.find((i) => i.symbol === activeSymbol) ??
            availableInstruments[0] ??
            CANDIDATE_INSTRUMENTS[0]
        );
    }, [availableInstruments, activeSymbol]);

    const availableQuotes = useMemo(() => {
        const seen = new Set<string>();
        for (const inst of availableInstruments) {
            if (inst.quoteAsset) seen.add(inst.quoteAsset);
        }
        return [...seen];
    }, [availableInstruments]);

    const filteredInstruments = useMemo(() => {
        const q = symbolQuery.trim().toLowerCase().replace("/", "");
        return availableInstruments.filter((inst) => {
            if (quoteFilter !== "ALL" && inst.quoteAsset !== quoteFilter) return false;
            if (!q) return true;
            const haystack =
                `${inst.symbol} ${inst.displaySymbol} ${inst.name}`.toLowerCase();
            return haystack.includes(q) || haystack.replaceAll("/", "").includes(q);
        });
    }, [availableInstruments, symbolQuery, quoteFilter]);

    const visibleInstruments = useMemo(
        () => filteredInstruments.slice(0, visibleSymbolCount),
        [filteredInstruments, visibleSymbolCount]
    );
    const hasMoreSymbols = visibleSymbolCount < filteredInstruments.length;

    const handleInstrumentUnavailable = useCallback((failedSymbol: string) => {
        setExcludedSymbols((prev) =>
            prev.includes(failedSymbol) ? prev : [...prev, failedSymbol]
        );
    }, []);

    const runMomentumScan = useCallback(async (tf: Timeframe) => {
        setScannerData((prev) => ({
            ...prev,
            loading: true,
            error: null,
        }));
        try {
            const res = await fetch(
                `/api/market?action=scanner&timeframe=${encodeURIComponent(tf)}`,
                { cache: "no-store" }
            );
            const data = (await res.json()) as {
                coins?: ScreenerCoin[];
                sectors?: ScreenerSector[];
                series?: ScreenerSeries[];
                breadth?: { bullish: number; bearish: number; total: number };
                scannedCount?: number;
                validCount?: number;
                error?: string;
            };
            if (!res.ok) {
                throw new Error(data.error || `Scanner HTTP ${res.status}`);
            }
            setScannerData((prev) => ({
                seq: prev.seq + 1,
                loading: false,
                error: null,
                timeframe: tf,
                coins: Array.isArray(data.coins) ? data.coins : [],
                sectors: Array.isArray(data.sectors) ? data.sectors : [],
                series: Array.isArray(data.series) ? data.series : [],
                breadth: data.breadth ?? { bullish: 0, bearish: 0, total: 0 },
                scannedCount: data.scannedCount ?? 0,
                validCount: data.validCount ?? 0,
            }));
        } catch (err) {
            const msg =
                err instanceof Error
                    ? err.message
                    : "Failed to scan live market momentum";
            setScannerData((prev) => ({
                ...prev,
                loading: false,
                error: msg,
            }));
        }
    }, []);

    const handleToggleSwitchSymbolView = useCallback(() => {
        setOpenMenu(null);
        setViewMode((prev) => {
            const next = prev === "single" ? "grid" : "single";
            if (next === "grid") {
                void runMomentumScan(timeframe);
            }
            return next;
        });
    }, [runMomentumScan, timeframe]);

    const handleSelectFromGrid = useCallback(
        (nextSymbol: string) => {
            setViewMode("single");
            if (nextSymbol !== activeSymbol) {
                setActiveSymbol(nextSymbol);
                setLivePrice(null);
                setMetrics(null);
                setPrediction(null);
                setAiResult(null);
                setAiError(null);
                setToolPendingSteps(0);
            }
        },
        [activeSymbol]
    );

    const handleSymbolChange = useCallback(
        (nextSymbol: string) => {
            setOpenMenu(null);
            setSymbolQuery("");
            if (nextSymbol === activeSymbol) return;
            setActiveSymbol(nextSymbol);
            setLivePrice(null);
            setMetrics(null);
            setPrediction(null);
            setAiResult(null);
            setAiError(null);
            setToolPendingSteps(0);
        },
        [activeSymbol]
    );

    const handleTimeframeChange = useCallback(
        (nextTf: Timeframe) => {
            setOpenMenu(null);
            if (nextTf === timeframe) return;
            setTimeframe(nextTf);
            setPrediction(null);
            setAiResult(null);
            setAiError(null);
            setToolPendingSteps(0);
            if (viewMode === "grid") {
                void runMomentumScan(nextTf);
            }
        },
        [timeframe, viewMode, runMomentumScan]
    );

    const handleAddDrawing = useCallback((drawing: ChartDrawing) => {
        setDrawings((prev) => [...prev, drawing]);
    }, []);

    const handleUndoDrawing = useCallback(() => {
        setDrawings((prev) => prev.slice(0, -1));
    }, []);

    const handleClearDrawings = useCallback(() => {
        setDrawings([]);
        setToolPendingSteps(0);
        setOpenMenu(null);
    }, []);

    const handleSelectTool = useCallback((toolId: ChartToolId) => {
        setActiveTool(toolId);
        setToolPendingSteps(0);
        setOpenMenu(null);
    }, []);

    const toggleIndicator = useCallback((key: keyof IndicatorToggles) => {
        setIndicators((prev) => ({
            ...prev,
            [key]: !prev[key],
        }));
    }, []);

    const handleGeneratePrediction = useCallback(() => {
        if (!metrics || !Number.isFinite(metrics.price) || metrics.price <= 0) {
            return;
        }
        const result = calculatePredictionLevels(metrics, timeframe);
        setPrediction(result);
        setOpenMenu(null);
    }, [metrics, timeframe]);

    const handleAiPredict = useCallback(async () => {
        setAiLoading(true);
        setAiError(null);
        try {
            const res = await fetch(
                `/api/market?action=ai&symbol=${encodeURIComponent(activeSymbol)}&timeframe=${encodeURIComponent(timeframe)}`,
                { cache: "no-store" }
            );
            const data = (await res.json().catch(() => ({}))) as AiPredictionResult & { error?: string };
            if (!res.ok || !data || typeof data.score !== "number") {
                throw new Error(data?.error || `AI analysis HTTP ${res.status}`);
            }
            setAiResult(data);
        } catch (err) {
            setAiError(err instanceof Error ? err.message : "AI analysis failed");
        } finally {
            setAiLoading(false);
        }
    }, [activeSymbol, timeframe]);

    const liquidityLines = useMemo<PriceLineItem[]>(() => {
        if (!showLiquidity || !metrics) return [];
        return metrics.liquidityLines;
    }, [showLiquidity, metrics]);

    const smcLines = useMemo<PriceLineItem[]>(() => {
        if (!showSmc || !metrics) return [];
        return metrics.smc.smcLines;
    }, [showSmc, metrics]);

    // Shaded Order Block zones rendered via the existing rectangle primitive.
    const orderBlockDrawings = useMemo<ChartDrawing[]>(() => {
        if (!showOrderBlocks || !metrics) return [];
        return metrics.smc.orderBlocks
            .filter((z) => !z.mitigated)
            .map((z) => ({
                id: `ob-${z.kind}-${z.index}`,
                type: "rectangle" as const,
                p1: { time: null, logical: z.index as Logical, price: z.top },
                p2: { time: null, logical: z.index as Logical, price: z.bottom },
                color: z.kind === "bullish" ? "#22c55e" : "#ef4444",
                label: z.kind === "bullish" ? "Bullish OB" : "Bearish OB",
                extendRight: true,
            }));
    }, [showOrderBlocks, metrics]);

    const pivotLines = useMemo<PriceLineItem[]>(() => {
        if (!indicators.pivots || !metrics) return [];
        return metrics.pivots.map((p) => ({
            id: `pivot-${p.label}`,
            label: p.label,
            price: p.price,
            color:
                p.label === "PP"
                    ? "#94a3b8"
                    : p.label.startsWith("R")
                      ? "#f87171"
                      : "#34d399",
            lineStyle: "dotted" as const,
            lineWidth: 1 as const,
            kind: p.label.startsWith("R")
                ? ("resistance" as const)
                : p.label.startsWith("S")
                  ? ("support" as const)
                  : ("custom" as const),
        }));
    }, [indicators.pivots, metrics]);

    // AI Trade Decision card: verdict from the AI result, reasons from the
    // live multi-factor setup (EMA, RSI, MACD, volume, sweep, OB, FVG).
    const aiDecision = useMemo(() => {
        const verdict = !aiResult
            ? "DO NOT BUY / AVOID"
            : aiResult.guidance === "BUY"
              ? "BUY"
              : aiResult.guidance === "SELL"
                ? "SELL / SHORT"
                : "DO NOT BUY / AVOID";
        if (!aiResult || !metrics) {
            return {
                verdict,
                reasons: [
                    "Run AI Predict to evaluate the 1Y multi-factor setup match.",
                    metrics
                        ? "Live SMC/indicator data loaded — prediction pending."
                        : "Waiting for live chart data…",
                    "Avoid entering on a single indicator without confluence.",
                ],
            };
        }
        const isLong = aiResult.direction === "long";
        const dirLabel = isLong ? "long" : "short";
        const m = metrics;
        const smc = m.smc;
        const supporting: string[] = [];
        const against: string[] = [];

        if (m.ema20 !== null && m.ema50 !== null) {
            const priceOk = isLong ? m.price >= m.ema20 : m.price <= m.ema20;
            const alignOk = isLong ? m.ema20 >= m.ema50 : m.ema20 <= m.ema50;
            if (priceOk && alignOk) supporting.push(`EMA alignment bullish/bearish — price & EMA20/50 aligned for ${dirLabel}`);
            else against.push(alignOk ? `Price on wrong side of EMA20 for ${dirLabel}` : `EMA20/50 not aligned for ${dirLabel} (${m.ema20 >= m.ema50 ? "EMA20 ≥ EMA50" : "EMA20 < EMA50"})`);
        }
        if (m.rsi14 !== null) {
            const r = Math.round(m.rsi14);
            if (isLong && m.rsi14 > 70) against.push(`RSI ${r} overbought — chasing risk`);
            else if (!isLong && m.rsi14 < 30) against.push(`RSI ${r} oversold — chasing risk`);
            else if (isLong && m.rsi14 >= 50) supporting.push(`RSI ${r} — healthy bullish momentum`);
            else if (!isLong && m.rsi14 <= 50) supporting.push(`RSI ${r} — healthy bearish momentum`);
            else against.push(`RSI ${r} — momentum not confirming ${dirLabel}`);
        }
        if (m.macdHist !== null) {
            const conflict = isLong ? m.macdHist < 0 : m.macdHist > 0;
            (conflict ? against : supporting).push(
                `MACD histogram ${m.macdHist >= 0 ? "positive" : "negative"}${conflict ? ` — conflicts with ${dirLabel}` : ` — confirms ${dirLabel}`}`
            );
        }
        if (m.volumeRatio !== null) {
            if (m.volumeRatio < 0.8) against.push(`Weak volume ratio ${m.volumeRatio.toFixed(2)}× — no participation`);
            else if (m.volumeRatio >= 1.2) supporting.push(`Strong volume ratio ${m.volumeRatio.toFixed(2)}×`);
        }
        const wantedSweep = isLong ? "bullish_sweep" : "bearish_sweep";
        if (smc.sweep === wantedSweep) supporting.push(`${isLong ? "SSL" : "BSL"} liquidity sweep into the setup`);
        else if (smc.sweep !== "none") against.push(`Opposite liquidity sweep — inducement against ${dirLabel}`);
        else against.push("No liquidity sweep — no reversal inducement");
        const obLabel = isLong ? "Bullish OB" : "Bearish OB";
        const fvgLabel = isLong ? "Bullish FVG" : "Bearish FVG";
        if (smc.confluence.includes(obLabel)) supporting.push(`Nearby ${obLabel} with mitigation pending`);
        else against.push(`No nearby ${obLabel} on the ${dirLabel} side`);
        if (smc.confluence.includes(fvgLabel)) supporting.push(`Nearby ${fvgLabel} imbalance`);
        else against.push(`No nearby ${fvgLabel}`);

        const ordered = verdict === "DO NOT BUY / AVOID" ? [...against, ...supporting] : [...supporting, ...against];
        const reasons = [...new Set(ordered)].slice(0, 3);
        if (aiResult.noTradeReason && verdict === "DO NOT BUY / AVOID") reasons.push(aiResult.noTradeReason);
        reasons.push(`1Y history: ${aiResult.winRate}% favorable across ${aiResult.similar} similar setups · score ${aiResult.score}/100`);
        return { verdict, reasons: reasons.slice(0, 5) };
    }, [aiResult, metrics]);

    const aiBoxDrawing = useMemo<ChartDrawing | null>(() => {
        if (!aiResult || !metrics || metrics.candleCount < 4) return null;
        const entryLogical = Math.max(0, metrics.candleCount - 4);
        return {
            id: "ai-projection",
            type: aiResult.direction === "long" ? "longPosition" : "shortPosition",
            entry: { time: null, logical: entryLogical as Logical, price: aiResult.entry },
            targetPrice: aiResult.tp,
            stopPrice: aiResult.sl,
            endLogical: (entryLogical + 22) as Logical,
        };
    }, [aiResult, metrics]);

    const allPriceLines = useMemo<PriceLineItem[]>(() => {
        return [
            ...liquidityLines,
            ...smcLines,
            ...pivotLines,
            ...(prediction?.lines ?? []),
        ];
    }, [liquidityLines, smcLines, pivotLines, prediction]);

    const isCatalogActive = useCallback(
        (item: IndicatorCatalogItem): boolean => {
            if (item.toggleKey) return indicators[item.toggleKey];
            if (item.special === "ob") return showOrderBlocks;
            if (item.special === "smc") return showSmc;
            if (item.special === "liq") return showLiquidity;
            return false;
        },
        [indicators, showOrderBlocks, showSmc, showLiquidity]
    );

    const toggleCatalogItem = useCallback(
        (item: IndicatorCatalogItem) => {
            if (item.toggleKey) {
                toggleIndicator(item.toggleKey);
            } else if (item.special === "ob") {
                setShowOrderBlocks((v) => !v);
            } else if (item.special === "smc") {
                setShowSmc((v) => !v);
            } else if (item.special === "liq") {
                setShowLiquidity((v) => !v);
            }
        },
        [toggleIndicator]
    );

    const stepPeriod = useCallback(
        (key: IndicatorPeriodKey, delta: number) => {
            setIndicatorPeriods((prev) => {
                if (key === "bb") {
                    return {
                        ...prev,
                        bbPeriod: Math.min(100, Math.max(2, prev.bbPeriod + delta)),
                        bbMult: Number(
                            Math.min(4, Math.max(0.5, prev.bbMult + delta * 0.25)).toFixed(2)
                        ),
                    };
                }
                const field =
                    key === "rsi"
                        ? "rsi"
                        : key === "atr"
                          ? "atr"
                          : key === "stoch"
                            ? "stoch"
                            : key === "adx"
                              ? "adx"
                              : key === "cci"
                                ? "cci"
                                : "williams";
                return {
                    ...prev,
                    [field]: Math.min(200, Math.max(2, prev[field] + delta)),
                };
            });
        },
        []
    );

    const periodLabel = useCallback(
        (key: IndicatorPeriodKey): string => {
            if (key === "bb")
                return `${indicatorPeriods.bbPeriod} · ×${indicatorPeriods.bbMult}`;
            return String(indicatorPeriods[key]);
        },
        [indicatorPeriods]
    );

    const filteredCatalog = useMemo(() => {
        const q = indicatorQuery.trim().toLowerCase();
        return INDICATOR_CATALOG.filter(
            (item) =>
                !q ||
                `${item.label} ${item.keywords} ${item.category}`
                    .toLowerCase()
                    .includes(q)
        );
    }, [indicatorQuery]);

    const activeChips = useMemo(
        () =>
            INDICATOR_CATALOG.filter((item) => isCatalogActive(item)).map((item) => ({
                item,
                label: item.periodKeys
                    ? `${item.label} (${item.periodKeys.map(periodLabel).join(", ")})`
                    : item.label,
            })),
        [isCatalogActive, periodLabel]
    );

    const activeIndicatorCount = useMemo(
        () =>
            Object.values(indicators).filter(Boolean).length +
            (showOrderBlocks ? 1 : 0) +
            (showSmc ? 1 : 0) +
            (showLiquidity ? 1 : 0),
        [indicators, showOrderBlocks, showSmc, showLiquidity]
    );

    const currencySymbol = getCurrencySymbol(activeInstrument.currency);

    return (
        <main className="h-screen w-screen overflow-hidden flex flex-col bg-[#060a12] text-slate-100 select-none">
            {/* Compact Top Trading Terminal Toolbar */}
            <header
                ref={menuContainerRef}
                className="relative z-30 flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#0b101b] border-b border-slate-800"
            >
                {/* Left: Brand + Symbol Dropdown + Live Price + Status */}
                <div className="flex flex-wrap items-center gap-2.5">
                    <div className="flex items-center gap-1.5 text-slate-200 pr-2 border-r border-slate-800">
                        <CandlestickChart className="w-4 h-4 text-emerald-400" />
                        <span className="text-xs font-bold tracking-wider uppercase text-slate-300 hidden sm:inline">
                            Terminal
                        </span>
                    </div>

                    {/* Symbol Dropdown */}
                    <div className="relative">
                        <button
                            type="button"
                            onClick={() =>
                                setOpenMenu((m) =>
                                    m === "symbol" ? null : "symbol"
                                )
                            }
                            className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded text-xs font-semibold border transition-colors ${openMenu === "symbol"
                                    ? "bg-[#11192b] border-slate-600 text-white"
                                    : "bg-[#0d1322] border-slate-800 text-slate-100 hover:border-slate-700"
                                }`}
                        >
                            <span>{activeInstrument.displaySymbol}</span>
                            <span className="text-[10px] font-mono px-1 py-0.2 rounded bg-slate-800 text-slate-400">
                                SPOT
                            </span>
                            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                        </button>

                        {openMenu === "symbol" && (
                            <div className="absolute left-0 mt-1.5 w-80 bg-[#0d1322] border border-slate-700 rounded-md shadow-xl z-50 p-2">
                                <div className="relative mb-2">
                                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                                    <input
                                        type="text"
                                        value={symbolQuery}
                                        onChange={(e) =>
                                            setSymbolQuery(e.target.value)
                                        }
                                        placeholder="Search all Binance pairs (e.g. SOL, PEPE/USDT)…"
                                        autoFocus
                                        className="w-full bg-[#070b13] border border-slate-700 rounded pl-8 pr-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                                    />
                                </div>

                                {availableQuotes.length > 1 && (
                                    <div className="flex flex-wrap gap-1 mb-2">
                                        {["ALL", ...availableQuotes].map((q) => (
                                            <button
                                                key={q}
                                                type="button"
                                                onClick={() => setQuoteFilter(q)}
                                                className={`px-1.5 py-0.5 rounded text-[10px] font-mono border transition-colors ${quoteFilter === q
                                                    ? "bg-sky-500/15 border-sky-500/50 text-sky-300"
                                                    : "bg-slate-800/60 border-slate-700 text-slate-400 hover:border-slate-600"
                                                    }`}
                                            >
                                                {q}
                                            </button>
                                        ))}
                                    </div>
                                )}

                                {catalogLoading && (
                                    <div className="px-2 py-1.5 mb-1 text-[11px] text-slate-400 font-mono">
                                        Loading live Binance pairs…
                                    </div>
                                )}
                                {catalogStale && !catalogLoading && (
                                    <div className="px-2 py-1.5 mb-1 text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded flex items-center justify-between gap-2">
                                        <span>Live catalog unavailable — showing cached pairs.</span>
                                        <button
                                            type="button"
                                            onClick={() => setCatalogRetrySeq((s) => s + 1)}
                                            className="shrink-0 underline underline-offset-2 hover:text-amber-100"
                                        >
                                            Retry
                                        </button>
                                    </div>
                                )}

                                <div className="max-h-80 overflow-y-auto pr-0.5">
                                    {filteredInstruments.length === 0 ? (
                                        <div className="px-2 py-4 text-center text-xs text-slate-500 space-y-2">
                                            <div>
                                                No pairs match &ldquo;{symbolQuery}&rdquo;
                                                {quoteFilter !== "ALL" ? ` with ${quoteFilter} quote` : ""}.
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setSymbolQuery("");
                                                    setQuoteFilter("ALL");
                                                }}
                                                className="text-sky-400 underline underline-offset-2 hover:text-sky-300"
                                            >
                                                Clear search &amp; filters
                                            </button>
                                        </div>
                                    ) : (
                                        <div className="space-y-0.5">
                                            {visibleInstruments.map(
                                                            (inst) => {
                                                                const isSelected =
                                                                    inst.symbol ===
                                                                    activeInstrument.symbol;
                                                                return (
                                                                    <button
                                                                        key={
                                                                            inst.symbol
                                                                        }
                                                                        type="button"
                                                                        onClick={() =>
                                                                            handleSymbolChange(
                                                                                inst.symbol
                                                                            )
                                                                        }
                                                                        className={`w-full flex items-center justify-between px-2 py-1.5 rounded text-xs transition-colors ${isSelected
                                                                                ? "bg-slate-800 text-white"
                                                                                : "text-slate-300 hover:bg-slate-800/50"
                                                                            }`}
                                                                    >
                                                                        <div className="flex flex-col items-start text-left">
                                                                            <span className="font-semibold">
                                                                                {
                                                                                    inst.displaySymbol
                                                                                }
                                                                            </span>
                                                                            <span className="text-[10px] text-slate-500">
                                                                                {
                                                                                    inst.name
                                                                                }
                                                                            </span>
                                                                        </div>
                                                                        <div className="flex items-center gap-1.5">
                                                                            <span className="text-[10px] font-mono text-slate-400">
                                                                                {
                                                                                    inst.currency
                                                                                }
                                                                            </span>
                                                                            {inst.marketStatus && (
                                                                                <span
                                                                                    className={`text-[9px] font-mono px-1.5 py-0.5 rounded border ${statusBadgeClasses(
                                                                                        inst.marketStatus
                                                                                    )}`}
                                                                                >
                                                                                    {inst.marketStatus ===
                                                                                        "LIVE"
                                                                                        ? "LIVE"
                                                                                        : "CLOSED"}
                                                                                </span>
                                                                            )}
                                                                        </div>
                                                                    </button>
                                                                );
                                                            }
                                                        )}
                                        </div>
                                    )}
                                    {hasMoreSymbols && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setVisibleSymbols({
                                                    key: symbolListKey,
                                                    count: visibleSymbolCount + SYMBOL_LIST_PAGE_SIZE,
                                                })
                                            }
                                            className="w-full mt-1.5 px-2 py-1.5 rounded text-[11px] font-mono text-sky-300 bg-sky-500/10 border border-sky-500/30 hover:bg-sky-500/20 transition-colors"
                                        >
                                            Show {SYMBOL_LIST_PAGE_SIZE} more ({filteredInstruments.length - visibleInstruments.length} remaining)
                                        </button>
                                    )}
                                </div>

                                <div className="mt-2 pt-1.5 border-t border-slate-800 flex items-center justify-between px-1 text-[10px] text-slate-500 font-mono">
                                    <span>
                                        {catalogLoading
                                            ? "Loading live pairs…"
                                            : `${filteredInstruments.length} of ${availableInstruments.length} live pairs${catalogStale ? " (cached)" : ""}`}
                                    </span>
                                    <span>Real OHLCV only</span>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Switch Symbol / 6-Chart Momentum Grid Toggle */}
                    <button
                        type="button"
                        onClick={handleToggleSwitchSymbolView}
                        className={`inline-flex items-center justify-center px-2.5 py-1.5 rounded text-xs font-semibold border transition-colors ${
                            viewMode === "grid"
                                ? "bg-sky-500 text-slate-950 border-sky-400 hover:bg-sky-400"
                                : "bg-[#0d1322] border-slate-700 text-slate-200 hover:border-sky-500/60 hover:text-sky-300"
                        }`}
                        aria-label={
                            viewMode === "grid"
                                ? "Back to Single Chart"
                                : "Switch Symbol — scan live markets and open Top 3 Buying vs Top 3 Selling 6-chart grid"
                        }
                        title={
                            viewMode === "grid"
                                ? "Return to single full-screen chart"
                                : "Switch Symbol: scan live markets and open Top 3 Buying vs Top 3 Selling 6-chart grid"
                        }
                    >
                        {viewMode === "grid" ? (
                            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                            <svg
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2.2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                className="w-3.5 h-3.5 text-sky-400"
                                aria-hidden="true"
                            >
                                <path d="M21 12a9 9 0 0 0-15.5-6.3L3 8" />
                                <path d="M3 3v5h5" />
                                <path d="M3 12a9 9 0 0 0 15.5 6.3L21 16" />
                                <path d="M16 16h5v5" />
                            </svg>
                        )}
                    </button>

                    {/* Live Price & Market Status */}
                    <div className="flex items-center gap-2 pl-1">
                        <span className="text-sm font-mono font-semibold text-emerald-400 tabular-nums">
                            {livePrice !== null
                                ? `${currencySymbol}${formatPrice(livePrice)}`
                                : "—"}
                        </span>
                        <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono uppercase border ${statusBadgeClasses(
                                marketStatus
                            )}`}
                        >
                            <Activity className="w-2.5 h-2.5" />
                            {marketStatus}
                        </span>
                    </div>
                </div>

                {/* Right: Timeframe Dropdown + Indicators + Lines + Volume + Liquidity + Prediction */}
                <div className="flex flex-wrap items-center gap-1.5">
                    {/* Timeframe Dropdown */}
                    <div className="relative">
                        <button
                            type="button"
                            onClick={() =>
                                setOpenMenu((m) =>
                                    m === "timeframe" ? null : "timeframe"
                                )
                            }
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-mono font-semibold border transition-colors ${openMenu === "timeframe"
                                    ? "bg-[#11192b] border-slate-600 text-sky-300"
                                    : "bg-[#0d1322] border-slate-800 text-slate-200 hover:border-slate-700"
                                }`}
                        >
                            <span>{timeframe}</span>
                            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                        </button>

                        {openMenu === "timeframe" && (
                            <div className="absolute right-0 mt-1.5 w-64 bg-[#0d1322] border border-slate-700 rounded-md shadow-xl z-50 p-1.5">
                                <div className="px-2 py-1 mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-800">
                                    Timeframe
                                </div>
                                <div className="space-y-2 px-1 py-0.5">
                                    {TIMEFRAME_GROUPS.map((group) => (
                                        <div key={group.label}>
                                            <div className="px-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                                                {group.label}
                                            </div>
                                            <div className="flex flex-wrap gap-1">
                                                {group.items.map((tf) => {
                                                    const active = tf === timeframe;
                                                    return (
                                                        <button
                                                            key={tf}
                                                            type="button"
                                                            aria-pressed={active}
                                                            onClick={() =>
                                                                handleTimeframeChange(tf)
                                                            }
                                                            className={`px-2 py-1 rounded text-xs font-mono text-center transition-colors ${active
                                                                    ? "bg-sky-500 text-slate-950 font-semibold"
                                                                    : "bg-slate-800/60 text-slate-300 hover:bg-slate-700"
                                                                }`}
                                                        >
                                                            {tf}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Indicators Dropdown */}
                    <div className="relative">
                        <button
                            type="button"
                            onClick={() =>
                                setOpenMenu((m) =>
                                    m === "indicators" ? null : "indicators"
                                )
                            }
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium border transition-colors ${openMenu === "indicators" ||
                                    activeIndicatorCount > 0
                                    ? "bg-[#11192b] border-slate-700 text-slate-100"
                                    : "bg-[#0d1322] border-slate-800 text-slate-300 hover:border-slate-700"
                                }`}
                        >
                            <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
                            <span>Indicators</span>
                            {activeIndicatorCount > 0 && (
                                <span className="px-1.5 py-0.2 rounded bg-sky-500/20 text-sky-300 font-mono text-[10px]">
                                    {activeIndicatorCount}
                                </span>
                            )}
                            <ChevronDown className="w-3 h-3 text-slate-400" />
                        </button>

                        {openMenu === "indicators" && (
                            <div className="absolute right-0 mt-1.5 w-96 max-w-[92vw] bg-[#0d1322] border border-slate-700 rounded-md shadow-xl z-50 p-2">
                                <div className="flex items-center justify-between px-2 py-1 mb-2 border-b border-slate-800">
                                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                                        Indicators Library
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setIndicators(
                                                Object.fromEntries(
                                                    Object.keys(DEFAULT_INDICATORS).map(
                                                        (k) => [k, false]
                                                    )
                                                ) as unknown as IndicatorToggles
                                            )
                                        }
                                        className="text-[11px] text-slate-400 hover:text-rose-400"
                                    >
                                        Clear all
                                    </button>
                                </div>

                                <div className="relative mb-2">
                                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                                    <input
                                        type="text"
                                        value={indicatorQuery}
                                        onChange={(e) =>
                                            setIndicatorQuery(e.target.value)
                                        }
                                        placeholder="Search indicators (name, abbreviation, category)…"
                                        autoFocus
                                        className="w-full bg-[#070b13] border border-slate-700 rounded pl-8 pr-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                                    />
                                </div>

                                <div className="max-h-96 overflow-y-auto pr-0.5">
                                    {filteredCatalog.length === 0 ? (
                                        <div className="px-2 py-6 text-center text-xs text-slate-500 space-y-2">
                                            <div>
                                                No matching indicator found for &ldquo;
                                                {indicatorQuery}&rdquo;
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => setIndicatorQuery("")}
                                                className="text-sky-400 underline underline-offset-2 hover:text-sky-300"
                                            >
                                                Clear search
                                            </button>
                                        </div>
                                    ) : (
                                        INDICATOR_CATEGORIES.map((category) => {
                                            const items = filteredCatalog.filter(
                                                (i) => i.category === category
                                            );
                                            if (items.length === 0) return null;
                                            return (
                                                <div key={category} className="mb-2">
                                                    <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-800/80 mb-1">
                                                        {category}
                                                    </div>
                                                    <div className="space-y-0.5">
                                                        {items.map((item) => {
                                                            const active =
                                                                isCatalogActive(item);
                                                            return (
                                                                <div
                                                                    key={item.id}
                                                                    role="button"
                                                                    tabIndex={0}
                                                                    onClick={() =>
                                                                        toggleCatalogItem(item)
                                                                    }
                                                                    onKeyDown={(e) => {
                                                                        if (e.key === "Enter" || e.key === " ") {
                                                                            e.preventDefault();
                                                                            toggleCatalogItem(item);
                                                                        }
                                                                    }}
                                                                    className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded text-xs cursor-pointer transition-colors ${active
                                                                        ? "bg-slate-800/90 text-white"
                                                                        : "text-slate-300 hover:bg-slate-800/50"
                                                                        }`}
                                                                >
                                                                    <span className="flex items-center gap-2 min-w-0">
                                                                        <span
                                                                            className="w-2 h-2 rounded-full shrink-0"
                                                                            style={{
                                                                                backgroundColor:
                                                                                    item.color,
                                                                            }}
                                                                        />
                                                                        <span className="truncate">
                                                                            {item.label}
                                                                        </span>
                                                                    </span>
                                                                    <span className="flex items-center gap-1.5 shrink-0">
                                                                        {item.periodKeys && (
                                                                            <span className="flex items-center gap-0.5 font-mono text-[10px] text-slate-400">
                                                                                <button
                                                                                    type="button"
                                                                                    aria-label={`Decrease ${item.label} period`}
                                                                                    onClick={(e) => {
                                                                                        e.stopPropagation();
                                                                                        item.periodKeys!.forEach((pk) =>
                                                                                            stepPeriod(pk, -1)
                                                                                        );
                                                                                    }}
                                                                                    className="w-4 h-4 rounded bg-slate-700/70 hover:bg-slate-600 text-slate-200 leading-none"
                                                                                >
                                                                                    −
                                                                                </button>
                                                                                <span className="min-w-9 text-center tabular-nums">
                                                                                    {item.periodKeys
                                                                                        .map(periodLabel)
                                                                                        .join(" · ")}
                                                                                </span>
                                                                                <button
                                                                                    type="button"
                                                                                    aria-label={`Increase ${item.label} period`}
                                                                                    onClick={(e) => {
                                                                                        e.stopPropagation();
                                                                                        item.periodKeys!.forEach((pk) =>
                                                                                            stepPeriod(pk, 1)
                                                                                        );
                                                                                    }}
                                                                                    className="w-4 h-4 rounded bg-slate-700/70 hover:bg-slate-600 text-slate-200 leading-none"
                                                                                >
                                                                                    +
                                                                                </button>
                                                                            </span>
                                                                        )}
                                                                        <span
                                                                            className={`w-3.5 h-3.5 rounded border flex items-center justify-center text-[10px] ${active
                                                                                ? "bg-sky-500 border-sky-400 text-slate-950 font-bold"
                                                                                : "border-slate-600"
                                                                                }`}
                                                                        >
                                                                            {active ? "✓" : ""}
                                                                        </span>
                                                                    </span>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                </div>
                                            );
                                        })
                                    )}
                                </div>

                                <div className="mt-1 pt-1.5 border-t border-slate-800 px-1 text-[10px] text-slate-500 font-mono">
                                    {activeChips.length} active · −/+ adjusts
                                    period where applicable
                                </div>
                            </div>
                        )}
                    </div>

                    {/* AI Button (replaces Lines) — toggles 7:3 AI split view */}
                    <button
                        type="button"
                        onClick={() => { setOpenMenu(null); setViewMode("single"); setAiOpen((v) => !v); }}
                        aria-pressed={aiOpen}
                        title="AI Position Analysis — 1Y multi-factor setup match with TP/SL projection"
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-semibold border transition-colors ${aiOpen
                                ? "bg-violet-500/20 border-violet-500/60 text-violet-200"
                                : "bg-[#0d1322] border-slate-800 text-slate-200 hover:border-violet-500/60 hover:text-violet-300"
                            }`}
                    >
                        <Sparkles className="w-3.5 h-3.5 text-violet-400" />
                        <span>AI</span>
                        {aiOpen && <span className="w-1.5 h-1.5 rounded-full bg-violet-400" />}
                    </button>

                    {/* Tools Dropdown */}
                    <div className="relative">
                        <button
                            type="button"
                            onClick={() =>
                                setOpenMenu((m) =>
                                    m === "tools" ? null : "tools"
                                )
                            }
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium border transition-colors ${activeTool !== "cursor"
                                    ? "bg-sky-500/15 border-sky-500/50 text-sky-300"
                                    : openMenu === "tools" ||
                                        drawings.length > 0
                                        ? "bg-[#11192b] border-slate-700 text-slate-100"
                                        : "bg-[#0d1322] border-slate-800 text-slate-300 hover:border-slate-700"
                                }`}
                        >
                            <Pencil className="w-3.5 h-3.5 text-sky-400" />
                            <span>
                                {activeTool === "cursor"
                                    ? "Tools"
                                    : TOOL_OPTIONS.find(
                                        (t) => t.id === activeTool
                                    )?.label ?? "Tools"}
                            </span>
                            {drawings.length > 0 && (
                                <span className="px-1.5 py-0.2 rounded bg-sky-500/20 text-sky-300 font-mono text-[10px]">
                                    {drawings.length}
                                </span>
                            )}
                            <ChevronDown className="w-3 h-3 text-slate-400" />
                        </button>

                        {openMenu === "tools" && (
                            <div className="absolute right-0 mt-1.5 w-80 bg-[#0d1322] border border-slate-700 rounded-md shadow-xl z-50 p-2">
                                <div className="flex items-center justify-between px-2 py-1 mb-1 border-b border-slate-800">
                                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                                        Chart &amp; Analysis Tools
                                    </span>
                                    {drawings.length > 0 && (
                                        <span className="text-[10px] font-mono text-slate-400">
                                            {drawings.length}{" "}
                                            {hideDrawings ? "hidden" : "active"}
                                        </span>
                                    )}
                                </div>

                                <div className="space-y-2 max-h-96 overflow-y-auto pr-0.5">
                                    {TOOL_CATEGORIES.map((category) => {
                                        const groupTools = TOOL_OPTIONS.filter(
                                            (t) => t.category === category
                                        );
                                        return (
                                            <div key={category}>
                                                <div className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-800/80 mb-0.5">
                                                    {category}
                                                </div>
                                                <div className="space-y-0.5">
                                                    {groupTools.map((tool) => {
                                                        const isActive =
                                                            activeTool ===
                                                            tool.id;
                                                        return (
                                                            <button
                                                                key={tool.id}
                                                                type="button"
                                                                onClick={() =>
                                                                    handleSelectTool(
                                                                        tool.id
                                                                    )
                                                                }
                                                                className={`w-full flex items-center justify-between px-2 py-1.5 rounded text-xs transition-colors ${
                                                                    isActive
                                                                        ? "bg-sky-500/15 border border-sky-500/40 text-white"
                                                                        : "text-slate-300 hover:bg-slate-800/60 border border-transparent"
                                                                }`}
                                                            >
                                                                <span className="flex items-center gap-2 text-left">
                                                                    {renderToolIcon(
                                                                        tool.id
                                                                    )}
                                                                    <span className="flex flex-col">
                                                                        <span className="font-medium leading-tight">
                                                                            {
                                                                                tool.label
                                                                            }
                                                                        </span>
                                                                        <span className="text-[10px] text-slate-500 leading-tight">
                                                                            {
                                                                                tool.hint
                                                                            }
                                                                        </span>
                                                                    </span>
                                                                </span>
                                                                {tool.clicks >
                                                                    0 && (
                                                                    <span className="text-[10px] font-mono text-slate-500 ml-2 shrink-0">
                                                                        {
                                                                            tool.clicks
                                                                        }
                                                                        pt
                                                                    </span>
                                                                )}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>

                                <div className="mt-2 pt-1.5 border-t border-slate-800 space-y-1.5">
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setHideDrawings((h) => !h)
                                        }
                                        className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded text-xs border transition-colors ${
                                            hideDrawings
                                                ? "bg-amber-500/10 border-amber-500/40 text-amber-300"
                                                : "bg-[#090e1a] border-slate-800 text-slate-300 hover:border-slate-700"
                                        }`}
                                    >
                                        <span className="inline-flex items-center gap-2">
                                            {hideDrawings ? (
                                                <EyeOff className="w-3.5 h-3.5" />
                                            ) : (
                                                <Eye className="w-3.5 h-3.5" />
                                            )}
                                            <span>Toggle Hide Drawings</span>
                                        </span>
                                        <span className="font-mono text-[10px] uppercase">
                                            {hideDrawings ? "HIDDEN" : "VISIBLE"}
                                        </span>
                                    </button>

                                    <div className="flex items-center gap-1.5">
                                        <button
                                            type="button"
                                            disabled={drawings.length === 0}
                                            onClick={handleUndoDrawing}
                                            className="flex-1 inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded text-xs text-slate-300 bg-slate-800/70 hover:bg-slate-800 disabled:opacity-40"
                                        >
                                            <Undo2 className="w-3.5 h-3.5" />
                                            <span>Undo</span>
                                        </button>
                                        <button
                                            type="button"
                                            disabled={drawings.length === 0}
                                            onClick={handleClearDrawings}
                                            className="flex-1 inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded text-xs text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 disabled:opacity-40"
                                        >
                                            <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                                            <span>Clear All Drawings</span>
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Volume Toggle */}
                    <button
                        type="button"
                        onClick={() => setShowVolume((v) => !v)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium border transition-colors ${showVolume
                                ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-300"
                                : "bg-[#0d1322] border-slate-800 text-slate-300 hover:border-slate-700"
                            }`}
                    >
                        <BarChart2 className="w-3.5 h-3.5" />
                        <span>Volume</span>
                    </button>

                    {/* Liquidity Toggle */}
                    <button
                        type="button"
                        onClick={() => setShowLiquidity((v) => !v)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium border transition-colors ${showLiquidity
                                ? "bg-amber-500/10 border-amber-500/40 text-amber-300"
                                : "bg-[#0d1322] border-slate-800 text-slate-300 hover:border-slate-700"
                            }`}
                    >
                        <Droplets className="w-3.5 h-3.5" />
                        <span>Liquidity</span>
                    </button>

                    {/* SMC Toggle */}
                    <button
                        type="button"
                        onClick={() => setShowSmc((v) => !v)}
                        title="Toggle Smart Money Concepts (Order Blocks & Fair Value Gaps)"
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium border transition-colors ${showSmc
                                ? "bg-violet-500/15 border-violet-500/40 text-violet-300"
                                : "bg-[#0d1322] border-slate-800 text-slate-300 hover:border-slate-700"
                            }`}
                    >
                        <Layers className="w-3.5 h-3.5" />
                        <span>SMC</span>
                    </button>

                    {/* Order Block Toggle */}
                    <button
                        type="button"
                        onClick={() => setShowOrderBlocks((v) => !v)}
                        title="Toggle Order Block zones (last opposing candle before a strong impulsive BOS move)"
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium border transition-colors ${showOrderBlocks
                                ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                                : "bg-[#0d1322] border-slate-800 text-slate-300 hover:border-slate-700"
                            }`}
                    >
                        <Square className="w-3.5 h-3.5" />
                        <span>Order Block</span>
                    </button>

                    {/* Prediction Button */}
                    <button
                        type="button"
                        disabled={!metrics}
                        onClick={handleGeneratePrediction}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold border transition-colors disabled:opacity-40 ${prediction
                                ? "bg-emerald-500/15 border-emerald-500/50 text-emerald-300 hover:bg-emerald-500/25"
                                : "bg-emerald-500 hover:bg-emerald-400 border-emerald-400 text-slate-950"
                            }`}
                    >
                        <Target className="w-3.5 h-3.5" />
                        <span>Prediction</span>
                    </button>
                </div>
            </header>

            {/* Active Indicators Chips */}
            {viewMode === "single" && activeChips.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 px-3 py-1 bg-[#070b13] border-b border-slate-800">
                    <span className="text-[10px] font-mono text-slate-500 uppercase tracking-wider">
                        Active:
                    </span>
                    {activeChips.map(({ item, label }) => (
                        <span
                            key={item.id}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-200"
                        >
                            <span
                                className="w-1.5 h-1.5 rounded-full"
                                style={{ backgroundColor: item.color }}
                            />
                            {label}
                            <button
                                type="button"
                                aria-label={`Remove ${label}`}
                                title={`Remove ${label}`}
                                onClick={() => toggleCatalogItem(item)}
                                className="text-slate-400 hover:text-rose-400 leading-none"
                            >
                                ×
                            </button>
                        </span>
                    ))}
                </div>
            )}

            {/* Docked Prediction Summary Strip (shown when Prediction is active) */}
            {prediction && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-[#090e1a] border-b border-slate-800 text-[11px]">
                    {prediction.summary.smcSignal === "NO_TRADE" ? (
                        <div className="flex flex-wrap items-center gap-3 font-mono">
                            <span className="px-2 py-0.5 rounded font-semibold uppercase text-[10px] border border-rose-500/50 bg-rose-500/15 text-rose-300">
                                DO NOT BUY / NO VALID TRADE SETUP ({prediction.summary.timeframe})
                            </span>
                            <span className="text-slate-300">
                                {prediction.summary.noTradeReason ??
                                    "No high-conviction SMC setup present."}
                            </span>
                        </div>
                    ) : (
                    <div className="flex flex-wrap items-center gap-3 font-mono">
                        <span
                            className={`px-1.5 py-0.5 rounded font-semibold uppercase text-[10px] border ${prediction.summary.smcSignal === "LONG"
                                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                                    : "border-rose-500/40 bg-rose-500/10 text-rose-300"
                                }`}
                        >
                            {prediction.summary.smcSignal === "LONG" ? "BUY / LONG" : "SELL / SHORT"} ({prediction.summary.confluenceLabel})
                        </span>

                        <span className="text-sky-300">
                            Entry Zone:{" "}
                            <span className="font-semibold">
                                {currencySymbol}
                                {formatPrice(prediction.summary.entryZoneLow)} – {currencySymbol}
                                {formatPrice(prediction.summary.entryZoneHigh)}
                            </span>{" "}
                            <span className="text-sky-400/80">
                                · RR 1:{prediction.summary.riskReward.toFixed(2)} · Projected move to TP2{" "}
                                {prediction.summary.tp2.pct >= 0 ? "+" : ""}
                                {prediction.summary.tp2.pct}%
                            </span>
                        </span>

                        <span className="text-emerald-400">
                            TP1:{" "}
                            <span className="font-semibold">
                                {currencySymbol}
                                {formatPrice(prediction.summary.tp1.price)}
                            </span>{" "}
                            ({prediction.summary.tp1.pct >= 0 ? "+" : ""}
                            {prediction.summary.tp1.pct}%) ·{" "}
                            <span className="text-emerald-200 font-semibold">
                                {prediction.summary.tp1.score}/100
                            </span>
                        </span>

                        <span className="text-emerald-300/85">
                            TP2:{" "}
                            <span className="font-semibold">
                                {currencySymbol}
                                {formatPrice(prediction.summary.tp2.price)}
                            </span>{" "}
                            ({prediction.summary.tp2.pct >= 0 ? "+" : ""}
                            {prediction.summary.tp2.pct}%) ·{" "}
                            <span className="text-emerald-200 font-semibold">
                                {prediction.summary.tp2.score}/100
                            </span>
                        </span>

                        <span className="text-amber-400">
                            SL1:{" "}
                            <span className="font-semibold">
                                {currencySymbol}
                                {formatPrice(prediction.summary.sl1.price)}
                            </span>{" "}
                            ({prediction.summary.sl1.pct >= 0 ? "+" : ""}
                            {prediction.summary.sl1.pct}%) ·{" "}
                            <span className="text-amber-200 font-semibold">
                                {prediction.summary.sl1.score}/100
                            </span>
                        </span>

                        <span className="text-rose-400">
                            SL2:{" "}
                            <span className="font-semibold">
                                {currencySymbol}
                                {formatPrice(prediction.summary.sl2.price)}
                            </span>{" "}
                            ({prediction.summary.sl2.pct >= 0 ? "+" : ""}
                            {prediction.summary.sl2.pct}%) ·{" "}
                            <span className="text-rose-200 font-semibold">
                                {prediction.summary.sl2.score}/100
                            </span>
                        </span>
                    </div>
                    )}

                    <div className="flex items-center gap-3">
                        <span className="text-slate-400">
                            Strict gate: SMC/BOS + MACD + volume + RR ≥ 1:2 to TP2 — otherwise NO TRADE.
                        </span>
                        <button
                            type="button"
                            onClick={() => setPrediction(null)}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                            title="Clear prediction lines"
                        >
                            <X className="w-3 h-3" />
                            <span>Clear</span>
                        </button>
                    </div>
                </div>
            )}

            {/* Docked Active Drawing Tool Strip (visible in single view when drawing tool is active) */}
            {viewMode === "single" && activeTool !== "cursor" && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-[#090e1a] border-b border-slate-800 text-[11px]">
                    <div className="flex flex-wrap items-center gap-2.5">
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/40 text-sky-300 font-semibold">
                            {renderToolIcon(activeTool)}
                            <span>
                                {
                                    TOOL_OPTIONS.find(
                                        (t) => t.id === activeTool
                                    )?.label
                                }
                            </span>
                        </span>

                        <span className="text-slate-400 font-mono">
                            {(() => {
                                const meta = TOOL_OPTIONS.find(
                                    (t) => t.id === activeTool
                                );
                                if (!meta) return "";
                                if (meta.clicks >= 2) {
                                    return `Step ${Math.min(
                                        toolPendingSteps + 1,
                                        meta.clicks
                                    )}/${meta.clicks}: ${meta.hint}`;
                                }
                                return meta.hint;
                            })()}
                        </span>

                        {(activeTool === "callout" ||
                            activeTool === "textNote") && (
                            <input
                                type="text"
                                value={calloutText}
                                onChange={(e) => setCalloutText(e.target.value)}
                                placeholder="Note text (e.g. Breakout)..."
                                maxLength={40}
                                className="bg-[#060a12] border border-slate-700 rounded px-2 py-0.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400 w-52"
                            />
                        )}
                    </div>

                    <div className="flex items-center gap-2">
                        {drawings.length > 0 && (
                            <>
                                <button
                                    type="button"
                                    onClick={() => setHideDrawings((h) => !h)}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                                >
                                    {hideDrawings ? (
                                        <Eye className="w-3 h-3" />
                                    ) : (
                                        <EyeOff className="w-3 h-3" />
                                    )}
                                    <span>
                                        {hideDrawings ? "Show" : "Hide"}
                                    </span>
                                </button>
                                <button
                                    type="button"
                                    onClick={handleUndoDrawing}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                                >
                                    <Undo2 className="w-3 h-3" />
                                    <span>Undo</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={handleClearDrawings}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30"
                                >
                                    <Trash2 className="w-3 h-3" />
                                    <span>Clear ({drawings.length})</span>
                                </button>
                            </>
                        )}
                        <button
                            type="button"
                            onClick={() => handleSelectTool("cursor")}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
                        >
                            <X className="w-3 h-3" />
                            <span>Cursor (Esc)</span>
                        </button>
                    </div>
                </div>
            )}

            {/* Main Area: Single Chart OR 6-Chart Momentum Split Grid */}
            <section className={viewMode === "single" ? "flex flex-1 min-h-0 w-full" : "hidden"}>
                <div className={aiOpen ? "flex-[7] min-w-0 h-full" : "flex-1 min-w-0 h-full"}>
                    <CryptoChart
                        instrument={activeInstrument}
                        timeframe={timeframe}
                        indicators={indicators}
                        indicatorPeriods={indicatorPeriods}
                        showVolume={showVolume}
                        priceLines={allPriceLines}
                        activeTool={activeTool}
                        drawings={[...drawings, ...orderBlockDrawings, ...(aiBoxDrawing ? [aiBoxDrawing] : [])]}
                        hideDrawings={hideDrawings}
                        calloutText={calloutText}
                        onAddDrawing={handleAddDrawing}
                        onToolStepChange={setToolPendingSteps}
                        onPriceUpdate={setLivePrice}
                        onMetricsUpdate={setMetrics}
                        onStatusUpdate={setMarketStatus}
                        onInstrumentUnavailable={handleInstrumentUnavailable}
                    />
                </div>
                    {aiOpen && (
                        <aside className="flex-[3] min-w-[280px] max-w-[440px] border-l border-slate-800 bg-[#0b101b] overflow-y-auto">
                            <div className="p-3 space-y-3">
                                <div className="flex items-center justify-between">
                                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-200">
                                        <Sparkles className="w-4 h-4 text-violet-400" />
                                        AI Position Analysis
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setAiOpen(false)}
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-500/15 border border-sky-500/40 text-sky-300 text-[11px] hover:bg-sky-500/25"
                                        title="Exit AI split — back to full chart"
                                    >
                                        <X className="w-3 h-3" />
                                        <span>Full Chart</span>
                                    </button>
                                </div>

                                <button
                                    type="button"
                                    disabled={aiLoading}
                                    onClick={() => void handleAiPredict()}
                                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded bg-violet-500 hover:bg-violet-400 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
                                >
                                    <Sparkles className="w-4 h-4" />
                                    <span>{aiLoading ? "Scanning 1Y history…" : "AI Predict"}</span>
                                </button>

                                {aiError && (
                                    <div className="px-3 py-2 rounded bg-rose-500/10 border border-rose-500/40 text-rose-300 text-xs font-mono">
                                        {aiError}
                                    </div>
                                )}

                                {!aiResult && !aiError && !aiLoading && (
                                    <p className="text-xs text-slate-400 leading-relaxed">
                                        Runs a multi-factor setup match (SMC, Order Blocks, liquidity,
                                        volume, EMA/RSI/MACD) over the last 1 year of {activeInstrument.displaySymbol}{" "}
                                        candles and plots the projected TP/SL box on the chart.
                                    </p>
                                )}

                                {aiResult && (
                                    <>
                                        <div
                                            className={`px-3 py-2.5 rounded border text-center space-y-0.5 ${
                                                aiResult.guidance === "BUY"
                                                    ? "bg-emerald-500/15 border-emerald-500/50 text-emerald-300"
                                                    : aiResult.guidance === "SELL"
                                                      ? "bg-rose-500/15 border-rose-500/50 text-rose-300"
                                                      : "bg-amber-500/10 border-amber-500/40 text-amber-300"
                                            }`}
                                        >
                                            <div className="text-base font-bold tracking-wide">
                                                {aiResult.guidance === "BUY"
                                                    ? "BUY / LONG"
                                                    : aiResult.guidance === "SELL"
                                                      ? "SELL / SHORT"
                                                      : "NO TRADE"}
                                            </div>
                                            <div className="text-xs font-mono">
                                                Score{" "}
                                                <span className="text-lg font-bold text-white">{aiResult.score}/100</span>
                                                {" · "}Win rate {aiResult.winRate}% · R:R 1:{aiResult.riskReward.toFixed(2)}
                                            </div>
                                            {aiResult.noTradeReason && (
                                                <div className="text-[11px] text-slate-300">{aiResult.noTradeReason}</div>
                                            )}
                                        </div>

                                        <div className="grid grid-cols-3 gap-1.5 text-center">
                                            <div className="px-2 py-2 rounded bg-[#0d1322] border border-slate-800">
                                                <div className="text-[10px] uppercase tracking-wider text-slate-500">Similar (1Y)</div>
                                                <div className="text-lg font-bold font-mono text-slate-100">{aiResult.similar}</div>
                                            </div>
                                            <div className="px-2 py-2 rounded bg-emerald-500/10 border border-emerald-500/30">
                                                <div className="text-[10px] uppercase tracking-wider text-emerald-400">Moved UP</div>
                                                <div className="text-lg font-bold font-mono text-emerald-300">{aiResult.movedUp}</div>
                                            </div>
                                            <div className="px-2 py-2 rounded bg-rose-500/10 border border-rose-500/30">
                                                <div className="text-[10px] uppercase tracking-wider text-rose-400">Moved DOWN</div>
                                                <div className="text-lg font-bold font-mono text-rose-300">{aiResult.movedDown}</div>
                                            </div>
                                        </div>
                                        {(aiResult.movedUp + aiResult.movedDown) > 0 && (
                                            <div className="flex h-2 rounded overflow-hidden bg-slate-800">
                                                <div className="bg-emerald-500" style={{ width: `${(aiResult.movedUp / Math.max(1, aiResult.movedUp + aiResult.movedDown)) * 100}%` }} />
                                                <div className="bg-rose-500 flex-1" />
                                            </div>
                                        )}
                                        <div className="text-[10px] text-slate-500 font-mono">
                                            {aiResult.neutral} neutral · outcome = first ±2·ATR touch · {aiResult.barsUsed} bars @ {aiResult.analysisTimeframe}
                                        </div>

                                        <div className="space-y-1 text-xs font-mono">
                                            <div className="flex justify-between px-2 py-1.5 rounded bg-sky-500/10 border border-sky-500/30">
                                                <span className="text-sky-300 font-semibold">Entry</span>
                                                <span className="text-sky-200">{currencySymbol}{formatPrice(aiResult.entry)}</span>
                                            </div>
                                            <div className="flex justify-between px-2 py-1.5 rounded bg-emerald-500/10 border border-emerald-500/30">
                                                <span className="text-emerald-300 font-semibold">Take Profit (TP2)</span>
                                                <span className="text-emerald-200">{currencySymbol}{formatPrice(aiResult.tp)}</span>
                                            </div>
                                            <div className="flex justify-between px-2 py-1.5 rounded bg-rose-500/10 border border-rose-500/30">
                                                <span className="text-rose-300 font-semibold">Stop Loss (SL1)</span>
                                                <span className="text-rose-200">{currencySymbol}{formatPrice(aiResult.sl)}</span>
                                            </div>
                                            <div className="text-[11px] text-slate-400 px-1">
                                                TP1 {currencySymbol}{formatPrice(aiResult.tp1)} · SL2 {currencySymbol}{formatPrice(aiResult.sl2)}
                                            </div>
                                        </div>

                                        <div>
                                            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">Current setup factors</div>
                                            <div className="flex flex-wrap gap-1">
                                                {aiResult.factors.map((f) => (
                                                    <span key={f} className="px-1.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-200">{f}</span>
                                                ))}
                                            </div>
                                            {aiResult.confluence.length > 0 && (
                                                <div className="mt-1.5 text-[11px] text-slate-400">{aiResult.confluence.join(" · ")}</div>
                                            )}
                                        </div>
                                    </>
                                )}

                                <div className="pt-2 border-t border-slate-800 space-y-1.5">
                                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">AI Trade Decision &amp; Reasons</div>
                                    <div
                                        className={`rounded border px-2.5 py-2 space-y-1.5 ${
                                            aiDecision.verdict === "BUY"
                                                ? "bg-emerald-500/10 border-emerald-500/40"
                                                : aiDecision.verdict === "SELL / SHORT"
                                                  ? "bg-rose-500/10 border-rose-500/40"
                                                  : "bg-amber-500/10 border-amber-500/40"
                                        }`}
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span
                                                className={`px-2 py-0.5 rounded text-[11px] font-bold tracking-wide border ${
                                                    aiDecision.verdict === "BUY"
                                                        ? "bg-emerald-500 text-slate-950 border-emerald-400"
                                                        : aiDecision.verdict === "SELL / SHORT"
                                                          ? "bg-rose-500 text-white border-rose-400"
                                                          : "bg-amber-500/20 text-amber-300 border-amber-500/50"
                                                }`}
                                            >
                                                {aiDecision.verdict}
                                            </span>
                                            {aiResult && (
                                                <span className="text-[11px] font-mono text-slate-300">{aiResult.score}/100</span>
                                            )}
                                        </div>
                                        <ul className="list-disc pl-4 space-y-1 text-[11px] leading-snug text-slate-200">
                                            {aiDecision.reasons.map((reason) => (
                                                <li key={reason}>{reason}</li>
                                            ))}
                                        </ul>
                                    </div>
                                    <button
                                        type="button"
                                        disabled={!aiResult}
                                        onClick={() => setAiResult(null)}
                                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-xs text-rose-300 hover:bg-rose-500/10 disabled:opacity-40"
                                    >
                                        <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                                        <span>Clear AI Projection</span>
                                    </button>
                                </div>
                            </div>
                        </aside>
                    )}
            </section>
            <section className={viewMode === "grid" ? "flex-1 min-h-0 w-full flex flex-col bg-[#060a12]" : "hidden"}>
                    {/* Scanner Sub-bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-[#090e1a] border-b border-slate-800 text-[11px] font-mono">
                        <div className="flex flex-wrap items-center gap-2.5">
                            <span className="text-slate-200 font-semibold">
                                Crypto Market Breadth &amp; Screener · {timeframe}
                            </span>
                            {!scannerData.loading &&
                                scannerData.validCount > 0 && (
                                    <span className="text-slate-500">
                                        {scannerData.breadth.bullish}↑ /{" "}
                                        {scannerData.breadth.bearish}↓ · click any
                                        card to open its chart
                                    </span>
                                )}
                        </div>

                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                disabled={scannerData.loading}
                                onClick={() => void runMomentumScan(timeframe)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200"
                            >
                                <RefreshCw
                                    className={`w-3 h-3 ${
                                        scannerData.loading
                                            ? "animate-spin"
                                            : ""
                                    }`}
                                />
                                <span>Refresh Scan</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setViewMode("single")}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/40 hover:bg-sky-500/25 text-sky-300"
                            >
                                <ArrowLeft className="w-3 h-3" />
                                <span>Single Chart</span>
                            </button>
                        </div>
                    </div>

                    {scannerData.loading ? (
                        <div className="flex-1 flex items-center justify-center p-6">
                            <div className="px-4 py-3 rounded bg-[#0d1322] border border-slate-800 text-xs font-mono text-slate-300 flex items-center gap-2.5">
                                <RefreshCw className="w-4 h-4 text-sky-400 animate-spin" />
                                <span>
                                    Scanning live Crypto, US &amp; Indian NSE
                                    feeds ({timeframe})...
                                </span>
                            </div>
                        </div>
                    ) : scannerData.error ? (
                        <div className="flex-1 flex items-center justify-center p-6">
                            <div className="px-4 py-3 rounded bg-[#140e14] border border-rose-500/40 text-xs font-mono text-rose-300 space-y-2 text-center">
                                <div>
                                    Live market scan error: {scannerData.error}
                                </div>
                                <button
                                    type="button"
                                    onClick={() =>
                                        void runMomentumScan(timeframe)
                                    }
                                    className="px-3 py-1 rounded bg-rose-500/20 border border-rose-500/40 text-rose-200 hover:bg-rose-500/30"
                                >
                                    Retry Live Scan
                                </button>
                            </div>
                        </div>
                    ) : (
                        <ScreenerView
                            coins={scannerData.coins}
                            sectors={scannerData.sectors}
                            series={scannerData.series}
                            breadth={scannerData.breadth}
                            timeframe={timeframe}
                            loading={scannerData.loading}
                            error={scannerData.error}
                            scannedCount={scannerData.scannedCount}
                            onSelect={handleSelectFromGrid}
                            onBack={() => setViewMode("single")}
                            onRetry={() => void runMomentumScan(timeframe)}
                        />
                    )}
            </section>
        </main>
    );
}
