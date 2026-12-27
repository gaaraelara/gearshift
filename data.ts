/*
 * AERODYNAMICS · market data for practice and backtests.
 * Candles, funding rates and open interest come from Hyperliquid's public API (no key needed).
 */
import type { Candle, Snapshot } from "./racer.js";

/**
 * Fetch 1‑hour candles for an asset.
 * @param asset   Coin name like "BTC".
 * @param interval Candle interval, default "1h" as required by the strategy.
 * @param days    How many days of history to request.
 * @returns Array of Candle objects ordered oldest‑first.
 */
export async function candles(asset: string, interval = "1h", days = 120): Promise<Candle[]> {
  const endTime = Date.now();
  const startTime = endTime - days * 864e5;
  const r = await fetch("https://api.hyperliquid.xyz/info", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      type: "candleSnapshot",
      req: { coin: asset, interval, startTime, endTime },
    }),
  });
  if (!r.ok) throw new Error(`market data answered ${r.status}`);
  const rows = (await r.json()) as { t: number; o: string; h: string; l: string; c: string; v: string }[];
  return rows.map(x => ({ t: x.t, o: +x.o, h: +x.h, l: +x.l, c: +x.c, v: +x.v }));
}

/**
 * Fetch the latest funding rate and open interest for an asset.
 * The Hyperliquid endpoint returns a list where the order matches the universe list.
 * We request the metaAndAssetCtxs payload and extract the values for the requested coin.
 */
export async function fundingAndOi(asset: string): Promise<{ funding: number; openInterest: number }> {
  const r = await fetch("https://api.hyperliquid.xyz/info", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "metaAndAssetCtxs" }),
  });
  if (!r.ok) throw new Error(`meta data answered ${r.status}`);
  const data = (await r.json()) as [
    { universe: { name: string }[] },
    {
      funding: string;
      openInterest: string;
      markPx: string;
      oraclePx: string;
      premium: string;
      dayNtlVlm: string;
      prevDayPx: string;
    }[]
  ];
  const universe = data[0].universe;
  const assetInfo = data[1];
  const idx = universe.findIndex(u => u.name === asset);
  if (idx === -1) throw new Error(`asset ${asset} not found in meta data`);
  const info = assetInfo[idx];
  return {
    funding: +info.funding,
    openInterest: +info.openInterest,
  };
}

/**
 * Build a full snapshot used by the racer: candles + latest funding & open interest.
 * The snapshot contains the most recent 200 candles (1‑hour each) and the current
 * funding rate and open interest values.
 */
export async function snapshot(asset: string, interval = "1h"): Promise<Snapshot> {
  const candlesArr = (await candles(asset, interval, 20)).slice(-200);
  const { funding, openInterest } = await fundingAndOi(asset);
  return { asset, interval, candles: candlesArr, funding, openInterest };
}
