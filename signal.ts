import type { Snapshot } from "./racer.js";
import { regimeOf, type Regime } from "./regime.js";

export type Bias = "long" | "short" | "flat";
export type Signal = { bias: Bias; reason: string };
type Mode = "trend" | "range";

function ema(values: number[], period: number): number {
  const k = 2 / (period + 1);
  let out = values[0];
  for (let i = 1; i < values.length; i++) out = values[i] * k + out * (1 - k);
  return out;
}

// replays recent candles so each trade keeps the exit rule of the mode that opened it
export function signal(snap: Snapshot, regime: Regime): Signal {
  const candles = snap.candles;
  const closes = candles.map((c) => c.c);
  if (regime === "unknown" || closes.length < 28) {
    return { bias: "flat", reason: "not enough data" };
  }

  let pos: Bias = "flat";
  let mode: Mode = "trend";

  for (let i = Math.max(27, closes.length - 72); i < closes.length; i++) {
    const now = i === closes.length - 1 ? regime : regimeOf({ ...snap, candles: candles.slice(0, i + 1) });
    const seen = closes.slice(0, i + 1);
    const diff = ema(seen, 9) - ema(seen, 21);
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

    if (pos !== "flat") {
      const done =
        mode === "trend"
          ? (pos === "long" && diff < 0) || (pos === "short" && diff > 0)
          : (pos === "long" && c >= mid) || (pos === "short" && c <= mid);
      if (done) pos = "flat";
    }

    if (pos === "flat") {
      if (now === "trending" && diff !== 0) {
        pos = diff > 0 ? "long" : "short";
        mode = "trend";
      } else if (now === "ranging") {
        if (c < mid - 2 * sd && rsi < 40) pos = "long";
        else if (c > mid + 2 * sd && rsi > 60) pos = "short";
        if (pos !== "flat") mode = "range";
      }
    }
  }

  return { bias: pos, reason: pos === "flat" ? "no setup" : `${mode}: holding ${pos}` };
}