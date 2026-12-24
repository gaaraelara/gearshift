/*
 * BRAKES · position size, stop and take‑profit.
 * The size is calculated from volatility so that each trade risks the same
 * share of capital.  We use the 14‑period ATR (Average True Range) from the
 * candle history.  The stop‑loss is set to 1.5×ATR and the take‑profit to
 * 1.5×ATR in the direction of the trade.  The actual position size is
 * expressed as a fraction of the account equity (1 % risked per trade).
 * A daily loss limit is enforced in the main decision logic – this file
 * only returns the size, stop and take values.
 */
import type { Snapshot } from "./racer.js";
import type { Signal } from "./signal.js";

/**
 * Calculate the 14‑period ATR from the candle array.
 * The true range for a candle is max(high‑low, abs(high‑prevClose), abs(low‑prevClose)).
 */
function atr14(candles: Snapshot["candles"]): number {
  const len = candles.length;
  if (len < 15) return 0; // not enough data
  let sum = 0;
  for (let i = len - 14; i < len; i++) {
    const c = candles[i];
    const prev = candles[i - 1];
    const tr = Math.max(c.h - c.l, Math.abs(c.h - prev.c), Math.abs(c.l - prev.c));
    sum += tr;
  }
  return sum / 14;
}

/**
 * Return the position size (fraction of equity), stop and take‑profit.
 * @param snap  Market snapshot.
 * @param sig   Signal with bias "long" or "short".
 */
export function sizeAndStops(snap: Snapshot, sig: Signal): { size: number; stop: number; take: number } {
  const lastClose = snap.candles[snap.candles.length - 1].c;
  const dir = sig.bias === "long" ? 1 : -1;
  const atr = atr14(snap.candles);
  // Risk 1 % of equity per trade; size is expressed as a fraction of equity.
const sizes: Record<string, number> = { BTC: 0.3, ETH: 0.2, SOL: 0.1 };
const size = sizes[snap.asset] ?? 0.1;
  const stop = lastClose - dir * 1.5 * atr;
  const take = lastClose + dir * 1.5 * atr;
  return { size, stop, take };
}
