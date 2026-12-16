import { computeAiPrediction } from "../app/lib/indicators";
import type { OHLCVCandle } from "../app/lib/markets";

// Synthetic uptrend-with-pullbacks hourly candles (10,000 bars ≈ 1.1Y).
const candles: OHLCVCandle[] = [];
let price = 100;
let seed = 42;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
for (let i = 0; i < 10000; i++) {
    const drift = Math.sin(i / 300) * 0.4 + 0.02;
    const open = price;
    const close = Math.max(1, open + drift + (rnd() - 0.48) * 1.6);
    const high = Math.max(open, close) + rnd() * 0.5;
    const low = Math.min(open, close) - rnd() * 0.5;
    candles.push({ time: (i * 3600) as OHLCVCandle["time"], open, high, low, close, volume: 800 + rnd() * 600 });
    price = close;
}

const r = computeAiPrediction(candles, "1h", "1h");
if (!r) throw new Error("computeAiPrediction returned null");
if (r.similar !== r.movedUp + r.movedDown + r.neutral) throw new Error(`counts mismatch: ${JSON.stringify(r)}`);
if (r.score < 0 || r.score > 100) throw new Error(`score out of range: ${r.score}`);
if (!["BUY", "SELL", "NO_TRADE"].includes(r.guidance)) throw new Error(`bad guidance ${r.guidance}`);
if (r.direction === "long" && !(r.tp > r.entry && r.sl < r.entry)) throw new Error(`long box inverted: e=${r.entry} tp=${r.tp} sl=${r.sl}`);
if (r.direction === "short" && !(r.tp < r.entry && r.sl > r.entry)) throw new Error(`short box inverted: e=${r.entry} tp=${r.tp} sl=${r.sl}`);
if (computeAiPrediction(candles.slice(0, 100), "1h", "1h") !== null) throw new Error("short series should return null");
console.log(`OK similar=${r.similar} up=${r.movedUp} down=${r.movedDown} neutral=${r.neutral} score=${r.score}/100 guidance=${r.guidance} dir=${r.direction} rr=${r.riskReward}`);
