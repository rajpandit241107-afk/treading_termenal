import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Type, Schema } from "@google/genai";

const responseSchema: Schema = {
    type: Type.OBJECT,
    properties: {
        reply: {
            type: Type.STRING,
            description:
                "Helpful response in the same language as the user (Hinglish or English).",
        },
        indicators: {
            type: Type.OBJECT,
            properties: {
                ema20: { type: Type.BOOLEAN },
                ema50: { type: Type.BOOLEAN },
                clearTargets: { type: Type.BOOLEAN },
            },
        },
        targets: {
            type: Type.ARRAY,
            items: {
                type: Type.OBJECT,
                properties: {
                    label: { type: Type.STRING },
                    price: { type: Type.NUMBER },
                    type: { type: Type.STRING },
                    probability: { type: Type.NUMBER },
                },
                required: ["label", "price"],
            },
        },
    },
    required: ["reply"],
};

const systemInstruction = `
You are a crypto chart assistant integrated with a live trading chart.
1. Reply naturally in Hinglish or English matching the user's message.
2. If the user asks to show/hide/add EMA 20 or EMA 50, set indicators.ema20 or indicators.ema50 accordingly.
3. If the user asks to clear/remove targets, set indicators.clearTargets = true.
4. If the user asks for price targets, support/resistance, or forecast, return realistic levels near the current price in "targets" and explain them clearly in "reply" with a brief note that targets are probability-based.
5. If the user is only asking a general question and didn't ask to change chart lines/EMAs, omit indicator toggles.
`;

export async function POST(req: NextRequest) {
    try {
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) {
            return NextResponse.json(
                { error: "GEMINI_API_KEY is missing in .env.local" },
                { status: 500 }
            );
        }

        const body = await req.json();
        const message: string = body?.message || body?.prompt || "";
        const symbol: string = body?.symbol || "BTCUSDT";
        const interval: string = body?.interval || "1m";
        const currentPrice: number | undefined = body?.currentPrice;

        const prompt = `
Symbol: ${symbol}
Interval: ${interval}
Current Price: ${currentPrice ?? "unknown"}
User Message: ${message}
`;

        const ai = new GoogleGenAI({ apiKey });
        const modelsToTry = ["gemini-3-flash-preview", "gemini-3.8-flash"];

        let response;
        let lastError: unknown;

        for (const modelName of modelsToTry) {
            for (let attempt = 0; attempt < 2; attempt++) {
                try {
                    response = await ai.models.generateContent({
                        model: modelName,
                        contents: prompt,
                        config: {
                            systemInstruction,
                            responseMimeType: "application/json",
                            responseSchema,
                            temperature: 0.3,
                        },
                    });
                    if (response?.text) break;
                    response = undefined;
                } catch (err) {
                    lastError = err;
                    await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
                }
            }
            if (response?.text) break;
        }

        if (!response?.text) {
            const lowerMsg = message.toLowerCase();
            const showEma20 =
                lowerMsg.includes("ema 20") || /\b20\b/.test(lowerMsg);
            const showEma50 =
                lowerMsg.includes("ema 50") || /\b50\b/.test(lowerMsg);
            const clearTargets =
                lowerMsg.includes("clear") ||
                lowerMsg.includes("hata") ||
                lowerMsg.includes("remove");
            const wantsTargets =
                lowerMsg.includes("target") ||
                lowerMsg.includes("support") ||
                lowerMsg.includes("resistance") ||
                lowerMsg.includes("hour");

            const rawPrice =
                body?.currentPrice ??
                body?.price ??
                body?.lastPrice ??
                body?.latestPrice;
            const basePrice =
                typeof rawPrice === "number" && !Number.isNaN(rawPrice)
                    ? rawPrice
                    : Number(rawPrice) || undefined;

            const fallbackTargets =
                wantsTargets && basePrice
                    ? [
                        {
                            label: "Target 1 (Upside)",
                            price: Number((basePrice * 1.005).toFixed(2)),
                            type: "target",
                            probability: 60,
                        },
                        {
                            label: "Target 2 (Extended)",
                            price: Number((basePrice * 1.01).toFixed(2)),
                            type: "target",
                            probability: 40,
                        },
                        {
                            label: "Support 1 (Downside)",
                            price: Number((basePrice * 0.995).toFixed(2)),
                            type: "support",
                            probability: 60,
                        },
                        {
                            label: "Support 2 (Key Level)",
                            price: Number((basePrice * 0.99).toFixed(2)),
                            type: "support",
                            probability: 40,
                        },
                    ]
                    : undefined;

            console.warn("All Gemini models busy/failed, using fallback:", lastError);

            return NextResponse.json({
                reply:
                    "Gemini servers par abhi high demand chal rahi hai, isliye fallback mode se response diya gaya hai (probability-based levels). Thodi der baad live Gemini analysis ke liye dubara try karein.",
                indicators: {
                    ...(showEma20 ? { ema20: true } : {}),
                    ...(showEma50 ? { ema50: true } : {}),
                    ...(clearTargets ? { clearTargets: true } : {}),
                },
                ...(fallbackTargets ? { targets: fallbackTargets } : {}),
            });
        }

        const parsed = JSON.parse(response.text);
        return NextResponse.json(parsed);
    } catch (error) {
        console.error("Analyze API error:", error);
        return NextResponse.json(
            { error: "Failed to analyze with Gemini. Check GEMINI_API_KEY." },
            { status: 500 }
        );
    }
}