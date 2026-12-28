import type { Snapshot } from "./racer.js";
import type { Signal } from "./signal.js";

const MAX_SIZE: Record<string, number> = { BTC: 0.3, ETH: 0.2, SOL: 0.1 };

function atr14(candles: Snapshot["candles"]): number {
  if (candles.length < 15) return 0;
  let sum = 0;
  for (let i = candles.length - 14; i < candles.length; i++) {
    const c = candles[i];
    const p = candles[i - 1].c;
    sum += Math.max(c.h - c.l, Math.abs(c.h - p), Math.abs(c.l - p));
  }
  return sum / 14;
}

function ema(values: number[], period: number): number {
  const k = 2 / (period + 1);
  let out = values[0];
  for (let i = 1; i < values.length; i++) out = values[i] * k + out * (1 - k);
  return out;
}

// 1 = one third of the max size, 2 = two thirds, 3 = full
function step(snap: Snapshot, sig: Signal): number {
  const closes = snap.candles.map((c) => c.c);
  if (sig.reason.startsWith("range")) {
    const win = closes.slice(-20);
    const mean = win.reduce((a, b) => a + b, 0) / win.length;
    const sd = Math.sqrt(win.reduce((a, v) => a + (v - mean) ** 2, 0) / win.length);
    const far = sd === 0 ? 0 : Math.abs(closes[closes.length - 1] - mean) / sd;
    return far >= 2 ? 3 : far >= 1 ? 2 : 1;
  }
  const atr = atr14(snap.candles);
  const strength = atr === 0 ? 0 : Math.abs(ema(closes, 9) - ema(closes, 21)) / atr;
  return strength >= 1 ? 3 : strength >= 0.5 ? 2 : 1;
}

export function sizeAndStops(snap: Snapshot, sig: Signal): { size: number; stop: number; take: number } {
  const last = snap.candles[snap.candles.length - 1].c;
  const dir = sig.bias === "long" ? 1 : -1;
  const atr = atr14(snap.candles);
  const size = ((MAX_SIZE[snap.asset] ?? 0.1) * 2) / 3; // fixed size, so a restart never resizes an open trade
  return { size, stop: last - dir * atr, take: last + dir * 1.5 * atr };
}