/*
 * PIT STRATEGY · what kind of market is this?
 * Classifies a market snapshot as trending or ranging based on the
 * 14‑period ADX indicator using the full Wilder smoothing method.
 *   ADX >= 20 → trending
 *   ADX < 20 → ranging
 *   fewer than 28 candles → unknown
 */
import type { Snapshot } from "./racer.js";

export type Regime = "trending" | "ranging" | "unknown";

/**
 * Calculate the ADX(14) for the whole snapshot and return the latest value.
 * The function follows the classic Wilder approach:
 *   1. Compute True Range (TR), +DM and -DM for each period.
 *   2. Smooth each series with a 14‑period Wilder moving average.
 *   3. For each smoothed step calculate DX.
 *   4. Smooth DX into ADX (again Wilder average).
 *   5. Use the final ADX value to decide the regime.
 */
export function regimeOf(snap: Snapshot): Regime {
  const candles = snap.candles;
  // Need at least 14 periods for the first smoothing and another 14 for ADX smoothing
  if (candles.length < 28) return "unknown";

  const period = 14;
  const closes = candles.map(c => c.c);
  const highs = candles.map(c => c.h);
  const lows = candles.map(c => c.l);

  const tr: number[] = [];
  const plusDM: number[] = [];
  const minusDM: number[] = [];

  // Step 1: raw TR, +DM, -DM for each interval (starting from i = 1)
  for (let i = 1; i < candles.length; i++) {
    const high = highs[i];
    const low = lows[i];
    const prevClose = closes[i - 1];
    const prevHigh = highs[i - 1];
    const prevLow = lows[i - 1];

    const trVal = Math.max(
      high - low,
      Math.abs(high - prevClose),
      Math.abs(low - prevClose)
    );
    tr.push(trVal);

    const upMove = high - prevHigh;
    const downMove = prevLow - low;
    plusDM.push(upMove > downMove && upMove > 0 ? upMove : 0);
    minusDM.push(downMove > upMove && downMove > 0 ? downMove : 0);
  }

  // Step 2: smooth TR, +DM, -DM using Wilder's method
  const smoothedTR: number[] = [];
  const smoothedPlusDM: number[] = [];
  const smoothedMinusDM: number[] = [];

  // initial sums for first period, then convert to averages
  let trSum = tr.slice(0, period).reduce((a, b) => a + b, 0) / period;
  let plusSum = plusDM.slice(0, period).reduce((a, b) => a + b, 0) / period;
  let minusSum = minusDM.slice(0, period).reduce((a, b) => a + b, 0) / period;

  smoothedTR[period - 1] = trSum;
  smoothedPlusDM[period - 1] = plusSum;
  smoothedMinusDM[period - 1] = minusSum;

  for (let i = period; i < tr.length; i++) {
    trSum = (trSum * (period - 1) + tr[i]) / period;
    plusSum = (plusSum * (period - 1) + plusDM[i]) / period;
    minusSum = (minusSum * (period - 1) + minusDM[i]) / period;
    smoothedTR[i] = trSum;
    smoothedPlusDM[i] = plusSum;
    smoothedMinusDM[i] = minusSum;
  }

  // Step 3: calculate DX for each period where we have smoothed values
  const dx: number[] = [];
  for (let i = period - 1; i < tr.length; i++) {
    const plusDI = (smoothedPlusDM[i] / smoothedTR[i]) * 100;
    const minusDI = (smoothedMinusDM[i] / smoothedTR[i]) * 100;
    const diff = Math.abs(plusDI - minusDI);
    const sum = plusDI + minusDI;
    dx[i] = sum === 0 ? 0 : (diff / sum) * 100;
  }

  // Step 4: smooth DX into ADX using Wilder smoothing
  // First ADX is simple average of first 'period' DX values starting at index period-1
  const startIdx = period - 1; // first DX index
  const firstADX = dx.slice(startIdx, startIdx + period).reduce((a, b) => a + b, 0) / period;
  const adx: number[] = [];
  adx[startIdx + period - 1] = firstADX;

  for (let i = startIdx + period; i < dx.length; i++) {
    const prev = adx[i - 1];
    adx[i] = (prev * (period - 1) + dx[i]) / period;
  }

  // Latest ADX value is the last defined element in the adx array
  const latestADX = adx[adx.length - 1];
  if (latestADX === undefined) return "unknown";

  return latestADX >= 20 ? "trending" : "ranging";
}
