// Compares Gearshift settings on the same past period. Run: npx tsx compare.ts
import { candles } from "./data.js";
import { regimeOf } from "./regime.js";
import { sizeAndStops } from "./risk.js";

const ALL = ["BTC", "ETH", "SOL"];
const TEST_DAYS = 80;
const WINDOW = 200;
const START = 10000;

type Cfg = { name: string; take: number; stop: number; cool: number; gap: number; hold: boolean; ema50?: boolean; mom?: number; markets?: string[] };
const E: Cfg = { name: "E. trend kuat", take: 3, stop: 1.5, cool: 6, gap: 0.5, hold: false };
const H: Cfg = { ...E, name: "H. E + ukuran tetap (live)", hold: true };
const configs: Cfg[] = [
  E,
  H,
  { ...H, name: "I. momentum 6 jam, batas 0.5%", mom: 0.005 },
  { ...H, name: "J. momentum 6 jam, batas 1%", mom: 0.01 },
  { ...H, name: "K. H + filter EMA50", ema50: true },
  { ...H, name: "L. H + SOL", markets: ["BTC", "ETH", "SOL"] },
];

function ema(v: number[], p: number): number {
  const k = 2 / (p + 1);
  let out = v[0];
  for (let i = 1; i < v.length; i++) out = v[i] * k + out * (1 - k);
  return out;
}

function atr(cs: any[], i: number): number {
  let sum = 0;
  for (let j = i - 13; j <= i; j++) {
    const p = cs[j - 1].c;
    sum += Math.max(cs[j].h - cs[j].l, Math.abs(cs[j].h - p), Math.abs(cs[j].l - p));
  }
  return sum / 14;
}

// trend logic of signal.ts, or plain 6 hour momentum when cfg.mom is set
function signal(snap: any, cfg: Cfg) {
  const cs = snap.candles;
  const closes: number[] = cs.map((c: any) => c.c);
  if (regimeOf(snap) === "unknown") return { bias: "flat", reason: "" };
  if (cfg.mom) {
    const move = closes[closes.length - 1] / closes[closes.length - 7] - 1;
    return { bias: move > cfg.mom ? "long" : move < -cfg.mom ? "short" : "flat", reason: "trend" };
  }
  let pos = "flat", take = 0, stop = 0, wait = 0;
  for (let i = Math.max(27, closes.length - 72); i < closes.length; i++) {
    const now = regimeOf({ ...snap, candles: cs.slice(0, i + 1) });
    const seen = closes.slice(0, i + 1);
    const diff = ema(seen, 9) - ema(seen, 21);
    const c = closes[i];
    if (pos !== "flat") {
      const dir = pos === "long" ? 1 : -1;
      const hitStop = dir === 1 ? cs[i].l <= stop : cs[i].h >= stop;
      const hitTake = dir === 1 ? cs[i].h >= take : cs[i].l <= take;
      if (hitStop || hitTake || diff * dir < 0) {
        pos = "flat";
        if (hitStop || hitTake) { wait = cfg.cool; continue; }
      }
    }
    if (wait > 0) { wait--; continue; }
    if (pos === "flat" && now === "trending") {
      const range = atr(cs, i);
      const slow = cfg.ema50 ? ema(seen, 21) - ema(seen, 50) : diff;
      if (diff !== 0 && Math.abs(diff) >= cfg.gap * range && slow * diff > 0) {
        pos = diff > 0 ? "long" : "short";
        const dir = diff > 0 ? 1 : -1;
        take = c + dir * cfg.take * range;
        stop = c - dir * cfg.stop * range;
      }
    }
  }
  return { bias: pos, reason: "trend" };
}

function run(cfg: Cfg, data: Record<string, any[]>, fee: number) {
  const MARKETS = cfg.markets ?? ["BTC", "ETH"];
  const n = Math.min(...MARKETS.map((m) => data[m].length));
  const d: Record<string, any[]> = {};
  for (const m of MARKETS) d[m] = data[m].slice(-n);
  const bars = TEST_DAYS * 24;
  const from = Math.max(WINDOW - 1, n - bars);
  const half = from + Math.floor((n - from) / 2);
  const book: Record<string, { target: number; units: number }> = {};
  for (const m of MARKETS) book[m] = { target: 0, units: 0 };
  let equity = START, peak = START, dd = 0, orders = 0, mid = START;
  for (let i = from; i < n; i++) {
    for (const m of MARKETS) equity += book[m].units * (d[m][i].c - d[m][i - 1].c);
    for (const m of MARKETS) {
      const b = book[m];
      const price = d[m][i].c;
      const snap: any = { asset: m, interval: "1h", candles: d[m].slice(i - WINDOW + 1, i + 1) };
      const s: any = signal(snap, cfg);
      let target = 0;
      if (s.bias !== "flat") {
        const size = Math.max(0, Math.min(1, sizeAndStops(snap, s).size));
        target = Math.round((s.bias === "long" ? size : -size) * 100) / 100;
      }
      if (target === b.target || (cfg.hold && Math.sign(target) === Math.sign(b.target))) continue;
      const units = (target * equity) / price;
      equity -= Math.abs(units - b.units) * price * fee;
      orders++;
      b.units = units;
      b.target = target;
    }
    peak = Math.max(peak, equity);
    dd = Math.max(dd, (peak - equity) / peak);
    if (i === half) mid = equity;
  }
  const pct = (x: number) => (x * 100).toFixed(2) + "%";
  return {
    ret: pct(equity / START - 1),
    first: pct(mid / START - 1),
    second: pct(equity / mid - 1),
    dd: pct(dd),
    perWeek: (orders / (TEST_DAYS / 7)).toFixed(0),
  };
}

const data: Record<string, any[]> = {};
for (const m of ALL) data[m] = await candles(m, "1h", 90);

console.log(`Tes ${TEST_DAYS} hari. Diam saja = 0.00%`);
for (const cfg of configs) {
  const r = run(cfg, data, 0.0005);
  const free = run(cfg, data, 0);
  console.log(`${cfg.name}`);
  console.log(`   hasil ${r.ret} | tanpa fee ${free.ret} | 40 hari awal ${r.first} | 40 hari akhir ${r.second} | drawdown ${r.dd} | order/minggu ${r.perWeek}`);
}
