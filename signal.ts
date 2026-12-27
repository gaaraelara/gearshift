import type { Snapshot } from "./racer.js";
import { regimeOf, type Regime } from "./regime.js";

export type Bias = "long" | "short" | "flat";
export type Signal = { bias: Bias; reason: string };
type Mode = "trend" | "range";

const TAKE_ATR = 1.5; // take profit distance
const STOP_ATR = 1.0; // stop loss distance
const COOLDOWN = 3;   // candles to wait after a take profit or stop

function ema(values: number[], period: number): number {
  const k = 2 / (period + 1);
  let out = values[0];
  for (let i = 1; i < values.length; i++) out = values[i] * k + out * (1 - k);
  return out;
}

function atr(candles: Snapshot["candles"], i: number): number {
  let sum = 0;
  for (let j = i - 13; j <= i; j++) {
    const c = candles[j];
    const p = candles[j - 1].c;
    sum += Math.max(c.h - c.l, Math.abs(c.h - p), Math.abs(c.l - p));
  }
  return sum / 14;
}

// replays recent candles to know the open trade, its entry price and its exits
export function signal(snap: Snapshot, regime: Regime): Signal {
  const candles = snap.candles;
  const closes = candles.map((c) => c.c);
  if (regime === "unknown" || closes.length < 28) {
    return { bias: "flat", reason: "not enough data" };
  }

  let pos: Bias = "flat";
  let mode: Mode = "trend";
  let take = 0;
  let stop = 0;
  let wait = 0;
  let note = "no setup";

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

    note = "no setup";
    if (pos !== "flat") {
      const dir = pos === "long" ? 1 : -1;
      const hitStop = dir === 1 ? candles[i].l <= stop : candles[i].h >= stop;
      const hitTake = dir === 1 ? candles[i].h >= take : candles[i].l <= take;
      const turned = mode === "trend" ? diff * dir < 0 : (c - mid) * dir >= 0;
      if (hitStop || hitTake || turned) {
        pos = "flat";
        note = hitStop ? "stop loss" : hitTake ? "take profit" : "signal exit";
        if (hitStop || hitTake) {
          wait = COOLDOWN;
          continue;
        }
      }
    }

    if (wait > 0) {
      wait--;
      note = "cooling down";
      continue;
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
      if (pos !== "flat") {
        const dir = pos === "long" ? 1 : -1;
        const range = atr(candles, i);
        take = c + dir * TAKE_ATR * range;
        stop = c - dir * STOP_ATR * range;
      }
    }
  }

  return { bias: pos, reason: pos === "flat" ? note : `${mode}: ${pos}, take ${take.toPrecision(6)}, stop ${stop.toPrecision(6)}` };
}