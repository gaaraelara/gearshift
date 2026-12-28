// Compares Gearshift settings on the same past period. Run: npx tsx compare.ts
import { candles } from "./data.js";
import { regimeOf } from "./regime.js";
import { sizeAndStops } from "./risk.js";

const MARKETS = ["BTC", "ETH"];
const TEST_DAYS = 80;
const WINDOW = 200;
const START = 10000;

type Cfg = { name: string; tf: "1h" | "4h"; trend: boolean; range: boolean; take: number; stop: number; cool: number; gap: number };
const live: Cfg = { name: "A. sekarang (live)", tf: "1h", trend: true, range: true, take: 1.5, stop: 1.0, cool: 3, gap: 0 };
const configs: Cfg[] = [
  live,
  { ...live, name: "B. tanpa mode range", range: false },
  { ...live, name: "C. tanpa mode trend", trend: false },
  { ...live, name: "D. TP 3 SL 1.5", take: 3, stop: 1.5, cool: 6 },
  { ...live, name: "E. D + trend kuat saja", take: 3, stop: 1.5, cool: 6, range: false, gap: 0.5 },
  { ...live, name: "F. candle 4h", tf: "4h" },
  { ...live, name: "G. 4h + E", tf: "4h", take: 3, stop: 1.5, cool: 2, range: false, gap: 0.5 },
  { ...live, name: "H. E + fixed size", take: 3, stop: 1.5, cool: 6, range: false, gap: 0.5, hold: true } as any,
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

// same logic as signal.ts, with the settings taken from cfg
function signal(snap: any, cfg: Cfg) {
  const cs = snap.candles;
  const closes: number[] = cs.map((c: any) => c.c);
  if (regimeOf(snap) === "unknown") return { bias: "flat", reason: "" };
  let pos = "flat", mode = "trend", take = 0, stop = 0, wait = 0;
  for (let i = Math.max(27, closes.length - 72); i < closes.length; i++) {
    const now = regimeOf({ ...snap, candles: cs.slice(0, i + 1) });
    const seen = closes.slice(0, i + 1);
    const diff = ema(seen, 9) - ema(seen, 21);
    const win = closes.slice(i - 19, i + 1);
    const mid = win.reduce((a, b) => a + b, 0) / 20;
    const sd = Math.sqrt(win.reduce((a, v) => a + (v - mid) ** 2, 0) / 20);
    let gain = 0, loss = 0;
    for (let j = i - 13; j <= i; j++) {
      const d = closes[j] - closes[j - 1];
      if (d > 0) gain += d;
      else loss -= d;
    }
    const rsi = gain + loss === 0 ? 50 : (100 * gain) / (gain + loss);
    const c = closes[i];
    if (pos !== "flat") {
      const dir = pos === "long" ? 1 : -1;
      const hitStop = dir === 1 ? cs[i].l <= stop : cs[i].h >= stop;
      const hitTake = dir === 1 ? cs[i].h >= take : cs[i].l <= take;
      const turned = mode === "trend" ? diff * dir < 0 : (c - mid) * dir >= 0;
      if (hitStop || hitTake || turned) {
        pos = "flat";
        if (hitStop || hitTake) { wait = cfg.cool; continue; }
      }
    }
    if (wait > 0) { wait--; continue; }
    if (pos === "flat") {
      const range = atr(cs, i);
      if (cfg.trend && now === "trending" && diff !== 0 && Math.abs(diff) >= cfg.gap * range) {
        pos = diff > 0 ? "long" : "short";
        mode = "trend";
      } else if (cfg.range && now === "ranging") {
        if (c < mid - 2 * sd && rsi < 40) pos = "long";
        else if (c > mid + 2 * sd && rsi > 60) pos = "short";
        if (pos !== "flat") mode = "range";
      }
      if (pos !== "flat") {
        const dir = pos === "long" ? 1 : -1;
        take = c + dir * cfg.take * range;
        stop = c - dir * cfg.stop * range;
      }
    }
  }
  return { bias: pos, reason: `${mode}: ${pos}` };
}

function run(cfg: Cfg, data: Record<string, any[]>, fee: number) {
  const n = Math.min(...MARKETS.map((m) => data[m].length));
  const d: Record<string, any[]> = {};
  for (const m of MARKETS) d[m] = data[m].slice(-n);
  const bars = TEST_DAYS * (cfg.tf === "1h" ? 24 : 6);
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
      const snap: any = { asset: m, interval: cfg.tf, candles: d[m].slice(i - WINDOW + 1, i + 1) };
      const s: any = signal(snap, cfg);
      let target = 0;
      if (s.bias !== "flat") {
        const size = Math.max(0, Math.min(1, sizeAndStops(snap, s).size));
        target = Math.round((s.bias === "long" ? size : -size) * 100) / 100;
      }
      if (target === b.target || ((cfg as any).hold && Math.sign(target) === Math.sign(b.target))) continue;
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

const sets: Record<string, Record<string, any[]>> = { "1h": {}, "4h": {} };
for (const m of MARKETS) {
  sets["1h"][m] = await candles(m, "1h", 90);
  sets["4h"][m] = await candles(m, "4h", 120);
}

console.log(`Tes ${TEST_DAYS} hari, ${MARKETS.join(" ")}. Diam saja = 0.00%`);
for (const cfg of configs) {
  const r = run(cfg, sets[cfg.tf], 0.0005);
  const free = run(cfg, sets[cfg.tf], 0);
  console.log(`${cfg.name}`);
  console.log(`   hasil ${r.ret} | tanpa fee ${free.ret} | 40 hari awal ${r.first} | 40 hari akhir ${r.second} | drawdown ${r.dd} | order/minggu ${r.perWeek}`);
}
