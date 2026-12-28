import type { Snapshot } from "./racer.js";
import { regimeOf, type Regime } from "./regime.js";

export type Bias = "long" | "short" | "flat";
export type Signal = { bias: Bias; reason: string };

const MIN_GAP = 0.5;  // EMA 9 and 21 must be this many ATR apart to enter
const TAKE_ATR = 3;   // take profit distance
const STOP_ATR = 1.5; // stop loss distance
const COOLDOWN = 6;   // candles to wait after a take profit or stop
const LOCK_ATR = 1;   // after this much gain, move the stop to the entry price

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
  let entry = 0;
  let size = 0; // ATR at entry
  let take = 0;
  let stop = 0;
  let wait = 0;
  let note = "no setup";

  for (let i = Math.max(27, closes.length - 72); i < closes.length; i++) {
    const now = i === closes.length - 1 ? regime : regimeOf({ ...snap, candles: candles.slice(0, i + 1) });
    const seen = closes.slice(0, i + 1);
    const diff = ema(seen, 9) - ema(seen, 21);
    const c = closes[i];

    note = "no setup";
    if (pos !== "flat") {
      const dir = pos === "long" ? 1 : -1;
      const hitStop = dir === 1 ? candles[i].l <= stop : candles[i].h >= stop;
      const hitTake = dir === 1 ? candles[i].h >= take : candles[i].l <= take;
      const turned = diff * dir < 0;
      if (hitStop || hitTake || turned) {
        pos = "flat";
        note = hitStop ? "stop loss" : hitTake ? "take profit" : "signal exit";
        if (hitStop || hitTake) {
          wait = COOLDOWN;
          continue;
        }
      } else if (((dir === 1 ? candles[i].h : candles[i].l) - entry) * dir >= LOCK_ATR * size) {
        // lock in: the stop only moves in our favour, from the next candle
        stop = dir === 1 ? Math.max(stop, entry) : Math.min(stop, entry);
      }
    }

    if (wait > 0) {
      wait--;
      note = "cooling down";
      continue;
    }

    if (pos === "flat" && now === "trending") {
      const range = atr(candles, i);
      if (diff !== 0 && Math.abs(diff) >= MIN_GAP * range) {
        pos = diff > 0 ? "long" : "short";
        const dir = diff > 0 ? 1 : -1;
        entry = c;
        size = range;
        take = c + dir * TAKE_ATR * range;
        stop = c - dir * STOP_ATR * range;
      }
    }
  }

  return { bias: pos, reason: pos === "flat" ? note : `trend: ${pos}, take ${take.toPrecision(6)}, stop ${stop.toPrecision(6)}` };
}