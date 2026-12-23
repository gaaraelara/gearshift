import type { Snapshot } from "./racer.js";
import type { Regime } from "./regime.js";

export type Bias = "long" | "short" | "flat";
export type Signal = { bias: Bias; reason: string };

function ema(values: number[], period: number): number {
  const k = 2 / (period + 1);
  let out = values[0];
  for (let i = 1; i < values.length; i++) out = values[i] * k + out * (1 - k);
  return out;
}

// replays recent candles so a range trade stays open until the middle band
function rangeBias(closes: number[]): Bias {
  let pos: Bias = "flat";
  for (let i = Math.max(19, closes.length - 48); i < closes.length; i++) {
    const win = closes.slice(i - 19, i + 1);
    const mid = win.reduce((a, b) => a + b, 0) / 20;
    const sd = Math.sqrt(win.reduce((a, v) => a + (v - mid) ** 2, 0) / 20);
    let gain = 0;
    let loss = 0;
    for (let j = i - 13; j <= i; j++) {
      const d = closes[j] - closes[j - 1];
      if (d > 0) gain += d;
      else loss -= d;
    }
    const rsi = gain + loss === 0 ? 50 : (100 * gain) / (gain + loss);
    const c = closes[i];

    if (pos === "long" && c >= mid) pos = "flat";
    else if (pos === "short" && c <= mid) pos = "flat";

    if (pos === "flat") {
      if (c < mid - 2 * sd && rsi < 40) pos = "long";
      else if (c > mid + 2 * sd && rsi > 60) pos = "short";
    }
  }
  return pos;
}

export function signal(snap: Snapshot, regime: Regime): { bias: Bias; reason: string } {
  const closes = snap.candles.map((c) => c.c);
  if (regime === "unknown" || closes.length < 28) {
    return { bias: "flat", reason: "not enough data" };
  }

  if (regime === "trending") {
    const fast = ema(closes, 9);
    const slow = ema(closes, 21);
    if (fast > slow) return { bias: "long", reason: "trend: EMA9 above EMA21" };
    if (fast < slow) return { bias: "short", reason: "trend: EMA9 below EMA21" };
    return { bias: "flat", reason: "trend: EMAs equal" };
  }

  const bias = rangeBias(closes);
  return { bias, reason: bias === "flat" ? "range: no setup" : `range: ${bias} until middle band` };
}