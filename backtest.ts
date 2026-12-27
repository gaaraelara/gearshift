// Replays the live racer code on past 1h candles. Run: npx tsx backtest.ts
import { candles } from "./data.js";
import { decide } from "./racer.js";

const MARKETS = ["BTC", "ETH"];
const DAYS = 90;
const WINDOW = 200;   // same candle count the live bot gets
const FEE = 0.0005;   // 0.05% per trade, as in the Arena
const START = 10000;

const data: Record<string, Awaited<ReturnType<typeof candles>>> = {};
for (const m of MARKETS) data[m] = await candles(m, "1h", DAYS);
const n = Math.min(...MARKETS.map((m) => data[m].length));
for (const m of MARKETS) data[m] = data[m].slice(-n);

const book: Record<string, { target: number; units: number; pnl: number }> = {};
for (const m of MARKETS) book[m] = { target: 0, units: 0, pnl: 0 };

let equity = START, peak = START, drawdown = 0, fees = 0, orders = 0, wins = 0, losses = 0;
let weekStart = START;
const weeks: number[] = [];

function closeTrade(pnl: number) { if (pnl > 0) wins++; else losses++; }

for (let i = WINDOW - 1; i < n; i++) {
  // mark open positions to the new price
  for (const m of MARKETS) {
    const b = book[m];
    const move = b.units * (data[m][i].c - data[m][i - 1].c);
    equity += move;
    b.pnl += move;
  }
  for (const m of MARKETS) {
    const b = book[m];
    const price = data[m][i].c;
    const d = await decide({ asset: m, interval: "1h", candles: data[m].slice(i - WINDOW + 1, i + 1) });
    const size = Math.max(0, Math.min(1, Number(d.size) || 0));
    const target = Math.round((d.action === "long" ? size : d.action === "short" ? -size : 0) * 100) / 100;
    if (target === b.target) continue;

    const units = (target * equity) / price;
    const fee = Math.abs(units - b.units) * price * FEE;
    equity -= fee;
    fees += fee;
    orders++;

    const closing = b.target !== 0 && Math.sign(target) !== Math.sign(b.target);
    if (closing) { closeTrade(b.pnl - fee); b.pnl = 0; } else { b.pnl -= fee; }
    b.units = units;
    b.target = target;
  }
  peak = Math.max(peak, equity);
  drawdown = Math.max(drawdown, (peak - equity) / peak);
  if ((i - WINDOW + 2) % 168 === 0) { weeks.push((equity / weekStart - 1) * 100); weekStart = equity; }
}

const tested = n - WINDOW + 1;
const closed = wins + losses;
console.log(`Tested ${(tested / 24).toFixed(0)} days, markets ${MARKETS.join(" ")}`);
console.log(`Return: ${((equity / START - 1) * 100).toFixed(2)}%   end balance $${equity.toFixed(2)}`);
console.log(`Max drawdown: ${(drawdown * 100).toFixed(2)}%`);
console.log(`Closed trades: ${closed}   win rate: ${closed ? Math.round((wins / closed) * 100) : 0}%`);
console.log(`Orders: ${orders}   per week: ${(orders / (tested / 168)).toFixed(1)}   fees: $${fees.toFixed(2)}`);
console.log(`Weekly returns: ${weeks.map((w) => w.toFixed(2) + "%").join(", ")}`);