/*
 * PIT STRATEGY · what kind of market is this?
 * Classifies a market snapshot as trending, ranging or volatile based on the
 * 14‑period ADX indicator.  The thresholds come from the agent description:
 *   ADX > 22  → trending
 *   ADX < 18  → ranging
 *   otherwise → volatile
 */
import type { Snapshot } from "./racer.js";

export type Regime = "trending" | "ranging" | "volatile" | "unknown";

/**
 * Simple 14‑period ADX calculation.
 * The function expects the snapshot to contain at least 15 candles (the first
 * candle is used as the starting point for the smoothing).
 */
export function regimeOf(snap: Snapshot): Regime {
  const candles = snap.candles;
  if (candles.length < 15) return "unknown";

  const period = 14;
  const closes = candles.map(c => c.c);
  const highs = candles.map(c => c.h);
  const lows = candles.map(c => c.l);

  const tr: number[] = [];
  const plusDM: number[] = [];
  const minusDM: number[] = [];

  for (let i = 1; i < candles.length; i++) {
    const tr1 = Math.max(highs[i] - lows[i], Math.abs(highs[i] - closes[i - 1]), Math.abs(lows[i] - closes[i - 1]));
    tr.push(tr1);
    const upMove = highs[i] - highs[i - 1];
    const downMove = lows[i - 1] - lows[i];
    plusDM.push(upMove > downMove && upMove > 0 ? upMove : 0);
    minusDM.push(downMove > upMove && downMove > 0 ? downMove : 0);
  }

  // Wilder smoothing
  const smoothedTR = tr.slice(0, period).reduce((a, b) => a + b, 0);
  const smoothedPlusDM = plusDM.slice(0, period).reduce((a, b) => a + b, 0);
  const smoothedMinusDM = minusDM.slice(0, period).reduce((a, b) => a + b, 0);

  const plusDI = (smoothedPlusDM / smoothedTR) * 100;
  const minusDI = (smoothedMinusDM / smoothedTR) * 100;
  const dx = Math.abs(plusDI - minusDI) / (plusDI + minusDI) * 100;
  const adx = dx; // first ADX value (no further smoothing for simplicity)

  if (adx > 22) return "trending";
  if (adx < 18) return "ranging";
  return "volatile";
}
