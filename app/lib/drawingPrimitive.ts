import type {
    IChartApiBase,
    IPrimitivePaneRenderer,
    IPrimitivePaneView,
    ISeriesApi,
    ISeriesPrimitive,
    Logical,
    PrimitivePaneViewZOrder,
    SeriesAttachedParameter,
    SeriesType,
    Time,
} from "lightweight-charts";
import type { CanvasRenderingTarget2D } from "fancy-canvas";
import { formatPrice } from "./indicators";

export type ChartToolId =
    | "cursor"
    | "measure"
    | "dateRange"
    | "longPosition"
    | "shortPosition"
    | "trendline"
    | "extendedRay"
    | "horizontalLine"
    | "horizontalRay"
    | "verticalLine"
    | "parallelChannel"
    | "disjointChannel"
    | "regressionTrend"
    | "fibRetracement"
    | "fibExtension"
    | "fibChannel"
    | "fibTimeZone"
    | "pitchfork"
    | "rectangle"
    | "brush"
    | "arrow"
    | "callout"
    | "priceLabel"
    | "textNote";

export interface ChartAnchor {
    time: Time | null;
    logical: Logical;
    price: number;
}

export type ChartDrawing =
    | {
          id: string;
          type: "trendline" | "extendedRay" | "arrow";
          p1: ChartAnchor;
          p2: ChartAnchor;
          color: string;
      }
    | {
          id: string;
          type: "horizontalRay" | "horizontalLine" | "verticalLine";
          p1: ChartAnchor;
          color: string;
      }
    | {
          id: string;
          type: "parallelChannel" | "fibChannel";
          p1: ChartAnchor;
          p2: ChartAnchor;
          p3: ChartAnchor;
          color: string;
      }
    | {
          id: string;
          type: "disjointChannel";
          p1: ChartAnchor;
          p2: ChartAnchor;
          p3: ChartAnchor;
          p4: ChartAnchor;
          color: string;
      }
    | {
          id: string;
          type: "regressionTrend";
          p1: ChartAnchor;
          p2: ChartAnchor;
          slope: number;
          intercept: number;
          startLogical: number;
          stdDev: number;
          r2: number;
      }
    | {
          id: string;
          type: "fibRetracement" | "fibTimeZone" | "measure" | "dateRange" | "rectangle";
          p1: ChartAnchor;
          p2: ChartAnchor;
          /** Optional zone styling (e.g. Order Blocks); defaults keep user rectangles unchanged. */
          color?: string;
          label?: string;
          extendRight?: boolean;
      }
    | {
          id: string;
          type: "fibExtension" | "pitchfork";
          p1: ChartAnchor;
          p2: ChartAnchor;
          p3: ChartAnchor;
      }
    | {
          id: string;
          type: "longPosition" | "shortPosition";
          entry: ChartAnchor;
          targetPrice: number;
          stopPrice: number;
          endLogical: Logical;
      }
    | {
          id: string;
          type: "brush";
          points: ChartAnchor[];
          color: string;
      }
    | {
          id: string;
          type: "callout" | "priceLabel" | "textNote";
          p1: ChartAnchor;
          text: string;
      };

const FIB_RETRACE_LEVELS: readonly { ratio: number; label: string; color: string }[] = [
    { ratio: 0, label: "0.0%", color: "#94a3b8" },
    { ratio: 0.236, label: "23.6%", color: "#f87171" },
    { ratio: 0.382, label: "38.2%", color: "#34d399" },
    { ratio: 0.5, label: "50.0%", color: "#38bdf8" },
    { ratio: 0.618, label: "61.8%", color: "#fbbf24" },
    { ratio: 0.786, label: "78.6%", color: "#a78bfa" },
    { ratio: 1, label: "100.0%", color: "#94a3b8" },
];

const FIB_EXT_LEVELS: readonly { ratio: number; label: string; color: string }[] = [
    { ratio: 0, label: "0.0%", color: "#94a3b8" },
    { ratio: 0.618, label: "61.8%", color: "#38bdf8" },
    { ratio: 1, label: "100.0%", color: "#34d399" },
    { ratio: 1.272, label: "127.2%", color: "#fbbf24" },
    { ratio: 1.618, label: "161.8%", color: "#f59e0b" },
    { ratio: 2, label: "200.0%", color: "#a78bfa" },
    { ratio: 2.618, label: "261.8%", color: "#f472b6" },
];

const FIB_CHANNEL_RATIOS: readonly { ratio: number; color: string }[] = [
    { ratio: 0, color: "#38bdf8" },
    { ratio: 0.236, color: "#94a3b8" },
    { ratio: 0.382, color: "#34d399" },
    { ratio: 0.5, color: "#60a5fa" },
    { ratio: 0.618, color: "#fbbf24" },
    { ratio: 1, color: "#38bdf8" },
    { ratio: 1.618, color: "#a78bfa" },
];

const FIB_TIME_NUMS: readonly number[] = [0, 1, 2, 3, 5, 8, 13, 21, 34];

function formatDurationSeconds(sec: number): string {
    const abs = Math.max(0, Math.round(sec));
    const days = Math.floor(abs / 86400);
    const hours = Math.floor((abs % 86400) / 3600);
    const mins = Math.floor((abs % 3600) / 60);
    if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
    if (hours > 0) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
    return `${Math.max(1, mins)}m`;
}

function formatTimeShort(time: Time | null, logical: Logical): string {
    if (typeof time === "number") {
        const d = new Date(time * 1000);
        const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
        const dd = String(d.getUTCDate()).padStart(2, "0");
        const hh = String(d.getUTCHours()).padStart(2, "0");
        const min = String(d.getUTCMinutes()).padStart(2, "0");
        return `${mm}/${dd} ${hh}:${min}`;
    }
    return `Bar ${Math.round(logical as number)}`;
}

class DrawingPaneRenderer implements IPrimitivePaneRenderer {
    private readonly _primitive: ChartDrawingPrimitive;

    constructor(primitive: ChartDrawingPrimitive) {
        this._primitive = primitive;
    }

    draw(target: CanvasRenderingTarget2D): void {
        target.useMediaCoordinateSpace(({ context, mediaSize }) => {
            this._primitive.renderAll(
                context,
                mediaSize.width,
                mediaSize.height
            );
        });
    }
}

class DrawingPaneView implements IPrimitivePaneView {
    private readonly _renderer: DrawingPaneRenderer;

    constructor(primitive: ChartDrawingPrimitive) {
        this._renderer = new DrawingPaneRenderer(primitive);
    }

    zOrder(): PrimitivePaneViewZOrder {
        return "top";
    }

    renderer(): IPrimitivePaneRenderer {
        return this._renderer;
    }
}

export class ChartDrawingPrimitive implements ISeriesPrimitive<Time> {
    private _chart: IChartApiBase<Time> | null = null;
    private _series: ISeriesApi<SeriesType, Time> | null = null;
    private _requestUpdate: (() => void) | null = null;

    private _drawings: ChartDrawing[] = [];
    private _draft: ChartDrawing | null = null;
    private _currencySymbol = "$";
    private _hidden = false;
    private readonly _paneViews: readonly DrawingPaneView[];

    constructor() {
        this._paneViews = [new DrawingPaneView(this)];
    }

    attached(param: SeriesAttachedParameter<Time, SeriesType>): void {
        this._chart = param.chart;
        this._series = param.series;
        this._requestUpdate = param.requestUpdate;
    }

    detached(): void {
        this._chart = null;
        this._series = null;
        this._requestUpdate = null;
    }

    paneViews(): readonly IPrimitivePaneView[] {
        return this._paneViews;
    }

    setState(
        drawings: ChartDrawing[],
        draft: ChartDrawing | null,
        currencySymbol: string,
        hidden = false
    ): void {
        this._drawings = drawings;
        this._draft = draft;
        this._currencySymbol = currencySymbol;
        this._hidden = hidden;
        this._requestUpdate?.();
    }

    private anchorToPixel(
        anchor: ChartAnchor
    ): { x: number; y: number } | null {
        if (!this._chart || !this._series) return null;
        const y = this._series.priceToCoordinate(anchor.price);
        if (y === null) return null;

        const ts = this._chart.timeScale();
        let x: number | null = null;
        if (anchor.time !== null) {
            x = ts.timeToCoordinate(anchor.time);
        }
        if (x === null) {
            x = ts.logicalToCoordinate(anchor.logical);
        }
        if (x === null) return null;
        return { x, y };
    }

    private priceToY(price: number): number | null {
        if (!this._series) return null;
        return this._series.priceToCoordinate(price);
    }

    private logicalToX(logical: Logical): number | null {
        if (!this._chart) return null;
        return this._chart.timeScale().logicalToCoordinate(logical);
    }

    renderAll(
        ctx: CanvasRenderingContext2D,
        width: number,
        height: number
    ): void {
        if (!this._chart || !this._series) return;

        if (!this._hidden) {
            for (const item of this._drawings) {
                this.renderDrawing(ctx, width, height, item, false);
            }
        }
        if (this._draft) {
            this.renderDrawing(ctx, width, height, this._draft, true);
        }
    }

    private drawAnchorDot(
        ctx: CanvasRenderingContext2D,
        x: number,
        y: number,
        color: string
    ): void {
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = "#090d16";
        ctx.fill();
        ctx.lineWidth = 1.75;
        ctx.strokeStyle = color;
        ctx.stroke();
        ctx.restore();
    }

    private drawLabelPill(
        ctx: CanvasRenderingContext2D,
        text: string,
        x: number,
        y: number,
        borderColor: string,
        textColor = "#e2e8f0",
        bgColor = "rgba(11, 16, 27, 0.94)"
    ): void {
        ctx.save();
        ctx.font = "600 11px ui-monospace, SFMono-Regular, Menlo, monospace";
        const padX = 6;
        const boxH = 18;
        const textW = ctx.measureText(text).width;
        const boxW = textW + padX * 2;

        ctx.fillStyle = bgColor;
        ctx.strokeStyle = borderColor;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(x, y, boxW, boxH, 3);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = textColor;
        ctx.textBaseline = "middle";
        ctx.fillText(text, x + padX, y + boxH / 2 + 0.5);
        ctx.restore();
    }

    private renderDrawing(
        ctx: CanvasRenderingContext2D,
        width: number,
        height: number,
        item: ChartDrawing,
        isDraft: boolean
    ): void {
        ctx.save();
        if (isDraft) {
            ctx.globalAlpha = 0.85;
        }

        switch (item.type) {
            case "trendline": {
                const c1 = this.anchorToPixel(item.p1);
                const c2 = this.anchorToPixel(item.p2);
                if (!c1 || !c2) break;

                ctx.beginPath();
                if (isDraft) ctx.setLineDash([5, 4]);
                ctx.moveTo(c1.x, c1.y);
                ctx.lineTo(c2.x, c2.y);
                ctx.strokeStyle = item.color;
                ctx.lineWidth = 2;
                ctx.stroke();

                this.drawAnchorDot(ctx, c1.x, c1.y, item.color);
                this.drawAnchorDot(ctx, c2.x, c2.y, item.color);
                break;
            }

            case "extendedRay": {
                const c1 = this.anchorToPixel(item.p1);
                const c2 = this.anchorToPixel(item.p2);
                if (!c1 || !c2) break;

                let endX = c2.x;
                let endY = c2.y;
                const dx = c2.x - c1.x;
                const dy = c2.y - c1.y;
                if (Math.abs(dx) > 0.5) {
                    const targetX = dx >= 0 ? width : 0;
                    const slope = dy / dx;
                    endX = targetX;
                    endY = c1.y + slope * (targetX - c1.x);
                } else if (Math.abs(dy) > 0.5) {
                    endY = dy >= 0 ? height : 0;
                }

                ctx.beginPath();
                if (isDraft) ctx.setLineDash([5, 4]);
                ctx.moveTo(c1.x, c1.y);
                ctx.lineTo(endX, endY);
                ctx.strokeStyle = item.color;
                ctx.lineWidth = 2;
                ctx.stroke();

                this.drawAnchorDot(ctx, c1.x, c1.y, item.color);
                this.drawAnchorDot(ctx, c2.x, c2.y, item.color);
                break;
            }

            case "horizontalLine": {
                const y = this.priceToY(item.p1.price);
                if (y === null) break;

                ctx.beginPath();
                ctx.moveTo(0, y);
                ctx.lineTo(width, y);
                ctx.strokeStyle = item.color;
                ctx.lineWidth = 1.75;
                ctx.stroke();

                const label = `${this._currencySymbol}${formatPrice(
                    item.p1.price
                )}`;
                this.drawLabelPill(
                    ctx,
                    label,
                    10,
                    Math.max(6, y - 22),
                    item.color
                );
                break;
            }

            case "horizontalRay": {
                const c1 = this.anchorToPixel(item.p1);
                if (!c1) break;

                ctx.beginPath();
                ctx.setLineDash([6, 4]);
                ctx.moveTo(c1.x, c1.y);
                ctx.lineTo(width, c1.y);
                ctx.strokeStyle = item.color;
                ctx.lineWidth = 1.75;
                ctx.stroke();
                ctx.setLineDash([]);

                this.drawAnchorDot(ctx, c1.x, c1.y, item.color);
                const label = `${this._currencySymbol}${formatPrice(
                    item.p1.price
                )}`;
                const labelX = Math.max(8, Math.min(c1.x + 8, width - 110));
                const labelY = Math.max(6, c1.y - 22);
                this.drawLabelPill(ctx, label, labelX, labelY, item.color);
                break;
            }

            case "verticalLine": {
                const c1 = this.anchorToPixel(item.p1);
                if (!c1) break;

                ctx.beginPath();
                ctx.setLineDash([5, 4]);
                ctx.moveTo(c1.x, 0);
                ctx.lineTo(c1.x, height);
                ctx.strokeStyle = item.color;
                ctx.lineWidth = 1.5;
                ctx.stroke();
                ctx.setLineDash([]);

                const timeLabel = formatTimeShort(item.p1.time, item.p1.logical);
                const pillX = Math.max(8, Math.min(c1.x + 6, width - 105));
                this.drawLabelPill(ctx, timeLabel, pillX, 8, item.color);
                break;
            }

            case "parallelChannel": {
                const c1 = this.anchorToPixel(item.p1);
                const c2 = this.anchorToPixel(item.p2);
                if (!c1 || !c2) break;

                const denom =
                    (item.p2.logical as number) - (item.p1.logical as number);
                const ratio =
                    denom !== 0
                        ? ((item.p3.logical as number) -
                              (item.p1.logical as number)) /
                          denom
                        : 0;
                const basePriceAtP3 =
                    item.p1.price + ratio * (item.p2.price - item.p1.price);
                const deltaPrice = item.p3.price - basePriceAtP3;

                const y1Off = this.priceToY(item.p1.price + deltaPrice);
                const y2Off = this.priceToY(item.p2.price + deltaPrice);
                const y1Mid = this.priceToY(item.p1.price + deltaPrice / 2);
                const y2Mid = this.priceToY(item.p2.price + deltaPrice / 2);

                if (
                    y1Off === null ||
                    y2Off === null ||
                    y1Mid === null ||
                    y2Mid === null
                ) {
                    break;
                }

                ctx.beginPath();
                ctx.moveTo(c1.x, c1.y);
                ctx.lineTo(c2.x, c2.y);
                ctx.lineTo(c2.x, y2Off);
                ctx.lineTo(c1.x, y1Off);
                ctx.closePath();
                ctx.fillStyle = "rgba(56, 189, 248, 0.1)";
                ctx.fill();

                ctx.beginPath();
                if (isDraft) ctx.setLineDash([5, 4]);
                ctx.moveTo(c1.x, c1.y);
                ctx.lineTo(c2.x, c2.y);
                ctx.moveTo(c1.x, y1Off);
                ctx.lineTo(c2.x, y2Off);
                ctx.strokeStyle = item.color;
                ctx.lineWidth = 1.75;
                ctx.stroke();

                ctx.beginPath();
                ctx.setLineDash([4, 4]);
                ctx.moveTo(c1.x, y1Mid);
                ctx.lineTo(c2.x, y2Mid);
                ctx.strokeStyle = "rgba(56, 189, 248, 0.55)";
                ctx.lineWidth = 1;
                ctx.stroke();
                ctx.setLineDash([]);

                this.drawAnchorDot(ctx, c1.x, c1.y, item.color);
                this.drawAnchorDot(ctx, c2.x, c2.y, item.color);
                this.drawAnchorDot(ctx, c2.x, y2Off, item.color);
                break;
            }

            case "disjointChannel": {
                const c1 = this.anchorToPixel(item.p1);
                const c2 = this.anchorToPixel(item.p2);
                const c3 = this.anchorToPixel(item.p3);
                const c4 = this.anchorToPixel(item.p4);
                if (!c1 || !c2 || !c3 || !c4) break;

                ctx.beginPath();
                ctx.moveTo(c1.x, c1.y);
                ctx.lineTo(c2.x, c2.y);
                ctx.lineTo(c4.x, c4.y);
                ctx.lineTo(c3.x, c3.y);
                ctx.closePath();
                ctx.fillStyle = "rgba(168, 85, 247, 0.11)";
                ctx.fill();

                ctx.beginPath();
                if (isDraft) ctx.setLineDash([5, 4]);
                ctx.moveTo(c1.x, c1.y);
                ctx.lineTo(c2.x, c2.y);
                ctx.moveTo(c3.x, c3.y);
                ctx.lineTo(c4.x, c4.y);
                ctx.strokeStyle = item.color;
                ctx.lineWidth = 1.75;
                ctx.stroke();

                ctx.beginPath();
                ctx.setLineDash([4, 4]);
                ctx.moveTo((c1.x + c3.x) / 2, (c1.y + c3.y) / 2);
                ctx.lineTo((c2.x + c4.x) / 2, (c2.y + c4.y) / 2);
                ctx.strokeStyle = "rgba(168, 85, 247, 0.55)";
                ctx.lineWidth = 1;
                ctx.stroke();
                ctx.setLineDash([]);

                this.drawAnchorDot(ctx, c1.x, c1.y, item.color);
                this.drawAnchorDot(ctx, c2.x, c2.y, item.color);
                this.drawAnchorDot(ctx, c3.x, c3.y, item.color);
                this.drawAnchorDot(ctx, c4.x, c4.y, item.color);
                break;
            }

            case "regressionTrend": {
                const c1 = this.anchorToPixel(item.p1);
                const c2 = this.anchorToPixel(item.p2);
                if (!c1 || !c2) break;

                const l1 = Math.min(
                    item.p1.logical as number,
                    item.p2.logical as number
                );
                const l2 = Math.max(
                    item.p1.logical as number,
                    item.p2.logical as number
                );
                const span = l2 - item.startLogical;
                const pStart = item.intercept;
                const pEnd = item.intercept + item.slope * span;

                const xStart = this.logicalToX(l1 as Logical);
                const xEnd = this.logicalToX(l2 as Logical);
                if (xStart === null || xEnd === null) break;

                const yMid1 = this.priceToY(pStart);
                const yMid2 = this.priceToY(pEnd);
                const yUp1 = this.priceToY(pStart + item.stdDev * 2);
                const yUp2 = this.priceToY(pEnd + item.stdDev * 2);
                const yDn1 = this.priceToY(pStart - item.stdDev * 2);
                const yDn2 = this.priceToY(pEnd - item.stdDev * 2);

                if (
                    yMid1 === null ||
                    yMid2 === null ||
                    yUp1 === null ||
                    yUp2 === null ||
                    yDn1 === null ||
                    yDn2 === null
                ) {
                    break;
                }

                ctx.beginPath();
                ctx.moveTo(xStart, yUp1);
                ctx.lineTo(xEnd, yUp2);
                ctx.lineTo(xEnd, yDn2);
                ctx.lineTo(xStart, yDn1);
                ctx.closePath();
                ctx.fillStyle = "rgba(20, 184, 166, 0.1)";
                ctx.fill();

                ctx.beginPath();
                ctx.moveTo(xStart, yUp1);
                ctx.lineTo(xEnd, yUp2);
                ctx.moveTo(xStart, yDn1);
                ctx.lineTo(xEnd, yDn2);
                ctx.strokeStyle = "#14b8a6";
                ctx.lineWidth = 1.5;
                ctx.stroke();

                ctx.beginPath();
                ctx.setLineDash([5, 4]);
                ctx.moveTo(xStart, yMid1);
                ctx.lineTo(xEnd, yMid2);
                ctx.strokeStyle = "#5eead4";
                ctx.lineWidth = 1.5;
                ctx.stroke();
                ctx.setLineDash([]);

                this.drawLabelPill(
                    ctx,
                    `Reg ±2σ · R² ${item.r2.toFixed(2)}`,
                    Math.max(8, Math.min(xStart + 6, width - 140)),
                    Math.max(8, Math.min(yUp1, yUp2) - 22),
                    "#14b8a6",
                    "#99f6e4"
                );
                break;
            }

            case "fibRetracement": {
                const c1 = this.anchorToPixel(item.p1);
                const c2 = this.anchorToPixel(item.p2);
                if (!c1 || !c2) break;

                const xLeft = Math.min(c1.x, c2.x);
                const xRight = Math.max(c1.x, c2.x, xLeft + 160);

                ctx.beginPath();
                ctx.setLineDash([4, 4]);
                ctx.moveTo(c1.x, c1.y);
                ctx.lineTo(c2.x, c2.y);
                ctx.strokeStyle = "rgba(148, 163, 184, 0.65)";
                ctx.lineWidth = 1;
                ctx.stroke();
                ctx.setLineDash([]);

                const y382 = this.priceToY(
                    item.p2.price + (item.p1.price - item.p2.price) * 0.382
                );
                const y618 = this.priceToY(
                    item.p2.price + (item.p1.price - item.p2.price) * 0.618
                );
                if (y382 !== null && y618 !== null) {
                    ctx.fillStyle = "rgba(251, 191, 36, 0.08)";
                    ctx.fillRect(
                        xLeft,
                        Math.min(y382, y618),
                        xRight - xLeft,
                        Math.abs(y618 - y382)
                    );
                }

                for (const fib of FIB_RETRACE_LEVELS) {
                    const price =
                        item.p2.price +
                        (item.p1.price - item.p2.price) * fib.ratio;
                    const y = this.priceToY(price);
                    if (y === null) continue;

                    ctx.beginPath();
                    ctx.moveTo(xLeft, y);
                    ctx.lineTo(xRight, y);
                    ctx.strokeStyle = fib.color;
                    ctx.lineWidth =
                        fib.ratio === 0.618 || fib.ratio === 0.5 ? 1.5 : 1;
                    ctx.stroke();

                    ctx.font =
                        "600 10px ui-monospace, SFMono-Regular, Menlo, monospace";
                    ctx.fillStyle = fib.color;
                    ctx.textBaseline = "bottom";
                    ctx.fillText(
                        `${fib.label} (${this._currencySymbol}${formatPrice(
                            price
                        )})`,
                        xLeft + 4,
                        y - 2
                    );
                }

                this.drawAnchorDot(ctx, c1.x, c1.y, "#e2e8f0");
                this.drawAnchorDot(ctx, c2.x, c2.y, "#e2e8f0");
                break;
            }

            case "fibExtension": {
                const c1 = this.anchorToPixel(item.p1);
                const c2 = this.anchorToPixel(item.p2);
                const c3 = this.anchorToPixel(item.p3);
                if (!c1 || !c2 || !c3) break;

                ctx.beginPath();
                ctx.setLineDash([4, 4]);
                ctx.moveTo(c1.x, c1.y);
                ctx.lineTo(c2.x, c2.y);
                ctx.lineTo(c3.x, c3.y);
                ctx.strokeStyle = "rgba(148, 163, 184, 0.7)";
                ctx.lineWidth = 1.25;
                ctx.stroke();
                ctx.setLineDash([]);

                const swingDelta = item.p2.price - item.p1.price;
                const xLeft = c3.x;
                const xRight = Math.max(c3.x + 180, Math.min(width - 12, c3.x + 260));

                for (const fib of FIB_EXT_LEVELS) {
                    const price = item.p3.price + swingDelta * fib.ratio;
                    const y = this.priceToY(price);
                    if (y === null) continue;

                    ctx.beginPath();
                    ctx.moveTo(xLeft, y);
                    ctx.lineTo(xRight, y);
                    ctx.strokeStyle = fib.color;
                    ctx.lineWidth = fib.ratio === 1.618 ? 1.5 : 1;
                    ctx.stroke();

                    ctx.font =
                        "600 10px ui-monospace, SFMono-Regular, Menlo, monospace";
                    ctx.fillStyle = fib.color;
                    ctx.textBaseline = "bottom";
                    ctx.fillText(
                        `Ext ${fib.label} (${this._currencySymbol}${formatPrice(
                            price
                        )})`,
                        xLeft + 4,
                        y - 2
                    );
                }

                this.drawAnchorDot(ctx, c1.x, c1.y, "#e2e8f0");
                this.drawAnchorDot(ctx, c2.x, c2.y, "#e2e8f0");
                this.drawAnchorDot(ctx, c3.x, c3.y, "#fbbf24");
                break;
            }

            case "fibChannel": {
                const c1 = this.anchorToPixel(item.p1);
                const c2 = this.anchorToPixel(item.p2);
                if (!c1 || !c2) break;

                const denom =
                    (item.p2.logical as number) - (item.p1.logical as number);
                const ratio =
                    denom !== 0
                        ? ((item.p3.logical as number) -
                              (item.p1.logical as number)) /
                          denom
                        : 0;
                const basePriceAtP3 =
                    item.p1.price + ratio * (item.p2.price - item.p1.price);
                const deltaPrice = item.p3.price - basePriceAtP3;

                for (const lvl of FIB_CHANNEL_RATIOS) {
                    const y1 = this.priceToY(
                        item.p1.price + deltaPrice * lvl.ratio
                    );
                    const y2 = this.priceToY(
                        item.p2.price + deltaPrice * lvl.ratio
                    );
                    if (y1 === null || y2 === null) continue;

                    ctx.beginPath();
                    if (lvl.ratio !== 0 && lvl.ratio !== 1) {
                        ctx.setLineDash([4, 3]);
                    }
                    ctx.moveTo(c1.x, y1);
                    ctx.lineTo(c2.x, y2);
                    ctx.strokeStyle = lvl.color;
                    ctx.lineWidth =
                        lvl.ratio === 0 || lvl.ratio === 1 ? 1.5 : 1;
                    ctx.stroke();
                    ctx.setLineDash([]);

                    ctx.font =
                        "600 10px ui-monospace, SFMono-Regular, Menlo, monospace";
                    ctx.fillStyle = lvl.color;
                    ctx.textBaseline = "bottom";
                    ctx.fillText(
                        `${(lvl.ratio * 100).toFixed(1)}%`,
                        c2.x + 4,
                        y2
                    );
                }

                this.drawAnchorDot(ctx, c1.x, c1.y, "#38bdf8");
                this.drawAnchorDot(ctx, c2.x, c2.y, "#38bdf8");
                break;
            }

            case "fibTimeZone": {
                const c1 = this.anchorToPixel(item.p1);
                const c2 = this.anchorToPixel(item.p2);
                if (!c1 || !c2) break;

                const l1 = item.p1.logical as number;
                const l2 = item.p2.logical as number;
                const step = Math.max(1, Math.round(Math.abs(l2 - l1)));
                const dir = l2 >= l1 ? 1 : -1;

                for (const fibNum of FIB_TIME_NUMS) {
                    const targetLogical = (l1 + dir * step * fibNum) as Logical;
                    const x = this.logicalToX(targetLogical);
                    if (x === null || x < 0 || x > width) continue;

                    ctx.beginPath();
                    ctx.setLineDash([4, 4]);
                    ctx.moveTo(x, 0);
                    ctx.lineTo(x, height);
                    ctx.strokeStyle =
                        fibNum === 0 || fibNum === 1
                            ? "#38bdf8"
                            : "rgba(251, 191, 36, 0.7)";
                    ctx.lineWidth = 1.25;
                    ctx.stroke();
                    ctx.setLineDash([]);

                    this.drawLabelPill(
                        ctx,
                        `${fibNum}`,
                        Math.min(x + 3, width - 34),
                        8,
                        fibNum === 0 || fibNum === 1 ? "#38bdf8" : "#fbbf24"
                    );
                }

                this.drawAnchorDot(ctx, c1.x, c1.y, "#38bdf8");
                this.drawAnchorDot(ctx, c2.x, c2.y, "#fbbf24");
                break;
            }

            case "pitchfork": {
                const c1 = this.anchorToPixel(item.p1);
                const c2 = this.anchorToPixel(item.p2);
                const c3 = this.anchorToPixel(item.p3);
                if (!c1 || !c2 || !c3) break;

                const l1 = item.p1.logical as number;
                const l2 = item.p2.logical as number;
                const l3 = item.p3.logical as number;
                const mLogical = (l2 + l3) / 2;
                const mPrice = (item.p2.price + item.p3.price) / 2;

                const dL = mLogical - l1;
                const dP = mPrice - item.p1.price;
                const extFactor = Math.abs(dL) > 0.1 ? 3.0 : 1;
                const endMedL = (l1 + dL * extFactor) as Logical;
                const endMedP = item.p1.price + dP * extFactor;

                const endUpL = (l2 + dL * extFactor) as Logical;
                const endUpP = item.p2.price + dP * extFactor;

                const endDnL = (l3 + dL * extFactor) as Logical;
                const endDnP = item.p3.price + dP * extFactor;

                const xMedEnd = this.logicalToX(endMedL);
                const yMedEnd = this.priceToY(endMedP);
                const xUpEnd = this.logicalToX(endUpL);
                const yUpEnd = this.priceToY(endUpP);
                const xDnEnd = this.logicalToX(endDnL);
                const yDnEnd = this.priceToY(endDnP);
                const xMid = this.logicalToX(mLogical as Logical);
                const yMid = this.priceToY(mPrice);

                if (
                    xMedEnd === null ||
                    yMedEnd === null ||
                    xUpEnd === null ||
                    yUpEnd === null ||
                    xDnEnd === null ||
                    yDnEnd === null ||
                    xMid === null ||
                    yMid === null
                ) {
                    break;
                }

                // Shaded pitchfork zones
                ctx.beginPath();
                ctx.moveTo(c2.x, c2.y);
                ctx.lineTo(xUpEnd, yUpEnd);
                ctx.lineTo(xDnEnd, yDnEnd);
                ctx.lineTo(c3.x, c3.y);
                ctx.closePath();
                ctx.fillStyle = "rgba(56, 189, 248, 0.08)";
                ctx.fill();

                // P2-P3 handle line
                ctx.beginPath();
                ctx.setLineDash([4, 4]);
                ctx.moveTo(c2.x, c2.y);
                ctx.lineTo(c3.x, c3.y);
                ctx.strokeStyle = "rgba(148, 163, 184, 0.65)";
                ctx.lineWidth = 1;
                ctx.stroke();
                ctx.setLineDash([]);

                // Median, Upper, Lower prongs
                ctx.beginPath();
                ctx.moveTo(c1.x, c1.y);
                ctx.lineTo(xMedEnd, yMedEnd);
                ctx.moveTo(c2.x, c2.y);
                ctx.lineTo(xUpEnd, yUpEnd);
                ctx.moveTo(c3.x, c3.y);
                ctx.lineTo(xDnEnd, yDnEnd);
                ctx.strokeStyle = "#38bdf8";
                ctx.lineWidth = 1.75;
                ctx.stroke();

                this.drawAnchorDot(ctx, c1.x, c1.y, "#fbbf24");
                this.drawAnchorDot(ctx, c2.x, c2.y, "#38bdf8");
                this.drawAnchorDot(ctx, c3.x, c3.y, "#38bdf8");
                break;
            }

            case "rectangle": {
                const c1 = this.anchorToPixel(item.p1);
                const c2 = this.anchorToPixel(item.p2);
                if (!c1 || !c2) break;

                const xMin = Math.min(c1.x, c2.x);
                const xMax = item.extendRight ? width : Math.max(c1.x, c2.x);
                const yMin = Math.min(c1.y, c2.y);
                const rectW = Math.abs(xMax - xMin);
                const rectH = Math.abs(c2.y - c1.y);
                const zoneColor = item.color ?? "#38bdf8";

                ctx.fillStyle = item.color
                    ? `${item.color}2e`
                    : "rgba(56, 189, 248, 0.12)";
                ctx.fillRect(xMin, yMin, rectW, rectH);
                ctx.strokeStyle = zoneColor;
                ctx.lineWidth = 1.5;
                if (isDraft) ctx.setLineDash([5, 4]);
                ctx.strokeRect(xMin, yMin, rectW, rectH);
                ctx.setLineDash([]);

                const hi = Math.max(item.p1.price, item.p2.price);
                const lo = Math.min(item.p1.price, item.p2.price);
                this.drawLabelPill(
                    ctx,
                    item.label ??
                        `${this._currencySymbol}${formatPrice(lo)} – ${this._currencySymbol}${formatPrice(hi)}`,
                    Math.max(8, Math.min(xMin, width - 160)),
                    Math.max(6, yMin - 21),
                    zoneColor,
                    item.color ? "#f1f5f9" : "#bae6fd"
                );
                break;
            }

            case "brush": {
                if (item.points.length < 2) break;
                ctx.beginPath();
                let started = false;
                for (const pt of item.points) {
                    const px = this.anchorToPixel(pt);
                    if (!px) continue;
                    if (!started) {
                        ctx.moveTo(px.x, px.y);
                        started = true;
                    } else {
                        ctx.lineTo(px.x, px.y);
                    }
                }
                ctx.strokeStyle = item.color;
                ctx.lineWidth = 2.25;
                ctx.lineCap = "round";
                ctx.lineJoin = "round";
                ctx.stroke();
                break;
            }

            case "arrow": {
                const c1 = this.anchorToPixel(item.p1);
                const c2 = this.anchorToPixel(item.p2);
                if (!c1 || !c2) break;

                ctx.beginPath();
                ctx.moveTo(c1.x, c1.y);
                ctx.lineTo(c2.x, c2.y);
                ctx.strokeStyle = item.color;
                ctx.lineWidth = 2;
                ctx.stroke();

                const angle = Math.atan2(c2.y - c1.y, c2.x - c1.x);
                const headLen = 11;
                ctx.beginPath();
                ctx.moveTo(c2.x, c2.y);
                ctx.lineTo(
                    c2.x - headLen * Math.cos(angle - Math.PI / 6),
                    c2.y - headLen * Math.sin(angle - Math.PI / 6)
                );
                ctx.lineTo(
                    c2.x - headLen * Math.cos(angle + Math.PI / 6),
                    c2.y - headLen * Math.sin(angle + Math.PI / 6)
                );
                ctx.closePath();
                ctx.fillStyle = item.color;
                ctx.fill();

                this.drawAnchorDot(ctx, c1.x, c1.y, item.color);
                break;
            }

            case "measure":
            case "dateRange": {
                const c1 = this.anchorToPixel(item.p1);
                const c2 = this.anchorToPixel(item.p2);
                if (!c1 || !c2) break;

                const isDateOnly = item.type === "dateRange";
                const delta = item.p2.price - item.p1.price;
                const pct =
                    item.p1.price !== 0 ? (delta / item.p1.price) * 100 : 0;
                const bars = Math.abs(
                    Math.round(
                        (item.p2.logical as number) -
                            (item.p1.logical as number)
                    )
                );
                const isUp = delta >= 0;
                const accent = isDateOnly
                    ? "#38bdf8"
                    : isUp
                      ? "#10b981"
                      : "#ef4444";
                const fill = isDateOnly
                    ? "rgba(56, 189, 248, 0.12)"
                    : isUp
                      ? "rgba(16, 185, 129, 0.14)"
                      : "rgba(239, 68, 68, 0.14)";

                const xMin = Math.min(c1.x, c2.x);
                const yMin = isDateOnly ? 0 : Math.min(c1.y, c2.y);
                const rectW = Math.abs(c2.x - c1.x);
                const rectH = isDateOnly ? height : Math.abs(c2.y - c1.y);

                ctx.fillStyle = fill;
                ctx.fillRect(xMin, yMin, rectW, rectH);
                ctx.strokeStyle = accent;
                ctx.lineWidth = 1;
                ctx.strokeRect(xMin, yMin, rectW, rectH);

                if (isDateOnly) {
                    ctx.beginPath();
                    ctx.setLineDash([4, 3]);
                    ctx.moveTo(c1.x, c1.y);
                    ctx.lineTo(c2.x, c1.y);
                    ctx.stroke();
                    ctx.setLineDash([]);
                } else {
                    ctx.beginPath();
                    ctx.setLineDash([4, 3]);
                    ctx.moveTo(c1.x, c1.y);
                    ctx.lineTo(c2.x, c2.y);
                    ctx.stroke();
                    ctx.setLineDash([]);
                }

                const sign = delta >= 0 ? "+" : "-";
                const durText =
                    typeof item.p1.time === "number" &&
                    typeof item.p2.time === "number"
                        ? formatDurationSeconds(
                              Math.abs(item.p2.time - item.p1.time)
                          )
                        : `${bars} bars`;
                const line1 = isDateOnly
                    ? `${bars} ${bars === 1 ? "bar" : "bars"} · ${durText}`
                    : `${sign}${this._currencySymbol}${formatPrice(
                          Math.abs(delta)
                      )} (${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%)`;
                const line2 = isDateOnly
                    ? `${formatTimeShort(item.p1.time, item.p1.logical)} → ${formatTimeShort(
                          item.p2.time,
                          item.p2.logical
                      )}`
                    : `${bars} ${bars === 1 ? "bar" : "bars"} · ${durText}`;

                ctx.font =
                    "600 11px ui-monospace, SFMono-Regular, Menlo, monospace";
                const w1 = ctx.measureText(line1).width;
                const w2 = ctx.measureText(line2).width;
                const boxW = Math.max(w1, w2) + 16;
                const boxH = 38;
                const boxX = Math.max(
                    8,
                    Math.min((c1.x + c2.x) / 2 - boxW / 2, width - boxW - 8)
                );
                const rawY = isDateOnly
                    ? Math.max(12, Math.min(c1.y - boxH - 12, height - boxH - 12))
                    : isUp
                      ? yMin - boxH - 8
                      : yMin + rectH + 8;
                const boxY = Math.max(8, Math.min(rawY, height - boxH - 8));

                ctx.fillStyle = "rgba(11, 16, 27, 0.96)";
                ctx.strokeStyle = accent;
                ctx.lineWidth = 1.25;
                ctx.beginPath();
                ctx.roundRect(boxX, boxY, boxW, boxH, 4);
                ctx.fill();
                ctx.stroke();

                ctx.fillStyle = accent;
                ctx.textBaseline = "top";
                ctx.fillText(line1, boxX + 8, boxY + 6);
                ctx.fillStyle = "#94a3b8";
                ctx.fillText(line2, boxX + 8, boxY + 21);

                this.drawAnchorDot(ctx, c1.x, c1.y, accent);
                this.drawAnchorDot(ctx, c2.x, c2.y, accent);
                break;
            }

            case "longPosition":
            case "shortPosition": {
                const cEntry = this.anchorToPixel(item.entry);
                const yTarget = this.priceToY(item.targetPrice);
                const yStop = this.priceToY(item.stopPrice);
                if (!cEntry || yTarget === null || yStop === null) break;

                const xEndRaw = this.logicalToX(item.endLogical);
                const x1 = cEntry.x;
                const x2 = Math.max(x1 + 125, xEndRaw ?? x1 + 145);
                const boxW = x2 - x1;

                const tpTop = Math.min(cEntry.y, yTarget);
                const tpH = Math.abs(yTarget - cEntry.y);
                ctx.fillStyle = "rgba(16, 185, 129, 0.18)";
                ctx.fillRect(x1, tpTop, boxW, tpH);
                ctx.strokeStyle = "#10b981";
                ctx.lineWidth = 1;
                ctx.strokeRect(x1, tpTop, boxW, tpH);

                const slTop = Math.min(cEntry.y, yStop);
                const slH = Math.abs(yStop - cEntry.y);
                ctx.fillStyle = "rgba(239, 68, 68, 0.18)";
                ctx.fillRect(x1, slTop, boxW, slH);
                ctx.strokeStyle = "#ef4444";
                ctx.lineWidth = 1;
                ctx.strokeRect(x1, slTop, boxW, slH);

                ctx.beginPath();
                ctx.moveTo(x1, cEntry.y);
                ctx.lineTo(x2, cEntry.y);
                ctx.strokeStyle = "#e2e8f0";
                ctx.lineWidth = 1.75;
                ctx.stroke();

                const entryP = item.entry.price;
                const tpPct =
                    entryP !== 0
                        ? ((item.targetPrice - entryP) / entryP) * 100
                        : 0;
                const slPct =
                    entryP !== 0
                        ? ((item.stopPrice - entryP) / entryP) * 100
                        : 0;
                const risk = Math.abs(entryP - item.stopPrice);
                const reward = Math.abs(item.targetPrice - entryP);
                const rr = risk > 0 ? reward / risk : 2;
                const tag = item.type === "longPosition" ? "LONG" : "SHORT";

                this.drawLabelPill(
                    ctx,
                    `TP ${this._currencySymbol}${formatPrice(
                        item.targetPrice
                    )} (${tpPct >= 0 ? "+" : ""}${tpPct.toFixed(2)}%)`,
                    x1 + 6,
                    item.type === "longPosition" ? tpTop + 4 : yTarget - 22,
                    "#10b981",
                    "#6ee7b7"
                );
                this.drawLabelPill(
                    ctx,
                    `${tag} ${this._currencySymbol}${formatPrice(
                        entryP
                    )} · R:R ${rr.toFixed(1)}`,
                    x1 + 6,
                    cEntry.y - 9,
                    "#64748b",
                    "#f8fafc"
                );
                this.drawLabelPill(
                    ctx,
                    `SL ${this._currencySymbol}${formatPrice(
                        item.stopPrice
                    )} (${slPct >= 0 ? "+" : ""}${slPct.toFixed(2)}%)`,
                    x1 + 6,
                    item.type === "longPosition" ? yStop - 22 : slTop + 4,
                    "#ef4444",
                    "#fca5a5"
                );
                break;
            }

            case "callout": {
                const c1 = this.anchorToPixel(item.p1);
                if (!c1) break;

                const labelText = item.text.trim()
                    ? `${item.text.trim()} · ${this._currencySymbol}${formatPrice(
                          item.p1.price
                      )}`
                    : `${this._currencySymbol}${formatPrice(item.p1.price)}`;

                const stemX = Math.min(width - 20, c1.x + 14);
                const stemY = Math.max(26, c1.y - 24);

                ctx.beginPath();
                ctx.moveTo(c1.x, c1.y);
                ctx.lineTo(stemX, stemY);
                ctx.strokeStyle = "#f59e0b";
                ctx.lineWidth = 1.5;
                ctx.stroke();

                this.drawAnchorDot(ctx, c1.x, c1.y, "#f59e0b");
                ctx.font =
                    "600 11px ui-monospace, SFMono-Regular, Menlo, monospace";
                const textW = ctx.measureText(labelText).width;
                const boxX = Math.max(8, Math.min(stemX, width - textW - 20));
                this.drawLabelPill(
                    ctx,
                    labelText,
                    boxX,
                    stemY - 18,
                    "#f59e0b",
                    "#fde68a"
                );
                break;
            }

            case "priceLabel": {
                const c1 = this.anchorToPixel(item.p1);
                if (!c1) break;
                const label = `${this._currencySymbol}${formatPrice(
                    item.p1.price
                )}`;
                this.drawAnchorDot(ctx, c1.x, c1.y, "#38bdf8");
                this.drawLabelPill(
                    ctx,
                    label,
                    Math.max(8, Math.min(c1.x + 10, width - 110)),
                    Math.max(6, Math.min(c1.y - 9, height - 24)),
                    "#38bdf8",
                    "#bae6fd"
                );
                break;
            }

            case "textNote": {
                const c1 = this.anchorToPixel(item.p1);
                if (!c1) break;
                const note = item.text.trim() || "Note";
                ctx.font =
                    "600 11px ui-monospace, SFMono-Regular, Menlo, monospace";
                const textW = ctx.measureText(note).width;
                this.drawLabelPill(
                    ctx,
                    note,
                    Math.max(8, Math.min(c1.x, width - textW - 18)),
                    Math.max(8, Math.min(c1.y - 9, height - 24)),
                    "#475569",
                    "#f1f5f9",
                    "rgba(15, 23, 42, 0.92)"
                );
                break;
            }
        }

        ctx.restore();
    }
}
