/*
 * TEST TRACK · replays your racer on past candles.
 * Run it with: npm run backtest
 * This version adds realistic maker‑taker fees, calculates the worst drawdown
 * and uses a walk‑forward split: the first 150 candles are used for tuning
 * (ignored here) and the remaining candles are used for the final test.
 */
import { candles } from "./data.js";
import { decide } from "./racer.js";

const asset = process.argv[2] ?? "BTC";
const all = await candles(asset, "1h", 500); // 500 hours ≈ 21 days

// walk‑forward: first 150 candles for tuning, last 350 for testing
const tuningLength = 150;
const testCandles = all.slice(tuningLength);

const makerFee = 0.00025; // 0.025% maker
const takerFee = 0.0005;  // 0.05% taker

let equity = 1;
let maxEquity = 1;
let worstDrawdown = 0;
let wins = 0;
let trades = 0;

for (let i = 60; i < testCandles.length - 1; i++) {
  const snapshot = {
    asset,
    interval: "1h",
    candles: testCandles.slice(i - 60, i + 1),
  };
  const d = await decide(snapshot);
  if (d.action === "flat") continue;

  // price move from close of i to close of i+1
  const priceMove = (testCandles[i + 1].c - testCandles[i].c) / testCandles[i].c;
  const direction = d.action === "long" ? 1 : -1;
  const grossReturn = priceMove * direction * d.size;

  // apply fee: assume taker fee on entry, maker on exit
  const fee = Math.abs(grossReturn) * (takerFee + makerFee);
  const netReturn = grossReturn - fee;

  equity *= 1 + netReturn;
  trades++;
  if (grossReturn > 0) wins++;

  if (equity > maxEquity) maxEquity = equity;
  const drawdown = (maxEquity - equity) / maxEquity;
  if (drawdown > worstDrawdown) worstDrawdown = drawdown;
}

console.log(`
${asset} · ${trades} trades · win rate ${trades ? Math.round((wins / trades) * 100) : 0}% · return ${(equity - 1) * 100} % · worst drawdown ${(worstDrawdown * 100).toFixed(1)}%`);
