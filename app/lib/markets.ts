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

export type MarketCategory = "Crypto";
export type MarketProvider = "binance";
export type MarketFeedStatus =
    | "LIVE"
    | "CONNECTING"
    | "ERROR";

export interface InstrumentDef {
    symbol: string;
    displaySymbol: string;
    name: string;
    category: MarketCategory;
    provider: MarketProvider;
    currency: "USD";
    marketStatus?: MarketFeedStatus;
    baseAsset?: string;
    quoteAsset?: string;
}

/** Quote assets shown in the catalog, most-liquid first. */
export const CATALOG_QUOTE_ASSETS: readonly string[] = [
    "USDT",
    "USDC",
    "FDUSD",
    "TUSD",
    "DAI",
    "EUR",
    "GBP",
    "TRY",
    "BRL",
    "ARS",
    "MXN",
    "JPY",
    "AUD",
    "INR",
    "NGN",
    "UAH",
    "PLN",
];

/** Longer quotes first so suffix parsing stays unambiguous. */
const QUOTE_PARSE_ORDER: readonly string[] = [
    ...[...CATALOG_QUOTE_ASSETS].sort((a, b) => b.length - a.length),
    "BTC",
    "ETH",
    "BNB",
    "XRP",
    "SOL",
];

const KNOWN_NAMES: Readonly<Record<string, string>> = {
    BTC: "Bitcoin",
    ETH: "Ethereum",
    SOL: "Solana",
    BNB: "BNB Chain",
    XRP: "XRP",
    ADA: "Cardano",
    DOGE: "Dogecoin",
    UNI: "Uniswap",
    LINK: "Chainlink",
    MATIC: "Polygon",
    POL: "Polygon",
    LTC: "Litecoin",
    AVAX: "Avalanche",
    DOT: "Polkadot",
    TRX: "Tron",
    SHIB: "Shiba Inu",
    NEAR: "Near Protocol",
    APT: "Aptos",
    ARB: "Arbitrum",
    OP: "Optimism",
    INJ: "Injective",
    SUI: "Sui",
    PEPE: "Pepe",
    WIF: "dogwifhat",
    TON: "Toncoin",
    ETC: "Ethereum Classic",
    XLM: "Stellar",
    FIL: "Filecoin",
    HBAR: "Hedera",
    VET: "VeChain",
    ATOM: "Cosmos",
    ALGO: "Algorand",
    SAND: "The Sandbox",
    MANA: "Decentraland",
    AXS: "Axie Infinity",
    GALA: "Gala",
    LDO: "Lido DAO",
    AAVE: "Aave",
    MKR: "Maker",
    SNX: "Synthetix",
    CRV: "Curve DAO",
    COMP: "Compound",
    DYDX: "dYdX",
    FTM: "Fantom",
    EOS: "EOS",
    THETA: "Theta Network",
    XTZ: "Tezos",
    FLOW: "Flow",
    ICP: "Internet Computer",
    KAS: "Kaspa",
    TAO: "Bittensor",
    RENDER: "Render",
    FET: "Artificial Superintelligence Alliance",
    STX: "Stacks",
    BONK: "Bonk",
    FLOKI: "Floki Inu",
    BCH: "Bitcoin Cash",
    DASH: "Dash",
    ZEC: "Zcash",
    XMR: "Monero",
    NEO: "Neo",
    IOTA: "IOTA",
    EGLD: "MultiversX",
    KAVA: "Kava",
    MINA: "Mina Protocol",
    ROSE: "Oasis Network",
    ZIL: "Zilliqa",
    ONE: "Harmony",
    CHZ: "Chiliz",
    ENJ: "Enjin Coin",
    BAT: "Basic Attention Token",
    ZRX: "0x Protocol",
    OMG: "OMG Network",
    SUSHI: "SushiSwap",
    YFI: "yearn.finance",
    "1INCH": "1inch",
    ENS: "Ethereum Name Service",
    IMX: "Immutable",
    GRT: "The Graph",
    CELO: "Celo",
    AR: "Arweave",
    LUNC: "Terra Classic",
    USTC: "TerraClassicUSD",
};

export function parseBinanceSymbol(symbol: string): {
    baseAsset: string;
    quoteAsset: string;
} | null {
    const upper = symbol.toUpperCase();
    for (const quote of QUOTE_PARSE_ORDER) {
        if (upper.length > quote.length && upper.endsWith(quote)) {
            return { baseAsset: upper.slice(0, -quote.length), quoteAsset: quote };
        }
    }
    return null;
}

export function isLeveragedToken(baseAsset: string): boolean {
    return /(UP|DOWN|BULL|BEAR)$/.test(baseAsset);
}

export function instrumentFromSymbol(
    symbol: string,
    baseAsset?: string,
    quoteAsset?: string
): InstrumentDef | null {
    const upper = symbol.toUpperCase();
    const parsed =
        baseAsset && quoteAsset
            ? { baseAsset: baseAsset.toUpperCase(), quoteAsset: quoteAsset.toUpperCase() }
            : parseBinanceSymbol(upper);
    if (!parsed || !/^[A-Z0-9]{2,20}$/.test(upper)) return null;
    return {
        symbol: upper,
        displaySymbol: `${parsed.baseAsset}/${parsed.quoteAsset}`,
        name: KNOWN_NAMES[parsed.baseAsset] ?? parsed.baseAsset,
        category: "Crypto",
        provider: "binance",
        currency: "USD",
        marketStatus: "LIVE",
        baseAsset: parsed.baseAsset,
        quoteAsset: parsed.quoteAsset,
    };
}

/** Majors (hardcoded fallback order) first, then by quote liquidity, then A–Z. */
export function sortCatalog(instruments: InstrumentDef[]): InstrumentDef[] {
    const majorRank = new Map(CANDIDATE_INSTRUMENTS.map((i, idx) => [i.symbol, idx]));
    const quoteRank = new Map(CATALOG_QUOTE_ASSETS.map((q, idx) => [q, idx]));
    return [...instruments].sort((a, b) => {
        const ma = majorRank.get(a.symbol);
        const mb = majorRank.get(b.symbol);
        if (ma !== undefined || mb !== undefined) {
            return (ma ?? Number.MAX_SAFE_INTEGER) - (mb ?? Number.MAX_SAFE_INTEGER);
        }
        const qa = quoteRank.get(a.quoteAsset ?? "") ?? Number.MAX_SAFE_INTEGER;
        const qb = quoteRank.get(b.quoteAsset ?? "") ?? Number.MAX_SAFE_INTEGER;
        if (qa !== qb) return qa - qb;
        return a.symbol.localeCompare(b.symbol);
    });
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
];

export function findInstrument(symbol: string): InstrumentDef {
    const upper = symbol.toUpperCase();
    return (
        CANDIDATE_INSTRUMENTS.find((i) => i.symbol === upper) ??
        instrumentFromSymbol(upper) ??
        CANDIDATE_INSTRUMENTS[0]
    );
}

/** ~44 liquid USDT pairs scanned by the Screener (kept bounded for rate limits). */
export const SCREENED_SYMBOLS: readonly string[] = [
    "BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "ADAUSDT", "DOGEUSDT",
    "TRXUSDT", "AVAXUSDT", "LINKUSDT", "DOTUSDT", "LTCUSDT", "NEARUSDT", "UNIUSDT",
    "APTUSDT", "ARBUSDT", "OPUSDT", "INJUSDT", "SUIUSDT", "PEPEUSDT", "WIFUSDT",
    "BONKUSDT", "FLOKIUSDT", "SHIBUSDT", "AAVEUSDT", "MKRUSDT", "SNXUSDT", "CRVUSDT",
    "LDOUSDT", "SANDUSDT", "MANAUSDT", "AXSUSDT", "GALAUSDT", "IMXUSDT", "FETUSDT",
    "RENDERUSDT", "TAOUSDT", "FILUSDT", "XLMUSDT", "ETCUSDT", "XMRUSDT", "ZECUSDT",
    "DASHUSDT", "THETAUSDT", "TONUSDT",
];

export const SECTOR_BY_BASE: Readonly<Record<string, string>> = {
    BTC: "Layer 1", ETH: "Layer 1", SOL: "Layer 1", BNB: "Layer 1", XRP: "Layer 1",
    ADA: "Layer 1", TRX: "Layer 1", AVAX: "Layer 1", NEAR: "Layer 1", LTC: "Layer 1",
    DOT: "Layer 1", SUI: "Layer 1", APT: "Layer 1", TON: "Layer 1", ETC: "Layer 1",
    THETA: "Layer 1",
    ARB: "Layer 2", OP: "Layer 2", IMX: "Layer 2",
    UNI: "DeFi", AAVE: "DeFi", MKR: "DeFi", SNX: "DeFi", CRV: "DeFi", LDO: "DeFi",
    INJ: "DeFi",
    FET: "AI", RENDER: "AI", TAO: "AI",
    DOGE: "Meme", SHIB: "Meme", PEPE: "Meme", WIF: "Meme", BONK: "Meme", FLOKI: "Meme",
    SAND: "Gaming", MANA: "Gaming", AXS: "Gaming", GALA: "Gaming",
    LINK: "Infrastructure", FIL: "Infrastructure",
    XLM: "Payments",
    XMR: "Privacy", ZEC: "Privacy", DASH: "Privacy",
};

export function sectorOfBase(baseAsset: string): string {
    return SECTOR_BY_BASE[baseAsset.toUpperCase()] ?? "Other";
}

export function getCurrencySymbol(currency: "USD"): string {
    void currency;
    return "$";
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
