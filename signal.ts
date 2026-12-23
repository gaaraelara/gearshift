/*
 * ENGINE · the signal: what makes your racer move.
 * Implements the strategy described in the project description.
 * Uses the regime (Trend or Range) and technical indicators to produce a Signal.
 */
import type { Snapshot } from "./racer.js";
import type { Regime } from "./regime.js";

export type Signal = { bias: "long" | "short" | "flat"; strength: number; reason: string };

// Helper functions for common indicators
function ema(values: number[], period: number): number {
  const k = 2 / (period + 1);
  let emaPrev = values[0];
  for (let i = 1; i < values.length; i++) {
    emaPrev = values[i] * k + emaPrev * (1 - k);
  }
  return emaPrev;
}

function sma(values: number[], period: number): number {
  const slice = values.slice(-period);
  return slice.reduce((a, b) => a + b, 0) / slice.length;
}

function stddev(values: number[], period: number): number {
  const slice = values.slice(-period);
  const m = slice.reduce((a, b) => a + b, 0) / slice.length;
  const variance = slice.reduce((a, b) => a + (b - m) ** 2, 0) / slice.length;
  return Math.sqrt(variance);
}

function rsi(values: number[], period: number): number {
  let gains = 0,
    losses = 0;
  for (let i = values.length - period; i < values.length - 1; i++) {
    const diff = values[i + 1] - values[i];
    if (diff > 0) gains += diff; else losses -= diff;
  }
  const avgGain = gains / period;
  const avgLoss = losses / period;
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

export function signal(snap: Snapshot, regime: Regime): Signal {
  const closes = snap.candles.map(c => c.c);
  const lastClose = closes[closes.length - 1];

  // Trend mode: EMA9 vs EMA21
  if (regime.type === "trend") {
    const ema9 = ema(closes, 9);
    const ema21 = ema(closes, 21);
    if (ema9 > ema21) {
      return { bias: "long", strength: 1, reason: "Trend mode: EMA9 above EMA21, bullish trend." };
    }
    if (ema9 < ema21) {
      return { bias: "short", strength: 1, reason: "Trend mode: EMA9 below EMA21, bearish trend." };
    }
    return { bias: "flat", strength: 0, reason: "Trend mode: EMAs equal, no clear direction." };
  }

  // Range mode: Bollinger Bands and RSI
  if (regime.type === "range") {
    const period = 20;
    const sma20 = sma(closes, period);
    const dev = stddev(closes, period);
    const lowerBand = sma20 - 2 * dev;
    const upperBand = sma20 + 2 * dev;
    const middleBand = sma20;
    const rsi14 = rsi(closes, 14);

    if (lastClose < lowerBand && rsi14 < 35) {
      return { bias: "long", strength: 1, reason: "Range mode: price below lower Bollinger Band and RSI14 < 35, oversold." };
    }
    if (lastClose > upperBand && rsi14 > 65) {
      return { bias: "short", strength: 1, reason: "Range mode: price above upper Bollinger Band and RSI14 > 65, overbought." };
    }
    // If price is between bands, aim for middle band exit but no new entry
    return { bias: "flat", strength: 0, reason: "Range mode: no entry conditions met; waiting for band breakout." };
  }

  // If regime is flat or unknown, stay flat
  return { bias: "flat", strength: 0, reason: `No active regime (${regime.type ?? "unknown"}), staying flat.` };
}
